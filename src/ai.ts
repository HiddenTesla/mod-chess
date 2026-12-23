// 国际象棋 AI：紧凑棋盘表示 + Alpha-Beta 搜索 + 静态搜索。
// 纯本地计算、不联网，由 src/ai-worker.ts 在 Web Worker 中调用，
// 也可在主线程同步调用（Worker 不可用时兜底）。
import {
  PIECE_BISHOP,
  PIECE_KING,
  PIECE_KNIGHT,
  PIECE_PAWN,
  PIECE_QUEEN,
  PIECE_ROOK,
  SIDE_WHITE,
} from "./types";
import type {
  CastlingRights,
  Cell,
  Grid,
  PieceType,
  Side,
} from "./types";

const SIZE = 64;
const MAX_PLY = 64;
// 将杀分值；加减层数用于区分杀棋远近（越快将杀越好）
const MATE = 100000;
const INF = 1_000_000;

// ---------- 棋子编码 ----------

const PAWN = 1;
const KNIGHT = 2;
const BISHOP = 3;
const ROOK = 4;
const QUEEN = 5;
const KING = 6;

const CODE_BY_TYPE: Record<PieceType, number> = {
  pawn: PAWN,
  knight: KNIGHT,
  bishop: BISHOP,
  rook: ROOK,
  queen: QUEEN,
  king: KING,
};

const TYPE_BY_CODE: Record<number, PieceType> = {
  [PAWN]: PIECE_PAWN,
  [KNIGHT]: PIECE_KNIGHT,
  [BISHOP]: PIECE_BISHOP,
  [ROOK]: PIECE_ROOK,
  [QUEEN]: PIECE_QUEEN,
  [KING]: PIECE_KING,
};

// 子力价值，下标即棋子编码（王不参与子力比较）
const VALUES = [0, 100, 320, 330, 500, 900, 0];

const ROOK_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

const BISHOP_DIRS = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

const ALL_DIRS = [...ROOK_DIRS, ...BISHOP_DIRS] as const;

const KNIGHT_STEPS = [
  [1, 2],
  [2, 1],
  [-1, 2],
  [-2, 1],
  [1, -2],
  [2, -1],
  [-1, -2],
  [-2, -1],
] as const;

const KING_STEPS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const;

// ---------- 难度 ----------

export interface Difficulty {
  level: number;
  name: string;
  note: string;
  maxDepth: number;
  timeMs: number;
  // 随机走子的概率：低难度偶尔（或多数时候）随意走
  randomRate: number;
  // 多样度：在「最佳着法分数 - variety」之内的着法里按权重随机选，0 = 只走最佳
  variety: number;
}

export const DIFFICULTIES: readonly Difficulty[] = [
  {
    level: 0,
    name: "猴子",
    note: "完全不看棋理，随便挑一步",
    maxDepth: 0,
    timeMs: 0,
    randomRate: 1,
    variety: 0,
  },
  {
    level: 1,
    name: "入门",
    note: "多半随机走子",
    maxDepth: 1,
    timeMs: 80,
    randomRate: 0.9,
    variety: 70,
  },
  {
    level: 2,
    name: "新手",
    note: "只看一步，常走漏着",
    maxDepth: 1,
    timeMs: 120,
    randomRate: 0.55,
    variety: 50,
  },
  {
    level: 3,
    name: "初级",
    note: "看两步",
    maxDepth: 2,
    timeMs: 200,
    randomRate: 0.3,
    variety: 40,
  },
  {
    level: 4,
    name: "业余",
    note: "看两步，偶尔随意",
    maxDepth: 2,
    timeMs: 300,
    randomRate: 0.15,
    variety: 30,
  },
  {
    level: 5,
    name: "中级",
    note: "看三步",
    maxDepth: 3,
    timeMs: 420,
    randomRate: 0.08,
    variety: 24,
  },
  {
    level: 6,
    name: "熟练",
    note: "看四步",
    maxDepth: 4,
    timeMs: 600,
    randomRate: 0.03,
    variety: 18,
  },
  {
    level: 7,
    name: "高手",
    note: "看四步，更少失误",
    maxDepth: 4,
    timeMs: 850,
    randomRate: 0.01,
    variety: 12,
  },
  {
    level: 8,
    name: "大师",
    note: "看五步",
    maxDepth: 5,
    timeMs: 1200,
    randomRate: 0,
    variety: 8,
  },
  {
    level: 9,
    name: "宗师",
    note: "限时深度搜索",
    maxDepth: 7,
    timeMs: 1800,
    randomRate: 0,
    variety: 6,
  },
  {
    level: 10,
    name: "无敌",
    note: "长时间思考",
    maxDepth: 10,
    timeMs: 2800,
    randomRate: 0,
    variety: 3,
  },
];

export const MIN_LEVEL = 0;
export const MAX_LEVEL = DIFFICULTIES.length - 1;

export function getDifficulty(level: number): Difficulty {
  const clamped = Math.min(
    MAX_LEVEL,
    Math.max(MIN_LEVEL, Math.round(level)),
  );
  return DIFFICULTIES[clamped - MIN_LEVEL];
}

// ---------- 位置分（白方视角，index 0 = a8） ----------

const PAWN_PST: readonly number[] = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5, 5, 10, 25, 25, 10, 5, 5,
  0, 0, 0, 20, 20, 0, 0, 0,
  5, -5, -10, 0, 0, -10, -5, 5,
  5, 10, 10, -20, -20, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const KNIGHT_PST: readonly number[] = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 10, 15, 15, 10, 0, -30,
  -30, 5, 15, 20, 20, 15, 5, -30,
  -30, 0, 15, 20, 20, 15, 0, -30,
  -30, 5, 10, 15, 15, 10, 5, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];

const BISHOP_PST: readonly number[] = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 10, 10, 5, 0, -10,
  -10, 5, 5, 10, 10, 5, 5, -10,
  -10, 0, 10, 10, 10, 10, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 5, 0, 0, 0, 0, 5, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];

const ROOK_PST: readonly number[] = [
  0, 0, 0, 0, 0, 0, 0, 0,
  5, 10, 10, 10, 10, 10, 10, 5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  0, 0, 0, 5, 5, 0, 0, 0,
];

const QUEEN_PST: readonly number[] = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 5, 5, 5, 0, -10,
  -5, 0, 5, 5, 5, 5, 0, -5,
  0, 0, 5, 5, 5, 5, 0, -5,
  -10, 5, 5, 5, 5, 5, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];

const KING_MID_PST: readonly number[] = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
];

const KING_END_PST: readonly number[] = [
  -50, -40, -30, -20, -20, -30, -40, -50,
  -30, -20, -10, 0, 0, -10, -20, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30,
  -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -30, 0, 0, 0, 0, -30, -30,
  -50, -30, -30, -30, -30, -30, -30, -50,
];

const PST: readonly (readonly number[])[] = [
  [],
  PAWN_PST,
  KNIGHT_PST,
  BISHOP_PST,
  ROOK_PST,
  QUEEN_PST,
];

// ---------- 着法编码 ----------

const FLAG_NORMAL = 0;
const FLAG_DOUBLE = 1;
const FLAG_EP = 2;
const FLAG_CASTLE = 3;

function encodeMove(
  from: number,
  to: number,
  promo: number,
  flag: number,
): number {
  return from | (to << 6) | (promo << 12) | (flag << 15);
}

function moveFrom(move: number): number {
  return move & 63;
}

function moveTo(move: number): number {
  return (move >> 6) & 63;
}

function movePromo(move: number): number {
  return (move >> 12) & 7;
}

function moveFlag(move: number): number {
  return (move >> 15) & 3;
}

// ---------- 易位权位掩码 ----------

const CASTLE_WK = 1;
const CASTLE_WQ = 2;
const CASTLE_BK = 4;
const CASTLE_BQ = 8;

const CORNER_MASK = new Int8Array(SIZE);
CORNER_MASK[63] = CASTLE_WK; // h1
CORNER_MASK[56] = CASTLE_WQ; // a1
CORNER_MASK[7] = CASTLE_BK; // h8
CORNER_MASK[0] = CASTLE_BQ; // a8

function castlingMask(rights: CastlingRights): number {
  let mask = 0;
  if (rights.whiteKing) mask |= CASTLE_WK;
  if (rights.whiteQueen) mask |= CASTLE_WQ;
  if (rights.blackKing) mask |= CASTLE_BK;
  if (rights.blackQueen) mask |= CASTLE_BQ;
  return mask;
}

interface UndoEntry {
  captured: number;
  capturedSq: number;
  castling: number;
  ep: number;
}

// ---------- 搜索 ----------

class Search {
  private pos = new Int8Array(SIZE);
  private turn: 1 | -1;
  private castling: number;
  private ep: number;
  // [白方王格, 黑方王格]
  private kingSq: [number, number] = [0, 0];
  private undo: (UndoEntry | undefined)[] = [];
  private nodes = 0;
  private deadline: number;
  private stopped = false;

  constructor(
    grid: Grid,
    side: Side,
    castling: CastlingRights,
    enPassant: Cell | null,
    timeMs: number,
  ) {
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const piece = grid[row][col];
        if (!piece) continue;
        const code = CODE_BY_TYPE[piece.type];
        const sq = row * 8 + col;
        this.pos[sq] = piece.side === SIDE_WHITE ? code : -code;
        if (piece.type === PIECE_KING) {
          this.kingSq[piece.side === SIDE_WHITE ? 0 : 1] = sq;
        }
      }
    }
    this.turn = side === SIDE_WHITE ? 1 : -1;
    this.castling = castlingMask(castling);
    this.ep = enPassant ? enPassant.row * 8 + enPassant.col : -1;
    this.deadline = Date.now() + timeMs;
  }

  private kingIndex(side: number): number {
    return side === 1 ? 0 : 1;
  }

  private isAttacked(sq: number, by: number): boolean {
    const row = sq >> 3;
    const col = sq & 7;

    // 兵
    const pawnRow = by === 1 ? row + 1 : row - 1;
    if (pawnRow >= 0 && pawnRow < 8) {
      const want = by * PAWN;
      if (col > 0 && this.pos[pawnRow * 8 + col - 1] === want) return true;
      if (col < 7 && this.pos[pawnRow * 8 + col + 1] === want) return true;
    }

    // 马
    const wantKnight = by * KNIGHT;
    for (const [dc, dr] of KNIGHT_STEPS) {
      const c = col + dc;
      const r = row + dr;
      if (c < 0 || c >= 8 || r < 0 || r >= 8) continue;
      if (this.pos[r * 8 + c] === wantKnight) return true;
    }

    // 王
    const wantKing = by * KING;
    for (const [dc, dr] of KING_STEPS) {
      const c = col + dc;
      const r = row + dr;
      if (c < 0 || c >= 8 || r < 0 || r >= 8) continue;
      if (this.pos[r * 8 + c] === wantKing) return true;
    }

    // 车 / 后
    const wantRook = by * ROOK;
    const wantQueen = by * QUEEN;
    for (const [dc, dr] of ROOK_DIRS) {
      let c = col + dc;
      let r = row + dr;
      while (c >= 0 && c < 8 && r >= 0 && r < 8) {
        const piece = this.pos[r * 8 + c];
        if (piece !== 0) {
          if (piece === wantRook || piece === wantQueen) return true;
          break;
        }
        c += dc;
        r += dr;
      }
    }

    // 象 / 后
    const wantBishop = by * BISHOP;
    for (const [dc, dr] of BISHOP_DIRS) {
      let c = col + dc;
      let r = row + dr;
      while (c >= 0 && c < 8 && r >= 0 && r < 8) {
        const piece = this.pos[r * 8 + c];
        if (piece !== 0) {
          if (piece === wantBishop || piece === wantQueen) return true;
          break;
        }
        c += dc;
        r += dr;
      }
    }

    return false;
  }

  private isInCheckSide(side: number): boolean {
    return this.isAttacked(this.kingSq[this.kingIndex(side)], -side);
  }

  private generateMoves(capturesOnly: boolean): number[] {
    const moves: number[] = [];
    const side = this.turn;

    for (let sq = 0; sq < SIZE; sq++) {
      const piece = this.pos[sq];
      if (piece === 0) continue;
      if ((piece > 0 ? 1 : -1) !== side) continue;
      const abs = Math.abs(piece);
      const row = sq >> 3;
      const col = sq & 7;

      if (abs === PAWN) {
        const dir = side === 1 ? -1 : 1;
        const startRow = side === 1 ? 6 : 1;
        const promoRow = side === 1 ? 0 : 7;
        const oneRow = row + dir;
        if (oneRow >= 0 && oneRow < 8) {
          const one = oneRow * 8 + col;
          if (this.pos[one] === 0) {
            if (oneRow === promoRow) {
              for (const promo of [QUEEN, ROOK, BISHOP, KNIGHT]) {
                moves.push(encodeMove(sq, one, promo, FLAG_NORMAL));
              }
            } else if (!capturesOnly) {
              moves.push(encodeMove(sq, one, 0, FLAG_NORMAL));
              if (row === startRow) {
                const two = (row + dir * 2) * 8 + col;
                if (this.pos[two] === 0) {
                  moves.push(encodeMove(sq, two, 0, FLAG_DOUBLE));
                }
              }
            }
          }
          for (const dc of [-1, 1]) {
            const c = col + dc;
            if (c < 0 || c >= 8) continue;
            const to = oneRow * 8 + c;
            const target = this.pos[to];
            if (target !== 0 && (target > 0 ? 1 : -1) !== side) {
              if (oneRow === promoRow) {
                for (const promo of [QUEEN, ROOK, BISHOP, KNIGHT]) {
                  moves.push(encodeMove(sq, to, promo, FLAG_NORMAL));
                }
              } else {
                moves.push(encodeMove(sq, to, 0, FLAG_NORMAL));
              }
            } else if (target === 0 && to === this.ep) {
              moves.push(encodeMove(sq, to, 0, FLAG_EP));
            }
          }
        }
        continue;
      }

      if (abs === KNIGHT) {
        for (const [dc, dr] of KNIGHT_STEPS) {
          const c = col + dc;
          const r = row + dr;
          if (c < 0 || c >= 8 || r < 0 || r >= 8) continue;
          const to = r * 8 + c;
          const target = this.pos[to];
          if (target === 0) {
            if (!capturesOnly) moves.push(encodeMove(sq, to, 0, FLAG_NORMAL));
          } else if ((target > 0 ? 1 : -1) !== side) {
            moves.push(encodeMove(sq, to, 0, FLAG_NORMAL));
          }
        }
        continue;
      }

      if (abs === KING) {
        for (const [dc, dr] of KING_STEPS) {
          const c = col + dc;
          const r = row + dr;
          if (c < 0 || c >= 8 || r < 0 || r >= 8) continue;
          const to = r * 8 + c;
          const target = this.pos[to];
          if (target === 0) {
            if (!capturesOnly) moves.push(encodeMove(sq, to, 0, FLAG_NORMAL));
          } else if ((target > 0 ? 1 : -1) !== side) {
            moves.push(encodeMove(sq, to, 0, FLAG_NORMAL));
          }
        }
        if (!capturesOnly) {
          const enemy = -side;
          if (side === 1 && sq === 60) {
            if (
              (this.castling & CASTLE_WK) !== 0 &&
              this.pos[61] === 0 &&
              this.pos[62] === 0 &&
              this.pos[63] === ROOK &&
              !this.isAttacked(60, enemy) &&
              !this.isAttacked(61, enemy)
            ) {
              moves.push(encodeMove(60, 62, 0, FLAG_CASTLE));
            }
            if (
              (this.castling & CASTLE_WQ) !== 0 &&
              this.pos[59] === 0 &&
              this.pos[58] === 0 &&
              this.pos[57] === 0 &&
              this.pos[56] === ROOK &&
              !this.isAttacked(60, enemy) &&
              !this.isAttacked(59, enemy)
            ) {
              moves.push(encodeMove(60, 58, 0, FLAG_CASTLE));
            }
          } else if (side === -1 && sq === 4) {
            if (
              (this.castling & CASTLE_BK) !== 0 &&
              this.pos[5] === 0 &&
              this.pos[6] === 0 &&
              this.pos[7] === -ROOK &&
              !this.isAttacked(4, enemy) &&
              !this.isAttacked(5, enemy)
            ) {
              moves.push(encodeMove(4, 6, 0, FLAG_CASTLE));
            }
            if (
              (this.castling & CASTLE_BQ) !== 0 &&
              this.pos[3] === 0 &&
              this.pos[2] === 0 &&
              this.pos[1] === 0 &&
              this.pos[0] === -ROOK &&
              !this.isAttacked(4, enemy) &&
              !this.isAttacked(3, enemy)
            ) {
              moves.push(encodeMove(4, 2, 0, FLAG_CASTLE));
            }
          }
        }
        continue;
      }

      const dirs =
        abs === BISHOP ? BISHOP_DIRS : abs === ROOK ? ROOK_DIRS : ALL_DIRS;
      for (const [dc, dr] of dirs) {
        let c = col + dc;
        let r = row + dr;
        while (c >= 0 && c < 8 && r >= 0 && r < 8) {
          const to = r * 8 + c;
          const target = this.pos[to];
          if (target === 0) {
            if (!capturesOnly) moves.push(encodeMove(sq, to, 0, FLAG_NORMAL));
          } else {
            if ((target > 0 ? 1 : -1) !== side) {
              moves.push(encodeMove(sq, to, 0, FLAG_NORMAL));
            }
            break;
          }
          c += dc;
          r += dr;
        }
      }
    }

    return moves;
  }

  private make(move: number, ply: number): void {
    const from = moveFrom(move);
    const to = moveTo(move);
    const promo = movePromo(move);
    const flag = moveFlag(move);
    const piece = this.pos[from];
    const capturedSq =
      flag === FLAG_EP ? to + (piece > 0 ? 8 : -8) : to;
    const captured = this.pos[capturedSq];

    const undo =
      this.undo[ply] ??
      (this.undo[ply] = {
        captured: 0,
        capturedSq: 0,
        castling: 0,
        ep: 0,
      });
    undo.captured = captured;
    undo.capturedSq = capturedSq;
    undo.castling = this.castling;
    undo.ep = this.ep;

    this.pos[capturedSq] = 0;
    this.pos[from] = 0;
    this.pos[to] = promo !== 0 ? (piece > 0 ? promo : -promo) : piece;

    const abs = Math.abs(piece);
    if (abs === KING) {
      this.kingSq[piece > 0 ? 0 : 1] = to;
    }
    if (flag === FLAG_CASTLE) {
      const base = to & 56;
      const kingside = (to & 7) === 6;
      const rookFrom = kingside ? base + 7 : base;
      const rookTo = kingside ? base + 5 : base + 3;
      const rook = this.pos[rookFrom];
      this.pos[rookFrom] = 0;
      this.pos[rookTo] = rook;
    }

    let rights = this.castling;
    if (abs === KING) {
      rights &=
        piece > 0 ? ~(CASTLE_WK | CASTLE_WQ) : ~(CASTLE_BK | CASTLE_BQ);
    }
    rights &= ~CORNER_MASK[from];
    if (captured !== 0) rights &= ~CORNER_MASK[capturedSq];
    this.castling = rights;

    this.ep = flag === FLAG_DOUBLE ? (from + to) >> 1 : -1;
    this.turn = (-this.turn) as 1 | -1;
  }

  private unmake(move: number, ply: number): void {
    const from = moveFrom(move);
    const to = moveTo(move);
    const promo = movePromo(move);
    const flag = moveFlag(move);
    const undo = this.undo[ply];
    this.turn = (-this.turn) as 1 | -1;
    if (!undo) return;
    this.castling = undo.castling;
    this.ep = undo.ep;

    const placed = this.pos[to];
    this.pos[to] = 0;
    if (flag === FLAG_CASTLE) {
      const base = to & 56;
      const kingside = (to & 7) === 6;
      const rookFrom = kingside ? base + 7 : base;
      const rookTo = kingside ? base + 5 : base + 3;
      const rook = this.pos[rookTo];
      this.pos[rookTo] = 0;
      this.pos[rookFrom] = rook;
    }
    const origType = promo !== 0 ? PAWN : Math.abs(placed);
    this.pos[from] = placed > 0 ? origType : -origType;
    if (origType === KING) {
      this.kingSq[placed > 0 ? 0 : 1] = from;
    }
    if (undo.captured !== 0) {
      this.pos[undo.capturedSq] = undo.captured;
    }
  }

  private evaluate(): number {
    let white = 0;
    let phaseMaterial = 0;
    let bishopsW = 0;
    let bishopsB = 0;
    let kingW = -1;
    let kingB = -1;

    for (let sq = 0; sq < SIZE; sq++) {
      const piece = this.pos[sq];
      if (piece === 0) continue;
      const abs = Math.abs(piece);
      if (abs === KING) {
        if (piece > 0) kingW = sq;
        else kingB = sq;
        continue;
      }
      const pst = PST[abs][piece > 0 ? sq : sq ^ 56];
      const value = VALUES[abs] + pst;
      if (piece > 0) white += value;
      else white -= value;
      if (abs === BISHOP) {
        if (piece > 0) bishopsW += 1;
        else bishopsB += 1;
      }
      if (abs !== PAWN) phaseMaterial += VALUES[abs];
    }

    if (bishopsW >= 2) white += 30;
    if (bishopsB >= 2) white -= 30;

    const endgame = phaseMaterial <= 2000;
    if (kingW >= 0) {
      white += endgame ? KING_END_PST[kingW] : KING_MID_PST[kingW];
    }
    if (kingB >= 0) {
      white -= endgame
        ? KING_END_PST[kingB ^ 56]
        : KING_MID_PST[kingB ^ 56];
    }

    return this.turn === 1 ? white : -white;
  }

  private moveScore(move: number): number {
    const from = moveFrom(move);
    const to = moveTo(move);
    const promo = movePromo(move);
    const flag = moveFlag(move);
    let score = 0;

    if (flag === FLAG_EP) {
      score += 100000 + VALUES[PAWN] * 10 - VALUES[PAWN];
    } else {
      const victim = this.pos[to];
      if (victim !== 0) {
        score +=
          100000 +
          VALUES[Math.abs(victim)] * 10 -
          VALUES[Math.abs(this.pos[from])];
      }
    }
    if (promo !== 0) score += VALUES[promo] + 800;
    if (flag === FLAG_CASTLE) score += 60;
    return score;
  }

  private orderMoves(moves: number[]): void {
    const scored = moves.map((move) => ({
      move,
      score: this.moveScore(move),
    }));
    scored.sort((a, b) => b.score - a.score);
    for (let i = 0; i < moves.length; i++) moves[i] = scored[i].move;
  }

  private quiescence(ply: number, alpha: number, beta: number): number {
    if (this.stopped) return 0;
    if ((++this.nodes & 1023) === 0 && Date.now() >= this.deadline) {
      this.stopped = true;
      return 0;
    }
    if (ply >= MAX_PLY - 1) return this.evaluate();

    const mover = this.turn;
    const inCheck = this.isInCheckSide(mover);
    let best = -INF;

    if (!inCheck) {
      const stand = this.evaluate();
      if (stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      best = stand;
    }

    const moves = this.generateMoves(!inCheck);
    this.orderMoves(moves);
    let legalCount = 0;

    for (const move of moves) {
      this.make(move, ply);
      if (this.isAttacked(this.kingSq[this.kingIndex(mover)], this.turn)) {
        this.unmake(move, ply);
        continue;
      }
      legalCount += 1;
      const score = -this.quiescence(ply + 1, -beta, -alpha);
      this.unmake(move, ply);
      if (this.stopped) return 0;
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }

    if (legalCount === 0 && inCheck) return -(MATE - ply);
    return best;
  }

  private negamax(
    depth: number,
    ply: number,
    alpha: number,
    beta: number,
  ): number {
    if (this.stopped) return 0;
    if ((++this.nodes & 1023) === 0 && Date.now() >= this.deadline) {
      this.stopped = true;
      return 0;
    }
    if (depth <= 0) return this.quiescence(ply, alpha, beta);
    if (ply >= MAX_PLY - 1) return this.evaluate();

    const mover = this.turn;
    const moves = this.generateMoves(false);
    this.orderMoves(moves);
    let legalCount = 0;

    for (const move of moves) {
      this.make(move, ply);
      if (this.isAttacked(this.kingSq[this.kingIndex(mover)], this.turn)) {
        this.unmake(move, ply);
        continue;
      }
      legalCount += 1;
      const score = -this.negamax(depth - 1, ply + 1, -beta, -alpha);
      this.unmake(move, ply);
      if (this.stopped) return 0;
      if (score >= beta) return score;
      if (score > alpha) alpha = score;
    }

    if (legalCount === 0) {
      return this.isInCheckSide(mover) ? -(MATE - ply) : 0;
    }
    return alpha;
  }

  getLegalRootMoves(): number[] {
    const moves = this.generateMoves(false);
    const legal: number[] = [];
    const mover = this.turn;
    for (const move of moves) {
      this.make(move, 0);
      if (!this.isAttacked(this.kingSq[this.kingIndex(mover)], this.turn)) {
        legal.push(move);
      }
      this.unmake(move, 0);
    }
    return legal;
  }

  iterate(
    maxDepth: number,
    rootMoves: number[],
  ): { best: number; score: number; scored: RootMove[] } {
    let bestMove = rootMoves[0];
    let bestScore = 0;
    let scored: RootMove[] = rootMoves.map((move) => ({ move, score: 0 }));
    let order = rootMoves.slice();

    for (let depth = 1; depth <= maxDepth; depth++) {
      this.stopped = false;
      let alpha = -INF;
      let iterationBest = 0;
      let iterationScore = -INF;
      const iterationScored: RootMove[] = [];

      for (const move of order) {
        this.make(move, 0);
        const score = -this.negamax(depth - 1, 1, -INF, -alpha);
        this.unmake(move, 0);
        if (this.stopped) break;
        iterationScored.push({ move, score });
        if (score > iterationScore) {
          iterationScore = score;
          iterationBest = move;
        }
        if (score > alpha) alpha = score;
      }

      if (iterationBest === 0 || this.stopped) break;
      bestMove = iterationBest;
      bestScore = iterationScore;
      scored = iterationScored;

      const scoreMap = new Map<number, number>();
      for (const item of iterationScored) scoreMap.set(item.move, item.score);
      order = rootMoves
        .slice()
        .sort(
          (a, b) => (scoreMap.get(b) ?? -INF) - (scoreMap.get(a) ?? -INF),
        );

      if (Math.abs(bestScore) > MATE - 100) break;
      if (Date.now() >= this.deadline) break;
    }

    return { best: bestMove, score: bestScore, scored };
  }
}

interface RootMove {
  move: number;
  score: number;
}

// ---------- 对外接口 ----------

export interface AiMove {
  from: { col: number; row: number };
  to: { col: number; row: number };
  promotion: PieceType | null;
}

export interface AiRequest {
  id: number;
  grid: Grid;
  side: Side;
  castling: CastlingRights;
  enPassant: Cell | null;
  level: number;
}

export interface AiResponse {
  id: number;
  move: AiMove | null;
}

function decodeMove(move: number): AiMove {
  const from = moveFrom(move);
  const to = moveTo(move);
  const promo = movePromo(move);
  return {
    from: { col: from & 7, row: from >> 3 },
    to: { col: to & 7, row: to >> 3 },
    promotion: promo === 0 ? null : TYPE_BY_CODE[promo],
  };
}

// 在评分接近的着法里按权重随机挑一个
function pickVariedMove(
  scored: RootMove[],
  variety: number,
  bestMove: number,
): number | null {
  if (variety <= 0 || scored.length <= 1) return null;
  const bestEntry = scored.find((item) => item.move === bestMove);
  const bestScore = bestEntry ? bestEntry.score : scored[0].score;
  const candidates = scored.filter(
    (item) => bestScore - item.score <= variety,
  );
  if (candidates.length <= 1) return null;

  const weights = candidates.map(
    (item) => variety - (bestScore - item.score) + 1,
  );
  let total = 0;
  for (const weight of weights) total += weight;

  let roll = Math.random() * total;
  for (let i = 0; i < candidates.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return candidates[i].move;
  }
  return candidates[candidates.length - 1].move;
}

// 为某一方搜索最佳着法；无合法着法时返回 null
export function findBestMove(
  grid: Grid,
  side: Side,
  castling: CastlingRights,
  enPassant: Cell | null,
  level: number,
): AiMove | null {
  const difficulty = getDifficulty(level);
  const search = new Search(
    grid,
    side,
    castling,
    enPassant,
    difficulty.timeMs,
  );
  const rootMoves = search.getLegalRootMoves();
  if (rootMoves.length === 0) return null;

  // 「猴子」：不搜索，只在全部合法着法里随便挑一步
  if (difficulty.level === MIN_LEVEL) {
    return decodeMove(
      rootMoves[Math.floor(Math.random() * rootMoves.length)],
    );
  }

  if (difficulty.randomRate > 0 && Math.random() < difficulty.randomRate) {
    return decodeMove(
      rootMoves[Math.floor(Math.random() * rootMoves.length)],
    );
  }

  const result = search.iterate(difficulty.maxDepth, rootMoves);
  let chosen = result.best;
  const varied = pickVariedMove(
    result.scored,
    difficulty.variety,
    result.best,
  );
  if (varied !== null) chosen = varied;

  return decodeMove(chosen);
}
