// AI 搜索 Worker：在主线程之外计算着法，避免思考时界面卡顿。
import { findBestMove } from "./ai";
import type { AiRequest, AiResponse } from "./ai";

// Worker 全局对象：tsconfig 使用 DOM lib，这里以最小接口断言避免引入 webworker lib
const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<AiRequest>) => void) | null;
  postMessage: (message: AiResponse) => void;
};

workerScope.onmessage = (event) => {
  const { id, grid, side, castling, enPassant, level } = event.data;
  let move: AiResponse["move"] = null;
  try {
    move = findBestMove(grid, side, castling, enPassant, level);
  } catch {
    move = null;
  }
  workerScope.postMessage({ id, move });
};
