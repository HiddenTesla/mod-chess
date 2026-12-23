// 落子与悔棋：维护棋谱、行棋方、权益与终局判定。
import { cancelAi, cancelHint, isAiSide, maybeRunAi } from "./ai-turn";
import {
  promotionDialog,
  promotionHintEl,
  promotionOptionsEl,
} from "./elements";
import { getPieceLabel, PIECE_CN_NAMES } from "./glyphs";
import { clearHintTimer } from "./hint-hover";
import {
  cancelMoveAnimation,
  scheduleEndSound,
  scheduleMoveSound,
  startMoveAnimation,
} from "./move-animation";
import { render } from "./render";
import { endReplay } from "./replay";
import {
  applyMove,
  findLegalMove,
  getLegalMoves,
  getPositionKey,
  isInCheck,
  undoRecordOnBoard,
} from "./rules";
import { evaluatePosition } from "./status";
import {
  edit,
  resetTerminalEffect,
  SIDE_NAMES,
  state,
} from "./store";
import {
  PIECE_BISHOP,
  PIECE_KNIGHT,
  PIECE_QUEEN,
  PIECE_ROOK,
  SIDE_BLACK,
  SIDE_WHITE,
} from "./types";
import type { Cell, PieceType, Side } from "./types";

export function makeMove(
  from: Cell,
  to: Cell,
  promotion: PieceType | null = null,
): void {
  const piece = state.grid[from.row][from.col];
  if (!piece || piece.side !== state.turn) return;
  const move = findLegalMove(
    state.grid,
    state,
    state.turn,
    from,
    to,
    promotion,
  );
  if (!move) return;

  cancelHint();
  resetTerminalEffect();

  const result = applyMove(state.grid, state, from, to, move);
  state.grid = result.grid;
  state.castling = result.next.castling;
  state.enPassant = result.next.enPassant;
  state.halfmoveClock = result.next.halfmoveClock;
  state.fullmoveNumber = result.next.fullmoveNumber;
  state.turn = result.next.turn;
  state.history.push(result.record);
  // 记录走完后的局面键，供三次重复判定
  state.positionKeys.push(
    getPositionKey(state.grid, state.turn, state.castling, state.enPassant),
  );

  // 行棋动画与落子音效
  const moved = state.grid[to.row][to.col];
  if (moved) startMoveAnimation(moved, from, to);
  scheduleMoveSound(result.record.captured ? "capture" : "move");

  state.lastMove = { from: { ...from }, to: { ...to } };
  state.selected = null;
  state.moves = [];
  state.hint = null;
  state.suggestion = null;
  clearHintTimer();

  evaluatePosition();
  scheduleEndSound();

  render();
  maybeRunAi();
}

// ---------- 升变对话框 ----------

const PROMOTION_ORDER: readonly PieceType[] = [
  PIECE_QUEEN,
  PIECE_ROOK,
  PIECE_BISHOP,
  PIECE_KNIGHT,
];

let pendingPromotion: { from: Cell; to: Cell; side: Side } | null = null;

export function setupPromotionDialog(): void {
  promotionOptionsEl.replaceChildren();
  for (const type of PROMOTION_ORDER) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "promotion-option";
    button.dataset.promotion = type;
    button.addEventListener("click", () => choosePromotion(type));
    promotionOptionsEl.append(button);
  }
  promotionDialog.addEventListener("close", () => {
    pendingPromotion = null;
  });
}

function openPromotionDialog(from: Cell, to: Cell, side: Side): void {
  pendingPromotion = { from: { ...from }, to: { ...to }, side };
  for (const button of promotionOptionsEl.querySelectorAll<HTMLButtonElement>(
    ".promotion-option",
  )) {
    const type = button.dataset.promotion as PieceType;
    button.className = `promotion-option promotion-option--${side}`;
    button.textContent = getPieceLabel(side, type);
    button.title = PIECE_CN_NAMES[type];
    button.setAttribute("aria-label", `升变为${PIECE_CN_NAMES[type]}`);
  }
  promotionHintEl.textContent = `${SIDE_NAMES[side]}兵升变：选择升变的棋子`;
  promotionDialog.returnValue = "";
  promotionDialog.showModal();
}

function choosePromotion(type: PieceType): void {
  const pending = pendingPromotion;
  if (!pending) return;
  pendingPromotion = null;
  promotionDialog.close("chosen");
  makeMove(pending.from, pending.to, type);
}

// 玩家点击或拖放目标格：合法则落子，兵到达底线时先弹升变选择
export function requestMove(from: Cell, to: Cell): boolean {
  if (edit.active || state.thinking) return false;
  const piece = state.grid[from.row][from.col];
  if (!piece || piece.side !== state.turn) return false;
  const legal = getLegalMoves(state.grid, piece, state);
  const targets = legal.filter(
    (move) => move.col === to.col && move.row === to.row,
  );
  if (targets.length === 0) return false;
  if (targets.some((move) => move.promotion !== null)) {
    openPromotionDialog(from, to, piece.side);
    return true;
  }
  makeMove(from, to, null);
  return true;
}

// 回退一步棋；没有可悔的棋时返回 false
function undoLastPly(): boolean {
  const record = state.history.pop();
  if (!record) return false;

  undoRecordOnBoard(state.grid, record);
  state.turn = record.side;
  state.castling = { ...record.castlingBefore };
  state.enPassant = record.enPassantBefore
    ? { ...record.enPassantBefore }
    : null;
  state.halfmoveClock = record.halfmoveClockBefore;
  state.fullmoveNumber = record.fullmoveBefore;
  state.winner = null;
  state.endReason = null;
  // 逐步回退局面键（与棋谱保持等长 + 1）
  state.positionKeys.length = state.history.length + 1;
  return true;
}

// 悔棋：回退最近一步；人机对局时一直退到人类行棋方，
// 避免退一步后 AI 立刻把棋走回去。
export function undoMove(): void {
  if (edit.active) return;
  // 回放中悔棋：先回到实时对局，再回退一步
  if (state.replay) endReplay();
  cancelAi();
  cancelHint();
  cancelMoveAnimation();
  resetTerminalEffect();
  if (!undoLastPly()) return;

  const anyHuman = !isAiSide(SIDE_WHITE) || !isAiSide(SIDE_BLACK);
  while (anyHuman && state.history.length > 0 && isAiSide(state.turn)) {
    undoLastPly();
  }

  state.selected = null;
  state.moves = [];
  state.hint = null;
  state.suggestion = null;
  clearHintTimer();

  const previous = state.history[state.history.length - 1];
  state.lastMove = previous
    ? { from: { ...previous.from }, to: { ...previous.to } }
    : null;

  state.check = isInCheck(state.grid, state.turn);
  render();
  maybeRunAi();
}
