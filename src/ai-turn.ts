// 人机对战与「提示」：Worker 生命周期、AI 走子、推荐一步与人机设置对话框。
import { findBestMove } from "./ai";
import type { AiMove, AiRequest, AiResponse } from "./ai";
import { createAiEditor, createHintLevelEditor } from "./ai-ui";
import {
  aiDialog,
  aiOptionsEl,
  hintButton,
  hintLevelEl,
  replayBackBtn,
  replayForwardBtn,
  undoButton,
} from "./elements";
import { clearHintTimer } from "./hint-hover";
import { moveAnimationRemaining } from "./move-animation";
import { makeMove } from "./moves";
import { render } from "./render";
import { findLegalMove, getMoveHints } from "./rules";
import { evaluatePosition, isGameOver } from "./status";
import { cloneGrid, edit, state, syncBoardFlipForAi } from "./store";
import type {
  AiConfig,
  CastlingRights,
  Cell,
  Grid,
  Side,
} from "./types";

// AI 思考前的短暂延迟，让「思考中」状态先渲染出来
const AI_THINK_DELAY = 160;

interface AiPending {
  id: number;
  side: Side;
  grid: Grid;
  castling: CastlingRights;
  enPassant: Cell | null;
  level: number;
}

let aiWorker: Worker | null = null;
let aiWorkerFailed = false;
let aiInFlight = false;
let aiRequestId = 0;
let aiTimer = 0;
let aiPending: AiPending | null = null;

export function isAiSide(side: Side): boolean {
  return state.ai[side].enabled;
}

// 懒创建 Worker；失败时返回 null，调用方退回主线程计算
function getAiWorker(): Worker | null {
  if (aiWorker) return aiWorker;
  if (aiWorkerFailed) return null;
  try {
    const worker = new Worker(new URL("./ai-worker.ts", import.meta.url), {
      type: "module",
    });
    worker.addEventListener("message", (event: MessageEvent<AiResponse>) => {
      aiInFlight = false;
      hintInFlight = false;
      const pendingHint = hintPending;
      if (pendingHint && pendingHint.id === event.data.id) {
        hintPending = null;
        finishHint(pendingHint, event.data.move);
        return;
      }
      handleAiResult(event.data.id, event.data.move);
    });
    worker.addEventListener("error", () => {
      aiInFlight = false;
      hintInFlight = false;
      aiWorker = null;
      aiWorkerFailed = true;
      const hint = hintPending;
      if (hint) {
        hintPending = null;
        // Worker 不可用：改在主线程同步计算
        finishHint(
          hint,
          findBestMove(
            hint.grid,
            hint.side,
            hint.castling,
            hint.enPassant,
            hint.level,
          ),
        );
        return;
      }
      const pending = aiPending;
      if (!pending) return;
      handleAiResult(
        pending.id,
        findBestMove(
          pending.grid,
          pending.side,
          pending.castling,
          pending.enPassant,
          pending.level,
        ),
      );
    });
    aiWorker = worker;
    return worker;
  } catch {
    aiWorkerFailed = true;
    return null;
  }
}

// 取消进行中的思考（新局 / 悔棋 / 编辑 / 修改人机设置时）
export function cancelAi(): void {
  if (aiTimer) {
    window.clearTimeout(aiTimer);
    aiTimer = 0;
  }
  aiRequestId += 1;
  aiPending = null;
  if (aiInFlight) {
    aiInFlight = false;
    aiWorker?.terminate();
    aiWorker = null;
    aiWorkerFailed = false;
  }
  state.thinking = null;
}

function startAiTurn(): void {
  const side = state.turn;
  cancelHint();
  state.thinking = side;
  state.selected = null;
  state.moves = [];
  state.hint = null;
  state.suggestion = null;
  clearHintTimer();

  const id = aiRequestId + 1;
  aiRequestId = id;
  aiPending = {
    id,
    side,
    // 思考期间局面不得变化，用快照交给引擎
    grid: cloneGrid(state.grid),
    castling: { ...state.castling },
    enPassant: state.enPassant ? { ...state.enPassant } : null,
    level: state.ai[side].level,
  };
  render();

  // 等对手的行棋动画播完再开始思考，避免动画被 AI 的落子打断
  aiTimer = window.setTimeout(
    () => launchAiSearch(id),
    AI_THINK_DELAY + moveAnimationRemaining(),
  );
}

function launchAiSearch(id: number): void {
  aiTimer = 0;
  const pending = aiPending;
  if (!pending || pending.id !== id) return;

  const worker = getAiWorker();
  if (worker) {
    aiInFlight = true;
    const request: AiRequest = {
      id,
      grid: pending.grid,
      side: pending.side,
      castling: pending.castling,
      enPassant: pending.enPassant,
      level: pending.level,
    };
    worker.postMessage(request);
    return;
  }

  // 无 Worker：排到下一轮事件循环计算
  window.setTimeout(() => {
    const current = aiPending;
    if (!current || current.id !== id) return;
    handleAiResult(
      id,
      findBestMove(
        current.grid,
        current.side,
        current.castling,
        current.enPassant,
        current.level,
      ),
    );
  }, 0);
}

function handleAiResult(id: number, move: AiMove | null): void {
  if (id !== aiRequestId) return;
  const pending = aiPending;
  aiPending = null;
  if (!pending) return;
  state.thinking = null;

  if (edit.active || isGameOver() || state.turn !== pending.side) {
    render();
    return;
  }

  if (!move) {
    // 无合法着法：交给终局判定（将杀 / 逼和）
    evaluatePosition();
    render();
    return;
  }

  const piece = state.grid[move.from.row]?.[move.from.col];
  if (!piece || piece.side !== pending.side) {
    render();
    return;
  }

  // 双保险：AI 着法必须是当前局面下的合法着法
  const legal = findLegalMove(
    state.grid,
    state,
    pending.side,
    move.from,
    move.to,
    move.promotion,
  );
  if (!legal) {
    render();
    return;
  }

  makeMove(move.from, move.to, move.promotion);
}

// 轮到 AI 且对局仍在进行时开始思考
export function maybeRunAi(): void {
  if (edit.active || isGameOver()) return;
  if (state.thinking) return;
  if (!isAiSide(state.turn)) return;
  startAiTurn();
}

// 应用人机设置（立即生效）
export function applyAiConfig(config: AiConfig): void {
  cancelAi();
  cancelHint();
  state.ai = {
    white: { ...config.white },
    black: { ...config.black },
  };
  // AI 执白、玩家执黑时，自动切为白上黑下的视角
  syncBoardFlipForAi(state.ai);
  render();
  maybeRunAi();
}

// 主界面直接切换某一方的人类 / AI
export function setSideAi(side: Side, enabled: boolean): void {
  if (state.ai[side].enabled === enabled) return;
  const next: AiConfig = {
    white: { ...state.ai.white },
    black: { ...state.ai.black },
  };
  next[side].enabled = enabled;
  applyAiConfig(next);
}

// ---------- 提示：AI 推荐一步，但不落子 ----------

interface HintRequestState {
  id: number;
  side: Side;
  grid: Grid;
  castling: CastlingRights;
  enPassant: Cell | null;
  level: number;
}

let hintRequestId = 0;
let hintInFlight = false;
let hintPending: HintRequestState | null = null;

// 取消尚未返回的提示（新局 / 悔棋 / 落子 / 编辑 / 修改难度时）
export function cancelHint(): void {
  hintRequestId += 1;
  hintPending = null;
  if (hintInFlight) {
    hintInFlight = false;
    aiWorker?.terminate();
    aiWorker = null;
    aiWorkerFailed = false;
  }
}

export function requestHint(): void {
  if (edit.active || isGameOver()) return;
  if (state.thinking || isAiSide(state.turn)) return;
  if (hintPending) return;

  const id = hintRequestId + 1;
  hintRequestId = id;
  hintPending = {
    id,
    side: state.turn,
    // 与 AI 走子使用同一套引擎，只是不把结果应用到棋盘
    grid: cloneGrid(state.grid),
    castling: { ...state.castling },
    enPassant: state.enPassant ? { ...state.enPassant } : null,
    level: state.hintLevel,
  };

  clearHintTimer();
  state.hint = null;
  state.suggestion = null;
  state.selected = null;
  state.moves = [];
  render();

  window.setTimeout(() => launchHintSearch(id), 0);
}

function launchHintSearch(id: number): void {
  const pending = hintPending;
  if (!pending || pending.id !== id) return;

  const worker = getAiWorker();
  if (worker) {
    hintInFlight = true;
    const request: AiRequest = {
      id,
      grid: pending.grid,
      side: pending.side,
      castling: pending.castling,
      enPassant: pending.enPassant,
      level: pending.level,
    };
    worker.postMessage(request);
    return;
  }

  window.setTimeout(() => {
    const current = hintPending;
    if (!current || current.id !== id) return;
    finishHint(
      current,
      findBestMove(
        current.grid,
        current.side,
        current.castling,
        current.enPassant,
        current.level,
      ),
    );
  }, 0);
}

function finishHint(pending: HintRequestState, move: AiMove | null): void {
  if (pending.id !== hintRequestId) return;
  hintPending = null;

  if (
    edit.active ||
    isGameOver() ||
    state.thinking ||
    state.turn !== pending.side
  ) {
    render();
    return;
  }

  if (!move) {
    render();
    return;
  }

  const piece = state.grid[move.from.row]?.[move.from.col];
  if (!piece || piece.side !== pending.side) {
    render();
    return;
  }

  // 只高亮，不落子：选中起点并标出推荐目标
  state.suggestion = {
    from: { col: move.from.col, row: move.from.row },
    to: { col: move.to.col, row: move.to.row },
    promotion: move.promotion,
  };
  state.selected = { col: move.from.col, row: move.from.row };
  state.moves = getMoveHints(state.grid, piece, state);
  state.hint = null;
  render();
}

// 是否有提示请求尚未返回（用于禁用「提示」按钮）
export function isHintPending(): boolean {
  return hintPending !== null;
}

// ---------- 人机设置 ----------

// 对话框里的修改只在点「确定」后生效（取消 / Esc 丢弃）
const aiSettingsEditor = createAiEditor(aiOptionsEl);

// 提示等级：与双方 AI 等级相互独立，同样在「确定」后生效
const hintLevelEditor = createHintLevelEditor(hintLevelEl);

export function openAiDialog(): void {
  aiSettingsEditor.render(state.ai);
  hintLevelEditor.render(state.hintLevel);
  aiDialog.returnValue = "";
  aiDialog.showModal();
}

// 对话框关闭时按返回值决定是否应用修改
export function setupAiDialog(): void {
  aiDialog.addEventListener("close", () => {
    if (aiDialog.returnValue !== "confirm") return;
    // 先写提示等级，再由 applyAiConfig 统一 cancelHint + render
    state.hintLevel = hintLevelEditor.read();
    applyAiConfig(aiSettingsEditor.read());
  });
}

// 按钮可用性：没有棋谱时不能悔棋；AI 思考或提示计算中禁用提示
export function updateControls(): void {
  undoButton.hidden = edit.active;
  // 回放期间这个按钮变成「返回当前」
  undoButton.textContent = state.replay ? "返回当前" : "悔棋";
  undoButton.title = state.replay
    ? "结束回放，回到当前局面（Esc）"
    : "悔棋（Ctrl+Z）";
  undoButton.disabled =
    edit.active || (state.replay === null && state.history.length === 0);

  hintButton.hidden = edit.active;
  hintButton.disabled =
    edit.active ||
    isGameOver() ||
    state.thinking !== null ||
    isAiSide(state.turn) ||
    hintPending !== null;
  hintButton.title = `提示：让 AI 推荐一步（等级 ${state.hintLevel}），不会落子`;

  // 回放导航：退一步 / 进一步。未回放时「退」从最后一步的前一步开始
  const canStepBack = state.replay
    ? state.replay.ply > 0
    : state.history.length > 0;
  replayBackBtn.hidden = edit.active;
  replayBackBtn.disabled = edit.active || !canStepBack;
  replayForwardBtn.hidden = edit.active;
  replayForwardBtn.disabled = edit.active || state.replay === null;
}
