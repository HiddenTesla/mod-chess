// 棋子可选字体。全部为系统字体，不产生任何网络请求。
// stack 同时给出英文名与中文名，以兼容 Windows / macOS / Linux。
export type FontId = "symbol" | "serif" | "sans" | "mono";

export interface PieceFont {
  id: FontId;
  name: string;
  note: string;
  stack: string;
  // 字号相对棋子直径的比例，用于不同字体的视觉大小微调
  scale: number;
}

export const DEFAULT_FONT_ID: FontId = "symbol";

const STORAGE_KEY = "chess.pieceFont";

export const PIECE_FONTS: readonly PieceFont[] = [
  {
    id: "symbol",
    name: "符号字体",
    note: "系统国际象棋符号字体，字形端正",
    stack:
      '"Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", "DejaVu Sans", sans-serif',
    scale: 0.78,
  },
  {
    id: "serif",
    name: "衬线",
    note: "古典印刷感，犹如纸质棋书",
    stack:
      '"Georgia", "Times New Roman", "DejaVu Serif", "Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", serif',
    scale: 0.78,
  },
  {
    id: "sans",
    name: "无衬线",
    note: "现代简洁，笔画粗壮",
    stack:
      '"Segoe UI", "Helvetica Neue", "Noto Sans", "DejaVu Sans", "Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", sans-serif',
    scale: 0.78,
  },
  {
    id: "mono",
    name: "等宽",
    note: "等宽字形，工整对齐",
    stack:
      '"Cascadia Mono", "Consolas", "DejaVu Sans Mono", "Segoe UI Symbol", "Apple Symbols", "Noto Sans Symbols 2", monospace',
    scale: 0.78,
  },
];

function isFontId(value: string): value is FontId {
  return PIECE_FONTS.some((font) => font.id === value);
}

export function getFont(fontId: string): PieceFont {
  return PIECE_FONTS.find((font) => font.id === fontId) ?? PIECE_FONTS[0];
}

export function getStoredFontId(): FontId {
  try {
    const fontId = localStorage.getItem(STORAGE_KEY);
    if (!fontId) return DEFAULT_FONT_ID;
    if (isFontId(fontId)) return fontId;
    // 记录的是已移除的字体，清理旧值
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // localStorage 不可用时回退到默认字体
  }
  return DEFAULT_FONT_ID;
}

export function applyFont(fontId: string): FontId {
  const font = getFont(fontId);
  const root = document.documentElement;
  root.style.setProperty("--piece-font", font.stack);
  root.style.setProperty("--piece-font-scale", String(font.scale));
  return font.id;
}

export function saveFontId(fontId: FontId): void {
  try {
    localStorage.setItem(STORAGE_KEY, fontId);
  } catch {
    // 忽略隐私模式下的写入失败
  }
}
