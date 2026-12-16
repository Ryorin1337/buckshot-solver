import type { GameState, KnownShell } from './types';

const EPS = 1e-12;

export function cloneState(state: GameState): GameState {
  return {
    maxHp: state.maxHp,
    playerHp: state.playerHp,
    dealerHp: state.dealerHp,
    live: state.live,
    blank: state.blank,
    known: state.known.slice(),
    dealerSlot0: state.dealerSlot0,
    isInverted: state.isInverted,
    isSawed: state.isSawed,
    dealerCuff: state.dealerCuff,
    playerCuff: state.playerCuff,
    turn: state.turn,
    playerItems: { ...state.playerItems },
    dealerItems: { ...state.dealerItems },
  };
}

export function countKnownShells(
  known: readonly KnownShell[],
  startIndex = 0,
): { knownLive: number; knownBlank: number } {
  let knownLive = 0;
  let knownBlank = 0;
  for (let i = startIndex; i < known.length; i++) {
    if (known[i] === 1) knownLive++;
    else if (known[i] === 2) knownBlank++;
  }
  return { knownLive, knownBlank };
}

/**
 * 真实第 1 发实弹概率（我方视角 & 物理结算）：
 * 1. 若 known[0] 已知，直接确定；
 * 2. 否则若 dealerSlot0 已在搜索分支中确定，直接确定；
 * 3. 否则扣除后续已知槽位的实/空弹数后计算条件概率；
 * 4. 若 isInverted 为 true，对原始概率取反。
 */
export function getTrueSlot0LiveProb(state: GameState): number {
  const total = state.live + state.blank;
  if (total <= 0) return 0;

  let origProb: number;
  if (state.known.length > 0 && state.known[0] !== 0) {
    origProb = state.known[0] === 1 ? 1 : 0;
  } else if (state.dealerSlot0 !== 'unknown') {
    origProb = state.dealerSlot0 === 'live' ? 1 : 0;
  } else {
    const { knownLive, knownBlank } = countKnownShells(state.known, 1);
    const remLive = Math.max(0, state.live - knownLive);
    const remBlank = Math.max(0, state.blank - knownBlank);
    const remTotal = remLive + remBlank;
    origProb = remTotal > 0 ? remLive / remTotal : state.live / total;
  }

  return state.isInverted ? 1 - origProb : origProb;
}

/**
 * 庄家视角第 1 发实弹概率（庄家决策专用，绝不读取我方私有 known[]）：
 * 1. 若 dealerSlot0 已知，直接确定；
 * 2. 否则仅依据公开剩余实/空计数 L / (L + B)；
 * 3. 若 isInverted 为 true，对原始概率取反。
 */
export function getDealerSlot0LiveProb(state: GameState): number {
  const total = state.live + state.blank;
  if (total <= 0) return 0;

  let origProb: number;
  if (state.dealerSlot0 !== 'unknown') {
    origProb = state.dealerSlot0 === 'live' ? 1 : 0;
  } else {
    origProb = state.live / total;
  }

  return state.isInverted ? 1 - origProb : origProb;
}

/**
 * 后续未知槽位（索引 >= 1，用于一次性手机）为实弹的条件概率。
 * 注意：isInverted 仅影响第 1 发的实际极性，不影响原始弹匣池和后续槽位。
 */
export function getUnknownLaterSlotLiveProb(state: GameState): number {
  const total = state.live + state.blank;
  if (total <= 0) return 0;

  const { knownLive, knownBlank } = countKnownShells(state.known, 0);
  const remLive = Math.max(0, state.live - knownLive);
  const remBlank = Math.max(0, state.blank - knownBlank);
  const remTotal = remLive + remBlank;
  if (remTotal <= 0) return state.live / total;
  return remLive / remTotal;
}

export function getUnknownLaterSlotIndices(state: GameState): number[] {
  const total = state.live + state.blank;
  const indices: number[] = [];
  for (let i = 1; i < total; i++) {
    if ((state.known[i] ?? 0) === 0) {
      indices.push(i);
    }
  }
  return indices;
}

export function isProbCertainLive(p: number): boolean {
  return p >= 1 - EPS;
}

export function isProbCertainBlank(p: number): boolean {
  return p <= EPS;
}

export function isProbStochastic(p: number): boolean {
  return p > EPS && p < 1 - EPS;
}

/**
 * 消费第 1 发弹药（开枪或喝啤酒）：
 * - 若 isInverted 为 true，按翻转前的原始弹种 (!actualIsLive) 扣减 live / blank；
 * - 始终清除 isInverted 与 dealerSlot0；
 * - resetSaw = true（开枪）或弹匣打空换弹时重置 isSawed = false；
 *   resetSaw = false（喝啤酒且弹匣未空）时保留 isSawed；
 * - 弹匣打空触发换弹时，双方手铐状态全部清零，下一轮固定我方先手。
 */
export function popSlot0(
  state: GameState,
  actualIsLive: boolean,
  resetSaw: boolean,
): GameState {
  const next = cloneState(state);
  const origIsLive = state.isInverted ? !actualIsLive : actualIsLive;

  if (origIsLive) {
    next.live = Math.max(0, next.live - 1);
  } else {
    next.blank = Math.max(0, next.blank - 1);
  }

  const newTotal = next.live + next.blank;
  next.known = state.known.slice(1, 1 + newTotal);
  while (next.known.length < newTotal) {
    next.known.push(0);
  }

  next.isInverted = false;
  next.dealerSlot0 = 'unknown';

  if (resetSaw || newTotal === 0) {
    next.isSawed = false;
  }

  if (newTotal === 0) {
    next.dealerCuff = 0;
    next.playerCuff = 0;
    next.turn = 'player';
  }

  return next;
}

/**
 * 放大镜查看结果结算（适用于我方或庄家）：
 * 若当前弹处于未知逆转态（isInverted === true），立刻清除 isInverted，
 * 并将弹匣中 1 发原始弹种转换为看到的新弹种。
 */
export function resolveMagReveal(
  state: GameState,
  viewer: 'player' | 'dealer',
  actualIsLive: boolean,
): GameState {
  const next = cloneState(state);

  if (state.isInverted) {
    next.isInverted = false;
    if (actualIsLive) {
      next.blank = Math.max(0, next.blank - 1);
      next.live += 1;
    } else {
      next.live = Math.max(0, next.live - 1);
      next.blank += 1;
    }
    if (next.known.length > 0 && next.known[0] !== 0) {
      next.known[0] = actualIsLive ? 1 : 2;
    }
  }

  if (viewer === 'player') {
    if (next.known.length > 0) {
      next.known[0] = actualIsLive ? 1 : 2;
    }
  } else {
    next.dealerSlot0 = actualIsLive ? 'live' : 'blank';
  }

  return next;
}

/**
 * 校验状态合法性，合法返回 null，否则返回错误原因。
 */
export function validateState(state: GameState): string | null {
  if (state.maxHp < 1 || state.maxHp > 6) {
    return '血量上限必须在 1 到 6 之间';
  }
  if (state.playerHp < 0 || state.playerHp > state.maxHp) {
    return '我方血量超出范围';
  }
  if (state.dealerHp < 0 || state.dealerHp > state.maxHp) {
    return '庄家血量超出范围';
  }
  if (state.live < 0 || state.blank < 0) {
    return '实弹或空弹数量不能为负';
  }
  const total = state.live + state.blank;
  if (total > 8) {
    return '总弹数不能超过 8 发';
  }
  if (state.known.length !== total) {
    return `known 数组长度 (${state.known.length}) 与总弹数 (${total}) 不一致`;
  }
  const { knownLive, knownBlank } = countKnownShells(state.known, 0);
  if (knownLive > state.live) {
    return `已知实弹数 (${knownLive}) 超过剩余实弹总数 (${state.live})`;
  }
  if (knownBlank > state.blank) {
    return `已知空弹数 (${knownBlank}) 超过剩余空弹总数 (${state.blank})`;
  }
  return null;
}
