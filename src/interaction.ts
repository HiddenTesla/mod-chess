// 棋盘交互：选子、点击落子、悬停光标与送将提示。
import { cancelHint } from "./ai-turn";
import { consumeClickSuppression, isDragActive } from "./drag";
import { editCell } from "./edit-mode";
import { boardEl } from "./elements";
import { cellFromEvent } from "./geometry";
import {
  clearHint,
  clearHintTimer,
  handleBoardHover,
  showHint,
} from "./hint-hover";
import { requestMove } from "./moves";
import { render } from "./render";
import { getMoveHints } from "./rules";
import { isGameOver } from "./status";
import { edit, state } from "./store";
import type { Cell } from "./types";

export function selectPiece(cell: Cell): void {
  if (state.thinking) return;
  const piece = state.grid[cell.row][cell.col];
  if (!piece) return;

  cancelHint();
  clearHintTimer();
  state.hint = null;
  state.suggestion = null;
  state.selected = { col: cell.col, row: cell.row };
  state.moves = getMoveHints(state.grid, piece, state);
  render();
}

export function clearSelection(): void {
  cancelHint();
  clearHintTimer();
  if (!state.selected && !state.hint && !state.suggestion) return;
  state.hint = null;
  state.selected = null;
  state.moves = [];
  state.suggestion = null;
  render();
}

export function handleBoardClick(event: MouseEvent): void {
  // 拖曳结束后的合成 click 不作为落子/放置处理
  if (consumeClickSuppression()) return;

  const cell = cellFromEvent(event);

  if (edit.active) {
    if (cell) editCell(cell);
    return;
  }

  // AI 思考中不接受棋盘操作
  if (state.thinking) return;
  if (isGameOver()) return;
  if (!cell) {
    clearSelection();
    return;
  }

  const move = state.moves.find(
    (candidate) => candidate.col === cell.col && candidate.row === cell.row,
  );
  if (move) {
    if (move.legal) {
      const selected = state.selected;
      if (selected) requestMove(selected, cell);
    } else {
      // 送将走法不执行，但点击可固定高亮攻击者并让其震动
      showHint(move, true);
    }
    return;
  }

  const piece = state.grid[cell.row][cell.col];
  if (piece && piece.side === state.turn) {
    selectPiece(cell);
    return;
  }

  clearSelection();
}

export function handleBoardMove(event: MouseEvent): void {
  // 拖曳中不更新悬停光标与提示
  if (isDragActive()) return;

  if (edit.active) {
    boardEl.style.cursor = "crosshair";
    return;
  }

  let cursor = "default";
  const cell = isGameOver() || state.thinking ? null : cellFromEvent(event);
  if (cell) {
    const move = state.moves.find(
      (candidate) => candidate.col === cell.col && candidate.row === cell.row,
    );
    if (move) {
      cursor = move.legal ? "pointer" : "not-allowed";
    } else {
      const piece = state.grid[cell.row][cell.col];
      if (piece && piece.side === state.turn) cursor = "pointer";
    }
  }
  boardEl.style.cursor = cursor;

  if (!isGameOver() && !state.thinking) handleBoardHover(cell);
}

export function handleBoardLeave(): void {
  clearHintTimer();
  if (state.hint && !state.hint.pinned) clearHint();
}
