// 走法生成与局面判定（国际象棋标准规则）。
import { COLS, ROWS } from "./board";
import { getPieceLabel } from "./glyphs";
import {
  END_INSUFFICIENT,
  END_STALEMATE,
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
  Attacker,
  CastleSide,
  CastlingRights,
  Cell,
  GameStatus,
  Grid,
  Move,
  MoveHint,
  MoveRecord,
  Piece,
  PieceType,
  Side,
} from "./types";

// 走法生成与合法性判定所需的最小局面上下文
export interface RuleContext {
  castling: CastlingRights;
  enPassant: Cell | null;
}

// 完整局面上下文（含行棋方与计步）
export interface GameContext extends RuleContext {
  turn: Side;
  halfmoveClock: number;
  fullmoveNumber: number;
}

export interface ApplyResult {
  grid: Grid;
  captured: Piece | null;
  record: MoveRecord;
  next: GameContext;
}

const ROOK_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const BISHOP_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const KNIGHT_STEPS: ReadonlyArray<readonly [number, number]> = [
  [1, 2],
  [2, 1],
  [-1, 2],
  [-2, 1],
  [1, -2],
  [2, -1],
  [-1, -2],
  [-2, -1],
];

const KING_STEPS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

const PROMOTION_CHOICES: readonly PieceType[] = [
  PIECE_QUEEN,
  PIECE_ROOK,
  PIECE_BISHOP,
  PIECE_KNIGHT,
];

const FILES = "abcdefgh";

export function initialCastling(): CastlingRights {
  return {
    whiteKing: true,
    whiteQueen: true,
    blackKing: true,
    blackQueen: true,
  };
}

export function noCastling(): CastlingRights {
  return {
    whiteKing: false,
    whiteQueen: false,
    blackKing: false,
    blackQueen: false,
  };
}

export function copyCastling(rights: CastlingRights): CastlingRights {
  return {
    whiteKing: rights.whiteKing,
    whiteQueen: rights.whiteQueen,
    blackKing: rights.blackKing,
    blackQueen: rights.blackQueen,
  };
}

// 根据棋盘上王与车的位置推导易位权利（编辑局面保存时使用）
export function deriveCastlingRights(grid: Grid): CastlingRights {
  const rights = noCastling();
  for (const side of [SIDE_WHITE, SIDE_BLACK] as const) {
    const row = side === SIDE_WHITE ? 7 : 0;
    const king = grid[row][4];
    if (!king || king.side !== side || king.type !== PIECE_KING) continue;
    const kingRook = grid[row][7];
    const queenRook = grid[row][0];
    if (kingRook && kingRook.side === side && kingRook.type === PIECE_ROOK) {
      if (side === SIDE_WHITE) rights.whiteKing = true;
      else rights.blackKing = true;
    }
    if (queenRook && queenRook.side === side && queenRook.type === PIECE_ROOK) {
      if (side === SIDE_WHITE) rights.whiteQueen = true;
      else rights.blackQueen = true;
    }
  }
  return rights;
}

// 保留与棋盘上王/车位置一致的那部分易位权（编辑局面保存时使用）
export function sanitizeCastlingRights(
  grid: Grid,
  rights: CastlingRights,
): CastlingRights {
  const next = copyCastling(rights);
  const canCastle = (side: Side, col: number): boolean => {
    const row = side === SIDE_WHITE ? 7 : 0;
    const king = grid[row][4];
    const rook = grid[row][col];
    return (
      king !== null &&
      king.side === side &&
      king.type === PIECE_KING &&
      rook !== null &&
      rook.side === side &&
      rook.type === PIECE_ROOK
    );
  };
  next.whiteKing = next.whiteKing && canCastle(SIDE_WHITE, 7);
  next.whiteQueen = next.whiteQueen && canCastle(SIDE_WHITE, 0);
  next.blackKing = next.blackKing && canCastle(SIDE_BLACK, 7);
  next.blackQueen = next.blackQueen && canCastle(SIDE_BLACK, 0);
  return next;
}

export function castlingToString(rights: CastlingRights): string {
  let text = "";
  if (rights.whiteKing) text += "K";
  if (rights.whiteQueen) text += "Q";
  if (rights.blackKing) text += "k";
  if (rights.blackQueen) text += "q";
  return text || "-";
}

export function createGrid(pieces: Piece[]): Grid {
  const grid: Grid = Array.from({ length: ROWS }, () =>
    Array.from({ length: COLS }, () => null as Piece | null),
  );
  for (const piece of pieces) {
    grid[piece.row][piece.col] = piece;
  }
  return grid;
}

export function cloneGrid(grid: Grid): Grid {
  return grid.map((row) => row.map((piece) => (piece ? { ...piece } : null)));
}

export function isInside(col: number, row: number): boolean {
  return col >= 0 && col < COLS && row >= 0 && row < ROWS;
}

export function otherSide(side: Side): Side {
  return side === SIDE_WHITE ? SIDE_BLACK : SIDE_WHITE;
}

const PIECE_CODES: Record<PieceType, string> = {
  king: "k",
  queen: "q",
  rook: "r",
  bishop: "b",
  knight: "n",
  pawn: "p",
};

// 局面键：行棋方 + 易位权利 + 过路兵目标格 + 每个格子的棋子。
// 同方同兵种在同一位置、权益相同即视为同一局面（三次重复判定用）。
export function getPositionKey(
  grid: Grid,
  turn: Side,
  castling: CastlingRights,
  enPassant: Cell | null,
): string {
  const cells: string[] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const piece = grid[row][col];
      if (!piece) {
        cells.push("-");
        continue;
      }
      const letter = PIECE_CODES[piece.type];
      cells.push(piece.side === SIDE_WHITE ? letter.toUpperCase() : letter);
    }
  }
  const ep = enPassant
    ? `${FILES[enPassant.col]}${8 - enPassant.row}`
    : "-";
  return `${turn}|${castlingToString(castling)}|${ep}|${cells.join("")}`;
}

// ---------- 攻击判定 ----------

export function isAttacked(
  grid: Grid,
  col: number,
  row: number,
  bySide: Side,
): boolean {
  // 兵：白兵向上（row 减小）攻击，所以攻击 (col,row) 的白兵在 row+1；黑兵反之
  const pawnRow = bySide === SIDE_WHITE ? row + 1 : row - 1;
  if (pawnRow >= 0 && pawnRow < ROWS) {
    for (const dc of [-1, 1]) {
      const pc = col + dc;
      if (pc < 0 || pc >= COLS) continue;
      const pawn = grid[pawnRow][pc];
      if (pawn && pawn.side === bySide && pawn.type === PIECE_PAWN) {
        return true;
      }
    }
  }

  // 马
  for (const [dc, dr] of KNIGHT_STEPS) {
    const nc = col + dc;
    const nr = row + dr;
    if (!isInside(nc, nr)) continue;
    const piece = grid[nr][nc];
    if (piece && piece.side === bySide && piece.type === PIECE_KNIGHT) {
      return true;
    }
  }

  // 王
  for (const [dc, dr] of KING_STEPS) {
    const nc = col + dc;
    const nr = row + dr;
    if (!isInside(nc, nr)) continue;
    const piece = grid[nr][nc];
    if (piece && piece.side === bySide && piece.type === PIECE_KING) {
      return true;
    }
  }

  // 车 / 后（直线）
  for (const [dc, dr] of ROOK_DIRS) {
    let c = col + dc;
    let r = row + dr;
    while (isInside(c, r)) {
      const piece = grid[r][c];
      if (piece) {
        if (
          piece.side === bySide &&
          (piece.type === PIECE_ROOK || piece.type === PIECE_QUEEN)
        ) {
          return true;
        }
        break;
      }
      c += dc;
      r += dr;
    }
  }

  // 象 / 后（斜线）
  for (const [dc, dr] of BISHOP_DIRS) {
    let c = col + dc;
    let r = row + dr;
    while (isInside(c, r)) {
      const piece = grid[r][c];
      if (piece) {
        if (
          piece.side === bySide &&
          (piece.type === PIECE_BISHOP || piece.type === PIECE_QUEEN)
        ) {
          return true;
        }
        break;
      }
      c += dc;
      r += dr;
    }
  }

  return false;
}

export function findKing(grid: Grid, side: Side): Piece | null {
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const piece = grid[row][col];
      if (piece && piece.side === side && piece.type === PIECE_KING) {
        return piece;
      }
    }
  }
  return null;
}

export function isInCheck(grid: Grid, side: Side): boolean {
  const king = findKing(grid, side);
  if (!king) return false;
  return isAttacked(grid, king.col, king.row, otherSide(side));
}

// ---------- 走法生成 ----------

interface CastleCells {
  rookFrom: Cell;
  rookTo: Cell;
}

export function castleRookCells(side: Side, castle: CastleSide): CastleCells {
  const row = side === SIDE_WHITE ? 7 : 0;
  if (castle === "kingside") {
    return {
      rookFrom: { col: 7, row },
      rookTo: { col: 5, row },
    };
  }
  return {
    rookFrom: { col: 0, row },
    rookTo: { col: 3, row },
  };
}

function makeMove(
  col: number,
  row: number,
  capture: boolean,
  promotion: PieceType | null = null,
  castle: CastleSide | null = null,
  enPassant = false,
): Move {
  return { col, row, capture, promotion, castle, enPassant };
}

function pawnMoves(
  grid: Grid,
  piece: Piece,
  ctx: RuleContext,
): Move[] {
  const moves: Move[] = [];
  const dir = piece.side === SIDE_WHITE ? -1 : 1;
  const startRow = piece.side === SIDE_WHITE ? 6 : 1;
  const promoRow = piece.side === SIDE_WHITE ? 0 : 7;

  const addPawnMove = (
    col: number,
    row: number,
    capture: boolean,
    enPassant = false,
  ): void => {
    if (row === promoRow) {
      for (const promotion of PROMOTION_CHOICES) {
        moves.push(makeMove(col, row, capture, promotion, null, enPassant));
      }
    } else {
      moves.push(makeMove(col, row, capture, null, null, enPassant));
    }
  };

  const oneRow = piece.row + dir;
  if (isInside(piece.col, oneRow) && !grid[oneRow][piece.col]) {
    addPawnMove(piece.col, oneRow, false);
    const twoRow = piece.row + dir * 2;
    if (
      piece.row === startRow &&
      isInside(piece.col, twoRow) &&
      !grid[twoRow][piece.col]
    ) {
      addPawnMove(piece.col, twoRow, false);
    }
  }

  for (const dc of [-1, 1]) {
    const col = piece.col + dc;
    const row = piece.row + dir;
    if (!isInside(col, row)) continue;
    const target = grid[row][col];
    if (target) {
      if (target.side !== piece.side) addPawnMove(col, row, true);
      continue;
    }
    if (ctx.enPassant && ctx.enPassant.col === col && ctx.enPassant.row === row) {
      // 只有过路兵确实存在时才能吃
      const capRow = row + (piece.side === SIDE_WHITE ? 1 : -1);
      const cap = isInside(col, capRow) ? grid[capRow][col] : null;
      if (
        cap &&
        cap.side !== piece.side &&
        cap.type === PIECE_PAWN
      ) {
        addPawnMove(col, row, true, true);
      }
    }
  }

  return moves;
}

function knightMoves(grid: Grid, piece: Piece): Move[] {
  const moves: Move[] = [];
  for (const [dc, dr] of KNIGHT_STEPS) {
    const col = piece.col + dc;
    const row = piece.row + dr;
    if (!isInside(col, row)) continue;
    const target = grid[row][col];
    if (target && target.side === piece.side) continue;
    moves.push(makeMove(col, row, target !== null));
  }
  return moves;
}

function slideMoves(
  grid: Grid,
  piece: Piece,
  dirs: ReadonlyArray<readonly [number, number]>,
): Move[] {
  const moves: Move[] = [];
  for (const [dc, dr] of dirs) {
    let col = piece.col + dc;
    let row = piece.row + dr;
    while (isInside(col, row)) {
      const target = grid[row][col];
      if (!target) {
        moves.push(makeMove(col, row, false));
      } else {
        if (target.side !== piece.side) {
          moves.push(makeMove(col, row, true));
        }
        break;
      }
      col += dc;
      row += dr;
    }
  }
  return moves;
}

function kingMoves(grid: Grid, piece: Piece, ctx: RuleContext): Move[] {
  const moves: Move[] = [];
  for (const [dc, dr] of KING_STEPS) {
    const col = piece.col + dc;
    const row = piece.row + dr;
    if (!isInside(col, row)) continue;
    const target = grid[row][col];
    if (target && target.side === piece.side) continue;
    moves.push(makeMove(col, row, target !== null));
  }

  // 王车易位：权利仍在、王与车在原位、中间无子、王不在被将军且不经过受攻击格
  const side = piece.side;
  const homeRow = side === SIDE_WHITE ? 7 : 0;
  if (piece.col !== 4 || piece.row !== homeRow) return moves;
  if (isInCheck(grid, side)) return moves;
  const enemy = otherSide(side);

  const kingsideRight =
    side === SIDE_WHITE ? ctx.castling.whiteKing : ctx.castling.blackKing;
  if (kingsideRight) {
    const rook = grid[homeRow][7];
    const empty = !grid[homeRow][5] && !grid[homeRow][6];
    if (
      rook &&
      rook.side === side &&
      rook.type === PIECE_ROOK &&
      empty &&
      !isAttacked(grid, 5, homeRow, enemy)
    ) {
      moves.push(makeMove(6, homeRow, false, null, "kingside"));
    }
  }

  const queensideRight =
    side === SIDE_WHITE ? ctx.castling.whiteQueen : ctx.castling.blackQueen;
  if (queensideRight) {
    const rook = grid[homeRow][0];
    const empty = !grid[homeRow][1] && !grid[homeRow][2] && !grid[homeRow][3];
    if (
      rook &&
      rook.side === side &&
      rook.type === PIECE_ROOK &&
      empty &&
      !isAttacked(grid, 3, homeRow, enemy)
    ) {
      moves.push(makeMove(2, homeRow, false, null, "queenside"));
    }
  }

  return moves;
}

// 返回伪合法走法；合法性（走后自家王不被将军）由 getMoveHints / getLegalMoves 过滤
export function getMoves(
  grid: Grid,
  piece: Piece,
  ctx: RuleContext,
): Move[] {
  switch (piece.type) {
    case PIECE_PAWN:
      return pawnMoves(grid, piece, ctx);
    case PIECE_KNIGHT:
      return knightMoves(grid, piece);
    case PIECE_BISHOP:
      return slideMoves(grid, piece, BISHOP_DIRS);
    case PIECE_ROOK:
      return slideMoves(grid, piece, ROOK_DIRS);
    case PIECE_QUEEN:
      return slideMoves(grid, piece, [...ROOK_DIRS, ...BISHOP_DIRS]);
    case PIECE_KING:
      return kingMoves(grid, piece, ctx);
    default:
      return [];
  }
}

// 在棋盘副本上试走一步（含易位挪车、吃过路兵、升变），供合法性判定与提示使用。
export function simulateMove(
  grid: Grid,
  piece: Piece,
  move: Move,
): Grid {
  const next = grid.map((row) => row.slice());
  const side = piece.side;
  next[piece.row][piece.col] = null;
  if (move.enPassant) {
    const capRow = move.row + (side === SIDE_WHITE ? 1 : -1);
    if (isInside(move.col, capRow)) next[capRow][move.col] = null;
  }
  next[move.row][move.col] = {
    ...piece,
    col: move.col,
    row: move.row,
    type: move.promotion ?? piece.type,
  };
  if (move.castle) {
    const { rookFrom, rookTo } = castleRookCells(side, move.castle);
    const rook = next[rookFrom.row][rookFrom.col];
    if (rook && rook.type === PIECE_ROOK && rook.side === side) {
      next[rookFrom.row][rookFrom.col] = null;
      next[rookTo.row][rookTo.col] = {
        ...rook,
        col: rookTo.col,
        row: rookTo.row,
      };
    }
  }
  return next;
}

// 该步走完后自家是否会被将军（送将 / 被将而不解将）
export function wouldLeaveInCheck(
  grid: Grid,
  piece: Piece,
  move: Move,
): boolean {
  if (move.castle) {
    // 王被将军时不能易位；经过的格子也不能受攻击（王起始格已在生成时检查）
    if (isInCheck(grid, piece.side)) return true;
    const row = piece.side === SIDE_WHITE ? 7 : 0;
    const transitCol = move.castle === "kingside" ? 5 : 3;
    if (isAttacked(grid, transitCol, row, otherSide(piece.side))) return true;
  }
  const next = simulateMove(grid, piece, move);
  return isInCheck(next, piece.side);
}

// 全部伪合法走法，按目标格去重，附带 legal 标记（legal=false 表示走后送将）
export function getMoveHints(
  grid: Grid,
  piece: Piece,
  ctx: RuleContext,
): MoveHint[] {
  const seen = new Map<number, MoveHint>();
  for (const move of getMoves(grid, piece, ctx)) {
    const key = move.row * COLS + move.col;
    if (seen.has(key)) continue;
    const legal = !wouldLeaveInCheck(grid, piece, move);
    seen.set(key, { ...move, legal });
  }
  return [...seen.values()];
}

// 只保留走完后自家不被将军的走法（升变保留各兵种）
export function getLegalMoves(
  grid: Grid,
  piece: Piece,
  ctx: RuleContext,
): Move[] {
  return getMoves(grid, piece, ctx).filter(
    (move) => !wouldLeaveInCheck(grid, piece, move),
  );
}

export function getAllLegalMoves(
  grid: Grid,
  side: Side,
  ctx: RuleContext,
): { piece: Piece; move: Move }[] {
  const result: { piece: Piece; move: Move }[] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const piece = grid[row][col];
      if (!piece || piece.side !== side) continue;
      for (const move of getLegalMoves(grid, piece, ctx)) {
        result.push({ piece, move });
      }
    }
  }
  return result;
}

export function findLegalMove(
  grid: Grid,
  ctx: RuleContext,
  turn: Side,
  from: Cell,
  to: Cell,
  promotion?: PieceType | null,
): Move | null {
  const piece = grid[from.row]?.[from.col];
  if (!piece || piece.side !== turn) return null;
  const matches = getLegalMoves(grid, piece, ctx).filter(
    (move) => move.col === to.col && move.row === to.row,
  );
  if (matches.length === 0) return null;
  if (promotion !== undefined && promotion !== null) {
    return matches.find((move) => move.promotion === promotion) ?? null;
  }
  const nonPromotion = matches.find((move) => move.promotion === null);
  if (nonPromotion) return nonPromotion;
  if (promotion === undefined) {
    return matches.find((move) => move.promotion === PIECE_QUEEN) ?? matches[0];
  }
  // promotion === null 且只有升变走法：默认升后
  return matches.find((move) => move.promotion === PIECE_QUEEN) ?? matches[0];
}

export function hasAnyLegalMove(
  grid: Grid,
  side: Side,
  ctx: RuleContext,
): boolean {
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const piece = grid[row][col];
      if (!piece || piece.side !== side) continue;
      if (getLegalMoves(grid, piece, ctx).length > 0) return true;
    }
  }
  return false;
}

// 某一方被哪些棋子攻击（用于送将点位提示）
export function findAttackers(grid: Grid, side: Side): Attacker[] {
  const king = findKing(grid, side);
  if (!king) return [];
  const attackers: Attacker[] = [];
  const ctx: RuleContext = { castling: noCastling(), enPassant: null };

  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const piece = grid[row][col];
      if (!piece || piece.side === side) continue;
      const attacks = getMoves(grid, piece, ctx);
      const hitsKing = attacks.some(
        (move) =>
          move.capture && move.col === king.col && move.row === king.row,
      );
      if (hitsKing) {
        attackers.push({
          id: piece.id,
          type: piece.type,
          col: piece.col,
          row: piece.row,
        });
      }
    }
  }
  return attackers;
}

// ---------- 走子应用与撤销 ----------

function clearCornerRight(
  rights: CastlingRights,
  col: number,
  row: number,
): void {
  if (row === 7) {
    if (col === 0) rights.whiteQueen = false;
    else if (col === 7) rights.whiteKing = false;
  } else if (row === 0) {
    if (col === 0) rights.blackQueen = false;
    else if (col === 7) rights.blackKing = false;
  }
}

function updateCastlingRights(
  rights: CastlingRights,
  piece: Piece,
  from: Cell,
  captured: Piece | null,
  capturedSq: Cell,
): CastlingRights {
  const next = copyCastling(rights);
  if (piece.type === PIECE_KING) {
    if (piece.side === SIDE_WHITE) {
      next.whiteKing = false;
      next.whiteQueen = false;
    } else {
      next.blackKing = false;
      next.blackQueen = false;
    }
  }
  // 车从角格离开，或角格上的车被吃，都会永久失去该侧易位权
  clearCornerRight(next, from.col, from.row);
  if (captured) clearCornerRight(next, capturedSq.col, capturedSq.row);
  return next;
}

export function applyMove(
  grid: Grid,
  ctx: GameContext,
  from: Cell,
  to: Cell,
  move: Move,
): ApplyResult {
  const piece = grid[from.row]?.[from.col];
  if (!piece) throw new Error("applyMove: 起点没有棋子");

  const side = piece.side;
  const nextGrid = grid.map((row) => row.slice());

  const capturedSq: Cell = move.enPassant
    ? { col: to.col, row: to.row + (side === SIDE_WHITE ? 1 : -1) }
    : { col: to.col, row: to.row };
  const capturedPiece = nextGrid[capturedSq.row][capturedSq.col];
  const captured = capturedPiece ? { ...capturedPiece } : null;
  nextGrid[capturedSq.row][capturedSq.col] = null;

  const movedType = move.promotion ?? piece.type;
  const movedPiece: Piece = {
    ...piece,
    col: to.col,
    row: to.row,
    type: movedType,
    label: getPieceLabel(side, movedType),
  };
  nextGrid[from.row][from.col] = null;
  nextGrid[to.row][to.col] = movedPiece;

  if (move.castle) {
    const { rookFrom, rookTo } = castleRookCells(side, move.castle);
    const rook = nextGrid[rookFrom.row][rookFrom.col];
    if (rook && rook.side === side && rook.type === PIECE_ROOK) {
      nextGrid[rookFrom.row][rookFrom.col] = null;
      nextGrid[rookTo.row][rookTo.col] = {
        ...rook,
        col: rookTo.col,
        row: rookTo.row,
      };
    }
  }

  const castling = updateCastlingRights(ctx.castling, piece, from, captured, capturedSq);

  let enPassant: Cell | null = null;
  if (piece.type === PIECE_PAWN && Math.abs(to.row - from.row) === 2) {
    enPassant = { col: from.col, row: (from.row + to.row) / 2 };
  }

  const halfmoveClock =
    piece.type === PIECE_PAWN || captured !== null
      ? 0
      : ctx.halfmoveClock + 1;
  const fullmoveNumber =
    side === SIDE_BLACK ? ctx.fullmoveNumber + 1 : ctx.fullmoveNumber;

  const record: MoveRecord = {
    side,
    type: piece.type,
    from: { col: from.col, row: from.row },
    to: { col: to.col, row: to.row },
    captured,
    promotion: move.promotion ?? null,
    castle: move.castle ?? null,
    enPassant: move.enPassant === true,
    castlingBefore: copyCastling(ctx.castling),
    enPassantBefore: ctx.enPassant ? { ...ctx.enPassant } : null,
    halfmoveClockBefore: ctx.halfmoveClock,
    fullmoveBefore: ctx.fullmoveNumber,
  };

  return {
    grid: nextGrid,
    captured,
    record,
    next: {
      turn: otherSide(side),
      castling,
      enPassant,
      halfmoveClock,
      fullmoveNumber,
    },
  };
}

// 在棋盘副本上撤销一步（供倒推出历史局面、回放与记谱使用）
export function undoRecordOnBoard(grid: Grid, record: MoveRecord): void {
  const { from, to, side } = record;
  const piece = grid[to.row][to.col];
  grid[to.row][to.col] = null;

  if (record.castle) {
    const { rookFrom, rookTo } = castleRookCells(side, record.castle);
    const rook = grid[rookTo.row][rookTo.col];
    if (rook) {
      grid[rookTo.row][rookTo.col] = null;
      grid[rookFrom.row][rookFrom.col] = {
        ...rook,
        col: rookFrom.col,
        row: rookFrom.row,
      };
    }
  }

  if (piece) {
    const type = record.promotion ? PIECE_PAWN : piece.type;
    grid[from.row][from.col] = {
      ...piece,
      col: from.col,
      row: from.row,
      type,
      label: getPieceLabel(side, type),
    };
  }

  if (record.captured) {
    const captured = record.captured;
    grid[captured.row][captured.col] = { ...captured };
  }
}

// ---------- 终局判定 ----------

// 子力不足：任何合法走法序列都无法将杀（王对王、王象对王、王马对王、
// 以及所有象都在同色格上的残局）时判和。
export function hasInsufficientMaterial(grid: Grid): boolean {
  const nonKings: Piece[] = [];
  for (const row of grid) {
    for (const piece of row) {
      if (piece && piece.type !== PIECE_KING) nonKings.push(piece);
    }
  }

  if (
    nonKings.some(
      (piece) =>
        piece.type === PIECE_PAWN ||
        piece.type === PIECE_ROOK ||
        piece.type === PIECE_QUEEN,
    )
  ) {
    return false;
  }

  if (nonKings.length === 0) return true;
  if (
    nonKings.length === 1 &&
    (nonKings[0].type === PIECE_BISHOP || nonKings[0].type === PIECE_KNIGHT)
  ) {
    return true;
  }

  // 全部是象且都在同一种颜色的格子上
  if (nonKings.every((piece) => piece.type === PIECE_BISHOP)) {
    const colors = new Set(nonKings.map((piece) => (piece.col + piece.row) % 2));
    if (colors.size === 1) return true;
  }

  return false;
}

export function getGameStatus(
  grid: Grid,
  side: Side,
  ctx: RuleContext,
): GameStatus {
  const check = isInCheck(grid, side);

  if (!hasAnyLegalMove(grid, side, ctx)) {
    if (check) {
      return { status: "checkmate", winner: otherSide(side), loser: side };
    }
    return {
      status: "draw",
      winner: null,
      loser: null,
      reason: END_STALEMATE,
    };
  }

  if (hasInsufficientMaterial(grid)) {
    return {
      status: "draw",
      winner: null,
      loser: null,
      reason: END_INSUFFICIENT,
    };
  }

  return { status: check ? "check" : "playing", winner: null, loser: null };
}
