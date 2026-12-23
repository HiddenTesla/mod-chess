// 棋盘几何与初始布局定义。
// 坐标系统：以「格」为单位归一化，CELL 为每格在 SVG 中的用户单位长度。
import { getPieceLabel } from "./glyphs";
import type { Piece, PieceType, Side } from "./types";
import {
  PIECE_BISHOP,
  PIECE_KING,
  PIECE_KNIGHT,
  PIECE_PAWN,
  PIECE_QUEEN,
  PIECE_ROOK,
  SIDE_BLACK,
  SIDE_WHITE,
} from "./types";

export const COLS = 8;
export const ROWS = 8;
export const CELL = 100;

export const BOARD_WIDTH = COLS * CELL;
export const BOARD_HEIGHT = ROWS * CELL;

export const FILES = "abcdefgh";

// 棋盘坐标（列、行）转 SVG 坐标（格子左上角）。
export function toSvgX(col: number): number {
  return col * CELL;
}

export function toSvgY(row: number): number {
  return row * CELL;
}

const SIDE_NAMES: Record<Side, string> = {
  white: "白",
  black: "黑",
};

// 底线棋子排列（从 a 线到 h 线）
const BACK_ROW: PieceType[] = [
  PIECE_ROOK,
  PIECE_KNIGHT,
  PIECE_BISHOP,
  PIECE_QUEEN,
  PIECE_KING,
  PIECE_BISHOP,
  PIECE_KNIGHT,
  PIECE_ROOK,
];

// 生成单个棋子（初始布局与 FEN 导入共用）。
export function createPiece(
  side: Side,
  type: PieceType,
  col: number,
  row: number,
  id: string,
): Piece {
  return {
    id,
    side,
    type,
    col,
    row,
    label: getPieceLabel(side, type),
    sideName: SIDE_NAMES[side],
  };
}

// 生成初始局面。黑方在上（row 0），白方在下（row 7）。
export function createInitialPosition(): Piece[] {
  const pieces: Piece[] = [];
  let seq = 0;

  const add = (side: Side, type: PieceType, col: number, row: number): void => {
    pieces.push(createPiece(side, type, col, row, `${side}-${type}-${seq++}`));
  };

  // 黑方
  BACK_ROW.forEach((type, col) => add(SIDE_BLACK, type, col, 0));
  for (let col = 0; col < COLS; col++) {
    add(SIDE_BLACK, PIECE_PAWN, col, 1);
  }

  // 白方
  BACK_ROW.forEach((type, col) => add(SIDE_WHITE, type, col, 7));
  for (let col = 0; col < COLS; col++) {
    add(SIDE_WHITE, PIECE_PAWN, col, 6);
  }

  return pieces;
}

function coordClass(isLight: boolean): string {
  return isLight ? "board__coord--light" : "board__coord--dark";
}

// 生成整张棋盘的 SVG 字符串。
// flipped=true 时为黑方在下视角：棋盘整体旋转 180°，坐标标注同步反向。
export function createBoardSvg(flipped: boolean): string {
  const layers: string[] = [];

  layers.push(
    `<rect class="board__background" x="0" y="0" width="${BOARD_WIDTH}" height="${BOARD_HEIGHT}" rx="10" />`,
  );

  const squares: string[] = [];
  for (let dr = 0; dr < ROWS; dr++) {
    for (let dc = 0; dc < COLS; dc++) {
      const isLight = (dc + dr) % 2 === 0;
      squares.push(
        `<rect class="board__square board__square--${isLight ? "light" : "dark"}" x="${toSvgX(dc)}" y="${toSvgY(dr)}" width="${CELL}" height="${CELL}" />`,
      );
    }
  }
  layers.push(`<g class="board__squares">${squares.join("")}</g>`);

  // 坐标标注：底边标文件 a-h，左边标横排 1-8
  const coords: string[] = [];
  for (let dc = 0; dc < COLS; dc++) {
    const actualCol = flipped ? COLS - 1 - dc : dc;
    const file = FILES[actualCol];
    const isLight = (dc + COLS - 1) % 2 === 0;
    coords.push(
      `<text class="board__coord ${coordClass(isLight)}" x="${toSvgX(dc) + CELL - 8}" y="${BOARD_HEIGHT - 8}" text-anchor="end">${file}</text>`,
    );
  }
  for (let dr = 0; dr < ROWS; dr++) {
    const actualRow = flipped ? ROWS - 1 - dr : dr;
    const rank = String(8 - actualRow);
    const isLight = dr % 2 === 0;
    coords.push(
      `<text class="board__coord ${coordClass(isLight)}" x="8" y="${toSvgY(dr) + 20}">${rank}</text>`,
    );
  }
  layers.push(`<g class="board__coords">${coords.join("")}</g>`);

  layers.push(
    `<rect class="board__frame" x="2" y="2" width="${BOARD_WIDTH - 4}" height="${BOARD_HEIGHT - 4}" rx="8" />`,
  );

  return `<svg class="board__svg" viewBox="0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}" role="img" aria-label="国际象棋棋盘">${layers.join("")}</svg>`;
}
