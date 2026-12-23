// 棋谱导入：识别文本格式（PGN / FEN + moves / 仅着法 / 纯 FEN / startpos），
// 支持 UCI 坐标、长代数坐标与 SAN 标准代数记谱，重演着法得到完整对局。
import { cancelAi, cancelHint, maybeRunAi } from "./ai-turn";
import { createInitialPosition } from "./board";
import { deactivateEdit } from "./edit-mode";
import {
  importCheckBtn,
  importConfirmBtn,
  importDialog,
  importErrorEl,
  importResultEl,
  importTextEl,
} from "./elements";
import { parseFen, toFen } from "./fen";
import type { FenState } from "./fen";
import { clearHintTimer } from "./hint-hover";
import { cancelMoveAnimation } from "./move-animation";
import { squareToCell } from "./notation";
import { render } from "./render";
import { discardReplay } from "./replay";
import {
  applyMove,
  createGrid,
  getAllLegalMoves,
  getGameStatus,
  initialCastling,
} from "./rules";
import type { GameContext } from "./rules";
import { evaluatePosition } from "./status";
import { buildPositionKeys, countPositionOccurrences } from "./repetition";
import {
  cloneGrid,
  END_REASONS,
  resetTerminalEffect,
  SIDE_NAMES,
  state,
} from "./store";
import {
  PIECE_BISHOP,
  PIECE_KING,
  PIECE_KNIGHT,
  PIECE_PAWN,
  PIECE_QUEEN,
  PIECE_ROOK,
  SIDE_WHITE,
} from "./types";
import type {
  CastlingRights,
  Cell,
  Grid,
  Move,
  MoveRecord,
  Piece,
  PieceType,
  Side,
} from "./types";

// 开局局面（startpos）
const DEFAULT_START_FEN = toFen({
  grid: createGrid(createInitialPosition()),
  turn: SIDE_WHITE,
  castling: initialCastling(),
  enPassant: null,
  halfmoveClock: 0,
  fullmoveNumber: 1,
});

// 识别出的棋谱格式
export const RECORD_FORMATS = [
  "fen-moves",
  "startpos-moves",
  "moves",
  "fen",
  "pgn",
] as const;

export type RecordFormat = (typeof RECORD_FORMATS)[number];

export interface GameRecord {
  format: RecordFormat;
  startFen: string;
  startTurn: Side;
  moveTokens: string[];
  // 重演后的完整局面、权益与棋谱
  finalGrid: Grid;
  finalTurn: Side;
  finalCastling: CastlingRights;
  finalEnPassant: Cell | null;
  finalHalfmoveClock: number;
  finalFullmoveNumber: number;
  history: MoveRecord[];
}

export type ParseRecordResult =
  | { ok: true; record: GameRecord }
  | { ok: false; error: string };

// 统一空白：全角空格、换行、制表符都当作分隔符
function normalize(text: string): string {
  return text
    .replace(/\u3000/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// 形如 "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" 的 FEN
function isFenLike(text: string): boolean {
  const fields = text.split(" ");
  if (fields.length < 2) return false;
  return fields[0].split("/").length === 8;
}

const PGN_TAG = /\[\s*([A-Za-z][A-Za-z0-9_]*)\s+"([^"]*)"\s*\]/g;
const PGN_RESULT = /^(?:1-0|0-1|1\/2-1\/2|\*)$/;

function looksLikePgn(input: string): boolean {
  return /\[\s*[A-Za-z][A-Za-z0-9_]*\s+"/.test(input);
}

const PIECE_BY_LETTER: Record<string, PieceType> = {
  K: PIECE_KING,
  Q: PIECE_QUEEN,
  R: PIECE_ROOK,
  B: PIECE_BISHOP,
  N: PIECE_KNIGHT,
  P: PIECE_PAWN,
};

const PROMO_BY_LETTER: Record<string, PieceType> = {
  q: PIECE_QUEEN,
  r: PIECE_ROOK,
  b: PIECE_BISHOP,
  n: PIECE_KNIGHT,
};

interface ResolvedMove {
  from: Cell;
  piece: Piece;
  move: Move;
}

type ResolveResult =
  | { ok: true; resolved: ResolvedMove }
  | { ok: false; error: string };

interface LegalCandidate {
  piece: Piece;
  move: Move;
}

// 从候选中按升变要求选一步：未指定升变时优先非升变，其次升后
function pickCandidate(
  candidates: LegalCandidate[],
  promotion: PieceType | null | undefined,
): ResolveResult {
  let filtered = candidates;
  if (promotion !== undefined && promotion !== null) {
    filtered = candidates.filter((item) => item.move.promotion === promotion);
  } else if (promotion === undefined) {
    const nonPromo = candidates.filter((item) => item.move.promotion === null);
    if (nonPromo.length > 0) {
      filtered = nonPromo;
    } else {
      const queen = candidates.filter(
        (item) => item.move.promotion === PIECE_QUEEN,
      );
      filtered = queen.length > 0 ? queen : candidates;
    }
  } else {
    // promotion === null：明确非升变；若只有升变走法，宽松处理为升后
    const nonPromo = candidates.filter((item) => item.move.promotion === null);
    if (nonPromo.length > 0) {
      filtered = nonPromo;
    } else {
      const queen = candidates.filter(
        (item) => item.move.promotion === PIECE_QUEEN,
      );
      filtered = queen.length > 0 ? queen : candidates;
    }
  }

  if (filtered.length === 1) {
    const item = filtered[0];
    return {
      ok: true,
      resolved: {
        from: { col: item.piece.col, row: item.piece.row },
        piece: item.piece,
        move: item.move,
      },
    };
  }
  if (filtered.length === 0) {
    return { ok: false, error: "不是合法的走法" };
  }
  return { ok: false, error: "着法有歧义，无法确定是哪一步" };
}

const UCI_RE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;
const LAN_RE =
  /^([KQRBNP]?)([a-h][1-8])[-x]([a-h][1-8])(?:=([QRBN]))?$/i;
const SAN_CASTLE_RE = /^(O-O-O|O-O|0-0-0|0-0)$/i;
const SAN_RE =
  /^([KQRBNP])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([QRBN]))?$/;

function stripSanSuffix(token: string): string {
  return token.replace(/[+#!?]+$/g, "");
}

function resolveMoveToken(
  grid: Grid,
  ctx: GameContext,
  rawToken: string,
): ResolveResult {
  const token = stripSanSuffix(rawToken.trim());
  if (!token) return { ok: false, error: "着法为空" };
  const legal = getAllLegalMoves(grid, ctx.turn, ctx);

  // 1) UCI 坐标：e2e4、e7e8q
  const lower = token.toLowerCase();
  const uci = UCI_RE.exec(lower);
  if (uci) {
    const from = squareToCell(uci[1]);
    const to = squareToCell(uci[2]);
    if (!from || !to) return { ok: false, error: "坐标超出棋盘" };
    const promotion = uci[3] ? PROMO_BY_LETTER[uci[3]] : undefined;
    const candidates = legal.filter(
      (item) =>
        item.piece.col === from.col &&
        item.piece.row === from.row &&
        item.move.col === to.col &&
        item.move.row === to.row,
    );
    if (candidates.length === 0) {
      return { ok: false, error: "不是合法的走法" };
    }
    return pickCandidate(candidates, promotion);
  }

  // 2) 长代数坐标：e2-e4、Ng1-f3、e2xe4
  const lan = LAN_RE.exec(token);
  if (lan) {
    const from = squareToCell(lan[2]);
    const to = squareToCell(lan[3]);
    if (!from || !to) return { ok: false, error: "坐标超出棋盘" };
    const pieceType = lan[1]
      ? PIECE_BY_LETTER[lan[1].toUpperCase()]
      : PIECE_PAWN;
    const promotion = lan[4]
      ? PROMO_BY_LETTER[lan[4].toLowerCase()]
      : undefined;
    const candidates = legal.filter(
      (item) =>
        item.piece.type === pieceType &&
        item.piece.col === from.col &&
        item.piece.row === from.row &&
        item.move.col === to.col &&
        item.move.row === to.row,
    );
    if (candidates.length === 0) {
      return { ok: false, error: "不是合法的走法" };
    }
    return pickCandidate(candidates, promotion);
  }

  // 3) SAN 标准代数记谱
  if (SAN_CASTLE_RE.test(token)) {
    const castle = token.toUpperCase().startsWith("O-O-O")
      ? "queenside"
      : "kingside";
    const candidates = legal.filter((item) => item.move.castle === castle);
    if (candidates.length === 0) {
      return { ok: false, error: "当前不能王车易位" };
    }
    return pickCandidate(candidates, undefined);
  }

  const san = SAN_RE.exec(token);
  if (!san) return { ok: false, error: "无法识别的着法" };

  const pieceType = san[1] ? PIECE_BY_LETTER[san[1]] : PIECE_PAWN;
  const fromFile = san[2] ? "abcdefgh".indexOf(san[2]) : null;
  const fromRank = san[3] ? Number(san[3]) : null;
  const capture = san[4] === "x";
  const to = squareToCell(san[5]);
  if (!to) return { ok: false, error: "坐标超出棋盘" };
  const promotion = san[6]
    ? PROMO_BY_LETTER[san[6].toLowerCase()]
    : undefined;

  const candidates = legal.filter((item) => {
    if (item.piece.type !== pieceType) return false;
    if (item.move.col !== to.col || item.move.row !== to.row) return false;
    if (capture && !item.move.capture) return false;
    if (fromFile !== null && item.piece.col !== fromFile) return false;
    if (fromRank !== null && 8 - item.piece.row !== fromRank) return false;
    return true;
  });

  if (candidates.length === 0) {
    return { ok: false, error: "不是合法的走法" };
  }
  return pickCandidate(candidates, promotion);
}

interface ReplayResult {
  grid: Grid;
  turn: Side;
  castling: CastlingRights;
  enPassant: Cell | null;
  halfmoveClock: number;
  fullmoveNumber: number;
  history: MoveRecord[];
}

// 按着法依次走子，同时生成 MoveRecord；任何一步不合法都返回错误
function replayMoves(
  start: FenState,
  moveTokens: string[],
): ({ ok: true } & ReplayResult) | { ok: false; error: string } {
  let grid = start.grid;
  let turn = start.turn;
  let castling = { ...start.castling };
  let enPassant = start.enPassant ? { ...start.enPassant } : null;
  let halfmoveClock = start.halfmoveClock;
  let fullmoveNumber = start.fullmoveNumber;
  const history: MoveRecord[] = [];

  for (let i = 0; i < moveTokens.length; i += 1) {
    const token = moveTokens[i];
    const ctx: GameContext = {
      turn,
      castling,
      enPassant,
      halfmoveClock,
      fullmoveNumber,
    };
    const resolved = resolveMoveToken(grid, ctx, token);
    if (!resolved.ok) {
      return {
        ok: false,
        error: `第 ${i + 1} 步（${token}）：${resolved.error}`,
      };
    }
    const { from, move } = resolved.resolved;
    const to: Cell = { col: move.col, row: move.row };
    const applied = applyMove(grid, ctx, from, to, move);
    history.push(applied.record);
    grid = applied.grid;
    turn = applied.next.turn;
    castling = applied.next.castling;
    enPassant = applied.next.enPassant;
    halfmoveClock = applied.next.halfmoveClock;
    fullmoveNumber = applied.next.fullmoveNumber;
  }

  return {
    ok: true,
    grid,
    turn,
    castling,
    enPassant,
    halfmoveClock,
    fullmoveNumber,
    history,
  };
}

function buildRecord(
  format: RecordFormat,
  start: FenState,
  moveTokens: string[],
  replay: ReplayResult,
): GameRecord {
  return {
    format,
    startFen: toFen(start),
    startTurn: start.turn,
    moveTokens,
    finalGrid: replay.grid,
    finalTurn: replay.turn,
    finalCastling: replay.castling,
    finalEnPassant: replay.enPassant,
    finalHalfmoveClock: replay.halfmoveClock,
    finalFullmoveNumber: replay.fullmoveNumber,
    history: replay.history,
  };
}

function isLikelyMoveToken(token: string): boolean {
  const stripped = stripSanSuffix(token);
  return (
    UCI_RE.test(stripped.toLowerCase()) ||
    LAN_RE.test(stripped) ||
    SAN_CASTLE_RE.test(stripped) ||
    SAN_RE.test(stripped)
  );
}

// PGN：只取 [FEN "…"] 标签与后面的着法，其余标签全部忽略
function parsePgnRecord(input: string): ParseRecordResult {
  const tags: { fen?: string } = {};
  const movetext = input.replace(
    PGN_TAG,
    (_match, key: string, value: string) => {
      if (key.toLowerCase() === "fen") tags.fen = value.trim();
      return " ";
    },
  );

  const parsedFen = parseFen(tags.fen ?? DEFAULT_START_FEN);
  if (!parsedFen.ok) {
    return { ok: false, error: `FEN 标签无效：${parsedFen.error}` };
  }

  let cleaned = movetext
    .replace(/\{[^}]*\}/g, " ")
    .replace(/;[^\n]*/g, " ")
    .replace(/\$\d+/g, " ");
  // 去除嵌套的变着括号
  let previous = "";
  while (previous !== cleaned) {
    previous = cleaned;
    cleaned = cleaned.replace(/\([^()]*\)/g, " ");
  }
  cleaned = cleaned.replace(/\d+\s*\.(?:\.\.)?/g, " ");

  const rawTokens = cleaned
    .trim()
    .split(/\s+/)
    .filter(
      (token) =>
        token.length > 0 && !PGN_RESULT.test(token) && !/^\.+$/.test(token),
    );

  const replay = replayMoves(parsedFen, rawTokens);
  if (!replay.ok) return replay;

  return {
    ok: true,
    record: buildRecord("pgn", parsedFen, rawTokens, replay),
  };
}

// 识别并解析棋谱文本。
export function parseGameRecord(input: string): ParseRecordResult {
  const text = normalize(input);
  if (!text) return { ok: false, error: "请先粘贴棋谱文本" };
  if (looksLikePgn(input)) return parsePgnRecord(input);

  // 允许只有着法的文本带回合编号（如 1. e4 e5 2. Nf3）
  const cleaned = text
    .replace(/\d+\.(?:\.\.)?/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const tokens = cleaned ? cleaned.split(" ") : [];
  if (tokens.length === 0) {
    return { ok: false, error: "请先粘贴棋谱文本" };
  }
  const movesIndex = tokens.findIndex(
    (token) => token.toLowerCase() === "moves",
  );
  const head = (movesIndex >= 0 ? tokens.slice(0, movesIndex) : tokens).slice();

  // 允许 UCI 风格的 position 前缀与 fen 前缀
  if (head[0]?.toLowerCase() === "position") head.shift();
  if (head[0]?.toLowerCase() === "fen") head.shift();

  const startpos = head.some((token) => token.toLowerCase() === "startpos");
  const fenText = startpos ? DEFAULT_START_FEN : head.join(" ");
  const moveTokens = movesIndex >= 0 ? tokens.slice(movesIndex + 1) : [];
  if (movesIndex >= 0 && moveTokens.length === 0) {
    return { ok: false, error: "moves 之后没有着法" };
  }

  let format: RecordFormat;
  let startFen: string;

  if (startpos) {
    startFen = DEFAULT_START_FEN;
    format = "startpos-moves";
  } else if (isFenLike(fenText)) {
    startFen = fenText;
    format = movesIndex < 0 ? "fen" : "fen-moves";
  } else if (movesIndex < 0 && tokens.every(isLikelyMoveToken)) {
    startFen = DEFAULT_START_FEN;
    format = "moves";
  } else {
    return {
      ok: false,
      error:
        "无法识别的棋谱格式：请使用 PGN、FEN + moves 着法、startpos moves 着法、只有着法或纯 FEN",
    };
  }

  const parsedFen = parseFen(startFen);
  if (!parsedFen.ok) return { ok: false, error: parsedFen.error };

  const tokensToPlay = format === "moves" ? tokens : moveTokens;
  const replay = replayMoves(parsedFen, tokensToPlay);
  if (!replay.ok) return replay;

  return {
    ok: true,
    record: buildRecord(format, parsedFen, tokensToPlay, replay),
  };
}

function cloneRecord(record: MoveRecord): MoveRecord {
  return {
    ...record,
    from: { ...record.from },
    to: { ...record.to },
    captured: record.captured ? { ...record.captured } : null,
    castlingBefore: { ...record.castlingBefore },
    enPassantBefore: record.enPassantBefore
      ? { ...record.enPassantBefore }
      : null,
  };
}

// 把导入的对局应用到当前界面：棋盘停在最后一手，棋谱可点击回看
export function applyGameRecord(record: GameRecord): void {
  clearHintTimer();
  cancelAi();
  cancelHint();
  cancelMoveAnimation();
  resetTerminalEffect();
  deactivateEdit();
  discardReplay();

  const last = record.history[record.history.length - 1];
  state.grid = cloneGrid(record.finalGrid);
  state.turn = record.finalTurn;
  state.castling = { ...record.finalCastling };
  state.enPassant = record.finalEnPassant
    ? { ...record.finalEnPassant }
    : null;
  state.halfmoveClock = record.finalHalfmoveClock;
  state.fullmoveNumber = record.finalFullmoveNumber;
  state.history = record.history.map(cloneRecord);
  state.lastMove = last
    ? { from: { ...last.from }, to: { ...last.to } }
    : null;
  state.selected = null;
  state.moves = [];
  state.hint = null;
  state.suggestion = null;
  state.check = false;
  state.winner = null;
  state.endReason = null;
  state.replay = null;
  // 按导入的棋谱重建局面键（供三次重复判定与后续对局使用）
  state.positionKeys = buildPositionKeys(
    state.history,
    state.grid,
    state.turn,
    state.castling,
    state.enPassant,
  );
  // 导入的棋谱用于复盘：双方都先交回人类，避免 AI 立刻续着，
  // 需要时可在棋盘上下标识里重新切回 AI（难度等级保留）
  state.ai = {
    white: { enabled: false, level: state.ai.white.level },
    black: { enabled: false, level: state.ai.black.level },
  };

  evaluatePosition();
  render();
  maybeRunAi();
}

const FORMAT_NAMES: Record<RecordFormat, string> = {
  "fen-moves": "FEN + 着法",
  "startpos-moves": "startpos + 着法",
  moves: "仅着法（从标准开局开始）",
  fen: "仅 FEN（没有着法）",
  pgn: "PGN（SAN 着法）",
};

// 最终局面的描述，判定口径与对局中的终局显示一致
function describeFinal(record: GameRecord): string {
  const result = getGameStatus(record.finalGrid, record.finalTurn, {
    castling: record.finalCastling,
    enPassant: record.finalEnPassant,
  });

  if (result.status === "draw") {
    return `和棋 · ${
      END_REASONS[
        result.reason === "insufficient" ? "insufficient" : "stalemate"
      ]
    }`;
  }
  if (result.status === "checkmate") {
    return `${SIDE_NAMES[result.winner]}胜 · ${END_REASONS.checkmate}`;
  }

  if (record.finalHalfmoveClock >= 100) {
    return `和棋 · ${END_REASONS.fifty}`;
  }

  const keys = buildPositionKeys(
    record.history,
    record.finalGrid,
    record.finalTurn,
    record.finalCastling,
    record.finalEnPassant,
  );
  const current = keys[keys.length - 1];
  if (current && countPositionOccurrences(keys, current) >= 3) {
    return `和棋 · ${END_REASONS.repetition}`;
  }

  return result.status === "check"
    ? `${SIDE_NAMES[record.finalTurn]}行棋 · 将军`
    : `${SIDE_NAMES[record.finalTurn]}行棋`;
}

// 起始局面的提醒：王数量不标准时给出提示（仍可解析）
function startWarnings(fen: string): string[] {
  const parsed = parseFen(fen);
  if (!parsed.ok) return [];

  const counts = { white: 0, black: 0 };
  for (const row of parsed.grid) {
    for (const piece of row) {
      if (piece?.type === PIECE_KING) counts[piece.side] += 1;
    }
  }

  const lines: string[] = [];
  if (counts.white !== 1) {
    lines.push(
      counts.white === 0
        ? "注意：起始局面没有白方王"
        : `注意：起始局面有 ${counts.white} 个白方王`,
    );
  }
  if (counts.black !== 1) {
    lines.push(
      counts.black === 0
        ? "注意：起始局面没有黑方王"
        : `注意：起始局面有 ${counts.black} 个黑方王`,
    );
  }
  return lines;
}

// 解析成功后的反馈文本（每行一条）
export function describeRecord(record: GameRecord): string[] {
  const black = record.history.filter((move) => move.side !== SIDE_WHITE).length;
  const white = record.history.length - black;
  const standard = record.startFen === DEFAULT_START_FEN;

  return [
    `✓ 可解析为对局：${FORMAT_NAMES[record.format]}`,
    `起始：${standard ? "标准开局" : "自定义局面"}，${
      SIDE_NAMES[record.startTurn]
    }先行`,
    `着法：共 ${record.history.length} 步（白 ${white} · 黑 ${black}）`,
    `结束：${describeFinal(record)}`,
    ...startWarnings(record.startFen),
  ];
}

// 只检查文本能否解析为对局，不改变当前棋局
export function checkGameRecord(
  text: string,
):
  | { ok: true; format: RecordFormat; plies: number; summary: string }
  | { ok: false; error: string } {
  const parsed = parseGameRecord(text);
  if (!parsed.ok) return parsed;
  return {
    ok: true,
    format: parsed.record.format,
    plies: parsed.record.history.length,
    summary: describeRecord(parsed.record).join("\n"),
  };
}

// 文本 → 导入，供对话框与调试入口共用
export function importGameText(
  text: string,
):
  | { ok: true; format: RecordFormat; plies: number }
  | { ok: false; error: string } {
  const parsed = parseGameRecord(text);
  if (!parsed.ok) return parsed;
  applyGameRecord(parsed.record);
  return {
    ok: true,
    format: parsed.record.format,
    plies: parsed.record.history.length,
  };
}

function clearImportMessages(): void {
  importErrorEl.textContent = "";
  importErrorEl.hidden = true;
  importResultEl.textContent = "";
  importResultEl.hidden = true;
}

function showImportError(message: string): void {
  clearImportMessages();
  importErrorEl.textContent = message;
  importErrorEl.hidden = false;
}

export function openImportDialog(): void {
  importTextEl.value = "";
  clearImportMessages();
  importDialog.returnValue = "";
  importDialog.showModal();
  importTextEl.focus();
}

// 「解析」：检查文本能否解析为对局，并把结果反馈在对话框里
export function handleImportCheck(): void {
  clearImportMessages();
  const result = checkGameRecord(importTextEl.value);
  if (!result.ok) {
    showImportError(result.error);
    return;
  }
  importResultEl.textContent = result.summary;
  importResultEl.hidden = false;
}

export function handleImportConfirm(): void {
  clearImportMessages();
  const result = importGameText(importTextEl.value);
  if (!result.ok) {
    showImportError(result.error);
    return;
  }
  importDialog.close("imported");
}

export function setupImportDialog(): void {
  importCheckBtn.addEventListener("click", handleImportCheck);
  importConfirmBtn.addEventListener("click", handleImportConfirm);
  // 修改文本后清掉上一次的解析反馈
  importTextEl.addEventListener("input", clearImportMessages);
  // Ctrl/⌘ + Enter 直接导入
  importTextEl.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    if (!(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    handleImportConfirm();
  });
}
