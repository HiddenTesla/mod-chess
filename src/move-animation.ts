// 行棋动画与落子/终局音效的排期。
import { boardEl } from "./elements";
import { displayX, displayY } from "./geometry";
import { playSound } from "./sound";
import { MOVE_ANIMATION_DURATIONS, state } from "./store";
import { END_CHECKMATE } from "./types";
import type { Cell, Piece } from "./types";

// 行棋动画：起点相对落点的像素偏移 + 已开始的时间
interface MoveAnimationState {
  pieceId: string;
  offsetX: number;
  offsetY: number;
  duration: number;
  startedAt: number;
}

// 正在播放的行棋动画（渲染时据此让移动的棋子从起点滑到落点）
let moveAnimation: MoveAnimationState | null = null;
// 等待动画结束后再响的落子声
let moveSoundTimer = 0;
// 终局判定音效（将杀 / 和棋）
let endSoundTimer = 0;

// 取消未播完的行棋动画（悔棋、重开、编辑等场景）
export function cancelMoveAnimation(): void {
  moveAnimation = null;
  window.clearTimeout(moveSoundTimer);
  moveSoundTimer = 0;
  window.clearTimeout(endSoundTimer);
  endSoundTimer = 0;
}

// 行棋音效：等棋子落到终点再响（无动画时立即响）
export function scheduleMoveSound(kind: "move" | "capture"): void {
  window.clearTimeout(moveSoundTimer);
  if (!state.soundEnabled) return;
  const delay = moveAnimationRemaining();
  moveSoundTimer = window.setTimeout(() => {
    moveSoundTimer = 0;
    if (state.soundEnabled) playSound(kind);
  }, delay);
}

// 终局音效：将杀与和棋各一种，紧跟在落子声之后
export function scheduleEndSound(): void {
  const endReason = state.endReason;
  if (!endReason) return;
  window.clearTimeout(endSoundTimer);
  if (!state.soundEnabled) return;
  const kind = endReason === END_CHECKMATE ? "checkmate" : "draw";
  const delay = moveAnimationRemaining() + 200;
  endSoundTimer = window.setTimeout(() => {
    endSoundTimer = 0;
    if (state.soundEnabled) playSound(kind);
  }, delay);
}

// 还剩多少毫秒播完；没有动画时为 0
export function moveAnimationRemaining(): number {
  if (!moveAnimation) return 0;
  const elapsed = performance.now() - moveAnimation.startedAt;
  return Math.max(0, moveAnimation.duration - elapsed);
}

// 记录一步棋的动画：起点按当前显示方向（含翻转）折算成像素偏移
export function startMoveAnimation(piece: Piece, from: Cell, to: Cell): void {
  const duration = MOVE_ANIMATION_DURATIONS[state.animationLevel] ?? 0;
  if (duration <= 0) {
    cancelMoveAnimation();
    return;
  }
  const rect = boardEl.getBoundingClientRect();
  moveAnimation = {
    pieceId: piece.id,
    offsetX: ((displayX(from.col) - displayX(to.col)) / 100) * rect.width,
    offsetY: ((displayY(from.row) - displayY(to.row)) / 100) * rect.height,
    duration,
    startedAt: performance.now(),
  };
}

// 渲染棋子时若它正在移动，用 Web Animations 从起点滑到落点。
export function applyMoveAnimation(el: HTMLElement, piece: Piece): void {
  const anim = moveAnimation;
  if (!anim || anim.pieceId !== piece.id) return;

  const remaining = moveAnimationRemaining();
  if (remaining <= 0) {
    cancelMoveAnimation();
    return;
  }

  const ratio = remaining / anim.duration;
  el.classList.add("piece--moving");
  const animation = el.animate(
    [
      {
        transform: `translate(-50%, -50%) translate(${anim.offsetX * ratio}px, ${anim.offsetY * ratio}px)`,
      },
      { transform: "translate(-50%, -50%)" },
    ],
    { duration: remaining, easing: "ease-in-out", fill: "none" },
  );
  animation.addEventListener("finish", () => {
    el.classList.remove("piece--moving");
  });
}
