// 编辑局面的合法性检查：硬性错误（禁止完成）与「非标局面」提示。
import { COLS, ROWS, createInitialPosition } from "./board";
import { PIECE_CN_NAMES } from "./glyphs";
import { createGrid, isInCheck, otherSide } from "./rules";
import { SIDE_NAMES, state } from "./store";
import { SIDES } from "./types";
import {
  PIECE_BISHOP,
  PIECE_KING,
  PIECE_KNIGHT,
  PIECE_PAWN,
  PIECE_QUEEN,
  PIECE_ROOK,
} from "./types";
import type { Grid, PieceType, Side } from "./types";

// 编辑局面的合法性提示：每方恰有一个王、先行方不能将军对方
export function getEditIssues(): string[] {
  const issues: string[] = [];

  const kings: Record<Side, number> = { white: 0, black: 0 };
  for (const row of state.grid) {
    for (const piece of row) {
      if (piece?.type === PIECE_KING) kings[piece.side] += 1;
    }
  }
  for (const side of SIDES) {
    if (kings[side] === 0) {
      issues.push(`缺少${SIDE_NAMES[side]}王`);
    } else if (kings[side] > 1) {
      issues.push(`${SIDE_NAMES[side]}王多于一个`);
    }
  }

  // 轮到走棋的一方若正在将军对方，则局面不合法（对方来不及应将）
  if (isInCheck(state.grid, otherSide(state.turn))) {
    issues.push(`先行方（${SIDE_NAMES[state.turn]}）正在将军对方`);
  }

  return issues;
}

// ---------- soft 检查：子力数量与兵在底线（仅提示非标，不阻止完成） ----------

const SOFT_LIMITS: { type: PieceType; limit: number }[] = [
  { type: PIECE_QUEEN, limit: 1 },
  { type: PIECE_ROOK, limit: 2 },
  { type: PIECE_BISHOP, limit: 2 },
  { type: PIECE_KNIGHT, limit: 2 },
  { type: PIECE_PAWN, limit: 8 },
];

export function getSoftIssues(): string[] {
  const issues: string[] = [];
  const counts: Record<Side, Partial<Record<PieceType, number>>> = {
    white: {},
    black: {},
  };
  const badPawnRank: Record<Side, boolean> = { white: false, black: false };

  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const piece = state.grid[row][col];
      if (!piece) continue;
      counts[piece.side][piece.type] = (counts[piece.side][piece.type] ?? 0) + 1;
      if (piece.type === PIECE_PAWN && (row === 0 || row === ROWS - 1)) {
        badPawnRank[piece.side] = true;
      }
    }
  }

  for (const side of SIDES) {
    for (const { type, limit } of SOFT_LIMITS) {
      const count = counts[side][type] ?? 0;
      if (count > limit) {
        issues.push(
          `${SIDE_NAMES[side]}${PIECE_CN_NAMES[type]}超过 ${limit} 个`,
        );
      }
    }
    if (badPawnRank[side]) {
      issues.push(`${SIDE_NAMES[side]}兵在底线（第 1 或第 8 横排）`);
    }
  }

  return issues;
}

function countPieces(grid: Grid): number {
  let count = 0;
  for (const row of grid) {
    for (const piece of row) {
      if (piece) count += 1;
    }
  }
  return count;
}

// 与初始局面不同的格子数量
function countDiffFromInitial(grid: Grid): number {
  const initial = createGrid(createInitialPosition());
  let diff = 0;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const current = grid[row][col];
      const target = initial[row][col];
      const same =
        current && target
          ? current.side === target.side && current.type === target.type
          : current === target;
      if (!same) diff += 1;
    }
  }
  return diff;
}

// 子数不少于 6，且与初始局面差异不小于 4 时，清空/恢复前需要确认
export function needsConfirmBeforeReset(): boolean {
  return countPieces(state.grid) >= 6 && countDiffFromInitial(state.grid) >= 4;
}

// 关页面前保护：当前局面与初始（开局）或清空局面差异较大时，请浏览器弹出确认
export function setupUnloadGuard(): void {
  window.addEventListener("beforeunload", (event) => {
    if (!needsConfirmBeforeReset()) return;
    event.preventDefault();
    // 旧版浏览器需写入 returnValue 才会弹出确认
    event.returnValue = "";
  });
}
