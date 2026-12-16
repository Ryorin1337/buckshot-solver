import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useGameStore } from '../gameStore';

describe('gameStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('增减实空弹自动同步 known[] 长度并清理超出的已知标记', () => {
    const store = useGameStore();
    store.loadPreset('phone-cond'); // 2实2空, known = [0, 1, 1, 0]
    expect(store.state.known).toEqual([0, 1, 1, 0]);

    // 实弹减 1 -> 总弹数变为 3，且最多允许 1 个已知实弹
    store.adjustAmmo('live', -1);
    expect(store.state.live).toBe(1);
    expect(store.state.known).toHaveLength(3);
    const knownLiveCount = store.state.known.filter((x) => x === 1).length;
    expect(knownLiveCount).toBeLessThanOrEqual(1);
    expect(store.validationError).toBeNull();
  });

  it('点击槽位循环切换会自动跳过超出实/空总数的非法状态', () => {
    const store = useGameStore();
    store.loadPreset('phone-cond'); // 2实2空, known = [0, 1, 1, 0]（实弹槽位已标满）

    // 点击第 1 发（索引 0），应跳过 1(实弹)，直接从 0 -> 2(空弹) -> 0(未知)
    store.cycleKnownSlot(0);
    expect(store.state.known[0]).toBe(2);
    store.cycleKnownSlot(0);
    expect(store.state.known[0]).toBe(0);
  });

  it('撤销栈支持至少 30 步回退，且每步恢复完整状态', () => {
    const store = useGameStore();
    store.runSolveNow();

    // 连续操作 35 次（交错调整血量与道具）
    for (let i = 0; i < 35; i++) {
      store.adjustItem('player', 'cig', i % 2 === 0 ? 1 : -1);
    }
    expect(store.undoCount).toBe(35);

    for (let i = 0; i < 35; i++) {
      store.undo();
    }
    expect(store.undoCount).toBe(0);
    expect(store.state.playerItems.cig).toBe(0);
  });

  it('一键推进支持确定性直接执行与随机性挂载 pendingAction', () => {
    const store = useGameStore();
    store.loadPreset('inv-lethal'); // 第1发已知空，手锯+逆转器 -> 最优为确定性道具动作
    const topAction = store.solveResult!.ranked[0].action;
    expect(topAction.stochastic).toBe(false);

    store.triggerAction(topAction);
    expect(store.pendingAction).toBeNull();
    expect(store.undoCount).toBeGreaterThanOrEqual(2);

    // 切换到随机局面：1实1空+手锯，最优为朝自己开枪（stochastic = true）
    store.loadPreset('one-one-saw');
    const stochasticTop = store.solveResult!.ranked[0].action;
    expect(stochasticTop.stochastic).toBe(true);

    store.triggerAction(stochasticTop);
    expect(store.pendingAction?.label).toBe(stochasticTop.label);

    // 确认空弹结果 -> 保留我方回合、弹匣剩 1 实 0 空
    store.executeActionWithOutcome(stochasticTop, { kind: 'shell', isLive: false });
    expect(store.pendingAction).toBeNull();
    expect(store.state.turn).toBe('player');
    expect(store.state.live).toBe(1);
    expect(store.state.blank).toBe(0);
  });

  it('庄家快捷同步喝啤酒保留 isSawed，换弹重置手铐与手锯并保留血量/道具', () => {
    const store = useGameStore();
    store.loadPreset('default'); // 4/4 血, 2实2空
    store.adjustItem('dealer', 'beer', 1);
    store.toggleSawed();
    store.setCuff('dealer', 1);

    store.applyDealerQuickSync('beer_blank');
    expect(store.state.isSawed).toBe(true); // 喝啤酒不重置手锯
    expect(store.state.dealerItems.beer).toBe(0);
    expect(store.state.blank).toBe(1);

    // 换弹：清零手铐与锯管，保留血量与道具
    store.adjustHp('player', -1);
    store.adjustItem('player', 'mag', 1);
    store.startNewMagazine(3, 2);
    expect(store.state.playerHp).toBe(3);
    expect(store.state.playerItems.mag).toBe(1);
    expect(store.state.isSawed).toBe(false);
    expect(store.state.dealerCuff).toBe(0);
    expect(store.state.playerCuff).toBe(0);
    expect(store.state.live).toBe(3);
    expect(store.state.blank).toBe(2);
    expect(store.state.known).toEqual([0, 0, 0, 0, 0]);
  });
});
