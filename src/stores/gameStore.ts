import { computed, ref, shallowRef } from 'vue';
import { defineStore } from 'pinia';
import {
  DEFAULT_NODE_BUDGET,
  ITEM_KEYS,
  applyAction,
  applyShot,
  cloneState,
  countKnownShells,
  createEmptyItems,
  getTrueSlot0LiveProb,
  popSlot0,
  solve,
  validateState,
  type Action,
  type ActionOutcome,
  type CuffState,
  type GameState,
  type ItemCounts,
  type ItemKey,
  type KnownShell,
  type SolveResult,
  type TurnOwner,
} from '../engine';
import type {
  WorkerSolveRequest,
  WorkerSolveResponse,
} from '../worker/solver.worker';

export interface PresetScenario {
  id: string;
  name: string;
  description: string;
  state: GameState;
}

const MAX_UNDO_STEPS = 50;
const MAX_ITEMS_PER_SIDE = 8;
const MAX_SHELLS = 8;
const DEBOUNCE_MS = 80;

function buildState(
  overrides: Partial<Omit<GameState, 'playerItems' | 'dealerItems'>> & {
    playerItems?: Partial<ItemCounts>;
    dealerItems?: Partial<ItemCounts>;
  } = {},
): GameState {
  const live = overrides.live ?? 2;
  const blank = overrides.blank ?? 2;
  const known = overrides.known ?? new Array<KnownShell>(live + blank).fill(0);
  return {
    maxHp: overrides.maxHp ?? 4,
    playerHp: overrides.playerHp ?? 4,
    dealerHp: overrides.dealerHp ?? 4,
    live,
    blank,
    known,
    dealerSlot0: overrides.dealerSlot0 ?? 'unknown',
    isInverted: overrides.isInverted ?? false,
    isSawed: overrides.isSawed ?? false,
    dealerCuff: overrides.dealerCuff ?? 0,
    playerCuff: overrides.playerCuff ?? 0,
    turn: overrides.turn ?? 'player',
    playerItems: { ...createEmptyItems(), ...overrides.playerItems },
    dealerItems: { ...createEmptyItems(), ...overrides.dealerItems },
  };
}

export const PRESET_SCENARIOS: PresetScenario[] = [
  {
    id: 'default',
    name: '标准开局 (2实2空)',
    description: '双方 4 血、2实2空、无道具',
    state: buildState({ maxHp: 4, playerHp: 4, dealerHp: 4, live: 2, blank: 2 }),
  },
  {
    id: 'one-one-saw',
    name: '1实1空 + 手锯',
    description: '双方 2 血、1实1空、我方手锯（演示自击留回合斩杀）',
    state: buildState({
      maxHp: 2,
      playerHp: 2,
      dealerHp: 2,
      live: 1,
      blank: 1,
      playerItems: { saw: 1 },
    }),
  },
  {
    id: 'inv-lethal',
    name: '逆转器必杀',
    description: '庄家 2 血、1实2空（第1发已知空）、我方手锯+逆转器',
    state: buildState({
      maxHp: 4,
      playerHp: 2,
      dealerHp: 2,
      live: 1,
      blank: 2,
      known: [2, 0, 0],
      playerItems: { saw: 1, inv: 1 },
    }),
  },
  {
    id: 'phone-cond',
    name: '手机条件概率',
    description: '2实2空、第2/3发已知实弹 → 第1发实弹概率 0%',
    state: buildState({
      maxHp: 4,
      playerHp: 3,
      dealerHp: 3,
      live: 2,
      blank: 2,
      known: [0, 1, 1, 0],
      playerItems: { saw: 1, inv: 1 },
    }),
  },
  {
    id: 'adrenaline-deny',
    name: '肾上腺素防资敌',
    description: '我方 2 血有肾上腺素、庄家 4 血有手锯、2实0空',
    state: buildState({
      maxHp: 4,
      playerHp: 2,
      dealerHp: 4,
      live: 2,
      blank: 0,
      known: [1, 1],
      playerItems: { adrenaline: 1 },
      dealerItems: { saw: 1 },
    }),
  },
  {
    id: 'heavy-items',
    name: '高道具压力局',
    description: '3实3空、双方各持 6 件道具',
    state: buildState({
      maxHp: 5,
      playerHp: 4,
      dealerHp: 4,
      live: 3,
      blank: 3,
      playerItems: { mag: 1, saw: 1, beer: 1, cuff: 1, inv: 1, adrenaline: 1 },
      dealerItems: { mag: 1, saw: 1, cig: 1, cuff: 1, med: 1, beer: 1 },
    }),
  },
];

function countTotalItems(items: ItemCounts): number {
  let sum = 0;
  for (const key of ITEM_KEYS) {
    sum += items[key];
  }
  return sum;
}

/**
 * 同步 known[] 数组长度与实/空弹计数上限，防止增减弹数导致非法状态。
 */
function normalizeKnown(s: GameState): void {
  const total = s.live + s.blank;
  if (s.known.length > total) {
    s.known = s.known.slice(0, total);
  } else {
    while (s.known.length < total) {
      s.known.push(0);
    }
  }

  // 如果已知实弹或已知空弹超出总数，从右侧依次清空为未知
  let { knownLive, knownBlank } = countKnownShells(s.known, 0);
  for (let i = s.known.length - 1; i >= 0 && knownLive > s.live; i--) {
    if (s.known[i] === 1) {
      s.known[i] = 0;
      knownLive--;
    }
  }
  for (let i = s.known.length - 1; i >= 0 && knownBlank > s.blank; i--) {
    if (s.known[i] === 2) {
      s.known[i] = 0;
      knownBlank--;
    }
  }

  if (total === 0) {
    s.isInverted = false;
    s.isSawed = false;
    s.dealerSlot0 = 'unknown';
    s.dealerCuff = 0;
    s.playerCuff = 0;
    s.turn = 'player';
  }
}

export type DealerQuickSyncKind =
  | 'shoot_player_live'
  | 'shoot_player_blank'
  | 'shoot_self_live'
  | 'shoot_self_blank'
  | 'beer_live'
  | 'beer_blank';

export const useGameStore = defineStore('game', () => {
  const state = ref<GameState>(cloneState(PRESET_SCENARIOS[0].state));
  const undoStack = ref<GameState[]>([]);
  const solveResult = shallowRef<SolveResult | null>(null);
  const isSolving = ref(false);
  const workerError = ref<string | null>(null);
  const pendingAction = ref<Action | null>(null);
  const lastLog = ref<string>('调整左侧状态或切换预设，右侧实时更新');
  const nodeBudget = ref<number>(DEFAULT_NODE_BUDGET);

  let worker: Worker | null = null;
  let latestRequestId = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  const totalShells = computed(() => state.value.live + state.value.blank);
  const playerItemTotal = computed(() => countTotalItems(state.value.playerItems));
  const dealerItemTotal = computed(() => countTotalItems(state.value.dealerItems));
  const validationError = computed(() => validateState(state.value));
  const slot0LiveProb = computed(() => getTrueSlot0LiveProb(state.value));
  const canUndo = computed(() => undoStack.value.length > 0);
  const undoCount = computed(() => undoStack.value.length);

  function ensureWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (!worker) {
      worker = new Worker(
        new URL('../worker/solver.worker.ts', import.meta.url),
        { type: 'module' },
      );
      worker.onmessage = (event: MessageEvent<WorkerSolveResponse>) => {
        const { requestId, result, error } = event.data;
        if (requestId !== latestRequestId) return; // 丢弃过期响应
        isSolving.value = false;
        if (error) {
          workerError.value = error;
          return;
        }
        workerError.value = null;
        solveResult.value = result ?? null;
      };
      worker.onerror = (err) => {
        isSolving.value = false;
        workerError.value = err.message || '求解 Worker 运行异常';
      };
    }
    return worker;
  }

  function runSolveNow(): void {
    const err = validateState(state.value);
    if (err) {
      isSolving.value = false;
      workerError.value = null;
      solveResult.value = null;
      return;
    }

    const reqId = ++latestRequestId;
    const plainSnapshot = cloneState(state.value);
    const isLightColdStart =
      solveResult.value === null &&
      plainSnapshot.live + plainSnapshot.blank <= 5 &&
      countTotalItems(plainSnapshot.playerItems) +
        countTotalItems(plainSnapshot.dealerItems) <=
        4;

    if (isLightColdStart) {
      // 轻局面冷启动同步出首帧，避免 Worker 初始化瞬间空白闪烁，同时预热 Worker
      ensureWorker();
      isSolving.value = false;
      workerError.value = null;
      solveResult.value = solve(plainSnapshot, { nodeBudget: nodeBudget.value });
      return;
    }

    const w = ensureWorker();

    if (w) {
      isSolving.value = true;
      workerError.value = null;
      const payload: WorkerSolveRequest = {
        requestId: reqId,
        state: plainSnapshot,
        nodeBudget: nodeBudget.value,
      };
      w.postMessage(payload);
    } else {
      // 无 Web Worker 环境（如 Vitest Node 测试）同步回退
      isSolving.value = false;
      workerError.value = null;
      solveResult.value = solve(plainSnapshot, { nodeBudget: nodeBudget.value });
    }
  }

  function scheduleSolve(delayMs = DEBOUNCE_MS): void {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (delayMs <= 0) {
      runSolveNow();
      return;
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      runSolveNow();
    }, delayMs);
  }

  function pushUndo(): void {
    undoStack.value.push(cloneState(state.value));
    if (undoStack.value.length > MAX_UNDO_STEPS) {
      undoStack.value.shift();
    }
  }

  function mutateState(
    updater: (s: GameState) => void,
    options: { immediate?: boolean; log?: string } = {},
  ): void {
    pushUndo();
    pendingAction.value = null;
    const next = cloneState(state.value);
    updater(next);
    normalizeKnown(next);
    state.value = next;
    if (options.log) {
      lastLog.value = options.log;
    }
    scheduleSolve(options.immediate ? 0 : DEBOUNCE_MS);
  }

  function setMaxHp(maxHp: number): void {
    const clamped = Math.max(2, Math.min(6, Math.round(maxHp)));
    if (clamped === state.value.maxHp) return;
    mutateState(
      (s) => {
        s.maxHp = clamped;
        s.playerHp = Math.min(s.playerHp, clamped);
        s.dealerHp = Math.min(s.dealerHp, clamped);
      },
      { log: `血量上限设为 ${clamped}` },
    );
  }

  function adjustHp(side: 'player' | 'dealer', delta: number): void {
    const cur = side === 'player' ? state.value.playerHp : state.value.dealerHp;
    const target = Math.max(0, Math.min(state.value.maxHp, cur + delta));
    if (target === cur) return;
    mutateState(
      (s) => {
        if (side === 'player') s.playerHp = target;
        else s.dealerHp = target;
      },
      { log: `${side === 'player' ? '我方' : '庄家'}血量调整为 ${target}` },
    );
  }

  function adjustAmmo(kind: 'live' | 'blank', delta: number): void {
    const cur = kind === 'live' ? state.value.live : state.value.blank;
    const other = kind === 'live' ? state.value.blank : state.value.live;
    const maxAllowed = MAX_SHELLS - other;
    const target = Math.max(0, Math.min(maxAllowed, cur + delta));
    if (target === cur) return;
    mutateState(
      (s) => {
        if (kind === 'live') s.live = target;
        else s.blank = target;
      },
      { log: `${kind === 'live' ? '实弹' : '空弹'}数调整为 ${target}` },
    );
  }

  function cycleKnownSlot(index: number): void {
    if (index < 0 || index >= state.value.known.length) return;
    const cur = state.value.known[index];
    const { knownLive, knownBlank } = countKnownShells(state.value.known, 0);
    const liveWithoutSelf = knownLive - (cur === 1 ? 1 : 0);
    const blankWithoutSelf = knownBlank - (cur === 2 ? 1 : 0);

    const candidates: KnownShell[] = [0];
    if (liveWithoutSelf < state.value.live) candidates.push(1);
    if (blankWithoutSelf < state.value.blank) candidates.push(2);

    const pos = candidates.indexOf(cur);
    const nextVal = candidates[(pos + 1) % candidates.length];
    if (nextVal === cur) return;

    const label = nextVal === 0 ? '未知' : nextVal === 1 ? '实弹' : '空弹';
    mutateState(
      (s) => {
        s.known[index] = nextVal;
      },
      { log: `第 ${index + 1} 发标记为${label}` },
    );
  }

  function clearKnownSlot(index: number): void {
    if (index < 0 || index >= state.value.known.length) return;
    if (state.value.known[index] === 0) return;
    mutateState(
      (s) => {
        s.known[index] = 0;
      },
      { log: `清除第 ${index + 1} 发标记` },
    );
  }

  function adjustItem(side: 'player' | 'dealer', key: ItemKey, delta: number): void {
    const items = side === 'player' ? state.value.playerItems : state.value.dealerItems;
    const cur = items[key];
    const sideTotal = countTotalItems(items);
    if (delta > 0 && sideTotal >= MAX_ITEMS_PER_SIDE) return;
    const target = Math.max(0, Math.min(MAX_ITEMS_PER_SIDE, cur + delta));
    if (target === cur) return;

    mutateState(
      (s) => {
        if (side === 'player') s.playerItems[key] = target;
        else s.dealerItems[key] = target;
      },
      { log: `${side === 'player' ? '我方' : '庄家'}道具更新` },
    );
  }

  function toggleSawed(): void {
    mutateState(
      (s) => {
        s.isSawed = !s.isSawed;
      },
      { log: state.value.isSawed ? '取消锯断枪管' : '标记枪管已锯断' },
    );
  }

  function toggleInverted(): void {
    mutateState(
      (s) => {
        s.isInverted = !s.isInverted;
      },
      { log: state.value.isInverted ? '取消逆转极性标记' : '标记当前弹已逆转' },
    );
  }

  function setCuff(side: 'dealer' | 'player', val: CuffState): void {
    const cur = side === 'dealer' ? state.value.dealerCuff : state.value.playerCuff;
    if (cur === val) return;
    mutateState(
      (s) => {
        if (side === 'dealer') s.dealerCuff = val;
        else s.playerCuff = val;
      },
      { log: `${side === 'dealer' ? '庄家' : '我方'}手铐状态切换` },
    );
  }

  function setTurn(turn: TurnOwner): void {
    if (state.value.turn === turn) return;
    mutateState(
      (s) => {
        s.turn = turn;
        if (turn === 'player') {
          s.dealerSlot0 = 'unknown';
        }
      },
      { immediate: true, log: `切换为${turn === 'player' ? '我方' : '庄家'}回合` },
    );
  }

  function triggerAction(action: Action): void {
    if (action.stochastic) {
      pendingAction.value = action;
      return;
    }
    executeActionWithOutcome(action);
  }

  function cancelPendingAction(): void {
    pendingAction.value = null;
  }

  function executeActionWithOutcome(action: Action, outcome?: ActionOutcome): void {
    try {
      const next = applyAction(cloneState(state.value), action, outcome);
      pushUndo();
      pendingAction.value = null;
      state.value = next;
      lastLog.value = `已执行：${action.label}`;
      scheduleSolve(0);
    } catch (err) {
      workerError.value = err instanceof Error ? err.message : String(err);
    }
  }

  function applyDealerQuickSync(kind: DealerQuickSyncKind): void {
    if (state.value.live + state.value.blank <= 0) return;
    pushUndo();
    pendingAction.value = null;

    const base = cloneState(state.value);
    let next: GameState;
    let msg = '';

    switch (kind) {
      case 'shoot_player_live':
        next = applyShot(base, 'dealer', 'player', true);
        msg = '同步：庄家打我（实弹）';
        break;
      case 'shoot_player_blank':
        next = applyShot(base, 'dealer', 'player', false);
        msg = '同步：庄家打我（空弹）';
        break;
      case 'shoot_self_live':
        next = applyShot(base, 'dealer', 'dealer', true);
        msg = '同步：庄家自击（实弹）';
        break;
      case 'shoot_self_blank':
        next = applyShot(base, 'dealer', 'dealer', false);
        msg = '同步：庄家自击（空弹）';
        break;
      case 'beer_live':
        if (base.dealerItems.beer > 0) base.dealerItems.beer -= 1;
        next = popSlot0(base, true, false);
        msg = '同步：庄家喝啤酒（退实弹，保留锯管）';
        break;
      case 'beer_blank':
        if (base.dealerItems.beer > 0) base.dealerItems.beer -= 1;
        next = popSlot0(base, false, false);
        msg = '同步：庄家喝啤酒（退空弹，保留锯管）';
        break;
    }

    state.value = next;
    lastLog.value = msg;
    scheduleSolve(0);
  }

  function startNewMagazine(live = 2, blank = 2): void {
    const safeLive = Math.max(0, Math.min(MAX_SHELLS, live));
    const safeBlank = Math.max(0, Math.min(MAX_SHELLS - safeLive, blank));
    mutateState(
      (s) => {
        s.live = safeLive;
        s.blank = safeBlank;
        s.known = new Array<KnownShell>(safeLive + safeBlank).fill(0);
        s.dealerSlot0 = 'unknown';
        s.isInverted = false;
        s.isSawed = false;
        s.dealerCuff = 0;
        s.playerCuff = 0;
        s.turn = 'player';
      },
      { immediate: true, log: `新弹匣装填：${safeLive}实${safeBlank}空（手铐/锯管已清零）` },
    );
  }

  function loadPreset(presetId: string): void {
    const found = PRESET_SCENARIOS.find((p) => p.id === presetId);
    if (!found) return;
    pushUndo();
    pendingAction.value = null;
    state.value = cloneState(found.state);
    lastLog.value = `已载入预设：${found.name}`;
    scheduleSolve(0);
  }

  function resetAll(): void {
    pushUndo();
    pendingAction.value = null;
    state.value = cloneState(PRESET_SCENARIOS[0].state);
    lastLog.value = '已重置为默认开局';
    scheduleSolve(0);
  }

  function undo(): void {
    const prev = undoStack.value.pop();
    if (!prev) return;
    pendingAction.value = null;
    state.value = prev;
    lastLog.value = `已撤销（剩余 ${undoStack.value.length} 步历史）`;
    scheduleSolve(0);
  }

  function dispose(): void {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (worker) {
      worker.terminate();
      worker = null;
    }
  }

  return {
    state,
    undoStack,
    solveResult,
    isSolving,
    workerError,
    pendingAction,
    lastLog,
    nodeBudget,
    totalShells,
    playerItemTotal,
    dealerItemTotal,
    validationError,
    slot0LiveProb,
    canUndo,
    undoCount,
    runSolveNow,
    setMaxHp,
    adjustHp,
    adjustAmmo,
    cycleKnownSlot,
    clearKnownSlot,
    adjustItem,
    toggleSawed,
    toggleInverted,
    setCuff,
    setTurn,
    triggerAction,
    cancelPendingAction,
    executeActionWithOutcome,
    applyDealerQuickSync,
    startNewMagazine,
    loadPreset,
    resetAll,
    undo,
    dispose,
  };
});
