// 跨模块共享的字符串常量：菜单动作、DOM 选择器与棋子 id 前缀。
// 注意：菜单动作值同时写在 index.html 的 data-action 上，改动时需同步。

// 菜单 / 面板上的动作标识（对应 [data-action="..."]）
export const MENU_ACTION = {
  undo: "undo",
  newGame: "new-game",
  aiSettings: "ai-settings",
  editPosition: "edit-position",
  exportFen: "export-fen",
  importGame: "import-game",
  flipBoard: "flip-board",
  moveAnimation: "move-animation",
  toggleSound: "toggle-sound",
  openAppearanceDialog: "open-appearance-dialog",
  resetAppearance: "reset-appearance",
} as const;

// 用 classList 切换的状态类
export const CLASS_NAME = {
  isActive: "is-active",
  isOpen: "is-open",
  isDragSource: "is-drag-source",
} as const;

// 常见的 ARIA 属性名（setAttribute 用）
export const ARIA = {
  pressed: "aria-pressed",
  checked: "aria-checked",
  label: "aria-label",
  expanded: "aria-expanded",
} as const;

export const SELECTOR = {
  actionItem: "[data-action]",
  submenu: "[data-submenu]",
  editTurn: "[data-edit-turn]",
  openMenubarItem: `.menubar__item.${CLASS_NAME.isOpen}`,
  flipBoardItem: `[data-action="${MENU_ACTION.flipBoard}"]`,
  moveAnimationItem: `[data-action="${MENU_ACTION.moveAnimation}"]`,
  toggleSoundItem: `[data-action="${MENU_ACTION.toggleSound}"]`,
} as const;

// 按棋子 id 查找元素
export function pieceByIdSelector(pieceId: string): string {
  return `[data-piece-id="${pieceId}"]`;
}

// createPiece 的 id 前缀：区分对局棋子与临时创建（棋盒/右键菜单/校验）的棋子
export const PIECE_ID_PREFIX = {
  edit: "edit-",
  palette: "palette",
  menu: "menu",
  soft: "soft",
} as const;
