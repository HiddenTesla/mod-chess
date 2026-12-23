// 棋子用字方案：实心字形或白方空心字形。
// 只影响显示用字（棋子、棋盒、右键菜单、升变对话框），不影响记谱与 FEN。
import { SIDE_WHITE } from "./types";
import type { PieceType, Side } from "./types";

export type GlyphStyle = "solid" | "outline";

export interface GlyphStyleOption {
  id: GlyphStyle;
  label: string;
  note: string;
}

export const GLYPH_STYLE_OPTIONS: readonly GlyphStyleOption[] = [
  { id: "solid", label: "实心", note: "双方都使用实心国际象棋字形" },
  { id: "outline", label: "白方空心", note: "白方使用空心字形，黑方使用实心字形" },
];

export const DEFAULT_GLYPH_STYLE: GlyphStyle = "solid";

const STORAGE_KEY = "chess.glyphStyle";

const SOLID_GLYPHS: Record<PieceType, string> = {
  king: "♚",
  queen: "♛",
  rook: "♜",
  bishop: "♝",
  knight: "♞",
  pawn: "♟",
};

const OUTLINE_GLYPHS: Record<PieceType, string> = {
  king: "♔",
  queen: "♕",
  rook: "♖",
  bishop: "♗",
  knight: "♘",
  pawn: "♙",
};

// 棋子中文名称（用于提示与界面文字）
export const PIECE_CN_NAMES: Record<PieceType, string> = {
  king: "王",
  queen: "后",
  rook: "车",
  bishop: "象",
  knight: "马",
  pawn: "兵",
};

export function isGlyphStyle(value: string): value is GlyphStyle {
  return GLYPH_STYLE_OPTIONS.some((option) => option.id === value);
}

function readGlyphStyle(): GlyphStyle {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && isGlyphStyle(stored)) return stored;
    if (stored !== null) localStorage.removeItem(STORAGE_KEY);
  } catch {
    // localStorage 不可用时使用默认值
  }
  return DEFAULT_GLYPH_STYLE;
}

let glyphStyle = readGlyphStyle();

export function getGlyphStyle(): GlyphStyle {
  return glyphStyle;
}

export function setGlyphStyle(style: GlyphStyle): void {
  glyphStyle = style;
  try {
    localStorage.setItem(STORAGE_KEY, style);
  } catch {
    // 忽略隐私模式下的写入失败
  }
}

// 按当前用字方案取棋子的显示文字。
export function getPieceLabel(side: Side, type: PieceType): string {
  if (glyphStyle === "outline" && side === SIDE_WHITE) {
    return OUTLINE_GLYPHS[type];
  }
  return SOLID_GLYPHS[type];
}


