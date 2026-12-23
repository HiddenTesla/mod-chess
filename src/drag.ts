// 自研 pointer 拖曳：棋盘棋子与编辑棋盒都可拖到棋盘。
import { findPieceEl, getDropLayer } from "./board-view";
import { CLASS_NAME } from "./constants";
import { placeEditPiece } from "./edit-mode";
import { boardEl, gameEl } from "./elements";
import { cellFromEvent, displayX, displayY } from "./geometry";
import { clearHintTimer, showHint } from "./hint-hover";
import { selectPiece } from "./interaction";
import { requestMove } from "./moves";
import { render } from "./render";
import { isGameOver } from "./status";
import { edit, isSameCell, state } from "./store";
import { SIDE_BLACK, SIDE_WHITE } from "./types";
import type { Cell, PieceType, Side } from "./types";

// 拖曳来源：棋盘上的棋子，或编辑面板棋盒（调色板）里的棋子
type DragSource =
  | {
      kind: "piece";
      pieceId: string;
      from: Cell;
      side: Side;
      type: PieceType;
      label: string;
    }
  | { kind: "palette"; side: Side; type: PieceType; label: string };

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  source: DragSource;
  sourceEl: HTMLElement | null;
  sourceSize: number;
  active: boolean;
  ghost: HTMLElement | null;
}

// 超过该距离才视为拖曳，避免影响单击
const DRAG_THRESHOLD = 4;

let dragState: DragState | null = null;
// 拖曳结束后浏览器可能补发一次 click，需要忽略
let suppressNextClick = false;

export function isDragActive(): boolean {
  return dragState?.active ?? false;
}

// 读取并清除「忽略下一次 click」标记
export function consumeClickSuppression(): boolean {
  if (!suppressNextClick) return false;
  suppressNextClick = false;
  return true;
}

// 棋盘上的棋子：编辑时可拖任意子，对局中只能拖行棋方的子
export function handleBoardPointerDown(event: PointerEvent): void {
  if (event.button !== 0 || dragState) return;

  const cell = cellFromEvent(event);
  if (!cell) return;
  const piece = state.grid[cell.row][cell.col];
  if (!piece) return;

  if (!edit.active) {
    if (isGameOver() || state.thinking || piece.side !== state.turn) return;
  }

  const pieceEl = findPieceEl(piece.id);
  startPendingDrag(
    event,
    {
      kind: "piece",
      pieceId: piece.id,
      from: cell,
      side: piece.side,
      type: piece.type,
      label: piece.label,
    },
    pieceEl,
  );
}

// 棋盒里的棋子：拖到棋盘上放置
export function handlePalettePointerDown(event: PointerEvent): void {
  if (!edit.active || event.button !== 0 || dragState) return;

  const target = event.target;
  if (!(target instanceof Element)) return;
  const button = target.closest<HTMLElement>(".edit-piece");
  if (!button) return;

  const { side, type } = button.dataset;
  if (side !== SIDE_WHITE && side !== SIDE_BLACK) return;
  if (!type) return;

  startPendingDrag(
    event,
    {
      kind: "palette",
      side,
      type: type as PieceType,
      label: button.textContent ?? "",
    },
    button,
  );
}

function startPendingDrag(
  event: PointerEvent,
  source: DragSource,
  sourceEl: HTMLElement | null,
): void {
  dragState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    source,
    sourceEl,
    sourceSize: sourceEl?.getBoundingClientRect().width ?? 0,
    active: false,
    ghost: null,
  };
}

export function handlePointerMove(event: PointerEvent): void {
  const drag = dragState;
  if (!drag || event.pointerId !== drag.pointerId) return;

  if (!drag.active) {
    const distance = Math.hypot(
      event.clientX - drag.startX,
      event.clientY - drag.startY,
    );
    if (distance < DRAG_THRESHOLD) return;
    beginDrag(drag, event);
  }

  moveGhost(drag, event.clientX, event.clientY);
  updateDropIndicator(cellFromEvent(event));
}

function beginDrag(drag: DragState, event: PointerEvent): void {
  drag.active = true;
  clearHintTimer();

  // 对局中拖动自己的子：先选中，显示可走点位
  if (drag.source.kind === "piece" && !edit.active) {
    selectPiece(drag.source.from);
  }

  // 重新查询元素（上面可能刚重绘过棋子）
  const sourceEl =
    drag.source.kind === "piece"
      ? findPieceEl(drag.source.pieceId)
      : drag.sourceEl;
  drag.sourceEl = sourceEl;
  sourceEl?.classList.add(CLASS_NAME.isDragSource);

  const size = sourceEl?.getBoundingClientRect().width || drag.sourceSize || 48;
  const scale =
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue(
        "--piece-font-scale",
      ),
    ) || 0.78;

  const ghost = document.createElement("div");
  ghost.className = `piece piece--${drag.source.side} drag-ghost`;
  ghost.textContent = drag.source.label;
  ghost.style.width = `${size}px`;
  ghost.style.height = `${size}px`;
  ghost.style.fontSize = `${size * scale}px`;
  document.body.append(ghost);
  drag.ghost = ghost;
  gameEl.classList.add("is-dragging");
  boardEl.style.cursor = "grabbing";

  moveGhost(drag, event.clientX, event.clientY);
}

function moveGhost(drag: DragState, x: number, y: number): void {
  if (!drag.ghost) return;
  drag.ghost.style.left = `${x}px`;
  drag.ghost.style.top = `${y}px`;
}

// 目标格的落点框：对局中区分合法/送将/无效
function updateDropIndicator(cell: Cell | null): void {
  const dropEl = getDropLayer();
  dropEl.replaceChildren();
  const drag = dragState;
  if (!drag || !drag.active || !cell) return;

  const el = document.createElement("div");
  el.className = "drop-cell";
  if (!edit.active) {
    const move = state.moves.find(
      (candidate) => candidate.col === cell.col && candidate.row === cell.row,
    );
    if (!move) el.classList.add("drop-cell--muted");
    else if (!move.legal) el.classList.add("drop-cell--forbidden");
  }
  el.style.left = `${displayX(cell.col)}%`;
  el.style.top = `${displayY(cell.row)}%`;
  dropEl.append(el);
}

export function handlePointerEnd(event: PointerEvent): void {
  const drag = dragState;
  if (!drag || event.pointerId !== drag.pointerId) return;
  dragState = null;

  if (!drag.active) return; // 只是单击，交给 click 处理

  const cell = cellFromEvent(event);
  const cancelled = event.type === "pointercancel";

  drag.ghost?.remove();
  getDropLayer().replaceChildren();
  gameEl.classList.remove("is-dragging");
  boardEl.style.cursor = edit.active ? "crosshair" : "default";
  if (drag.source.kind === "piece") {
    findPieceEl(drag.source.pieceId)?.classList.remove(CLASS_NAME.isDragSource);
  } else {
    drag.sourceEl?.classList.remove(CLASS_NAME.isDragSource);
  }

  // 忽略拖曳后补发的 click
  suppressNextClick = true;
  window.setTimeout(() => {
    suppressNextClick = false;
  }, 300);

  if (cancelled) return;

  if (edit.active) {
    finishEditDrop(drag, cell);
    return;
  }

  if (drag.source.kind !== "piece" || !cell) return;
  const move = state.moves.find(
    (candidate) => candidate.col === cell.col && candidate.row === cell.row,
  );
  if (!move) return;
  if (move.legal) {
    requestMove(drag.source.from, cell);
  } else {
    // 与点击送将点位一致：仅提示并震动，不执行
    showHint(move, true);
  }
}

// 编辑模式下放置/移动棋子（拖动即覆盖目标格）
function finishEditDrop(drag: DragState, cell: Cell | null): void {
  if (!cell) return;

  if (drag.source.kind === "palette") {
    placeEditPiece(cell, drag.source.side, drag.source.type);
    return;
  }

  if (isSameCell(drag.source.from, cell)) return;
  const piece = state.grid[drag.source.from.row][drag.source.from.col];
  if (!piece) return;
  state.grid[drag.source.from.row][drag.source.from.col] = null;
  piece.col = cell.col;
  piece.row = cell.row;
  state.grid[cell.row][cell.col] = piece;
  state.enPassant = null;
  render();
}
