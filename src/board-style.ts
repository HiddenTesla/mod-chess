// 棋盘可选样式。全部由 CSS 变量驱动，不加载任何图片或字体。
export type BoardStyleId = "wood" | "green" | "marble" | "ink";

export interface BoardStyle {
  id: BoardStyleId;
  name: string;
  note: string;
  // 棋盘底色（自上而下的三段渐变，用于外框与预览）
  background: readonly [string, string, string];
  // 浅色格 / 深色格
  light: string;
  dark: string;
  // 外框与坐标线
  border: string;
}

export const DEFAULT_BOARD_STYLE_ID: BoardStyleId = "wood";

const STORAGE_KEY = "chess.boardStyle";

export const BOARD_STYLES: readonly BoardStyle[] = [
  {
    id: "wood",
    name: "原木",
    note: "经典黄杨木色",
    background: ["#f4e0b6", "#e9cf9b", "#d9b77e"],
    light: "#f0d9b5",
    dark: "#b58863",
    border: "#6f4d26",
  },
  {
    id: "green",
    name: "草绿",
    note: "经典比赛棋盘配色",
    background: ["#e9f0d8", "#cfdcb2", "#aec28c"],
    light: "#eeeed2",
    dark: "#769656",
    border: "#3f5b34",
  },
  {
    id: "marble",
    name: "大理石",
    note: "素雅灰白，沉静耐看",
    background: ["#fbfbf8", "#e9e5da", "#d2cbbb"],
    light: "#f2efe7",
    dark: "#9aa2a8",
    border: "#5a6268",
  },
  {
    id: "ink",
    name: "墨玉",
    note: "深色棋面，夜战风格",
    background: ["#39414a", "#2c333a", "#20252a"],
    light: "#c5d0da",
    dark: "#36424e",
    border: "#9fb2c1",
  },
];

function isBoardStyleId(value: string): value is BoardStyleId {
  return BOARD_STYLES.some((style) => style.id === value);
}

export function getBoardStyle(styleId: string): BoardStyle {
  return BOARD_STYLES.find((style) => style.id === styleId) ?? BOARD_STYLES[0];
}

export function getStoredBoardStyleId(): BoardStyleId {
  try {
    const styleId = localStorage.getItem(STORAGE_KEY);
    if (!styleId) return DEFAULT_BOARD_STYLE_ID;
    if (isBoardStyleId(styleId)) return styleId;
    // 记录的是已移除的样式，清理旧值
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // localStorage 不可用时回退到默认样式
  }
  return DEFAULT_BOARD_STYLE_ID;
}

export function applyBoardStyle(styleId: string): BoardStyleId {
  const style = getBoardStyle(styleId);
  const root = document.documentElement;
  root.style.setProperty("--board-bg-top", style.background[0]);
  root.style.setProperty("--board-bg-mid", style.background[1]);
  root.style.setProperty("--board-bg-bottom", style.background[2]);
  root.style.setProperty("--board-light", style.light);
  root.style.setProperty("--board-dark", style.dark);
  root.style.setProperty("--board-border", style.border);
  return style.id;
}

export function saveBoardStyleId(styleId: BoardStyleId): void {
  try {
    localStorage.setItem(STORAGE_KEY, styleId);
  } catch {
    // 忽略隐私模式下的写入失败
  }
}
