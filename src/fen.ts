// FEN 棋谱（国际象棋标准 FEN，6 个字段）。
// 例：rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1
import { COLS, ROWS, createPiece } from "./board";
import { castlingToString, deriveCastlingRights, noCastling } from "./rules";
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
import type {
  CastlingRights,
  Cell,
  Grid,
  Piece,
  PieceType,
  Side,
} from "./types";

const FILES = "abcdefgh";

export interface FenState {
  grid: Grid;
  turn: Side;
  castling: CastlingRights;
  enPassant: Cell | null;
  halfmoveClock: number;
  fullmoveNumber: number;
}

export type ParseFenResult =
  | ({ ok: true } & FenState)
  | { ok: false; error: string };

const TYPE_TO_LETTER: Record<PieceType, string> = {
  king: "k",
  queen: "q",
  rook: "r",
  bishop: "b",
  knight: "n",
  pawn: "p",
};

const LETTER_TO_TYPE: Record<string, PieceType> = {
  k: PIECE_KING,
  q: PIECE_QUEEN,
  r: PIECE_ROOK,
  b: PIECE_BISHOP,
  n: PIECE_KNIGHT,
  p: PIECE_PAWN,
};

function squareName(col: number, row: number): string {
  return `${FILES[col]}${8 - row}`;
}

export function toFen(pos: FenState): string {
  const ranks: string[] = [];

  for (let row = 0; row < ROWS; row++) {
    let rank = "";
    let empty = 0;
    for (let col = 0; col < COLS; col++) {
      const piece = pos.grid[row][col];
      if (!piece) {
        empty += 1;
        continue;
      }
      if (empty > 0) {
        rank += String(empty);
        empty = 0;
      }
      const letter = TYPE_TO_LETTER[piece.type];
      rank += piece.side === SIDE_WHITE ? letter.toUpperCase() : letter;
    }
    if (empty > 0) rank += String(empty);
    ranks.push(rank);
  }

  const ep = pos.enPassant
    ? squareName(pos.enPassant.col, pos.enPassant.row)
    : "-";

  return [
    ranks.join("/"),
    pos.turn === SIDE_WHITE ? "w" : "b",
    castlingToString(pos.castling),
    ep,
    String(pos.halfmoveClock),
    String(pos.fullmoveNumber),
  ].join(" ");
}

// 校验并解析 FEN：棋盘、走子方、易位权利、过路兵目标格与计步。
export function parseFen(input: string): ParseFenResult {
  const trimmed = input.trim();
  if (!trimmed) return { ok: false, error: "FEN 为空" };
  const fields = trimmed.split(/\s+/);
  const boardField = fields[0];

  const rows = boardField.split("/");
  if (rows.length !== ROWS) {
    return { ok: false, error: `棋盘应有 ${ROWS} 行，实际 ${rows.length} 行` };
  }

  const grid: Grid = Array.from({ length: ROWS }, () =>
    Array.from({ length: COLS }, () => null as Piece | null),
  );
  let seq = 0;

  for (let row = 0; row < ROWS; row++) {
    let col = 0;
    for (const ch of rows[row]) {
      if (ch >= "1" && ch <= "8") {
        col += Number(ch);
        continue;
      }
      const type = LETTER_TO_TYPE[ch.toLowerCase()];
      if (!type) {
        return { ok: false, error: `第 ${row + 1} 行含非法字符「${ch}」` };
      }
      if (col >= COLS) {
        return { ok: false, error: `第 ${row + 1} 行超过 ${COLS} 列` };
      }
      const side: Side = ch === ch.toUpperCase() ? SIDE_WHITE : SIDE_BLACK;
      grid[row][col] = createPiece(side, type, col, row, `fen-${seq++}`);
      col += 1;
    }
    if (col !== COLS) {
      return { ok: false, error: `第 ${row + 1} 行应为 ${COLS} 列，实际 ${col} 列` };
    }
  }

  const sideField = (fields[1] ?? "w").toLowerCase();
  if (sideField !== "w" && sideField !== "b") {
    return { ok: false, error: "走子方应为 w 或 b" };
  }
  const turn: Side = sideField === "b" ? SIDE_BLACK : SIDE_WHITE;

  let castling: CastlingRights;
  if (fields[2] === undefined) {
    castling = deriveCastlingRights(grid);
  } else if (fields[2] === "-") {
    castling = noCastling();
  } else {
    castling = noCastling();
    for (const ch of fields[2]) {
      if (ch === "K") castling.whiteKing = true;
      else if (ch === "Q") castling.whiteQueen = true;
      else if (ch === "k") castling.blackKing = true;
      else if (ch === "q") castling.blackQueen = true;
      else {
        return { ok: false, error: `易位权利含非法字符「${ch}」` };
      }
    }
  }

  let enPassant: Cell | null = null;
  const epField = fields[3];
  if (epField && epField !== "-") {
    const match = /^([a-hA-H])([1-8])$/.exec(epField);
    if (!match) {
      return { ok: false, error: `过路兵目标格无效：「${epField}」` };
    }
    const rank = Number(match[2]);
    if (rank !== 3 && rank !== 6) {
      return { ok: false, error: "过路兵目标格应在第 3 或第 6 横排" };
    }
    enPassant = {
      col: FILES.indexOf(match[1].toLowerCase()),
      row: 8 - rank,
    };
  }

  const halfmoveText = fields[4] ?? "0";
  const halfmoveClock = Number(halfmoveText);
  if (
    !Number.isInteger(halfmoveClock) ||
    halfmoveClock < 0 ||
    !/^\d+$/.test(halfmoveText)
  ) {
    return { ok: false, error: "半回合计数应为非负整数" };
  }

  const fullmoveText = fields[5] ?? "1";
  const fullmoveNumber = Number(fullmoveText);
  if (
    !Number.isInteger(fullmoveNumber) ||
    fullmoveNumber < 1 ||
    !/^\d+$/.test(fullmoveText)
  ) {
    return { ok: false, error: "回合数应为正整数" };
  }

  return {
    ok: true,
    grid,
    turn,
    castling,
    enPassant,
    halfmoveClock,
    fullmoveNumber,
  };
}
