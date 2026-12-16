import { DEFAULT_NODE_BUDGET } from './constants';
import { getDealerStep } from './dealerAi';
import { evaluateHeuristic } from './heuristic';
import { getTrueSlot0LiveProb } from './probability';
import {
  getActionTransitions,
  getLegalPlayerActions,
  type ActionBranch,
} from './transition';
import type {
  GameState,
  OutcomeBranch,
  RankedAction,
  SolveOptions,
  SolveResult,
} from './types';

const EPS = 1e-12;

/** 迭代加深深度序列：先快速扫全所有动作的统一浅层深度，再逐步加深至完全精确求解 */
const DEPTH_SCHEDULE = [1, 2, 3, 4, 5, 6, 8, 12, 24, 64] as const;

interface DepthSearchResult {
  ev: number;
  /** true 表示该子树已求解至终局/换弹或精确 1.0 短路，完全无截断误差 */
  exact: boolean;
  /** true 表示在当前深度迭代中触及节点预算上限，本轮深度结果不完整 */
  budgetHit: boolean;
}

interface SearchContext {
  /** 持久精确缓存：严禁写入任何 truncated / 非 exact 结果 */
  exactMemo: Map<string, number>;
  /** 仅限当前一次 solve() 调用使用的临时深度缓存，不污染 exactMemo */
  depthMemo: Map<string, number>;
  budget: number;
  used: number;
}

/**
 * 紧凑无碰撞的状态序列化 Key（4 整数位打包，零中间字符串拼接，覆盖所有状态维度）。
 */
export function serializeState(s: GameState): string {
  const pi = s.playerItems;
  const di = s.dealerItems;
  const d0 = s.dealerSlot0 === 'unknown' ? 0 : s.dealerSlot0 === 'live' ? 1 : 2;

  const meta =
    (s.turn === 'player' ? 0 : 1) |
    (s.maxHp << 1) |
    (s.playerHp << 4) |
    (s.dealerHp << 7) |
    (s.live << 10) |
    (s.blank << 14) |
    (d0 << 18) |
    ((s.isInverted ? 1 : 0) << 20) |
    ((s.isSawed ? 1 : 0) << 21) |
    (s.dealerCuff << 22) |
    (s.playerCuff << 24);

  let knownBits = 0;
  const k = s.known;
  for (let i = 0; i < k.length; i++) {
    knownBits = (knownBits << 2) | k[i];
  }

  const pLo =
    pi.mag |
    (pi.saw << 4) |
    (pi.beer << 8) |
    (pi.cuff << 12) |
    (pi.cig << 16) |
    (pi.inv << 20) |
    (pi.adrenaline << 24);
  const pHi = pi.med | (pi.phone << 4);
  const pBits = pLo * 256 + pHi;

  const dLo =
    di.mag |
    (di.saw << 4) |
    (di.beer << 8) |
    (di.cuff << 12) |
    (di.cig << 16) |
    (di.inv << 20) |
    (di.adrenaline << 24);
  const dHi = di.med | (di.phone << 4);
  const dBits = dLo * 256 + dHi;

  return `${meta}:${knownBits}:${pBits}:${dBits}`;
}

/**
 * 深度受限 Expectimax 递归搜索：
 * - 只有 exact === true（未触发深度截断且未触发预算截断）的结果才允许写入 exactMemo；
 * - 深度截断但本层完整的结果仅写入本次 solve() 私有的 depthMemo，绝不污染持久缓存。
 */
function searchDepth(
  state: GameState,
  depth: number,
  ctx: SearchContext,
): DepthSearchResult {
  if (state.dealerHp <= 0) {
    return { ev: 1.0, exact: true, budgetHit: false };
  }
  if (state.playerHp <= 0) {
    return { ev: 0.0, exact: true, budgetHit: false };
  }
  if (state.live + state.blank === 0) {
    // 弹匣打空属于模型既定截断边界，估值确定且无预算截断误差
    return { ev: evaluateHeuristic(state), exact: true, budgetHit: false };
  }

  if (depth <= 0) {
    if (ctx.used >= ctx.budget) {
      return { ev: 0, exact: false, budgetHit: true };
    }
    ctx.used += 1;
    return { ev: evaluateHeuristic(state), exact: false, budgetHit: false };
  }

  const key = serializeState(state);
  const exactCached = ctx.exactMemo.get(key);
  if (exactCached !== undefined) {
    return { ev: exactCached, exact: true, budgetHit: false };
  }

  const depthKey = `${depth}|${key}`;
  const depthCached = ctx.depthMemo.get(depthKey);
  if (depthCached !== undefined) {
    return { ev: depthCached, exact: false, budgetHit: false };
  }

  if (ctx.used >= ctx.budget) {
    return { ev: 0, exact: false, budgetHit: true };
  }
  ctx.used += 1;

  if (state.turn === 'dealer') {
    const step = getDealerStep(state);
    let ev = 0;
    let allExact = true;

    for (let i = 0; i < step.branches.length; i++) {
      const b = step.branches[i];
      const res = searchDepth(b.nextState, depth - 1, ctx);
      if (res.budgetHit) {
        return { ev: 0, exact: false, budgetHit: true };
      }
      ev += b.prob * res.ev;
      if (!res.exact) allExact = false;
    }

    if (allExact) {
      ctx.exactMemo.set(key, ev);
    } else {
      ctx.depthMemo.set(depthKey, ev);
    }
    return { ev, exact: allExact, budgetHit: false };
  }

  // 我方回合：Max 节点
  const actions = getLegalPlayerActions(state);
  if (actions.length === 0) {
    return { ev: evaluateHeuristic(state), exact: true, budgetHit: false };
  }

  let bestEv = -1;
  let allExact = true;

  for (let i = 0; i < actions.length; i++) {
    const branches = getActionTransitions(state, actions[i]);
    let actionEv = 0;
    let actionExact = true;

    for (let j = 0; j < branches.length; j++) {
      const b = branches[j];
      const res = searchDepth(b.nextState, depth - 1, ctx);
      if (res.budgetHit) {
        return { ev: 0, exact: false, budgetHit: true };
      }
      actionEv += b.prob * res.ev;
      if (!res.exact) actionExact = false;
    }

    if (actionEv > bestEv) {
      bestEv = actionEv;
    }
    if (!actionExact) {
      allExact = false;
    }

    // 非根节点精确 1.0 短路：只要找到一条确定必胜分支，直接写入 exactMemo 并返回
    if (actionEv >= 1 - EPS && actionExact) {
      ctx.exactMemo.set(key, 1.0);
      return { ev: 1.0, exact: true, budgetHit: false };
    }
  }

  if (allExact) {
    ctx.exactMemo.set(key, bestEv);
  } else {
    ctx.depthMemo.set(depthKey, bestEv);
  }
  return { ev: bestEv, exact: allExact, budgetHit: false };
}

function searchStateIterative(
  state: GameState,
  exactMemo: Map<string, number>,
  budget: number,
): { ev: number; truncated: boolean; nodesUsed: number } {
  const ctx: SearchContext = {
    exactMemo,
    depthMemo: new Map<string, number>(),
    budget,
    used: 0,
  };

  let bestEv = evaluateHeuristic(state);
  let isExact = false;

  for (let i = 0; i < DEPTH_SCHEDULE.length; i++) {
    const d = DEPTH_SCHEDULE[i];
    if (ctx.used >= ctx.budget) break;
    const res = searchDepth(state, d, ctx);
    if (res.budgetHit) break;
    bestEv = res.ev;
    if (res.exact) {
      isExact = true;
      break;
    }
  }

  return { ev: bestEv, truncated: !isExact, nodesUsed: ctx.used };
}

function getFollowUpLabel(
  nextState: GameState,
  exactMemo: Map<string, number>,
  followUpBudget: number,
): string | null {
  if (nextState.dealerHp <= 0) return '击杀庄家（胜利）';
  if (nextState.playerHp <= 0) return '我方阵亡（失败）';
  if (nextState.live + nextState.blank === 0) return '弹匣打空，进入下一轮';
  if (nextState.turn === 'dealer') return '进入庄家回合';

  const actions = getLegalPlayerActions(nextState);
  if (actions.length === 0) return null;

  const ctx: SearchContext = {
    exactMemo,
    depthMemo: new Map<string, number>(),
    budget: Math.max(actions.length * 2, followUpBudget),
    used: 0,
  };

  const branchesPerAction = actions.map((a) => getActionTransitions(nextState, a));
  let bestLabel = actions[0].label;

  for (let dIdx = 0; dIdx < DEPTH_SCHEDULE.length; dIdx++) {
    const d = DEPTH_SCHEDULE[dIdx];
    let iterBestEv = -1;
    let iterBestLabel = actions[0].label;
    let allExact = true;
    let aborted = false;

    for (let i = 0; i < actions.length; i++) {
      const branches = branchesPerAction[i];
      let ev = 0;
      for (let j = 0; j < branches.length; j++) {
        const res = searchDepth(branches[j].nextState, d - 1, ctx);
        if (res.budgetHit) {
          aborted = true;
          break;
        }
        ev += branches[j].prob * res.ev;
        if (!res.exact) allExact = false;
      }
      if (aborted) break;
      if (ev > iterBestEv + EPS) {
        iterBestEv = ev;
        iterBestLabel = actions[i].label;
      }
    }

    if (aborted) break;
    bestLabel = iterBestLabel;
    if (allExact) break;
  }

  return bestLabel;
}

/**
 * 求解当前局面的最优动作、全量动作胜率排行与一步随机预案：
 * - 根节点采用统一深度迭代加深（IDDFS），保证所有未求解完毕的候选动作停在同一完整深度上比较，
 *   并在每层深度内共享临时 depthMemo 消除跨分支重复道具排列；
 * - 任意触发截断的子树绝不写入持久 exactMemo，保证缓存零污染。
 */
export function solve(
  state: GameState,
  options: SolveOptions = {},
): SolveResult {
  const t0 = performance.now();
  const slot0LiveProb = getTrueSlot0LiveProb(state);

  if (state.dealerHp <= 0) {
    return {
      terminal: 'win',
      stateEv: 1.0,
      ms: performance.now() - t0,
      nodesVisited: 0,
      truncated: false,
      slot0LiveProb,
      ranked: [],
      topBranches: [],
    };
  }
  if (state.playerHp <= 0) {
    return {
      terminal: 'loss',
      stateEv: 0.0,
      ms: performance.now() - t0,
      nodesVisited: 0,
      truncated: false,
      slot0LiveProb,
      ranked: [],
      topBranches: [],
    };
  }
  if (state.live + state.blank === 0) {
    return {
      terminal: 'reload',
      stateEv: evaluateHeuristic(state),
      ms: performance.now() - t0,
      nodesVisited: 0,
      truncated: false,
      slot0LiveProb: 0,
      ranked: [],
      topBranches: [],
    };
  }

  const totalBudget = Math.max(1, options.nodeBudget ?? DEFAULT_NODE_BUDGET);
  const exactMemo = options.memo ?? new Map<string, number>();

  // 若外部传入的是庄家回合，直接给出当前期望胜率
  if (state.turn === 'dealer') {
    const res = searchStateIterative(state, exactMemo, totalBudget);
    return {
      terminal: null,
      stateEv: res.ev,
      ms: performance.now() - t0,
      nodesVisited: res.nodesUsed,
      truncated: res.truncated,
      slot0LiveProb,
      ranked: [],
      topBranches: [],
    };
  }

  const actions = getLegalPlayerActions(state);
  const branchesPerAction: ActionBranch[][] = actions.map((a) =>
    getActionTransitions(state, a),
  );

  // 初始化为深度 0（动作执行后直接评估）作为极端极小预算下的统一保底
  const bestEvs: number[] = new Array(actions.length);
  const bestBranchVals: number[][] = new Array(actions.length);
  const actionExact: boolean[] = new Array(actions.length).fill(false);
  const actionNodes: number[] = new Array(actions.length).fill(0);

  for (let i = 0; i < actions.length; i++) {
    const branches = branchesPerAction[i];
    let ev0 = 0;
    let exact0 = true;
    const vals0: number[] = [];

    for (let j = 0; j < branches.length; j++) {
      const ns = branches[j].nextState;
      let val: number;
      if (ns.dealerHp <= 0) {
        val = 1.0;
      } else if (ns.playerHp <= 0) {
        val = 0.0;
      } else if (ns.live + ns.blank === 0) {
        val = evaluateHeuristic(ns);
      } else {
        const cached = exactMemo.get(serializeState(ns));
        if (cached !== undefined) {
          val = cached;
        } else {
          val = evaluateHeuristic(ns);
          exact0 = false;
        }
      }
      vals0.push(val);
      ev0 += branches[j].prob * val;
    }

    bestEvs[i] = ev0;
    bestBranchVals[i] = vals0;
    actionExact[i] = exact0;
    actionNodes[i] = branches.length;
  }

  const ctx: SearchContext = {
    exactMemo,
    depthMemo: new Map<string, number>(),
    budget: totalBudget,
    used: 0,
  };

  // 根节点统一深度迭代加深：每个完整深度下，所有未 exact 的动作获得均等视野
  for (let dIdx = 0; dIdx < DEPTH_SCHEDULE.length; dIdx++) {
    const d = DEPTH_SCHEDULE[dIdx];
    const remainingIndices: number[] = [];
    for (let i = 0; i < actions.length; i++) {
      if (!actionExact[i]) remainingIndices.push(i);
    }
    if (remainingIndices.length === 0) break;
    if (ctx.used >= ctx.budget) break;

    const iterEvs = new Map<number, number>();
    const iterVals = new Map<number, number[]>();
    const iterExact = new Map<number, boolean>();
    let iterAborted = false;

    for (let k = 0; k < remainingIndices.length; k++) {
      const idx = remainingIndices[k];
      const branches = branchesPerAction[idx];
      const nodesBefore = ctx.used;

      let ev = 0;
      let allBranchesExact = true;
      const vals: number[] = [];

      for (let j = 0; j < branches.length; j++) {
        const b = branches[j];
        const res = searchDepth(b.nextState, d, ctx);
        if (res.budgetHit) {
          iterAborted = true;
          break;
        }
        vals.push(res.ev);
        ev += b.prob * res.ev;
        if (!res.exact) allBranchesExact = false;
      }

      actionNodes[idx] += ctx.used - nodesBefore;
      if (iterAborted) break;

      iterEvs.set(idx, ev);
      iterVals.set(idx, vals);
      iterExact.set(idx, allBranchesExact);

      // 即使本深度后续其他动作中途撞预算，单个已完全精确解出的动作依然可以立即锁定精确值
      if (allBranchesExact) {
        bestEvs[idx] = ev;
        bestBranchVals[idx] = vals;
        actionExact[idx] = true;
      }
    }

    // 只有整层深度全部无预算中断跑完，才统一提交所有非 exact 动作的新深度估值，保证排行零深度偏差
    if (!iterAborted) {
      for (const idx of remainingIndices) {
        bestEvs[idx] = iterEvs.get(idx)!;
        bestBranchVals[idx] = iterVals.get(idx)!;
        actionExact[idx] = iterExact.get(idx)!;
      }
    } else {
      break;
    }
  }

  let anyTruncated = false;
  const ranked: RankedAction[] = actions.map((action, idx) => {
    const truncated = !actionExact[idx];
    if (truncated) anyTruncated = true;
    return {
      action,
      ev: bestEvs[idx],
      truncated,
      nodesUsed: actionNodes[idx],
    };
  });

  // 按原始索引稳定排序：高 EV 优先，平分时优先精确解
  const indexed = ranked.map((entry, idx) => ({ entry, idx }));
  indexed.sort((a, b) => {
    const diff = b.entry.ev - a.entry.ev;
    if (Math.abs(diff) > EPS) return diff;
    if (a.entry.truncated !== b.entry.truncated) {
      return a.entry.truncated ? 1 : -1;
    }
    return a.idx - b.idx;
  });

  const sortedRanked = indexed.map((x) => x.entry);
  const topBranches: OutcomeBranch[] = [];

  if (indexed.length > 0) {
    const bestIdx = indexed[0].idx;
    const branches = branchesPerAction[bestIdx];
    const branchVals = bestBranchVals[bestIdx];
    if (branches.length > 1) {
      const totalFollowUpBudget = Math.min(
        2400,
        Math.max(200, Math.floor(totalBudget / 12)),
      );
      const perBranchFollowUp = Math.max(
        60,
        Math.floor(totalFollowUpBudget / branches.length),
      );
      for (let j = 0; j < branches.length; j++) {
        const b = branches[j];
        if (!b.outcome) continue;
        topBranches.push({
          name: b.name,
          prob: b.prob,
          followUp: getFollowUpLabel(b.nextState, exactMemo, perBranchFollowUp),
          val: branchVals[j],
          outcome: b.outcome,
        });
      }
    }
  }

  return {
    terminal: null,
    stateEv: sortedRanked[0]?.ev ?? evaluateHeuristic(state),
    ms: performance.now() - t0,
    nodesVisited: ctx.used,
    truncated: anyTruncated,
    slot0LiveProb,
    ranked: sortedRanked,
    topBranches,
  };
}
