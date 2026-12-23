// 棋谱面板：按回合渲染着法，并提供记谱方式切换按钮。
import { ARIA } from "./constants";
import { movesEl, movesStylesEl } from "./elements";
import {
  NOTATION_STYLE_NAMES,
  NOTATION_STYLES,
  formatHistory,
  type FormattedMove,
  type NotationStyle,
} from "./notation";
import { state } from "./store";
import { SIDE_BLACK, SIDE_WHITE } from "./types";
import type { MoveRecord, Side } from "./types";

const movesStyleButtons: HTMLButtonElement[] = [];

// 棋谱渲染所需的完整着法列表。
// 回放时 state.history 只到当前步，这里用缓存的全量棋谱覆盖，
// 以便点击列表中的任意一步（也包括当前步之后的着法）。
export interface MovesView {
  history: MoveRecord[];
  moves: FormattedMove[];
  // 当前回看的步数
  ply: number;
}

// 由回放模块提供；未接入回放时返回 null
let getReplayView: (() => MovesView | null) | null = null;

function createMoveEl(
  move: FormattedMove | undefined,
  side: Side,
  index: number,
  lastIndex: number,
  activePly: number | null,
): HTMLElement {
  const el = document.createElement("span");
  el.className = `moves__san moves__san--${side}`;
  if (!move) return el;

  el.textContent = move[state.notationStyle];
  el.dataset.uci = move.uci;
  // 点击回看时传给回放的步数：这步棋走完之后的步数
  el.dataset.ply = String(index + 1);
  el.title = "点击回看此步";
  if (index === lastIndex) el.classList.add("is-latest");
  if (activePly === index + 1) el.classList.add("is-current");
  return el;
}

// 该回合白方没有着法（黑方先行）时的占位符
function createGapEl(): HTMLElement {
  const el = document.createElement("span");
  el.className = "moves__san moves__gap";
  el.textContent = "…";
  el.title = "本回合白方未走子";
  return el;
}

// 棋谱：白、黑各一列，每行一个回合。
// 黑方先行时首回合左列留空，黑方着法仍在右列。
export function renderMoves(): void {
  const view = getReplayView?.() ?? null;
  const history = view ? view.history : state.history;
  const moves = view ? view.moves : formatHistory(history, state.grid);
  const activePly = view ? view.ply : null;

  // 按行棋方落位：白方开新回合，黑方补到当前回合的右列
  const rounds: { white?: number; black?: number }[] = [];
  for (let i = 0; i < history.length; i += 1) {
    const last = rounds[rounds.length - 1];
    if (history[i].side === SIDE_WHITE) {
      rounds.push({ white: i });
    } else if (last && last.black === undefined) {
      last.black = i;
    } else {
      rounds.push({ black: i });
    }
  }

  const pick = (index: number | undefined): FormattedMove | undefined =>
    index === undefined ? undefined : moves[index];

  const rows: HTMLElement[] = rounds.map((round, rowIndex) => {
    const row = document.createElement("li");
    row.className = "moves__row";

    const no = document.createElement("span");
    no.className = "moves__no";
    no.textContent = `${rowIndex + 1}.`;
    row.append(no);

    const lastIndex = history.length - 1;
    row.append(
      round.white === undefined
        ? createGapEl()
        : createMoveEl(
            pick(round.white),
            SIDE_WHITE,
            round.white,
            lastIndex,
            activePly,
          ),
    );
    row.append(
      createMoveEl(
        pick(round.black),
        SIDE_BLACK,
        round.black ?? -1,
        lastIndex,
        activePly,
      ),
    );
    return row;
  });

  if (rows.length === 0) {
    const empty = document.createElement("li");
    empty.className = "moves__empty";
    empty.textContent = "尚无着法";
    rows.push(empty);
  }

  movesEl.replaceChildren(...rows);
  // 回放时把当前步滚进视野，否则跟随最新一步
  if (view) scrollPlyIntoView();
  else movesEl.scrollTop = movesEl.scrollHeight;
}

// 把回放中的当前步滚动到棋谱可视区域（第 0 步时回到顶部）
function scrollPlyIntoView(): void {
  const current = movesEl.querySelector<HTMLElement>(".moves__san.is-current");
  const row = current?.closest<HTMLElement>("li");
  if (!row) {
    movesEl.scrollTop = 0;
    return;
  }

  const box = movesEl.getBoundingClientRect();
  const rect = row.getBoundingClientRect();
  if (rect.top < box.top) movesEl.scrollTop -= box.top - rect.top;
  else if (rect.bottom > box.bottom) movesEl.scrollTop += rect.bottom - box.bottom;
}

// 记谱方式切换按钮（SAN / UCI / 中文）
export function setupNotationStyles(
  onSelect: (style: NotationStyle) => void,
): void {
  for (const style of NOTATION_STYLES) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "moves__style";
    button.dataset.notation = style;
    button.textContent = NOTATION_STYLE_NAMES[style];
    button.addEventListener("click", () => onSelect(style));
    movesStyleButtons.push(button);
  }
  movesStylesEl.replaceChildren(...movesStyleButtons);
}

// 同步记谱方式按钮的按下状态
export function syncNotationButtons(): void {
  for (const button of movesStyleButtons) {
    const active = button.dataset.notation === state.notationStyle;
    button.setAttribute(ARIA.pressed, String(active));
  }
}

// 点击棋谱回看：步数交给回放模块，完整棋谱由回放模块提供
export function setupMovesReplay(
  onSelect: (ply: number) => void,
  getView: () => MovesView | null,
): void {
  getReplayView = getView;
  movesEl.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const moveEl = target.closest<HTMLElement>(".moves__san[data-ply]");
    if (!moveEl) return;
    const ply = Number(moveEl.dataset.ply);
    if (!Number.isInteger(ply)) return;
    onSelect(ply);
  });
}
