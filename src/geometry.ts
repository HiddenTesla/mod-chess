// 棋盘坐标换算：内部行列 ↔ 容器百分比位置 ↔ 鼠标位置。
import { BOARD_HEIGHT, BOARD_WIDTH, CELL } from "./board";
import { boardEl } from "./elements";
import { isInside } from "./rules";
import { boardFlipped } from "./store";
import type { Cell } from "./types";

// 格子中心转容器内的百分比位置。
export function toPercentX(col: number): number {
  return (((col + 0.5) * CELL) / BOARD_WIDTH) * 100;
}

export function toPercentY(row: number): number {
  return (((row + 0.5) * CELL) / BOARD_HEIGHT) * 100;
}

// 显示用的百分比位置：翻转视角时绕棋盘中心镜像（180°）
export function displayX(col: number): number {
  const x = toPercentX(col);
  return boardFlipped ? 100 - x : x;
}

export function displayY(row: number): number {
  const y = toPercentY(row);
  return boardFlipped ? 100 - y : y;
}

// 长走棋子（车/象/后）可达格的方向箭头几何。
export interface ArrowGeometry {
  // 箭头中点在容器中的百分比位置
  left: number;
  top: number;
  // 箭头长度，以「格」为单位
  length: number;
  // 方向角（度，0 表示指向右侧）
  angle: number;
}

// 箭头尾端相对起点格中心的偏移（格）：略微缩进棋子身位，让箭头从棋子里伸出
export const ARROW_TAIL_OFFSET = 0.42;

// 每格占容器宽高的百分比（棋盘为正方形，横向纵向一致）
const CELL_PERCENT = 100 / 8;

// 计算从起点格指向目标格的方向箭头（已考虑棋盘翻转视角）。
// tailOffset 为尾端相对起点格中心的偏移（格），用于让箭头从棋子边缘伸出。
export function arrowGeometry(
  from: Cell,
  to: Cell,
  tailOffset = ARROW_TAIL_OFFSET,
): ArrowGeometry {
  // 翻转视角时整盘旋转 180°，显示坐标差与棋盘坐标差符号相反
  const sign = boardFlipped ? -1 : 1;
  const dx = sign * (to.col - from.col);
  const dy = sign * (to.row - from.row);
  const distance = Math.hypot(dx, dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const ux = distance === 0 ? 0 : dx / distance;
  const uy = distance === 0 ? 0 : dy / distance;

  const tailX = displayX(from.col) + ux * tailOffset * CELL_PERCENT;
  const tailY = displayY(from.row) + uy * tailOffset * CELL_PERCENT;
  const tipX = displayX(to.col);
  const tipY = displayY(to.row);

  return {
    left: (tailX + tipX) / 2,
    top: (tailY + tipY) / 2,
    length: Math.max(0.1, distance - tailOffset),
    angle,
  };
}

// 把鼠标位置换算成所在格子，超出棋盘返回 null。
export function cellFromEvent(event: MouseEvent): Cell | null {
  const rect = boardEl.getBoundingClientRect();
  let x = ((event.clientX - rect.left) / rect.width) * BOARD_WIDTH;
  let y = ((event.clientY - rect.top) / rect.height) * BOARD_HEIGHT;
  // 翻转视角下，先把指针位置映射回棋盘坐标
  if (boardFlipped) {
    x = BOARD_WIDTH - x;
    y = BOARD_HEIGHT - y;
  }
  const col = Math.floor(x / CELL);
  const row = Math.floor(y / CELL);
  if (!isInside(col, row)) return null;
  return { col, row };
}
