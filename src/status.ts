// 对局状态：状态栏、终局说明、页面图标与白黑标识。
import { ARIA, CLASS_NAME } from "./constants";
import {
  boardFlipMenuItem,
  boardSideBottomEl,
  boardSideTopEl,
  faviconLink,
  resultDetailEl,
  statusEl,
} from "./elements";
import { countPositionOccurrences } from "./repetition";
import { getGameStatus, otherSide } from "./rules";
import { boardFlipped, edit, END_REASONS, SIDE_NAMES, state } from "./store";
import type { Side } from "./types";
import {
  END_CHECKMATE,
  END_FIFTY,
  END_INSUFFICIENT,
  END_REPETITION,
  END_STALEMATE,
  SIDE_BLACK,
  SIDE_WHITE,
} from "./types";

const DRAW_REASONS = new Set([
  END_STALEMATE,
  END_INSUFFICIENT,
  END_REPETITION,
  END_FIFTY,
]);

export function updateStatus(): void {
  if (edit.active) {
    statusEl.textContent = "编辑局面 · 左键放置/拖动，右键菜单";
    statusEl.dataset.turn = state.turn;
    statusEl.dataset.state = "edit";
    return;
  }

  const replay = state.replay;
  if (replay) {
    const phase = state.winner
      ? `${SIDE_NAMES[state.winner]}胜`
      : state.endReason
        ? "和棋"
        : `${SIDE_NAMES[state.turn]}行棋`;
    statusEl.textContent = `回放 ${replay.ply}/${replay.total} · ${phase}`;
    statusEl.dataset.turn =
      state.winner ?? (state.endReason ? "draw" : state.turn);
    statusEl.dataset.state = "replay";
    return;
  }

  if (state.thinking) {
    const level = state.ai[state.thinking].level;
    statusEl.textContent = `${SIDE_NAMES[state.thinking]}思考中…（等级 ${level}）`;
    statusEl.dataset.turn = state.thinking;
    statusEl.dataset.state = "thinking";
    return;
  }

  if (state.winner) {
    const reasonText = state.endReason
      ? ` · ${END_REASONS[state.endReason]}`
      : "";
    statusEl.textContent = `${SIDE_NAMES[state.winner]}胜${reasonText}`;
    statusEl.dataset.turn = state.winner;
    statusEl.dataset.state = "over";
    return;
  }

  if (state.endReason && DRAW_REASONS.has(state.endReason)) {
    statusEl.textContent = `和棋 · ${END_REASONS[state.endReason]}`;
    statusEl.dataset.turn = "draw";
    statusEl.dataset.state = "over";
    return;
  }

  statusEl.textContent = state.check
    ? `${SIDE_NAMES[state.turn]}行棋 · 将军`
    : `${SIDE_NAMES[state.turn]}行棋`;
  statusEl.dataset.turn = state.turn;
  statusEl.dataset.state = state.check ? "check" : "playing";
}

// 对局是否已结束（分出胜负、和棋或回放中），回放时同样不接受棋盘走子
export function isGameOver(): boolean {
  return state.endReason !== null || state.replay !== null;
}

// 终局说明：将杀、逼和、子力不足、三次重复与五十回合
function getResultDetail(): string | null {
  const { winner, endReason } = state;
  if (!endReason) return null;
  const loser: Side = winner ? otherSide(winner) : state.turn;
  switch (endReason) {
    case END_CHECKMATE:
      return `${SIDE_NAMES[loser]}被将死，无子可解`;
    case END_STALEMATE:
      return `${SIDE_NAMES[state.turn]}无子可动（逼和），判和`;
    case END_INSUFFICIENT:
      return "双方子力不足，无法将杀，判和";
    case END_REPETITION:
      return "同一局面出现三次，判和";
    case END_FIFTY:
      return "连续五十回合没有吃子或走兵，判和";
    default:
      return null;
  }
}

export function syncResult(): void {
  const detail = edit.active ? null : getResultDetail();
  resultDetailEl.hidden = detail === null;
  resultDetailEl.textContent = detail ?? "";
}

// 两张静态 SVG：白方行棋显示白王，黑方行棋显示黑王，这里只切换 href
const FAVICON_HREFS: Record<Side, string> = {
  white: `${import.meta.env.BASE_URL}favicon-white.svg`,
  black: `${import.meta.env.BASE_URL}favicon-black.svg`,
};

// 记住上次的图标，避免每帧重复写 href
let faviconSide: Side | null = null;

export function syncFavicon(): void {
  const side = state.turn;
  if (side === faviconSide) return;
  faviconSide = side;
  faviconLink.href = FAVICON_HREFS[side];
}

// 棋盘上下两端的白黑标识：翻转视角时对调，避免靠王的位置猜测朝向
export function syncSideLabels(): void {
  setSideLabel(boardSideTopEl, boardFlipped ? SIDE_WHITE : SIDE_BLACK);
  setSideLabel(boardSideBottomEl, boardFlipped ? SIDE_BLACK : SIDE_WHITE);
  // 勾选态以 boardFlipped 为准：人机设置可能自动翻转视角
  boardFlipMenuItem.setAttribute(ARIA.checked, String(boardFlipped));
}

// 棋盘上下标识：白黑位置随翻转对调，并同步该侧的人类/AI 切换
function setSideLabel(el: HTMLElement, side: Side): void {
  el.dataset.side = side;
  el.classList.toggle("board-side--white", side === SIDE_WHITE);
  el.classList.toggle("board-side--black", side === SIDE_BLACK);

  const nameEl = el.querySelector<HTMLElement>(".board-side__name");
  if (nameEl) nameEl.textContent = SIDE_NAMES[side];

  const modesEl = el.querySelector<HTMLElement>(".board-side__modes");
  if (modesEl) {
    modesEl.setAttribute(ARIA.label, `${SIDE_NAMES[side]}对战方式`);
    // 编辑与回放期间都隐藏人机切换，避免误改设置
    modesEl.hidden = edit.active || state.replay !== null;
  }

  const aiEnabled = state.ai[side].enabled;
  for (const button of el.querySelectorAll<HTMLButtonElement>(
    ".board-side__mode",
  )) {
    const isAi = button.dataset.aiMode === "ai";
    const active = isAi === aiEnabled;
    button.classList.toggle(CLASS_NAME.isActive, active);
    button.setAttribute(ARIA.pressed, String(active));
    button.title = isAi
      ? `${SIDE_NAMES[side]}由电脑走（等级 ${state.ai[side].level}）`
      : `${SIDE_NAMES[side]}由玩家走`;
  }
}

// 走完一步后判断：是否将军、是否无路可走（将杀 / 逼和），
// 以及子力不足、五十回合与三次重复的和棋判定。
export function evaluatePosition(): void {
  const result = getGameStatus(state.grid, state.turn, state);
  state.check = result.status === "check" || result.status === "checkmate";

  if (result.status === "draw") {
    state.winner = null;
    state.endReason =
      result.reason === END_INSUFFICIENT ? END_INSUFFICIENT : END_STALEMATE;
    return;
  }

  if (result.status === "checkmate") {
    state.winner = result.winner;
    state.endReason = END_CHECKMATE;
    return;
  }

  // 回放时 history 只是棋谱的一段，计步与局面键不对应，跳过自动判和
  if (state.replay === null) {
    if (state.halfmoveClock >= 100) {
      state.winner = null;
      state.endReason = END_FIFTY;
      return;
    }
    const keys = state.positionKeys;
    const current = keys[keys.length - 1];
    if (current && countPositionOccurrences(keys, current) >= 3) {
      state.winner = null;
      state.endReason = END_REPETITION;
      return;
    }
  }

  // 局面仍可继续：清除可能残留的终局标记
  state.winner = null;
  state.endReason = null;
}
