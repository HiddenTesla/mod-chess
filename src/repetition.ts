// 重复局面（三次）判定所需的局面键重建。
import { cloneGrid, getPositionKey, undoRecordOnBoard } from "./rules";
import type { CastlingRights, Cell, Grid, MoveRecord, Side } from "./types";

export { getPositionKey };

// 从当前局面倒推每一手之后的局面键：keys[i] = 第 i 手走完时的局面（keys[0] = 开局前）
export function buildPositionKeys(
  history: MoveRecord[],
  grid: Grid,
  turn: Side,
  castling: CastlingRights,
  enPassant: Cell | null,
): string[] {
  const keys: string[] = new Array<string>(history.length + 1);
  const board = cloneGrid(grid);
  keys[history.length] = getPositionKey(board, turn, castling, enPassant);

  for (let i = history.length - 1; i >= 0; i--) {
    const record = history[i];
    undoRecordOnBoard(board, record);
    keys[i] = getPositionKey(
      board,
      record.side,
      record.castlingBefore,
      record.enPassantBefore,
    );
  }

  return keys;
}

export function countPositionOccurrences(keys: string[], key: string): number {
  let count = 0;
  for (const candidate of keys) {
    if (candidate === key) count += 1;
  }
  return count;
}
