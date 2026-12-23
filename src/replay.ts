// 对局回放：把棋盘还原到棋谱中任意一步之后的局面。
import { cancelAi, cancelHint, maybeRunAi } from "./ai-turn";
import { clearHintTimer } from "./hint-hover";
import { cancelMoveAnimation } from "./move-animation";
import { formatHistory } from "./notation";
import { render } from "./render";
import { cloneGrid, undoRecordOnBoard } from "./rules";
import { evaluatePosition } from "./status";
import { edit, resetTerminalEffect, state } from "./store";
import type { MovesView } from "./moves-panel";
import type { FormattedMove } from "./notation";
import type {
  CastlingRights,
  Cell,
  EndReason,
  Grid,
  MoveRecord,
  Side,
} from "./types";

export interface PositionSnapshot {
  grid: Grid;
  turn: Side;
  castling: CastlingRights;
  enPassant: Cell | null;
  halfmoveClock: number;
  fullmoveNumber: number;
}

interface ReplayFrame extends PositionSnapshot {
  lastMove: { from: Cell; to: Cell } | null;
}

// 进入回放前的实时对局快照，退出回放时原样恢复
interface ReplaySnapshot extends PositionSnapshot {
  history: MoveRecord[];
  lastMove: { from: Cell; to: Cell } | null;
  check: boolean;
  winner: Side | null;
  endReason: EndReason | null;
}

let frames: ReplayFrame[] | null = null;
let snapshot: ReplaySnapshot | null = null;
// 完整棋谱的记谱文本（含当前步之后的着法），供棋谱面板整份显示
let viewMoves: FormattedMove[] | null = null;

function cloneRecord(record: MoveRecord): MoveRecord {
  return {
    ...record,
    from: { ...record.from },
    to: { ...record.to },
    captured: record.captured ? { ...record.captured } : null,
    castlingBefore: { ...record.castlingBefore },
    enPassantBefore: record.enPassantBefore
      ? { ...record.enPassantBefore }
      : null,
  };
}

// 按棋谱从当前局面倒推，得到开局前的完整局面（导出棋谱时也用到）
export function findStartPosition(
  history: MoveRecord[],
  pos: PositionSnapshot,
): PositionSnapshot {
  const board = cloneGrid(pos.grid);
  let turn = pos.turn;
  let castling = { ...pos.castling };
  let enPassant = pos.enPassant ? { ...pos.enPassant } : null;
  let halfmoveClock = pos.halfmoveClock;
  let fullmoveNumber = pos.fullmoveNumber;

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const record = history[i];
    undoRecordOnBoard(board, record);
    turn = record.side;
    castling = { ...record.castlingBefore };
    enPassant = record.enPassantBefore ? { ...record.enPassantBefore } : null;
    halfmoveClock = record.halfmoveClockBefore;
    fullmoveNumber = record.fullmoveBefore;
  }

  return {
    grid: board,
    turn,
    castling,
    enPassant,
    halfmoveClock,
    fullmoveNumber,
  };
}

// 正向构造每一手之后的完整局面（从终局倒推，保证易位/过路兵/计步都正确）
function buildFrames(history: MoveRecord[], pos: PositionSnapshot): ReplayFrame[] {
  const result: ReplayFrame[] = new Array<ReplayFrame>(history.length + 1);
  const board = cloneGrid(pos.grid);
  let turn = pos.turn;
  let castling = { ...pos.castling };
  let enPassant = pos.enPassant ? { ...pos.enPassant } : null;
  let halfmoveClock = pos.halfmoveClock;
  let fullmoveNumber = pos.fullmoveNumber;

  const last = history[history.length - 1];
  result[history.length] = {
    grid: cloneGrid(board),
    turn,
    castling: { ...castling },
    enPassant: enPassant ? { ...enPassant } : null,
    halfmoveClock,
    fullmoveNumber,
    lastMove: last
      ? { from: { ...last.from }, to: { ...last.to } }
      : null,
  };

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const record = history[i];
    undoRecordOnBoard(board, record);
    turn = record.side;
    castling = { ...record.castlingBefore };
    enPassant = record.enPassantBefore ? { ...record.enPassantBefore } : null;
    halfmoveClock = record.halfmoveClockBefore;
    fullmoveNumber = record.fullmoveBefore;
    const previous = i > 0 ? history[i - 1] : null;
    result[i] = {
      grid: cloneGrid(board),
      turn,
      castling: { ...castling },
      enPassant: enPassant ? { ...enPassant } : null,
      halfmoveClock,
      fullmoveNumber,
      lastMove: previous
        ? { from: { ...previous.from }, to: { ...previous.to } }
        : null,
    };
  }

  return result;
}

// 进入回放：保存实时对局快照，并停掉 AI / 提示 / 动画
function beginReplay(): void {
  const history = state.history;
  cancelAi();
  cancelHint();
  cancelMoveAnimation();
  clearHintTimer();
  resetTerminalEffect();

  snapshot = {
    grid: cloneGrid(state.grid),
    turn: state.turn,
    castling: { ...state.castling },
    enPassant: state.enPassant ? { ...state.enPassant } : null,
    halfmoveClock: state.halfmoveClock,
    fullmoveNumber: state.fullmoveNumber,
    history: history.map(cloneRecord),
    lastMove: state.lastMove
      ? { from: { ...state.lastMove.from }, to: { ...state.lastMove.to } }
      : null,
    check: state.check,
    winner: state.winner,
    endReason: state.endReason,
  };
  frames = buildFrames(history, state);
  // 在切走局面之前先把整份棋谱记谱算好
  viewMoves = formatHistory(history, state.grid);

  state.selected = null;
  state.moves = [];
  state.hint = null;
  state.suggestion = null;
}

// 显示第 ply 步之后的局面（ply = 0 表示开局前）
function showFrame(ply: number): void {
  if (!frames || !snapshot) return;

  const frame = frames[ply];
  state.grid = cloneGrid(frame.grid);
  state.turn = frame.turn;
  state.castling = { ...frame.castling };
  state.enPassant = frame.enPassant ? { ...frame.enPassant } : null;
  state.halfmoveClock = frame.halfmoveClock;
  state.fullmoveNumber = frame.fullmoveNumber;
  // state.history 只保留到当前步，与棋盘、状态栏保持一致；
  // 棋谱面板另外用 getReplayView() 显示完整棋谱
  state.history = snapshot.history.slice(0, ply);
  state.lastMove = frame.lastMove
    ? { from: { ...frame.lastMove.from }, to: { ...frame.lastMove.to } }
    : null;
  state.check = false;
  state.winner = null;
  state.endReason = null;
  state.replay = { ply, total: frames.length - 1 };

  resetTerminalEffect();
  evaluatePosition();
  render();
}

// 退出回放：恢复实时对局（不自动启动 AI，由调用方决定）
export function endReplay(): void {
  if (!state.replay) return;

  const saved = snapshot;
  frames = null;
  snapshot = null;
  viewMoves = null;
  state.replay = null;
  state.selected = null;
  state.moves = [];
  state.hint = null;
  state.suggestion = null;

  if (saved) {
    state.grid = saved.grid;
    state.turn = saved.turn;
    state.castling = saved.castling;
    state.enPassant = saved.enPassant;
    state.halfmoveClock = saved.halfmoveClock;
    state.fullmoveNumber = saved.fullmoveNumber;
    state.history = saved.history;
    state.lastMove = saved.lastMove;
    state.check = saved.check;
    state.winner = saved.winner;
    state.endReason = saved.endReason;
  }

  render();
}

// 丢弃回放状态且不恢复局面（重新开局时使用）
export function discardReplay(): void {
  frames = null;
  snapshot = null;
  viewMoves = null;
  state.replay = null;
}

// 棋谱面板用：回放时提供完整着法列表与当前步数
export function getReplayView(): MovesView | null {
  if (!state.replay || !snapshot || !viewMoves) return null;
  return { history: snapshot.history, moves: viewMoves, ply: state.replay.ply };
}

// 点击棋谱中的某一步：把棋盘切到这一步之后的局面。
// 点击已显示的一步或最后一步则返回实时对局。
export function previewPly(ply: number): void {
  // 编辑局面时棋谱不属于当前局面，不参与回看
  if (edit.active) return;
  if (!state.replay) {
    if (ply < 0 || ply >= state.history.length) return;
    beginReplay();
  }
  if (!frames) return;

  const total = frames.length - 1;
  // 已经在最前面（含 imported 棋谱的开局前局面）就不再退
  if (ply < 0) return;
  const target = Math.min(ply, total);
  if (target === total || target === state.replay?.ply) {
    endReplay();
    // 回到实时局面后，若轮到 AI 则重新开始思考
    maybeRunAi();
    return;
  }

  showFrame(target);
}
