import { ARIA, CLASS_NAME, MENU_ACTION, SELECTOR } from "./constants";
import {
  BOARD_STYLES,
  DEFAULT_BOARD_STYLE_ID,
  applyBoardStyle,
  getStoredBoardStyleId,
  saveBoardStyleId,
} from "./board-style";
import { requireElement } from "./dom";
import {
  DEFAULT_FONT_ID,
  PIECE_FONTS,
  applyFont,
  getStoredFontId,
  saveFontId,
} from "./fonts";
import {
  DEFAULT_GLYPH_STYLE,
  GLYPH_STYLE_OPTIONS,
  getGlyphStyle,
  getPieceLabel,
  isGlyphStyle,
  setGlyphStyle,
} from "./glyphs";
import { render } from "./render";
import { SIDE_NAMES, state } from "./store";
import { SIDE_BLACK, SIDE_WHITE } from "./types";
import type { PieceType } from "./types";

interface AppearanceDialogHandle {
  open(): void;
  reset(): void;
}

// 字形方案改变后：重新写入已存在棋子的 label，同步棋盒/右键菜单按钮，并重绘棋盘。
function refreshPieceGlyphs(): void {
  for (const row of state.grid) {
    for (const piece of row) {
      if (piece) piece.label = getPieceLabel(piece.side, piece.type);
    }
  }
  for (const record of state.history) {
    const captured = record.captured;
    if (captured) captured.label = getPieceLabel(captured.side, captured.type);
  }

  const buttons = document.querySelectorAll<HTMLElement>(
    ".edit-piece[data-side][data-type]",
  );
  for (const button of buttons) {
    const { side, type } = button.dataset;
    if (side !== SIDE_WHITE && side !== SIDE_BLACK) continue;
    if (!type) continue;
    const label = getPieceLabel(side, type as PieceType);
    const suffix = button.closest("#piece-menu") ? "" : "（可拖到棋盘）";
    button.textContent = label;
    button.title = `${SIDE_NAMES[side]}${label}${suffix}`;
  }

  render();
}

export interface MenuActions {
  undo?: () => void;
  newGame?: () => void;
  aiSettings?: () => void;
  editPosition?: () => void;
  exportFen?: () => void;
  importGame?: () => void;
  // 返回翻转后的状态，用于同步菜单勾选
  flipBoard?: () => boolean;
  // 行棋动画等级（0 = 无动画）；勾选状态由调用方同步
  setMoveAnimation?: (level: number) => void;
  // 音效开关，返回切换后的状态用于同步勾选
  toggleSound?: () => boolean;
}

// 棋子和棋盘对话框：打开时渲染候选字体、字形与棋盘样式，确认后应用并持久化。
function createAppearanceDialog(): AppearanceDialogHandle {
  const dialog = requireElement<HTMLDialogElement>("#appearance-dialog");
  const form = requireElement<HTMLFormElement>("#appearance-form");
  const fontOptionsEl = requireElement<HTMLElement>("#font-options");
  const boardOptionsEl = requireElement<HTMLElement>("#board-options");
  const glyphOptionsEl = requireElement<HTMLElement>("#glyph-options");
  let fontId = getStoredFontId();
  let boardStyleId = getStoredBoardStyleId();

  const renderFontOptions = (selectedId: string): void => {
    const options = PIECE_FONTS.map((font) => {
      const label = document.createElement("label");
      label.className = "font-option";

      const input = document.createElement("input");
      input.type = "radio";
      input.name = "piece-font";
      input.value = font.id;
      input.checked = font.id === selectedId;

      const preview = document.createElement("span");
      preview.className = "font-option__preview";
      preview.setAttribute("aria-hidden", "true");
      preview.style.fontFamily = font.stack;
      preview.textContent = "♔♕♖♗♘♙";

      const name = document.createElement("span");
      name.className = "font-option__name";
      name.textContent = font.name;

      const note = document.createElement("span");
      note.className = "font-option__note";
      note.textContent = font.note;

      label.append(input, preview, name, note);
      return label;
    });
    fontOptionsEl.replaceChildren(...options);
  };

  const renderBoardOptions = (selectedId: string): void => {
    const options = BOARD_STYLES.map((style) => {
      const label = document.createElement("label");
      label.className = "font-option";

      const input = document.createElement("input");
      input.type = "radio";
      input.name = "board-style";
      input.value = style.id;
      input.checked = style.id === selectedId;

      const preview = document.createElement("span");
      preview.className = "font-option__preview font-option__preview--board";
      preview.setAttribute("aria-hidden", "true");
      preview.style.setProperty("--preview-top", style.background[0]);
      preview.style.setProperty("--preview-mid", style.background[1]);
      preview.style.setProperty("--preview-bottom", style.background[2]);
      preview.style.setProperty("--preview-light", style.light);
      preview.style.setProperty("--preview-dark", style.dark);
      preview.style.setProperty("--preview-line", style.border);

      const name = document.createElement("span");
      name.className = "font-option__name";
      name.textContent = style.name;

      const note = document.createElement("span");
      note.className = "font-option__note";
      note.textContent = style.note;

      label.append(input, preview, name, note);
      return label;
    });
    boardOptionsEl.replaceChildren(...options);
  };

  const renderGlyphOptions = (): void => {
    const selected = getGlyphStyle();
    const options = GLYPH_STYLE_OPTIONS.map((option) => {
      const label = document.createElement("label");
      label.className = "font-option";

      const input = document.createElement("input");
      input.type = "radio";
      input.name = "glyph-style";
      input.value = option.id;
      input.checked = option.id === selected;

      const preview = document.createElement("span");
      preview.className = "font-option__preview";
      preview.setAttribute("aria-hidden", "true");
      preview.textContent =
        option.id === "solid" ? "♚♛♜♝♞♟" : "♔♕♖♗♘♙";

      const name = document.createElement("span");
      name.className = "font-option__name";
      name.textContent = option.label;

      const note = document.createElement("span");
      note.className = "font-option__note";
      note.textContent = option.note;

      label.append(input, preview, name, note);
      return label;
    });
    glyphOptionsEl.replaceChildren(...options);
  };

  dialog.addEventListener("click", (event) => {
    // 点击遮罩层关闭
    if (event.target === dialog) {
      dialog.close("cancel");
    }
  });

  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    dialog.close("cancel");
  });

  dialog.addEventListener("close", () => {
    if (dialog.returnValue !== "apply") return;
    const checkedFont = form.querySelector<HTMLInputElement>(
      'input[name="piece-font"]:checked',
    );
    if (checkedFont) {
      fontId = applyFont(checkedFont.value);
      saveFontId(fontId);
    }
    const checkedBoard = form.querySelector<HTMLInputElement>(
      'input[name="board-style"]:checked',
    );
    if (checkedBoard) {
      boardStyleId = applyBoardStyle(checkedBoard.value);
      saveBoardStyleId(boardStyleId);
    }
    const checkedGlyph = form.querySelector<HTMLInputElement>(
      'input[name="glyph-style"]:checked',
    );
    if (checkedGlyph && isGlyphStyle(checkedGlyph.value)) {
      setGlyphStyle(checkedGlyph.value);
    }
    refreshPieceGlyphs();
  });

  return {
    open() {
      renderFontOptions(fontId);
      renderBoardOptions(boardStyleId);
      renderGlyphOptions();
      dialog.showModal();
    },
    reset() {
      fontId = applyFont(DEFAULT_FONT_ID);
      saveFontId(fontId);
      boardStyleId = applyBoardStyle(DEFAULT_BOARD_STYLE_ID);
      saveBoardStyleId(boardStyleId);
      setGlyphStyle(DEFAULT_GLYPH_STYLE);
      refreshPieceGlyphs();
    },
  };
}

export function setupMenuBar(actions: MenuActions = {}): void {
  const appearanceDialog = createAppearanceDialog();
  const menubar = requireElement<HTMLElement>(".menubar");
  const items = Array.from(menubar.querySelectorAll<HTMLElement>(".menubar__item"));

  // 二级菜单：触发器通过 aria-controls 指向子菜单本身
  interface Submenu {
    trigger: HTMLElement;
    submenu: HTMLElement;
    wrapper: HTMLElement;
  }

  const submenus: Submenu[] = Array.from(
    menubar.querySelectorAll<HTMLElement>(SELECTOR.submenu),
  ).flatMap((trigger) => {
    const id = trigger.getAttribute("aria-controls") ?? "";
    const submenu = id ? document.getElementById(id) : null;
    const wrapper = trigger.parentElement;
    if (!(submenu instanceof HTMLElement) || !wrapper) return [];
    return [{ trigger, submenu, wrapper }];
  });

  // 记录由悬停切换打开的菜单，避免紧接着的点击把它关掉
  let hoverOpenedItem: HTMLElement | null = null;

  const setSubmenuOpen = (submenu: Submenu, open: boolean): void => {
    submenu.trigger.setAttribute(ARIA.expanded, String(open));
    submenu.submenu.hidden = !open;
  };

  const closeSubmenus = (): void => {
    for (const submenu of submenus) setSubmenuOpen(submenu, false);
  };

  const openSubmenu = (target: Submenu): void => {
    for (const submenu of submenus) setSubmenuOpen(submenu, submenu === target);
  };

  const closeMenus = (): void => {
    hoverOpenedItem = null;
    closeSubmenus();
    for (const item of items) {
      item.classList.remove(CLASS_NAME.isOpen);
      requireElement(".menubar__button", item).setAttribute(
        ARIA.expanded,
        "false",
      );
      requireElement<HTMLElement>(".menu", item).hidden = true;
    }
  };

  const openMenu = (item: HTMLElement): void => {
    item.classList.add(CLASS_NAME.isOpen);
    requireElement(".menubar__button", item).setAttribute(ARIA.expanded, "true");
    const menu = requireElement<HTMLElement>(".menu", item);
    menu.hidden = false;
    menu.querySelector<HTMLElement>(".menu__item")?.focus();
  };

  for (const item of items) {
    const button = requireElement<HTMLButtonElement>(".menubar__button", item);

    button.addEventListener("click", (event) => {
      event.stopPropagation();
      if (hoverOpenedItem === item) {
        hoverOpenedItem = null;
        return;
      }
      const willOpen = !item.classList.contains(CLASS_NAME.isOpen);
      closeMenus();
      if (willOpen) openMenu(item);
    });

    // 已有菜单展开时，鼠标移入其它一级菜单直接切换
    item.addEventListener("pointerenter", () => {
      if (item.classList.contains(CLASS_NAME.isOpen)) return;
      if (!menubar.querySelector(SELECTOR.openMenubarItem)) return;
      closeMenus();
      item.classList.add(CLASS_NAME.isOpen);
      requireElement(".menubar__button", item).setAttribute(
        ARIA.expanded,
        "true",
      );
      requireElement<HTMLElement>(".menu", item).hidden = false;
      hoverOpenedItem = item;
    });

    // 悬停到二级菜单以外的条目时，收起已展开的二级菜单
    const rootMenu = requireElement<HTMLElement>(".menu", item);
    rootMenu.addEventListener("pointerover", (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest(".menu__submenu")) return;
      closeSubmenus();
    });
  }

  // 二级菜单：移入展开、移出收起；点击触发器切换；→ 键进入
  for (const submenu of submenus) {
    const { trigger, submenu: list, wrapper } = submenu;

    wrapper.addEventListener("pointerenter", () => openSubmenu(submenu));

    wrapper.addEventListener("pointerleave", (event) => {
      const next = event.relatedTarget;
      if (next instanceof Node && wrapper.contains(next)) return;
      setSubmenuOpen(submenu, false);
    });

    trigger.addEventListener("click", (event) => {
      event.stopPropagation();
      // 已展开则收起，否则展开（hidden 也可能为 "until-found"）
      setSubmenuOpen(submenu, list.hidden === true);
    });

    trigger.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowRight") return;
      event.preventDefault();
      openSubmenu(submenu);
      list.querySelector<HTMLElement>(".menu__item")?.focus();
    });
  }

  menubar.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const actionEl = target.closest<HTMLElement>(SELECTOR.actionItem);
    if (!actionEl) return;
    closeMenus();

    const action = actionEl.dataset.action;
    switch (action) {
      case MENU_ACTION.openAppearanceDialog:
        appearanceDialog.open();
        break;
      case MENU_ACTION.resetAppearance:
        appearanceDialog.reset();
        break;
      case MENU_ACTION.undo:
        actions.undo?.();
        break;
      case MENU_ACTION.newGame:
        actions.newGame?.();
        break;
      case MENU_ACTION.aiSettings:
        actions.aiSettings?.();
        break;
      case MENU_ACTION.editPosition:
        actions.editPosition?.();
        break;
      case MENU_ACTION.exportFen:
        actions.exportFen?.();
        break;
      case MENU_ACTION.importGame:
        actions.importGame?.();
        break;
      case MENU_ACTION.flipBoard: {
        const flipped = actions.flipBoard?.();
        if (typeof flipped === "boolean") {
          actionEl.setAttribute(ARIA.checked, String(flipped));
        }
        break;
      }
      case MENU_ACTION.moveAnimation: {
        const level = Number(actionEl.dataset.level);
        if (Number.isInteger(level)) actions.setMoveAnimation?.(level);
        break;
      }
      case MENU_ACTION.toggleSound: {
        const enabled = actions.toggleSound?.();
        if (typeof enabled === "boolean") {
          actionEl.setAttribute(ARIA.checked, String(enabled));
        }
        break;
      }
      default:
        break;
    }
  });

  document.addEventListener("pointerdown", (event) => {
    const target = event.target;
    if (target instanceof Element && !target.closest(".menubar__item")) {
      closeMenus();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    closeMenus();
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest(".menubar")) {
      active.blur();
    }
  });
}
