// 编辑面板的视图层：棋盒画笔与校验提示。
import { createPiece } from "./board";
import { ARIA, CLASS_NAME, PIECE_ID_PREFIX } from "./constants";
import {
  editDoneBtn,
  editEraseBtn,
  editFenInput,
  editFlipBtn,
  editNoticeEl,
  editPaletteBlack,
  editPaletteWhite,
  editPalettesEl,
  editTurnButtons,
  editWarningEl,
} from "./elements";
import { getEditIssues, getSoftIssues } from "./edit-validation";
import { toFen } from "./fen";
import { SIDE_NAMES, boardFlipped, edit, state } from "./store";
import type { EditBrush } from "./store";
import { PIECE_TYPES, SIDES } from "./types";
import type { Side } from "./types";

export const paletteButtons: { el: HTMLButtonElement; brush: EditBrush }[] = [];

function isSameBrush(a: EditBrush, b: EditBrush): boolean {
  if (a.kind === "erase" || b.kind === "erase") return a.kind === b.kind;
  return a.side === b.side && a.type === b.type;
}

// 生成黑白双方的棋盒按钮（可点击选中，也可拖到棋盘）
export function setupEditPalette(): void {
  const palettes: Record<Side, HTMLElement> = {
    white: editPaletteWhite,
    black: editPaletteBlack,
  };

  for (const side of SIDES) {
    for (const type of PIECE_TYPES) {
      const { label } = createPiece(side, type, 0, 0, PIECE_ID_PREFIX.palette);
      const button = document.createElement("button");
      button.type = "button";
      button.className = `edit-piece edit-piece--${side}`;
      button.textContent = label;
      button.title = `${SIDE_NAMES[side]}${label}（可拖到棋盘）`;
      button.dataset.side = side;
      button.dataset.type = type;
      button.setAttribute(ARIA.pressed, "false");
      button.addEventListener("click", () => {
        edit.brush = { kind: "piece", side, type };
        syncEditBrush();
      });
      palettes[side].append(button);
      paletteButtons.push({ el: button, brush: { kind: "piece", side, type } });
    }
  }
}

// 刷新画笔、橡皮擦与走子方按钮的选中态
export function syncEditBrush(): void {
  for (const { el, brush } of paletteButtons) {
    const active = edit.active && isSameBrush(edit.brush, brush);
    el.classList.toggle(CLASS_NAME.isActive, active);
    el.setAttribute(ARIA.pressed, String(active));
  }

  const erasing = edit.active && edit.brush.kind === "erase";
  editEraseBtn.classList.toggle(CLASS_NAME.isActive, erasing);
  editEraseBtn.setAttribute(ARIA.pressed, String(erasing));

  for (const option of editTurnButtons) {
    const active = edit.active && option.dataset.editTurn === state.turn;
    option.classList.toggle(CLASS_NAME.isActive, active);
    option.setAttribute(ARIA.pressed, String(active));
  }
}

// 编辑器的「翻转」按钮是视角开关，与当前翻转状态同步
export function syncEditFlip(): void {
  editFlipBtn.classList.toggle(CLASS_NAME.isActive, boardFlipped);
  editFlipBtn.setAttribute(ARIA.pressed, String(boardFlipped));
}

// 在编辑面板内实时回显当前局面的 FEN
export function syncEditFen(): void {
  editFenInput.value = edit.active ? toFen(state) : "";
}

// 棋盒（调色板）行顺序跟随棋盘朝向：标准视图黑方在上，翻转后白方在上
export function syncEditPalettes(): void {
  editPalettesEl.classList.toggle("is-flipped", boardFlipped);
}

// 刷新编辑校验提示，并据此启用/禁用「完成」
export function syncEditIssues(): void {
  if (!edit.active) {
    editDoneBtn.disabled = false;
    editWarningEl.hidden = true;
    editWarningEl.textContent = "";
    editNoticeEl.hidden = true;
    editNoticeEl.textContent = "";
    return;
  }

  const issues = getEditIssues();
  editDoneBtn.disabled = issues.length > 0;
  editWarningEl.hidden = issues.length === 0;
  editWarningEl.textContent = issues.join("；");

  // soft 检查：仅提示为非标局面，不禁用「完成」
  const softIssues = getSoftIssues();
  editNoticeEl.hidden = softIssues.length === 0;
  editNoticeEl.textContent =
    softIssues.length > 0 ? `非标局面：${softIssues.join("；")}` : "";
}
