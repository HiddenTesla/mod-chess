// 页面元素的统一入口：所有模块从这里取 DOM 引用。
import { SELECTOR } from "./constants";
import { requireElement } from "./dom";

export const boardEl = requireElement<HTMLElement>("#board");
export const boardSideTopEl = requireElement<HTMLElement>("#board-side-top");
export const boardSideBottomEl = requireElement<HTMLElement>(
  "#board-side-bottom",
);
export const gameEl = requireElement<HTMLElement>(".game");
export const gameMainEl = requireElement<HTMLElement>(".game__main");
export const boardColEl = requireElement<HTMLElement>(".game__board-col");
export const statusEl = requireElement<HTMLElement>("#status");
export const movesEl = requireElement<HTMLElement>("#moves");
export const movesStylesEl = requireElement<HTMLElement>("#moves-styles");
export const undoButton = requireElement<HTMLButtonElement>("#undo-button");
export const hintButton = requireElement<HTMLButtonElement>("#hint-button");
export const replayBackBtn =
  requireElement<HTMLButtonElement>("#replay-back");
export const replayForwardBtn =
  requireElement<HTMLButtonElement>("#replay-forward");
export const resultDetailEl = requireElement<HTMLElement>("#game-result");
export const faviconLink = requireElement<HTMLLinkElement>("#favicon");

export const fenDialog = requireElement<HTMLDialogElement>("#fen-dialog");
export const fenTitleEl = requireElement<HTMLElement>("#fen-title");
export const fenHintEl = requireElement<HTMLElement>("#fen-hint");
export const fenTextEl = requireElement<HTMLTextAreaElement>("#fen-text");
export const fenErrorEl = requireElement<HTMLElement>("#fen-error");
export const fenResultEl = requireElement<HTMLElement>("#fen-result");
export const fenCheckBtn = requireElement<HTMLButtonElement>("#fen-check");
export const fenFormatsEl = requireElement<HTMLElement>("#fen-formats");
export const fenConfirmBtn = requireElement<HTMLButtonElement>("#fen-confirm");

export const importDialog = requireElement<HTMLDialogElement>("#import-dialog");
export const importTextEl = requireElement<HTMLTextAreaElement>("#import-text");
export const importErrorEl = requireElement<HTMLElement>("#import-error");
export const importResultEl = requireElement<HTMLElement>("#import-result");
export const importCheckBtn =
  requireElement<HTMLButtonElement>("#import-check");
export const importConfirmBtn =
  requireElement<HTMLButtonElement>("#import-confirm");

export const editPanel = requireElement<HTMLElement>("#edit-panel");
export const editPalettesEl = requireElement<HTMLElement>(
  ".edit-panel__palettes",
);
export const editPaletteWhite = requireElement<HTMLElement>(
  "#edit-palette-white",
);
export const editPaletteBlack = requireElement<HTMLElement>(
  "#edit-palette-black",
);
export const editEraseBtn = requireElement<HTMLButtonElement>("#edit-erase");
export const editClearBtn = requireElement<HTMLButtonElement>("#edit-clear");
export const editInitialBtn = requireElement<HTMLButtonElement>(
  "#edit-initial",
);
export const editFlipBtn = requireElement<HTMLButtonElement>("#edit-flip");
export const editSwapBtn = requireElement<HTMLButtonElement>("#edit-swap");
export const boardFlipMenuItem = requireElement<HTMLElement>(
  SELECTOR.flipBoardItem,
);
export const editFenInput = requireElement<HTMLInputElement>("#edit-fen");
export const editLoadFenBtn = requireElement<HTMLButtonElement>(
  "#edit-load-fen",
);
export const editWarningEl = requireElement<HTMLElement>("#edit-warning");
export const editNoticeEl = requireElement<HTMLElement>("#edit-notice");
export const editCancelBtn = requireElement<HTMLButtonElement>("#edit-cancel");
export const editDoneBtn = requireElement<HTMLButtonElement>("#edit-done");
export const editTurnButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>(SELECTOR.editTurn),
);

export const confirmDialog = requireElement<HTMLDialogElement>(
  "#confirm-dialog",
);
export const confirmMessageEl = requireElement<HTMLElement>(
  "#confirm-message",
);
export const newGameDialog = requireElement<HTMLDialogElement>(
  "#new-game-dialog",
);
export const newGameAiEl = requireElement<HTMLElement>("#new-game-ai");
export const aiDialog = requireElement<HTMLDialogElement>("#ai-dialog");
export const aiOptionsEl = requireElement<HTMLElement>("#ai-options");
export const hintLevelEl = requireElement<HTMLElement>("#ai-hint");

export const promotionDialog = requireElement<HTMLDialogElement>(
  "#promotion-dialog",
);
export const promotionOptionsEl = requireElement<HTMLElement>(
  "#promotion-options",
);
export const promotionHintEl = requireElement<HTMLElement>("#promotion-hint");
