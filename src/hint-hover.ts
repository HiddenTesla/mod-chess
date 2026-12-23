// 「送将」点位的悬停提示：停留片刻后高亮攻击我方王的棋子。
import { shakeAttackers } from "./board-view";
import { render } from "./render";
import { findAttackers, simulateMove } from "./rules";
import { isSameCell, state } from "./store";
import type { Cell, MoveHint } from "./types";

// 悬浮在送将点位上多久后显示攻击者
const HINT_DELAY = 1000;

let hintTimer = 0;
let hintPendingKey: string | null = null;

export function clearHintTimer(): void {
  if (hintTimer) {
    window.clearTimeout(hintTimer);
    hintTimer = 0;
  }
  hintPendingKey = null;
}

export function clearHint(): void {
  clearHintTimer();
  if (!state.hint) return;
  state.hint = null;
  render();
}

function moveKey(move: Cell): string {
  return `${move.col},${move.row}`;
}

// 计算走完这步后究竟有哪些棋子攻击我方王
export function showHint(move: MoveHint, pinned: boolean): void {
  const selected = state.selected;
  if (!selected) return;
  const piece = state.grid[selected.row][selected.col];
  if (!piece) return;

  const after = simulateMove(state.grid, piece, move);
  state.hint = {
    move: { col: move.col, row: move.row },
    attackers: findAttackers(after, state.turn),
    pinned,
  };
  render();
  if (pinned) shakeAttackers();
}

// 悬浮在送将点位上超过 HINT_DELAY 才提示
export function handleBoardHover(cell: Cell | null): void {
  const move = cell
    ? state.moves.find(
        (candidate) => candidate.col === cell.col && candidate.row === cell.row,
      )
    : undefined;

  if (!move || move.legal) {
    clearHintTimer();
    if (state.hint && !state.hint.pinned) clearHint();
    return;
  }

  if (state.hint && isSameCell(state.hint.move, move)) {
    clearHintTimer();
    return;
  }

  const key = moveKey(move);
  if (hintPendingKey === key) return;

  clearHintTimer();
  hintPendingKey = key;
  hintTimer = window.setTimeout(() => {
    hintTimer = 0;
    hintPendingKey = null;
    const current = state.moves.find(
      (candidate) => candidate.col === move.col && candidate.row === move.row,
    );
    if (!current || current.legal) return;
    showHint(current, false);
  }, HINT_DELAY);
}
