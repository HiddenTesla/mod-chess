// 记谱底层：SAN 标准代数记谱、UCI 坐标与中文描述，按需渲染。
import {
  applyMove,
  cloneGrid,
  getLegalMoves,
  hasAnyLegalMove,
  isInCheck,
  undoRecordOnBoard,
} from "./rules";
import type { GameContext } from "./rules";
import { PIECE_BISHOP, PIECE_KING, PIECE_KNIGHT, PIECE_PAWN, PIECE_QUEEN, PIECE_ROOK } from "./types";
import type {
  Cell,
  Grid,
  Move,
  MoveRecord,
  Piece,
  PieceType,
} from "./types";

const FILES = "abcdefgh";

export const PIECE_LETTERS: Record<PieceType, string> = {
  king: "K",
  queen: "Q",
  rook: "R",
  bishop: "B",
  knight: "N",
  pawn: "P",
};

const CN_NAMES: Record<PieceType, string> = {
  king: "王",
  queen: "后",
  rook: "车",
  bishop: "象",
  knight: "马",
  pawn: "兵",
};

// 棋谱可选的渲染方式
export type NotationStyle = "san" | "uci" | "chinese";

export const NOTATION_STYLE_NAMES: Record<NotationStyle, string> = {
  san: "SAN",
  uci: "UCI",
  chinese: "中文",
};

// 按钮显示顺序
export const NOTATION_STYLES: readonly NotationStyle[] = [
  "san",
  "uci",
  "chinese",
];

export function cellToSquare(cell: Cell): string {
  return `${FILES[cell.col]}${8 - cell.row}`;
}

export function squareToCell(square: string): Cell | null {
  if (!/^[a-hA-H][1-8]$/.test(square)) return null;
  return {
    col: FILES.indexOf(square[0].toLowerCase()),
    row: 8 - Number(square[1]),
  };
}

export interface FormattedMove {
  // 标准代数记谱，如 "Nf3"、"exd5"、"O-O"、"e8=Q+"
  san: string;
  // UCI 坐标，如 "g1f3"、"e7e8q"
  uci: string;
  // 中文描述，如 "马g1-f3"、"兵e5xd6"
  chinese: string;
}

function disambiguation(
  grid: Grid,
  ctx: GameContext,
  piece: Piece,
  from: Cell,
  to: Cell,
): string {
  const others: Cell[] = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const other = grid[row][col];
      if (!other) continue;
      if (other.side !== piece.side || other.type !== piece.type) continue;
      if (other.id === piece.id) continue;
      const moves = getLegalMoves(grid, other, ctx);
      if (moves.some((move) => move.col === to.col && move.row === to.row)) {
        others.push({ col: other.col, row: other.row });
      }
    }
  }
  if (others.length === 0) return "";
  const sameFile = others.some((cell) => cell.col === from.col);
  const sameRank = others.some((cell) => cell.row === from.row);
  if (!sameFile) return FILES[from.col];
  if (!sameRank) return String(8 - from.row);
  return `${FILES[from.col]}${8 - from.row}`;
}

export function formatMove(
  grid: Grid,
  ctx: GameContext,
  from: Cell,
  move: Move,
): FormattedMove {
  const piece = grid[from.row][from.col];
  const to: Cell = { col: move.col, row: move.row };
  const fromSq = cellToSquare(from);
  const toSq = cellToSquare(to);
  const promoLower = move.promotion
    ? PIECE_LETTERS[move.promotion].toLowerCase()
    : "";
  const uci = `${fromSq}${toSq}${promoLower}`;

  if (!piece) return { san: "", uci, chinese: "" };

  // 走完后的局面：用于 + / # 后缀
  const after = applyMove(grid, ctx, from, to, move);
  const opponent = after.next.turn;
  let suffix = "";
  if (isInCheck(after.grid, opponent)) {
    suffix = hasAnyLegalMove(after.grid, opponent, after.next) ? "+" : "#";
  }

  let san: string;
  if (move.castle === "kingside") {
    san = "O-O";
  } else if (move.castle === "queenside") {
    san = "O-O-O";
  } else if (piece.type === PIECE_PAWN) {
    san = move.capture ? `${FILES[from.col]}x${toSq}` : toSq;
    if (move.promotion) san += `=${PIECE_LETTERS[move.promotion]}`;
  } else {
    san = PIECE_LETTERS[piece.type];
    san += disambiguation(grid, ctx, piece, from, to);
    if (move.capture) san += "x";
    san += toSq;
  }
  san += suffix;

  let chinese: string;
  if (move.castle === "kingside") {
    chinese = "王翼易位";
  } else if (move.castle === "queenside") {
    chinese = "后翼易位";
  } else {
    chinese = `${CN_NAMES[piece.type]}${fromSq}${move.capture ? "x" : "-"}${toSq}`;
    if (move.promotion) chinese += `=${CN_NAMES[move.promotion]}`;
  }
  chinese += suffix;

  return { san, uci, chinese };
}

// 从当前局面倒推每一步走子前的局面，再渲染整份棋谱。
export function formatHistory(
  history: MoveRecord[],
  grid: Grid,
): FormattedMove[] {
  const moves = new Array<FormattedMove>(history.length);
  const board = cloneGrid(grid);
  const beforeGrids: Grid[] = new Array<Grid>(history.length);

  for (let i = history.length - 1; i >= 0; i--) {
    undoRecordOnBoard(board, history[i]);
    beforeGrids[i] = cloneGrid(board);
  }

  for (let i = 0; i < history.length; i++) {
    const record = history[i];
    const ctx: GameContext = {
      turn: record.side,
      castling: { ...record.castlingBefore },
      enPassant: record.enPassantBefore
        ? { ...record.enPassantBefore }
        : null,
      halfmoveClock: record.halfmoveClockBefore,
      fullmoveNumber: record.fullmoveBefore,
    };
    const move: Move = {
      col: record.to.col,
      row: record.to.row,
      capture: record.captured !== null,
      promotion: record.promotion,
      castle: record.castle,
      enPassant: record.enPassant,
    };
    const piece = beforeGrids[i][record.from.row][record.from.col];
    moves[i] = piece
      ? formatMove(beforeGrids[i], ctx, record.from, move)
      : { san: "", uci: "", chinese: "" };
  }

  return moves;
}

// 供导入与调试使用：常见棋子字母到兵种（用于解析 SAN）
export const SAN_PIECE_TYPES: Record<string, PieceType> = {
  K: PIECE_KING,
  Q: PIECE_QUEEN,
  R: PIECE_ROOK,
  B: PIECE_BISHOP,
  N: PIECE_KNIGHT,
  P: PIECE_PAWN,
};
