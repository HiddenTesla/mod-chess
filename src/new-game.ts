// 新的一局：人机设置对话框与局面重置。
import { cancelAi, cancelHint, maybeRunAi } from "./ai-turn";
import { createAiEditor } from "./ai-ui";
import { createInitialPosition } from "./board";
import { deactivateEdit } from "./edit-mode";
import { newGameAiEl, newGameDialog } from "./elements";
import { clearHintTimer } from "./hint-hover";
import { cancelMoveAnimation } from "./move-animation";
import { render } from "./render";
import { discardReplay } from "./replay";
import { createGrid, getPositionKey, initialCastling } from "./rules";
import { resetTerminalEffect, state, syncBoardFlipForAi } from "./store";
import type { GameState } from "./store";
import { SIDE_WHITE } from "./types";
import type { AiConfig, CastlingRights, Cell } from "./types";

const newGameAi = createAiEditor(newGameAiEl);

export function resetGame(ai: AiConfig = state.ai): void {
  clearHintTimer();
  cancelAi();
  cancelHint();
  cancelMoveAnimation();
  resetTerminalEffect();
  deactivateEdit();
  discardReplay();
  const grid = createGrid(createInitialPosition());
  const castling: CastlingRights = initialCastling();
  const enPassant: Cell | null = null;
  Object.assign(state, {
    grid,
    turn: SIDE_WHITE,
    selected: null,
    moves: [],
    lastMove: null,
    check: false,
    winner: null,
    endReason: null,
    hint: null,
    history: [],
    // 记谱方式是界面偏好，重新开局时保留
    notationStyle: state.notationStyle,
    // 人机设置同样在重新开局时保留（可在新一局对话框中修改）
    ai: {
      white: { ...ai.white },
      black: { ...ai.black },
    },
    thinking: null,
    // 提示等级是界面偏好，也保留
    hintLevel: state.hintLevel,
    suggestion: null,
    replay: null,
    castling,
    enPassant,
    halfmoveClock: 0,
    fullmoveNumber: 1,
    // 开局前的局面键（之后每走一手由 makeMove 追加）
    positionKeys: [getPositionKey(grid, SIDE_WHITE, castling, enPassant)],
    // 行棋动画等级同样是界面偏好
    animationLevel: state.animationLevel,
    // 音效开关同样是界面偏好
    soundEnabled: state.soundEnabled,
  } satisfies GameState);
  // AI 执白、玩家执黑时，新开局自动切为白上黑下的视角
  syncBoardFlipForAi(state.ai);
  render();
  maybeRunAi();
}

// 新的一局：先弹出人机设置对话框，确认后再重置对局
export function openNewGameDialog(): void {
  newGameAi.render(state.ai);
  newGameDialog.returnValue = "";
  newGameDialog.showModal();
}

// 对话框确认「开始」后按所选人机设置开局
export function setupNewGameDialog(): void {
  newGameDialog.addEventListener("close", () => {
    if (newGameDialog.returnValue !== "start") return;
    resetGame(newGameAi.read());
  });
}
