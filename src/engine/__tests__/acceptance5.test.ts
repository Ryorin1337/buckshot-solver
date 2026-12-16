import { describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import {
  createEmptyItems,
  solve,
  type GameState,
  type ItemCounts,
} from '../index';
import { useGameStore } from '../../stores/gameStore';

function makeState(
  overrides: Partial<Omit<GameState, 'playerItems' | 'dealerItems'>> & {
    playerItems?: Partial<ItemCounts>;
    dealerItems?: Partial<ItemCounts>;
  } = {},
): GameState {
  const live = overrides.live ?? 1;
  const blank = overrides.blank ?? 1;
  const known = overrides.known ?? new Array(live + blank).fill(0);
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

describe('用户 5 道专项验收测试', () => {
  it('测试题 1：逆转器极性与原始弹匣扣减校验', () => {
    const s = makeState({
      maxHp: 4,
      playerHp: 1,
      dealerHp: 2,
      live: 1,
      blank: 1,
      known: [0, 0],
      playerItems: { mag: 1, saw: 1, inv: 1 },
    });

    const res = solve(s);

    const mag = res.ranked.find((r) => r.action.type === 'item' && r.action.item === 'mag')!;
    const saw = res.ranked.find((r) => r.action.type === 'item' && r.action.item === 'saw')!;
    const inv = res.ranked.find((r) => r.action.type === 'item' && r.action.item === 'inv')!;

    expect(res.truncated).toBe(false);
    expect(mag.ev).toBeCloseTo(1.0, 12);
    expect(saw.ev).toBeCloseTo(1.0, 12);
    expect(res.ranked[0].ev).toBeCloseTo(1.0, 12);
    expect(res.ranked[1].ev).toBeCloseTo(1.0, 12);
    expect(inv.ev).toBeLessThan(0.85);
    expect(inv.ev).toBeGreaterThan(0.55);
  });

  it('测试题 2：喝啤酒不重置手锯（专项测修正 #1）', () => {
    const s = makeState({
      maxHp: 4,
      playerHp: 1,
      dealerHp: 2,
      live: 1,
      blank: 1,
      known: [2, 0], // 第1发空弹，第2发条件推理必为实弹
      isSawed: true,
      playerItems: { beer: 1 },
    });

    const res = solve(s);

    const beer = res.ranked.find((r) => r.action.type === 'item' && r.action.item === 'beer')!;
    const self = res.ranked.find((r) => r.action.type === 'shoot' && r.action.target === 'self')!;

    expect(res.truncated).toBe(false);
    expect(res.ranked[0].action).toMatchObject({ type: 'item', item: 'beer' });
    expect(beer.ev).toBeCloseTo(1.0, 12);
    expect(self.ev).toBeLessThan(0.9);
  });

  it('测试题 3：满血偷香烟拆回血（专项测修正 #4）', () => {
    const s = makeState({
      maxHp: 3,
      playerHp: 3,
      dealerHp: 2,
      live: 3,
      blank: 0,
      known: [0, 0, 0],
      playerItems: { adrenaline: 1 },
      dealerItems: { cig: 1 },
    });

    const res = solve(s);

    const stealCig = res.ranked.find(
      (r) => r.action.type === 'adrenaline' && r.action.steal === 'cig',
    )!;
    const shootDealer = res.ranked.find(
      (r) => r.action.type === 'shoot' && r.action.target === 'dealer',
    )!;

    expect(stealCig).toBeDefined();
    expect(res.truncated).toBe(false);
    expect(res.ranked[0].action).toMatchObject({ type: 'adrenaline', steal: 'cig' });
    expect(stealCig.ev).toBeCloseTo(1.0, 12);
    expect(shootDealer.ev).toBeLessThan(1.0);
  });

  it('测试题 4：信息不对称 & 庄家三态 dealerSlot0（专项测修正 #2）', () => {
    // Step A: 庄家无道具
    const stepA = makeState({
      maxHp: 4,
      playerHp: 1,
      dealerHp: 2,
      live: 2,
      blank: 1,
      known: [1, 1, 0],
    });
    const resA = solve(stepA);
    const shootA = resA.ranked.find(
      (r) => r.action.type === 'shoot' && r.action.target === 'dealer',
    )!;
    expect(resA.truncated).toBe(false);
    expect(shootA.ev).toBeCloseTo(0.5, 12);

    // Step B: 仅给庄家 +1 放大镜
    const stepB = makeState({
      maxHp: 4,
      playerHp: 1,
      dealerHp: 2,
      live: 2,
      blank: 1,
      known: [1, 1, 0],
      dealerItems: { mag: 1 },
    });
    const resB = solve(stepB);
    const shootB = resB.ranked.find(
      (r) => r.action.type === 'shoot' && r.action.target === 'dealer',
    )!;
    expect(resB.truncated).toBe(false);
    expect(shootB.ev).toBeCloseTo(0.0, 12);
  });

  it('测试题 5：满桌大局面压测（预算均分、截断提示、排行正常、缓存无污染）', () => {
    const heavy = makeState({
      maxHp: 6,
      playerHp: 4,
      dealerHp: 4,
      live: 4,
      blank: 4,
      known: [0, 0, 0, 0, 0, 0, 0, 0],
      playerItems: {
        mag: 1,
        saw: 1,
        beer: 1,
        cuff: 1,
        cig: 1,
        inv: 1,
        adrenaline: 1,
        phone: 1,
        med: 0,
      },
      dealerItems: {
        mag: 1,
        saw: 1,
        beer: 1,
        cuff: 1,
        cig: 1,
        med: 1,
        adrenaline: 1,
        inv: 0,
        phone: 0,
      },
    });

    const sharedMemo = new Map<string, number>();
    const resHeavy = solve(heavy, { memo: sharedMemo });

    expect(resHeavy.truncated).toBe(true);
    expect(resHeavy.ms).toBeLessThan(100);
    // 校验所有候选动作均分配到了搜索节点，未被前面动作饿死
    for (const r of resHeavy.ranked) {
      expect(r.nodesUsed).toBeGreaterThanOrEqual(1);
    }
    // 榜首不能是盲打开枪，应是高收益道具动作
    expect(resHeavy.ranked[0].action.type).not.toBe('shoot');

    // 紧接着复用同一 sharedMemo（不清空缓存），切回测试题 1 和测试题 2，验证缓存无污染、精确 100% 且无截断
    const t1 = makeState({
      maxHp: 4,
      playerHp: 1,
      dealerHp: 2,
      live: 1,
      blank: 1,
      known: [0, 0],
      playerItems: { mag: 1, saw: 1, inv: 1 },
    });
    const resT1After = solve(t1, { memo: sharedMemo });
    expect(resT1After.truncated).toBe(false);
    expect(resT1After.ranked[0].ev).toBeCloseTo(1.0, 12);

    const t2 = makeState({
      maxHp: 4,
      playerHp: 1,
      dealerHp: 2,
      live: 1,
      blank: 1,
      known: [2, 0],
      isSawed: true,
      playerItems: { beer: 1 },
    });
    const resT2After = solve(t2, { memo: sharedMemo });
    expect(resT2After.truncated).toBe(false);
    expect(resT2After.ranked[0].action).toMatchObject({ type: 'item', item: 'beer' });
    expect(resT2After.ranked[0].ev).toBeCloseTo(1.0, 12);

    // 同步通过 Pinia gameStore 模拟前端从大局面直接改回测试题 1，确认 truncated 标志正确清零
    setActivePinia(createPinia());
    const store = useGameStore();
    store.state = heavy;
    store.runSolveNow();
    expect(store.solveResult?.truncated).toBe(true);

    store.state = t1;
    store.runSolveNow();
    expect(store.solveResult?.truncated).toBe(false);
    expect(store.solveResult?.ranked[0].ev).toBeCloseTo(1.0, 12);
  });
});
