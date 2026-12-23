// 人机对战设置编辑器：每一方都可以选择人类 / AI，并单独设置难度。
// 新的一局对话框与「人机设置」对话框共用此实现。
import { DIFFICULTIES } from "./ai";
import { ARIA, CLASS_NAME } from "./constants";
import { SIDES } from "./types";
import type { AiConfig, AiSettings, Side } from "./types";

export interface AiEditor {
  render(config: AiConfig): void;
  read(): AiConfig;
}

const SIDE_LABELS: Record<Side, string> = {
  white: "白方",
  black: "黑方",
};

const DEFAULT_LEVEL = 4;

function cloneConfig(config: AiConfig): AiConfig {
  return {
    white: { ...config.white },
    black: { ...config.black },
  };
}

export function createAiEditor(
  container: HTMLElement,
  onChange?: (config: AiConfig) => void,
): AiEditor {
  const config: AiConfig = {
    white: { enabled: false, level: DEFAULT_LEVEL },
    black: { enabled: false, level: DEFAULT_LEVEL },
  };

  interface Row {
    modeButtons: Map<"human" | "ai", HTMLButtonElement>;
    level: HTMLSelectElement;
  }

  const rows = new Map<Side, Row>();

  const emit = (): void => {
    onChange?.(cloneConfig(config));
  };

  const sync = (): void => {
    for (const side of SIDES) {
      const row = rows.get(side);
      const settings = config[side];
      if (!row) continue;
      for (const [mode, button] of row.modeButtons) {
        const active = (mode === "ai") === settings.enabled;
        button.classList.toggle(CLASS_NAME.isActive, active);
        button.setAttribute(ARIA.pressed, String(active));
      }
      row.level.disabled = !settings.enabled;
      row.level.value = String(settings.level);
    }
  };

  const rowEls = SIDES.map((side) => {
    const rowEl = document.createElement("div");
    rowEl.className = "ai-row";
    rowEl.dataset.side = side;

    const label = document.createElement("span");
    label.className = `ai-row__side ai-row__side--${side}`;
    label.textContent = SIDE_LABELS[side];

    const modes = document.createElement("div");
    modes.className = "ai-row__modes";
    modes.setAttribute("role", "group");
    modes.setAttribute(ARIA.label, `${SIDE_LABELS[side]}对战方式`);

    const modeButtons = new Map<"human" | "ai", HTMLButtonElement>();
    for (const mode of ["human", "ai"] as const) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ai-row__mode";
      button.dataset.mode = mode;
      button.textContent = mode === "human" ? "人类" : "AI";
      button.addEventListener("click", () => {
        const settings: AiSettings = config[side];
        settings.enabled = mode === "ai";
        sync();
        emit();
      });
      modes.append(button);
      modeButtons.set(mode, button);
    }

    const level = document.createElement("select");
    level.className = "ai-row__level";
    level.setAttribute(ARIA.label, `${SIDE_LABELS[side]}难度`);
    for (const difficulty of DIFFICULTIES) {
      const option = document.createElement("option");
      option.value = String(difficulty.level);
      option.textContent = `${difficulty.level} · ${difficulty.name}`;
      option.title = difficulty.note;
      level.append(option);
    }
    level.addEventListener("change", () => {
      config[side].level = Number(level.value);
      emit();
    });

    rowEl.append(label, modes, level);
    rows.set(side, { modeButtons, level });
    return rowEl;
  });

  container.replaceChildren(...rowEls);

  return {
    render(next) {
      config.white = { ...next.white };
      config.black = { ...next.black };
      sync();
    },
    read() {
      return cloneConfig(config);
    },
  };
}

// 「提示」等级：只用于主界面的提示功能，与双方 AI 等级相互独立
export interface HintLevelEditor {
  render(level: number): void;
  read(): number;
}

export function createHintLevelEditor(
  container: HTMLElement,
  onChange?: (level: number) => void,
): HintLevelEditor {
  let level = DEFAULT_LEVEL;

  const rowEl = document.createElement("div");
  rowEl.className = "ai-row ai-row--hint";

  const label = document.createElement("span");
  label.className = "ai-row__side";
  label.textContent = "提示";

  const select = document.createElement("select");
  select.className = "ai-row__level";
  select.setAttribute(ARIA.label, "提示难度");
  for (const difficulty of DIFFICULTIES) {
    const option = document.createElement("option");
    option.value = String(difficulty.level);
    option.textContent = `${difficulty.level} · ${difficulty.name}`;
    option.title = difficulty.note;
    select.append(option);
  }
  select.addEventListener("change", () => {
    level = Number(select.value);
    onChange?.(level);
  });

  const note = document.createElement("span");
  note.className = "ai-row__note";
  note.textContent = "仅用于「提示」，不影响双方 AI";

  rowEl.append(label, select, note);
  container.replaceChildren(rowEl);

  return {
    render(next) {
      level = next;
      select.value = String(level);
    },
    read() {
      return level;
    },
  };
}
