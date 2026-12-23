// 界面偏好：行棋动画等级与音效开关（菜单「显示」下的勾选项）。
import { ARIA, SELECTOR } from "./constants";
import { playSound } from "./sound";
import {
  MAX_MOVE_ANIMATION_LEVEL,
  saveAnimationLevel,
  saveSoundEnabled,
  state,
} from "./store";

// 行棋动画等级：显示 → 行棋动画（0 = 无动画，1～5 由慢到快）
export function setMoveAnimation(level: number): void {
  if (
    !Number.isInteger(level) ||
    level < 0 ||
    level > MAX_MOVE_ANIMATION_LEVEL
  ) {
    return;
  }
  state.animationLevel = level;
  saveAnimationLevel(level);
  syncMoveAnimationMenu();
}

// 同步菜单里动画等级的勾选状态
export function syncMoveAnimationMenu(): void {
  const items = document.querySelectorAll<HTMLElement>(
    SELECTOR.moveAnimationItem,
  );
  for (const item of items) {
    item.setAttribute(
      ARIA.checked,
      String(Number(item.dataset.level) === state.animationLevel),
    );
  }
}

// 音效开关：显示 → 音效（默认开启）
export function toggleSound(): boolean {
  state.soundEnabled = !state.soundEnabled;
  saveSoundEnabled(state.soundEnabled);
  syncSoundMenu();
  // 打开时试听一声，便于确认效果
  if (state.soundEnabled) playSound("move");
  return state.soundEnabled;
}

export function syncSoundMenu(): void {
  const item = document.querySelector<HTMLElement>(SELECTOR.toggleSoundItem);
  item?.setAttribute(ARIA.checked, String(state.soundEnabled));
}
