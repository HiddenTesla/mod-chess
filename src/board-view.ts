// 棋盘渲染层：棋盘 SVG、落子标记、棋子与特效环。
import { createBoardSvg } from "./board";
import { ARIA, pieceByIdSelector } from "./constants";
import { boardFlipMenuItem, boardEl } from "./elements";
import { arrowGeometry, ARROW_TAIL_OFFSET, displayX, displayY } from "./geometry";
import { getPieceLabel, PIECE_CN_NAMES } from "./glyphs";
import { closePieceMenu } from "./edit-mode";
import { applyMoveAnimation } from "./move-animation";
import { formatMove } from "./notation";
import { render } from "./render";
import { getLegalMoves } from "./rules";
import {
  boardFlipped,
  isSameCell,
  markTerminalEffectShown,
  setBoardFlipped,
  SIDE_NAMES,
  state,
  terminalEffectShown,
} from "./store";
import type { Cell, MoveHint, Piece, PieceType } from "./types";
import {
  END_CHECKMATE,
  END_STALEMATE,
  PIECE_BISHOP,
  PIECE_KING,
  PIECE_QUEEN,
  PIECE_ROOK,
} from "./types";

// 长走棋子：可达格用箭头表示
const SLIDER_TYPES: readonly PieceType[] = [
  PIECE_ROOK,
  PIECE_BISHOP,
  PIECE_QUEEN,
];

function isSliderType(type: PieceType): boolean {
  return SLIDER_TYPES.includes(type);
}

let svgWrap: HTMLElement;
let markersEl: HTMLElement;
let piecesEl: HTMLElement;
let fxEl: HTMLElement;
let dropEl: HTMLElement;

function createLayer(className: string): HTMLElement {
  const el = document.createElement("div");
  el.className = `board__layer ${className}`;
  return el;
}

function refreshBoardSvg(): void {
  if (svgWrap) svgWrap.innerHTML = createBoardSvg(boardFlipped);
}

export function setupBoard(): void {
  boardEl.replaceChildren();

  svgWrap = createLayer("board__layer--board");
  refreshBoardSvg();
  boardEl.append(svgWrap);

  markersEl = createLayer("board__layer--markers");
  boardEl.append(markersEl);

  piecesEl = createLayer("board__layer--pieces");
  boardEl.append(piecesEl);

  fxEl = createLayer("board__layer--fx");
  boardEl.append(fxEl);

  dropEl = createLayer("board__layer--drop");
  boardEl.append(dropEl);
}

// 棋拖曳时需要按 id 找棋子元素
export function findPieceEl(pieceId: string): HTMLElement | null {
  return piecesEl.querySelector<HTMLElement>(pieceByIdSelector(pieceId));
}

// 拖曳落点框所在的层
export function getDropLayer(): HTMLElement {
  return dropEl;
}

export function createPieceEl(piece: Piece): HTMLElement {
  const label = getPieceLabel(piece.side, piece.type);
  const el = document.createElement("div");
  el.className = `piece piece--${piece.side}`;
  el.textContent = label;
  el.dataset.pieceId = piece.id;
  el.dataset.side = piece.side;
  el.dataset.type = piece.type;
  el.style.left = `${displayX(piece.col)}%`;
  el.style.top = `${displayY(piece.row)}%`;
  el.title = `${SIDE_NAMES[piece.side]}${PIECE_CN_NAMES[piece.type]}`;

  if (isSameCell(state.selected, piece)) {
    el.classList.add("piece--selected");
  }
  const captureMove = state.moves.find(
    (move) => move.capture && isSameCell(move, piece),
  );
  if (captureMove) {
    el.classList.add(
      captureMove.legal ? "piece--capture" : "piece--capture-forbidden",
    );
  }

  // 将杀：败方王用红叉锁死，替代普通将军的呼吸红圈
  const matedKing =
    piece.type === PIECE_KING &&
    state.endReason === END_CHECKMATE &&
    state.winner !== null &&
    piece.side !== state.winner;
  // 逼和：无子可动的王罩上灰网（和棋配色）
  const stalematedKing =
    piece.type === PIECE_KING &&
    state.endReason === END_STALEMATE &&
    piece.side === state.turn;
  if (matedKing) {
    el.classList.add("piece--mated");
    if (terminalEffectShown) el.classList.add("piece--mated--static");
    else markTerminalEffectShown();
  } else if (stalematedKing) {
    el.classList.add("piece--stalemated");
    el.classList.add("piece--stalemated--draw");
    if (terminalEffectShown) el.classList.add("piece--stalemated--static");
    else markTerminalEffectShown();
  } else if (
    piece.type === PIECE_KING &&
    piece.side === state.turn &&
    state.check
  ) {
    el.classList.add("piece--check");
  }
  if (state.lastMove && isSameCell(state.lastMove.to, piece)) {
    el.classList.add("piece--last");
  }
  applyMoveAnimation(el, piece);
  return el;
}

// 走法标记：长走棋子（车/象/后）用箭头串，其余棋子用圆点
function createDotEl(move: MoveHint): HTMLElement {
  const el = document.createElement("div");
  el.className = move.capture ? "marker marker--capture" : "marker";
  el.style.left = `${displayX(move.col)}%`;
  el.style.top = `${displayY(move.row)}%`;
  return el;
}

// 车/象/后的可达格：沿每条射线首尾相接排成一串箭头，每格一个箭头。
// 不是长走棋子时返回空数组（由调用方改用圆点）。
function createArrowEls(): HTMLElement[] {
  const selected = state.selected;
  if (!selected) return [];
  const piece = state.grid[selected.row]?.[selected.col];
  if (!piece || !isSliderType(piece.type)) return [];

  // 按射线方向分组：同一方向上的可达格依次相连
  const rays = new Map<string, MoveHint[]>();
  for (const move of state.moves) {
    if (!move.legal || move.capture) continue;
    const key = `${Math.sign(move.col - selected.col)},${Math.sign(
      move.row - selected.row,
    )}`;
    const ray = rays.get(key);
    if (ray) ray.push(move);
    else rays.set(key, [move]);
  }

  const els: HTMLElement[] = [];
  for (const ray of rays.values()) {
    // 由近及远排序，形成箭头串
    ray.sort(
      (a, b) =>
        (a.col - selected.col) ** 2 +
        (a.row - selected.row) ** 2 -
        ((b.col - selected.col) ** 2 + (b.row - selected.row) ** 2),
    );
    let prev: Cell = selected;
    for (const move of ray) {
      const el = createArrowElBetween(prev, move);
      if (el) els.push(el);
      prev = move;
    }
  }
  return els;
}

// 生成一根箭头：from 为箭头起点格，to 为箭头终点格
function createArrowElBetween(from: Cell, to: Cell): HTMLElement | null {
  // 第一根箭头从棋子边缘伸出，后面的箭头接在前一个可达格的中心
  const tailOffset = from === state.selected ? ARROW_TAIL_OFFSET : 0;
  const geo = arrowGeometry(from, to, tailOffset);
  const el = document.createElement("div");
  el.className = "move-arrow";
  el.style.left = `${geo.left}%`;
  el.style.top = `${geo.top}%`;
  el.style.width = `calc(var(--cell) * ${geo.length})`;
  el.style.transform = `translate(-50%, -50%) rotate(${geo.angle}deg)`;
  return el;
}

export function renderPieces(): void {
  const els: HTMLElement[] = [];
  for (const row of state.grid) {
    for (const piece of row) {
      if (piece) els.push(createPieceEl(piece));
    }
  }
  piecesEl.replaceChildren(...els);
}

export function renderMarkers(): void {
  const els: HTMLElement[] = [];

  // 上一步的起点：标记刚走的子原来的位置
  const lastMove = state.lastMove;
  if (lastMove) {
    const origin = document.createElement("div");
    origin.className = "origin-mark";
    origin.style.left = `${displayX(lastMove.from.col)}%`;
    origin.style.top = `${displayY(lastMove.from.row)}%`;
    origin.title = "上一步的起点";
    els.push(origin);
  }

  // 送将走法：叉号标记，仅提示不执行
  for (const move of state.moves) {
    if (move.legal) continue;
    const el = document.createElement("div");
    el.className = "marker marker--forbidden";
    el.title = "此走法会导致自家王被将军";
    el.style.left = `${displayX(move.col)}%`;
    el.style.top = `${displayY(move.row)}%`;
    els.push(el);
  }

  // 车/象/后的可达格用箭头串表示，其余棋子用圆点
  const arrows = createArrowEls();
  if (arrows.length > 0) {
    els.push(...arrows);
  } else {
    // 空格的走法标记；吃过路兵的目标格也是空格，需要保留标记
    els.push(
      ...state.moves
        .filter((move) => move.legal && (!move.capture || move.enPassant))
        .map((move) => createDotEl(move)),
    );
  }

  markersEl.replaceChildren(...els);
}

// 送将点位提示 + 「提示」推荐走法：共用特效层
export function renderAttackers(): void {
  const els: HTMLElement[] = [];
  const hint = state.hint;
  if (hint) {
    for (const attacker of hint.attackers) {
      const el = document.createElement("div");
      el.className = hint.pinned
        ? "attacker-ring attacker-ring--pinned"
        : "attacker-ring";
      el.style.left = `${displayX(attacker.col)}%`;
      el.style.top = `${displayY(attacker.row)}%`;
      els.push(el);
    }
  }
  els.push(...createSuggestionEls());
  fxEl.replaceChildren(...els);
}

// 「提示」推荐走法：起点虚线圈、落点实线圈 + 记谱标签
function createSuggestionEls(): HTMLElement[] {
  const suggestion = state.suggestion;
  if (!suggestion) return [];

  const from = document.createElement("div");
  from.className = "hint-ring hint-ring--from";
  from.style.left = `${displayX(suggestion.from.col)}%`;
  from.style.top = `${displayY(suggestion.from.row)}%`;

  const to = document.createElement("div");
  to.className = "hint-ring hint-ring--to";
  to.style.left = `${displayX(suggestion.to.col)}%`;
  to.style.top = `${displayY(suggestion.to.row)}%`;

  const els: HTMLElement[] = [from, to];
  const piece = state.grid[suggestion.from.row][suggestion.from.col];
  if (piece) {
    const legal = getLegalMoves(state.grid, piece, state);
    const match =
      legal.find(
        (move) =>
          move.col === suggestion.to.col &&
          move.row === suggestion.to.row &&
          move.promotion === suggestion.promotion,
      ) ??
      legal.find(
        (move) =>
          move.col === suggestion.to.col && move.row === suggestion.to.row,
      );
    if (match) {
      const text =
        formatMove(state.grid, state, suggestion.from, match)[
          state.notationStyle
        ];
      const label = document.createElement("div");
      label.className = "hint-label";
      label.style.left = `${displayX(suggestion.to.col)}%`;
      label.style.top = `${displayY(suggestion.to.row)}%`;
      label.textContent = `提示 ${text}`;
      els.push(label);
    }
  }
  return els;
}

// 点击送将点位后让被高亮的攻击者震动一下
export function shakeAttackers(): void {
  if (!state.hint) return;

  for (const ring of fxEl.querySelectorAll(".attacker-ring")) {
    ring.classList.add("is-shaking");
  }
  for (const attacker of state.hint.attackers) {
    const el = findPieceEl(attacker.id);
    if (el) el.classList.add("is-shaking");
  }
}

// 翻转棋盘视角：棋子、棋盘与坐标整体上下镜像，对局状态不变
export function toggleBoardFlip(): boolean {
  setBoardFlipped(!boardFlipped);
  closePieceMenu();
  // 编辑器按钮与「显示 → 翻转棋盘」共用同一状态
  boardFlipMenuItem.setAttribute(ARIA.checked, String(boardFlipped));
  refreshBoardSvg();
  render();
  return boardFlipped;
}
