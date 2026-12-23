// 棋谱导出：仅 FEN、FEN + 着法（UCI 坐标）、PGN（SAN 着法）。
import { toFen } from "./fen";
import { PIECE_LETTERS, cellToSquare, formatHistory } from "./notation";
import type { FormattedMove } from "./notation";
import { findStartPosition } from "./replay";
import { state } from "./store";
import { SIDE_WHITE } from "./types";
import type { MoveRecord } from "./types";

export const EXPORT_FORMATS = ["fen", "fen-moves", "pgn"] as const;

export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const EXPORT_FORMAT_NAMES: Record<ExportFormat, string> = {
  fen: "FEN",
  "fen-moves": "FEN + 着法",
  pgn: "PGN",
};

// 导出时用的着法坐标：g1f3、e7e8q（与导入的 FEN + moves 一致）
function moveToken(record: MoveRecord): string {
  const promo = record.promotion
    ? PIECE_LETTERS[record.promotion].toLowerCase()
    : "";
  return `${cellToSquare(record.from)}${cellToSquare(record.to)}${promo}`;
}

// 结果标记：白胜 1-0、黑胜 0-1、和棋 1/2-1/2、未结束 *
function resultToken(): string {
  if (state.winner) return state.winner === SIDE_WHITE ? "1-0" : "0-1";
  return state.endReason ? "1/2-1/2" : "*";
}

// 仅 FEN：当前局面
export function exportFen(): string {
  return toFen(state);
}

// FEN + 着法：从开局局面开始，附上全部着法（UCI 坐标）
export function exportFenMoves(): string {
  const start = findStartPosition(state.history, state);
  const fen = toFen(start);
  const tokens = state.history.map(moveToken);
  return tokens.length > 0 ? `${fen} moves ${tokens.join(" ")}` : fen;
}

// PGN 的回合行：白方开新回合，黑方补到当前回合；黑方先行时记作 “1. ... e5”
function pgnRows(
  history: MoveRecord[],
  moves: FormattedMove[],
  startNumber: number,
): string[] {
  const rows: { white?: string; black?: string }[] = [];

  for (let i = 0; i < history.length; i += 1) {
    const record = history[i];
    const token = moves[i]?.san ?? moveToken(record);
    const last = rows[rows.length - 1];
    if (record.side === SIDE_WHITE) {
      rows.push({ white: token });
    } else if (last && last.black === undefined) {
      last.black = token;
    } else {
      rows.push({ black: token });
    }
  }

  return rows.map((row, index) => {
    const no = startNumber + index;
    const white = row.white ?? "...";
    return row.black ? `${no}. ${white} ${row.black}` : `${no}. ${white}`;
  });
}

// PGN：FEN 标签 + SAN 着法，可直接粘贴回导入对话框
export function exportPgn(): string {
  const start = findStartPosition(state.history, state);
  const result = resultToken();
  const moves = formatHistory(state.history, state.grid);
  const rows = pgnRows(state.history, moves, start.fullmoveNumber);

  const lines = [
    `[Game "Chess"]`,
    `[FEN "${toFen(start)}"]`,
    `[Format "SAN"]`,
    `[Result "${result}"]`,
    "",
    ...rows,
  ];
  // 有着法时，着法与结果标记之间空一行
  if (rows.length > 0) lines.push("");
  lines.push(result);

  return lines.join("\n");
}

export function exportRecord(format: ExportFormat): string {
  switch (format) {
    case "fen-moves":
      return exportFenMoves();
    case "pgn":
      return exportPgn();
    default:
      return exportFen();
  }
}
