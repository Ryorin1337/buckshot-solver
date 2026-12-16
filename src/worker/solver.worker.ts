import { solve } from '../engine/solver';
import type { GameState, SolveResult } from '../engine/types';

export interface WorkerSolveRequest {
  requestId: number;
  state: GameState;
  nodeBudget?: number;
}

export interface WorkerSolveResponse {
  requestId: number;
  result?: SolveResult;
  error?: string;
}

self.onmessage = (event: MessageEvent<WorkerSolveRequest>) => {
  const { requestId, state, nodeBudget } = event.data;
  try {
    const result = solve(state, { nodeBudget });
    const response: WorkerSolveResponse = { requestId, result };
    self.postMessage(response);
  } catch (err) {
    const response: WorkerSolveResponse = {
      requestId,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(response);
  }
};
