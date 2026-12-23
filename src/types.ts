// 全局共享类型定义。

export const SIDE_WHITE = "white";
export const SIDE_BLACK = "black";
// 行棋方顺序：白先黑后
export const SIDES = [SIDE_WHITE, SIDE_BLACK] as const;

export type Side = (typeof SIDES)[number];

// 兵种
export const PIECE_KING = "king";
export const PIECE_QUEEN = "queen";
export const PIECE_ROOK = "rook";
export const PIECE_BISHOP = "bishop";
export const PIECE_KNIGHT = "knight";
export const PIECE_PAWN = "pawn";

// 兵种顺序：与编辑面板棋盒的排列一致
export const PIECE_TYPES = [
  PIECE_KING,
  PIECE_QUEEN,
  PIECE_ROOK,
  PIECE_BISHOP,
  PIECE_KNIGHT,
  PIECE_PAWN,
] as const;

export type PieceType = (typeof PIECE_TYPES)[number];

export interface Piece {
  id: string;
  side: Side;
  type: PieceType;
  col: number;
  row: number;
  label: string;
  sideName: string;
}

export interface Cell {
  col: number;
  row: number;
}

// 行优先的棋盘：grid[row][col]，row 0 为第 8 横排（黑方底线），row 7 为第 1 横排（白方底线）
export type Grid = (Piece | null)[][];

export type CastleSide = "kingside" | "queenside";

export interface Move {
  col: number;
  row: number;
  capture: boolean;
  // 兵升变的兵种（非升变为 null）
  promotion: PieceType | null;
  // 王车易位（非易位为 null）
  castle: CastleSide | null;
  // 吃过路兵
  enPassant: boolean;
}

// 伪合法走法 + 是否合法（legal=false 表示走后自家王会被将军）
export interface MoveHint extends Move {
  legal: boolean;
}

export interface Attacker {
  id: string;
  type: PieceType;
  col: number;
  row: number;
}

// 王车易位权利
export interface CastlingRights {
  whiteKing: boolean;
  whiteQueen: boolean;
  blackKing: boolean;
  blackQueen: boolean;
}

// 终局原因
export const END_CHECKMATE = "checkmate";
export const END_STALEMATE = "stalemate";
export const END_INSUFFICIENT = "insufficient";
export const END_REPETITION = "repetition";
export const END_FIFTY = "fifty";

export const END_REASON_VALUES = [
  END_CHECKMATE,
  END_STALEMATE,
  END_INSUFFICIENT,
  END_REPETITION,
  END_FIFTY,
] as const;

export type EndReason = (typeof END_REASON_VALUES)[number];

// 和棋原因：逼和 / 双方子力不足
export type DrawReason = typeof END_STALEMATE | typeof END_INSUFFICIENT;

// 前两种表示对局继续，draw 为和棋（reason 说明和棋原因），checkmate 表示一方将杀获胜
export type GameStatus =
  | { status: "playing" | "check"; winner: null; loser: null }
  | { status: "draw"; winner: null; loser: null; reason: DrawReason }
  | { status: "checkmate"; winner: Side; loser: Side };

// 一方的对战方式：人类或电脑
export interface AiSettings {
  enabled: boolean;
  // 难度等级 0-10（0 = 猴子，纯随机），见 src/ai.ts 的 DIFFICULTIES
  level: number;
}

// 白黑双方各自的对战方式
export interface AiConfig {
  white: AiSettings;
  black: AiSettings;
}

// 一步棋的记录，供棋谱显示、悔棋与回放使用。
// 记谱文本不在这里存，由 formatHistory() 回放局面后按所选记谱方式渲染。
export interface MoveRecord {
  side: Side;
  type: PieceType;
  from: Cell;
  to: Cell;
  // 被吃棋子（保留其原始位置，吃过路兵时与被吃格不同）
  captured: Piece | null;
  promotion: PieceType | null;
  castle: CastleSide | null;
  enPassant: boolean;
  // 走这步之前的局面权益，供悔棋、回放与 FEN 使用
  castlingBefore: CastlingRights;
  enPassantBefore: Cell | null;
  halfmoveClockBefore: number;
  fullmoveBefore: number;
}
