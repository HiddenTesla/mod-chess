// 入口：装配各模块并注册页面事件。
import "./style.css";
import {
  applyAiConfig,
  cancelAi,
  maybeRunAi,
  openAiDialog,
  requestHint,
  setSideAi,
  setupAiDialog,
} from "./ai-turn";
import { setupBoard, toggleBoardFlip } from "./board-view";
import { applyBoardStyle, getStoredBoardStyleId } from "./board-style";
import { SELECTOR } from "./constants";
import {
  handleBoardPointerDown,
  handlePalettePointerDown,
  handlePointerEnd,
  handlePointerMove,
} from "./drag";
import {
  closePieceMenu,
  exitEditMode,
  handleFenConfirm,
  openFenDialog,
  openPieceMenu,
  setupEditPanel,
  setupPieceMenu,
  startEdit,
  updateEditLayout,
} from "./edit-mode";
import { setupUnloadGuard } from "./edit-validation";
import { exportRecord } from "./game-export";
import {
  checkGameRecord,
  importGameText,
  openImportDialog,
  setupImportDialog,
} from "./game-import";
import {
  boardEl,
  boardSideBottomEl,
  boardSideTopEl,
  editPalettesEl,
  fenConfirmBtn,
  hintButton,
  replayBackBtn,
  replayForwardBtn,
  undoButton,
} from "./elements";
import { applyFont, getStoredFontId } from "./fonts";
import { cellFromEvent } from "./geometry";
import {
  handleBoardClick,
  handleBoardLeave,
  handleBoardMove,
} from "./interaction";
import { setupMenuBar } from "./menu";
import { makeMove, setupPromotionDialog, undoMove } from "./moves";
import {
  setupMovesReplay,
  setupNotationStyles,
  syncNotationButtons,
} from "./moves-panel";
import {
  openNewGameDialog,
  resetGame,
  setupNewGameDialog,
} from "./new-game";
import type { NotationStyle } from "./notation";
import { render } from "./render";
import { buildPositionKeys } from "./repetition";
import { endReplay, getReplayView, previewPly } from "./replay";
import {
  setMoveAnimation,
  syncMoveAnimationMenu,
  syncSoundMenu,
  toggleSound,
} from "./settings";
import { unlockAudio } from "./sound";
import { evaluatePosition } from "./status";
import { edit, state } from "./store";
import { SIDE_BLACK, SIDE_WHITE } from "./types";

// 切换记谱方式：只影响显示，历史记录里不存文本
function setNotationStyle(style: NotationStyle): void {
  if (state.notationStyle === style) return;
  state.notationStyle = style;
  syncNotationButtons();
  // 整页重绘：提示标签按新记谱方式重新生成
  render();
}

setupEditPanel();
setupPieceMenu();
setupBoard();
setupPromotionDialog();
setupNotationStyles(setNotationStyle);
setupMovesReplay(previewPly, getReplayView);
setupAiDialog();
render();
syncNotationButtons();
maybeRunAi();

window.addEventListener("resize", updateEditLayout);
setupUnloadGuard();
// 首次用户交互时解锁音频（自动播放策略）
document.addEventListener("pointerdown", unlockAudio, {
  capture: true,
  once: true,
});
document.addEventListener("keydown", unlockAudio, { capture: true, once: true });

boardEl.addEventListener("click", handleBoardClick);
boardEl.addEventListener("mousemove", handleBoardMove);
boardEl.addEventListener("mouseleave", handleBoardLeave);
boardEl.addEventListener("pointerdown", handleBoardPointerDown);
editPalettesEl.addEventListener("pointerdown", handlePalettePointerDown);
document.addEventListener("pointermove", handlePointerMove);
document.addEventListener("pointerup", handlePointerEnd);
document.addEventListener("pointercancel", handlePointerEnd);
boardEl.addEventListener("contextmenu", (event) => {
  if (!edit.active) return;
  event.preventDefault();
  const cell = cellFromEvent(event);
  if (!cell) {
    closePieceMenu();
    return;
  }
  openPieceMenu(cell, event.clientX, event.clientY);
});
undoButton.addEventListener("click", () => {
  // 回放中这个按钮是「返回当前」
  if (state.replay) {
    endReplay();
    maybeRunAi();
    return;
  }
  undoMove();
});
// 回放导航：退一步 / 进一步（未回放时「退」从最后一步的前一步开始）
replayBackBtn.addEventListener("click", () => {
  if (state.replay) {
    previewPly(state.replay.ply - 1);
    return;
  }
  previewPly(state.history.length - 1);
});
replayForwardBtn.addEventListener("click", () => {
  if (!state.replay) return;
  previewPly(state.replay.ply + 1);
});
hintButton.addEventListener("click", requestHint);
for (const el of [boardSideTopEl, boardSideBottomEl]) {
  el.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLElement>(".board-side__mode");
    if (!button) return;
    const side = el.dataset.side;
    if (side !== SIDE_WHITE && side !== SIDE_BLACK) return;
    setSideAi(side, button.dataset.aiMode === "ai");
  });
}
fenConfirmBtn.addEventListener("click", handleFenConfirm);
setupNewGameDialog();
setupImportDialog();

document.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey)) return;
  if (event.key.toLowerCase() !== "z") return;
  // 对话框打开或编辑局面时不拦截
  if (edit.active) return;
  if (document.querySelector("dialog[open]")) return;
  event.preventDefault();
  // 回放中先回到实时对局
  if (state.replay) {
    endReplay();
    maybeRunAi();
    return;
  }
  undoMove();
});

// 回放：Esc 返回实时对局，←/→ 逐步回看
document.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (document.querySelector("dialog[open]")) return;
  if (document.querySelector(SELECTOR.openMenubarItem)) return;

  const replay = state.replay;
  if (!replay) {
    // 未进入回放时，← 从最后一步的前一步开始回看
    if (event.key === "ArrowLeft" && !edit.active && state.history.length > 0) {
      event.preventDefault();
      previewPly(state.history.length - 1);
    }
    return;
  }

  if (event.key === "Escape") {
    event.preventDefault();
    endReplay();
    maybeRunAi();
    return;
  }
  if (event.key === "ArrowLeft") {
    event.preventDefault();
    previewPly(replay.ply - 1);
    return;
  }
  if (event.key === "ArrowRight") {
    event.preventDefault();
    previewPly(replay.ply + 1);
  }
});

applyFont(getStoredFontId());
applyBoardStyle(getStoredBoardStyleId());
setupMenuBar({
  undo: undoMove,
  newGame: openNewGameDialog,
  aiSettings: openAiDialog,
  editPosition: startEdit,
  exportFen: () => openFenDialog("export"),
  importGame: openImportDialog,
  flipBoard: toggleBoardFlip,
  setMoveAnimation,
  toggleSound,
});
syncMoveAnimationMenu();
syncSoundMenu();

if (import.meta.env.DEV) {
  // 开发期调试入口，便于构造将死 / 逼和局面
  Object.assign(window, {
    __chess: {
      state,
      render,
      evaluatePosition,
      resetGame,
      undoMove,
      makeMove,
      // 摆好自定义局面后重建局面键（测试用）
      syncPositionKeys: () => {
        state.positionKeys = buildPositionKeys(
          state.history,
          state.grid,
          state.turn,
          state.castling,
          state.enPassant,
        );
      },
      startEdit,
      exitEditMode,
      toggleBoardFlip,
      applyAiConfig,
      cancelAi,
      requestHint,
      setMoveAnimation,
      toggleSound,
      previewPly,
      endReplay,
      importGame: importGameText,
      checkRecord: checkGameRecord,
      exportRecord,
    },
  });
}
