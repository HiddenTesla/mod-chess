// 棋盘渲染层：棋盘 SVG、落子标记、棋子与特效环。
import { createBoardSvg } from "./board";
import { ARIA, pieceByIdSelector } from "./constants";
import { boardFlipMenuItem, boardEl } from "./elements";
import { displayX, displayY } from "./geometry";
import { getPieceLabel, PIECE_CN_NAMES } from "./glyphs";
import { closePieceMenu } from "./edit-mode";
import { applyMoveAnimation } from "./move-animation";
import { formatMove } from "./notation";
import { render } from "./render";
import { getLegalMoves } from "./rules";
import {
  boardFlipped,
  isSameCell,
  markTerminalEffectShown,
  setBoardFlipped,
  SIDE_NAMES,
  state,
  terminalEffectShown,
} from "./store";
import type { MoveHint, Piece } from "./types";
import { END_CHECKMATE, END_STALEMATE, PIECE_KING } from "./types";

let svgWrap: HTMLElement;
let markersEl: HTMLElement;
let piecesEl: HTMLElement;
let fxEl: HTMLElement;
let dropEl: HTMLElement;

function createLayer(className: string): HTMLElement {
  const el = document.createElement("div");
  el.className = `board__layer ${className}`;
  return el;
}

function refreshBoardSvg(): void {
  if (svgWrap) svgWrap.innerHTML = createBoardSvg(boardFlipped);
}

export function setupBoard(): void {
  boardEl.replaceChildren();

  svgWrap = createLayer("board__layer--board");
  refreshBoardSvg();
  boardEl.append(svgWrap);

  markersEl = createLayer("board__layer--markers");
  boardEl.append(markersEl);

  piecesEl = createLayer("board__layer--pieces");
  boardEl.append(piecesEl);

  fxEl = createLayer("board__layer--fx");
  boardEl.append(fxEl);

  dropEl = createLayer("board__layer--drop");
  boardEl.append(dropEl);
}

// 棋拖曳时需要按 id 找棋子元素
export function findPieceEl(pieceId: string): HTMLElement | null {
  return piecesEl.querySelector<HTMLElement>(pieceByIdSelector(pieceId));
}

// 拖曳落点框所在的层
export function getDropLayer(): HTMLElement {
  return dropEl;
}

export function createPieceEl(piece: Piece): HTMLElement {
  const label = getPieceLabel(piece.side, piece.type);
  const el = document.createElement("div");
  el.className = `piece piece--${piece.side}`;
  el.textContent = label;
  el.dataset.pieceId = piece.id;
  el.dataset.side = piece.side;
  el.dataset.type = piece.type;
  el.style.left = `${displayX(piece.col)}%`;
  el.style.top = `${displayY(piece.row)}%`;
  el.title = `${SIDE_NAMES[piece.side]}${PIECE_CN_NAMES[piece.type]}`;

  if (isSameCell(state.selected, piece)) {
    el.classList.add("piece--selected");
  }
  const captureMove = state.moves.find(
    (move) => move.capture && isSameCell(move, piece),
  );
  if (captureMove) {
    el.classList.add(
      captureMove.legal ? "piece--capture" : "piece--capture-forbidden",
    );
  }

  // 将杀：败方王用红叉锁死，替代普通将军的呼吸红圈
  const matedKing =
    piece.type === PIECE_KING &&
    state.endReason === END_CHECKMATE &&
    state.winner !== null &&
    piece.side !== state.winner;
  // 逼和：无子可动的王罩上灰网（和棋配色）
  const stalematedKing =
    piece.type === PIECE_KING &&
    state.endReason === END_STALEMATE &&
    piece.side === state.turn;
  if (matedKing) {
    el.classList.add("piece--mated");
    if (terminalEffectShown) el.classList.add("piece--mated--static");
    else markTerminalEffectShown();
  } else if (stalematedKing) {
    el.classList.add("piece--stalemated");
    el.classList.add("piece--stalemated--draw");
    if (terminalEffectShown) el.classList.add("piece--stalemated--static");
    else markTerminalEffectShown();
  } else if (
    piece.type === PIECE_KING &&
    piece.side === state.turn &&
    state.check
  ) {
    el.classList.add("piece--check");
  }
  if (state.lastMove && isSameCell(state.lastMove.to, piece)) {
    el.classList.add("piece--last");
  }
  applyMoveAnimation(el, piece);
  return el;
}

function createMarkerEl(move: MoveHint): HTMLElement {
  const el = document.createElement("div");
  if (!move.legal) {
    el.className = "marker marker--forbidden";
    el.title = "此走法会导致自家王被将军";
  } else if (move.capture) {
    el.className = "marker marker--capture";
  } else {
    el.className = "marker";
  }
  el.style.left = `${displayX(move.col)}%`;
  el.style.top = `${displayY(move.row)}%`;
  return el;
}

export function renderPieces(): void {
  const els: HTMLElement[] = [];
  for (const row of state.grid) {
    for (const piece of row) {
      if (piece) els.push(createPieceEl(piece));
    }
  }
  piecesEl.replaceChildren(...els);
}

export function renderMarkers(): void {
  const els: HTMLElement[] = [];

  // 上一步的起点：标记刚走的子原来的位置
  const lastMove = state.lastMove;
  if (lastMove) {
    const origin = document.createElement("div");
    origin.className = "origin-mark";
    origin.style.left = `${displayX(lastMove.from.col)}%`;
    origin.style.top = `${displayY(lastMove.from.row)}%`;
    origin.title = "上一步的起点";
    els.push(origin);
  }

  // 空格的走法标记；吃过路兵的目标格也是空格，需要保留标记
  els.push(
    ...state.moves
      .filter((move) => !move.capture || move.enPassant)
      .map((move) => createMarkerEl(move)),
  );
  markersEl.replaceChildren(...els);
}

// 送将点位提示 + 「提示」推荐走法：共用特效层
export function renderAttackers(): void {
  const els: HTMLElement[] = [];
  const hint = state.hint;
  if (hint) {
    for (const attacker of hint.attackers) {
      const el = document.createElement("div");
      el.className = hint.pinned
        ? "attacker-ring attacker-ring--pinned"
        : "attacker-ring";
      el.style.left = `${displayX(attacker.col)}%`;
      el.style.top = `${displayY(attacker.row)}%`;
      els.push(el);
    }
  }
  els.push(...createSuggestionEls());
  fxEl.replaceChildren(...els);
}

// 「提示」推荐走法：起点虚线圈、落点实线圈 + 记谱标签
function createSuggestionEls(): HTMLElement[] {
  const suggestion = state.suggestion;
  if (!suggestion) return [];

  const from = document.createElement("div");
  from.className = "hint-ring hint-ring--from";
  from.style.left = `${displayX(suggestion.from.col)}%`;
  from.style.top = `${displayY(suggestion.from.row)}%`;

  const to = document.createElement("div");
  to.className = "hint-ring hint-ring--to";
  to.style.left = `${displayX(suggestion.to.col)}%`;
  to.style.top = `${displayY(suggestion.to.row)}%`;

  const els: HTMLElement[] = [from, to];
  const piece = state.grid[suggestion.from.row][suggestion.from.col];
  if (piece) {
    const legal = getLegalMoves(state.grid, piece, state);
    const match =
      legal.find(
        (move) =>
          move.col === suggestion.to.col &&
          move.row === suggestion.to.row &&
          move.promotion === suggestion.promotion,
      ) ??
      legal.find(
        (move) =>
          move.col === suggestion.to.col && move.row === suggestion.to.row,
      );
    if (match) {
      const text =
        formatMove(state.grid, state, suggestion.from, match)[
          state.notationStyle
        ];
      const label = document.createElement("div");
      label.className = "hint-label";
      label.style.left = `${displayX(suggestion.to.col)}%`;
      label.style.top = `${displayY(suggestion.to.row)}%`;
      label.textContent = `提示 ${text}`;
      els.push(label);
    }
  }
  return els;
}

// 点击送将点位后让被高亮的攻击者震动一下
export function shakeAttackers(): void {
  if (!state.hint) return;

  for (const ring of fxEl.querySelectorAll(".attacker-ring")) {
    ring.classList.add("is-shaking");
  }
  for (const attacker of state.hint.attackers) {
    const el = findPieceEl(attacker.id);
    if (el) el.classList.add("is-shaking");
  }
}

// 翻转棋盘视角：棋子、棋盘与坐标整体上下镜像，对局状态不变
export function toggleBoardFlip(): boolean {
  setBoardFlipped(!boardFlipped);
  closePieceMenu();
  // 编辑器按钮与「显示 → 翻转棋盘」共用同一状态
  boardFlipMenuItem.setAttribute(ARIA.checked, String(boardFlipped));
  refreshBoardSvg();
  render();
  return boardFlipped;
}
