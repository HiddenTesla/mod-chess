// 对局状态、界面标志与共享常量：所有模块共用同一份 state。
import { createInitialPosition } from "./board";
import type { NotationStyle } from "./notation";
import { createGrid, getPositionKey, initialCastling } from "./rules";
import { PIECE_PAWN, SIDE_WHITE } from "./types";
import type {
  AiConfig,
  Attacker,
  Cell,
  CastlingRights,
  EndReason,
  Grid,
  MoveHint,
  MoveRecord,
  PieceType,
  Side,
} from "./types";

export { cloneGrid } from "./rules";

export interface HintState {
  move: Cell;
  attackers: Attacker[];
  pinned: boolean;
}

// 「提示」推荐的走法：只高亮、不落子
export interface Suggestion {
  from: Cell;
  to: Cell;
  promotion: PieceType | null;
}

// 回放状态：当前显示的是棋谱中第 ply 步之后的局面
export interface ReplayView {
  ply: number;
  // 棋谱总步数
  total: number;
}

export interface GameState {
  grid: Grid;
  turn: Side;
  selected: Cell | null;
  moves: MoveHint[];
  lastMove: { from: Cell; to: Cell } | null;
  check: boolean;
  winner: Side | null;
  endReason: EndReason | null;
  hint: HintState | null;
  history: MoveRecord[];
  // 棋谱渲染方式：SAN / UCI / 中文
  notationStyle: NotationStyle;
  // 白黑双方各自是人类还是电脑
  ai: AiConfig;
  // 正在思考的一方（null 表示没有 AI 在思考）
  thinking: Side | null;
  // 「提示」功能使用的难度等级（与双方 AI 无关）
  hintLevel: number;
  // AI 推荐的走法（高亮显示，不自动执行）
  suggestion: Suggestion | null;
  // 回放/回看状态（null 表示正在实时对局）
  replay: ReplayView | null;
  // 每手之后的局面键：positionKeys[i] = 第 i 手走完时的局面（[0] = 开局前），
  // 与 history 等长 + 1，用于重复局面（三次）判定
  positionKeys: string[];
  // 易位权利、过路兵目标格与计步
  castling: CastlingRights;
  enPassant: Cell | null;
  halfmoveClock: number;
  fullmoveNumber: number;
  // 行棋动画等级：0 = 无动画，1（最慢）～5（最快）
  animationLevel: number;
  // 音效开关（默认开启）
  soundEnabled: boolean;
}

// 编辑局面时使用的画笔：放置指定棋子，或橡皮擦
export type EditBrush =
  | { kind: "piece"; side: Side; type: PieceType }
  | { kind: "erase" };

// 进入编辑前的局面快照，用于「取消」恢复
export interface EditSnapshot {
  grid: Grid;
  turn: Side;
  history: MoveRecord[];
  lastMove: { from: Cell; to: Cell } | null;
  check: boolean;
  winner: Side | null;
  endReason: EndReason | null;
  positionKeys: string[];
  castling: CastlingRights;
  enPassant: Cell | null;
  halfmoveClock: number;
  fullmoveNumber: number;
}

export interface EditState {
  active: boolean;
  brush: EditBrush;
  snapshot: EditSnapshot | null;
}

export const SIDE_NAMES: Record<Side, string> = {
  white: "白方",
  black: "黑方",
};

export const END_REASONS: Record<EndReason, string> = {
  checkmate: "将杀",
  stalemate: "逼和",
  insufficient: "子力不足",
  repetition: "三次重复",
  fifty: "五十回合",
};

// 行棋动画等级：0 = 无动画，1（最慢）～5（最快）的耗时（ms）。
export const MOVE_ANIMATION_DURATIONS = [0, 700, 520, 380, 270, 180] as const;
export const MAX_MOVE_ANIMATION_LEVEL = MOVE_ANIMATION_DURATIONS.length - 1;
export const DEFAULT_MOVE_ANIMATION_LEVEL = 3;
const MOVE_ANIMATION_STORAGE_KEY = "chess.moveAnimation";

function readStoredAnimationLevel(): number {
  try {
    const raw = localStorage.getItem(MOVE_ANIMATION_STORAGE_KEY);
    if (!raw) return DEFAULT_MOVE_ANIMATION_LEVEL;
    const level = Number(raw);
    if (
      Number.isInteger(level) &&
      level >= 0 &&
      level <= MAX_MOVE_ANIMATION_LEVEL
    ) {
      return level;
    }
    localStorage.removeItem(MOVE_ANIMATION_STORAGE_KEY);
  } catch {
    // localStorage 不可用时用默认等级
  }
  return DEFAULT_MOVE_ANIMATION_LEVEL;
}

export function saveAnimationLevel(level: number): void {
  try {
    localStorage.setItem(MOVE_ANIMATION_STORAGE_KEY, String(level));
  } catch {
    // 忽略存储失败
  }
}

const SOUND_STORAGE_KEY = "chess.sound";

function readStoredSoundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // 忽略存储失败
  }
}

export const state: GameState = {
  grid: createGrid(createInitialPosition()),
  turn: SIDE_WHITE,
  selected: null,
  moves: [],
  lastMove: null,
  check: false,
  winner: null,
  endReason: null,
  hint: null,
  history: [],
  notationStyle: "san",
  ai: {
    white: { enabled: false, level: 4 },
    black: { enabled: true, level: 4 },
  },
  thinking: null,
  hintLevel: 6,
  suggestion: null,
  replay: null,
  positionKeys: [],
  castling: initialCastling(),
  enPassant: null,
  halfmoveClock: 0,
  fullmoveNumber: 1,
  animationLevel: readStoredAnimationLevel(),
  soundEnabled: readStoredSoundEnabled(),
};

// 开局前的局面键（之后每走一手由 makeMove 追加）
state.positionKeys.push(
  getPositionKey(state.grid, state.turn, state.castling, state.enPassant),
);

export const edit: EditState = {
  active: false,
  brush: { kind: "piece", side: SIDE_WHITE, type: PIECE_PAWN },
  snapshot: null,
};

// 是否翻转棋盘视角（显示 → 翻转棋盘），仅影响显示与点击映射
export let boardFlipped = false;

export function setBoardFlipped(value: boolean): void {
  boardFlipped = value;
}

// 人机设置：视角跟随玩家的执子方（由调用方 render）
// AI 执白、玩家执黑 → 白上黑下；玩家执白、AI 执黑 → 白下黑上；其余组合不改动
export function syncBoardFlipForAi(ai: AiConfig): void {
  if (ai.white.enabled && !ai.black.enabled) boardFlipped = true;
  else if (!ai.white.enabled && ai.black.enabled) boardFlipped = false;
}

// 将杀/逼和的锁死特效是否已播过（避免每次重绘重播）
export let terminalEffectShown = false;

export function markTerminalEffectShown(): void {
  terminalEffectShown = true;
}

export function resetTerminalEffect(): void {
  terminalEffectShown = false;
}

export function isSameCell(a: Cell | null, b: Cell | null): boolean {
  return a !== null && b !== null && a.col === b.col && a.row === b.row;
}
