import { describe, expect, it } from 'vitest';
import {
  MED_HEAL_PROB,
  applyAction,
  applyShot,
  createEmptyItems,
  evaluateHeuristic,
  getActionTransitions,
  getDealerSlot0LiveProb,
  getDealerStep,
  getLegalPlayerActions,
  getTrueSlot0LiveProb,
  popSlot0,
  resolveMagReveal,
  serializeState,
  solve,
  validateState,
  type GameState,
  type ItemCounts,
} from '../index';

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

describe('probability & magazine rules', () => {
  it('手机条件概率：2实2空、第1发未知、第2/3发已知实弹 -> 第1发实弹概率精确为 0.0%', () => {
    const s = makeState({
      live: 2,
      blank: 2,
      known: [0, 1, 1, 0],
    });
    expect(validateState(s)).toBeNull();
    expect(getTrueSlot0LiveProb(s)).toBe(0);

    // 若同时对第 1 发做了未知逆转，则实际必为实弹 (1.0)
    const inverted = makeState({
      live: 2,
      blank: 2,
      known: [0, 1, 1, 0],
      isInverted: true,
    });
    expect(getTrueSlot0LiveProb(inverted)).toBe(1);
  });

  it('逆转器扣弹逻辑：未知逆转后打出实际实弹，必须按翻转前的原始弹种扣减 blank', () => {
    const s = makeState({
      live: 1,
      blank: 2,
      known: [0, 0, 0],
      isInverted: true,
    });
    expect(getTrueSlot0LiveProb(s)).toBeCloseTo(2 / 3, 12);

    // 实际打出实弹 -> 原始弹为空弹 -> blank 从 2 减为 1，live 保持 1
    const afterLive = popSlot0(s, true, true);
    expect(afterLive.live).toBe(1);
    expect(afterLive.blank).toBe(1);
    expect(afterLive.known).toEqual([0, 0]);
    expect(afterLive.isInverted).toBe(false);

    // 实际打出空弹 -> 原始弹为实弹 -> live 从 1 减为 0，blank 保持 2
    const afterBlank = popSlot0(s, false, true);
    expect(afterBlank.live).toBe(0);
    expect(afterBlank.blank).toBe(2);
    expect(afterBlank.isInverted).toBe(false);
  });

  it('放大镜遇到已逆转弹：立即清除 isInverted，并把 1 发原始弹种转换为新弹种', () => {
    const s = makeState({
      live: 1,
      blank: 2,
      known: [0, 0, 0],
      isInverted: true,
    });

    // 放大镜看到实弹 -> 原始是空弹 -> blank-1, live+1, known[0]=1, isInverted=false
    const sawLive = resolveMagReveal(s, 'player', true);
    expect(sawLive.isInverted).toBe(false);
    expect(sawLive.live).toBe(2);
    expect(sawLive.blank).toBe(1);
    expect(sawLive.known).toEqual([1, 0, 0]);
    expect(getTrueSlot0LiveProb(sawLive)).toBe(1);

    // 打掉这发实弹后，剩余应为 1实1空
    const afterShoot = popSlot0(sawLive, true, true);
    expect(afterShoot.live).toBe(1);
    expect(afterShoot.blank).toBe(1);
  });

  it('庄家视角概率不偷看我方私有 known[]，仅依赖公开计数和 dealerSlot0', () => {
    const s = makeState({
      live: 1,
      blank: 1,
      known: [0, 1], // 我方由手机推理第 1 发必为空弹
      dealerSlot0: 'unknown',
    });
    expect(getTrueSlot0LiveProb(s)).toBe(0);
    expect(getDealerSlot0LiveProb(s)).toBe(0.5);
  });
});

describe('saw, handcuff & item rules', () => {
  it('手锯啤酒保留（修正 #1）：锯管后喝啤酒退弹保留 isSawed，开枪或换弹才重置为 false', () => {
    const s = makeState({
      live: 1,
      blank: 1,
      known: [2, 1],
      isSawed: true,
      playerItems: { beer: 1 },
    });

    const beerAction = getLegalPlayerActions(s).find(
      (a) => a.type === 'item' && a.item === 'beer',
    )!;
    expect(beerAction).toBeDefined();

    // 喝啤酒退掉第 1 发空弹，弹匣仍剩 1 发实弹 -> isSawed 必须保持 true
    const afterBeer = applyAction(s, beerAction, { kind: 'shell', isLive: false });
    expect(afterBeer.isSawed).toBe(true);
    expect(afterBeer.live).toBe(1);
    expect(afterBeer.blank).toBe(0);

    // 开枪打出空弹也必须重置 isSawed 为 false
    const blankSawState = makeState({
      live: 1,
      blank: 1,
      known: [2, 1],
      isSawed: true,
    });
    const afterBlankShot = applyShot(blankSawState, 'player', 'player', false);
    expect(afterBlankShot.isSawed).toBe(false);

    // 喝啤酒退掉最后一发触发换弹 -> isSawed 必须重置为 false，且手铐清零
    const lastShellSaw = makeState({
      live: 0,
      blank: 1,
      known: [2],
      isSawed: true,
      dealerCuff: 1,
      playerCuff: 2,
      playerItems: { beer: 1 },
    });
    const lastBeer = getLegalPlayerActions(lastShellSaw).find(
      (a) => a.type === 'item' && a.item === 'beer',
    )!;
    const afterReload = applyAction(lastShellSaw, lastBeer, {
      kind: 'shell',
      isLive: false,
    });
    expect(afterReload.live + afterReload.blank).toBe(0);
    expect(afterReload.isSawed).toBe(false);
    expect(afterReload.dealerCuff).toBe(0);
    expect(afterReload.playerCuff).toBe(0);
    expect(afterReload.turn).toBe('player');
  });

  it('手铐冷却防连铐与完整周期：0 -> 1 -> 2（禁铐）-> 庄家完整回合结束后归 0', () => {
    const cooled = makeState({
      live: 2,
      blank: 2,
      dealerCuff: 2,
      playerItems: { cuff: 1 },
    });
    const actions = getLegalPlayerActions(cooled);
    expect(actions.some((a) => a.type === 'item' && a.item === 'cuff')).toBe(false);

    // 完整流转验证
    let st = makeState({
      live: 3,
      blank: 3,
      dealerCuff: 0,
      playerItems: { cuff: 2 },
    });
    // 上铐 -> dealerCuff = 1
    const cuffAct = getLegalPlayerActions(st).find(
      (a) => a.type === 'item' && a.item === 'cuff',
    )!;
    st = applyAction(st, cuffAct);
    expect(st.dealerCuff).toBe(1);

    // 玩家自击空弹 -> 保持回合，不消耗手铐
    st = applyShot(st, 'player', 'player', false);
    expect(st.turn).toBe('player');
    expect(st.dealerCuff).toBe(1);

    // 玩家朝庄家开枪 -> 回合本该交庄家，但跳过庄家，dealerCuff 变 2，仍为玩家回合
    st = applyShot(st, 'player', 'dealer', false);
    expect(st.turn).toBe('player');
    expect(st.dealerCuff).toBe(2);
    expect(
      getLegalPlayerActions(st).some((a) => a.type === 'item' && a.item === 'cuff'),
    ).toBe(false);

    // 玩家结束额外回合 -> 交给庄家，dealerCuff 仍为 2
    st = applyShot(st, 'player', 'dealer', false);
    expect(st.turn).toBe('dealer');
    expect(st.dealerCuff).toBe(2);

    // 庄家自击空弹 -> 庄家回合未结束，dealerCuff 仍为 2
    st = applyShot(st, 'dealer', 'dealer', false);
    expect(st.turn).toBe('dealer');
    expect(st.dealerCuff).toBe(2);

    // 庄家打玩家结束完整回合 -> 交回玩家且 dealerCuff 归 0，可重新上铐
    st = applyShot(st, 'dealer', 'player', true);
    expect(st.turn).toBe('player');
    expect(st.dealerCuff).toBe(0);
    expect(
      getLegalPlayerActions(st).some((a) => a.type === 'item' && a.item === 'cuff'),
    ).toBe(true);
  });

  it('防误剪枝（修正 #4）：满血时允许用肾上腺素偷庄家香烟并消耗；禁止偷肾上腺素', () => {
    const s = makeState({
      maxHp: 4,
      playerHp: 4, // 我方满血
      dealerHp: 2,
      live: 1,
      blank: 1,
      playerItems: { adrenaline: 1 },
      dealerItems: { cig: 1, adrenaline: 1 },
    });

    const actions = getLegalPlayerActions(s);
    const stealCig = actions.find(
      (a) => a.type === 'adrenaline' && a.steal === 'cig',
    );
    expect(stealCig).toBeDefined();
    expect(
      actions.some((a) => a.type === 'adrenaline' && (a.steal as string) === 'adrenaline'),
    ).toBe(false);

    const next = applyAction(s, stealCig!);
    expect(next.playerHp).toBe(4); // 满血不溢出
    expect(next.playerItems.adrenaline).toBe(0);
    expect(next.dealerItems.cig).toBe(0); // 成功销毁庄家香烟
  });

  it('过期药默认概率常量（修正 #4）：40% 回 2 血 / 60% 扣 1 血', () => {
    expect(MED_HEAL_PROB).toBe(0.4);
    const s = makeState({
      maxHp: 4,
      playerHp: 1,
      live: 1,
      blank: 1,
      playerItems: { med: 1 },
    });
    const medAction = getLegalPlayerActions(s).find(
      (a) => a.type === 'item' && a.item === 'med',
    )!;
    const branches = getActionTransitions(s, medAction);
    expect(branches).toHaveLength(2);
    expect(branches[0].prob).toBeCloseTo(0.4, 12);
    expect(branches[0].nextState.playerHp).toBe(3);
    expect(branches[1].prob).toBeCloseTo(0.6, 12);
    expect(branches[1].nextState.playerHp).toBe(0);
  });
});

describe('heuristic symmetry & reload rules', () => {
  it('1 血额外修正双向对称（修正 #5）且换弹不继承手铐状态', () => {
    // 换弹时（live + blank === 0），手铐状态必须完全不影响估值
    const reloadBase = makeState({
      maxHp: 4,
      playerHp: 2,
      dealerHp: 2,
      live: 0,
      blank: 0,
      known: [],
      dealerCuff: 0,
      playerCuff: 0,
    });
    const reloadCuffed = makeState({
      maxHp: 4,
      playerHp: 2,
      dealerHp: 2,
      live: 0,
      blank: 0,
      known: [],
      dealerCuff: 1,
      playerCuff: 2,
    });
    expect(evaluateHeuristic(reloadBase)).toBe(evaluateHeuristic(reloadCuffed));

    // 1 血对称抵消：双方同为 1 血与双方同为 2 血（均无道具，maxHp=4）应得到完全相同的换弹估值
    const bothOne = makeState({
      maxHp: 4,
      playerHp: 1,
      dealerHp: 1,
      live: 0,
      blank: 0,
      known: [],
    });
    const bothTwo = makeState({
      maxHp: 4,
      playerHp: 2,
      dealerHp: 2,
      live: 0,
      blank: 0,
      known: [],
    });
    expect(evaluateHeuristic(bothOne)).toBeCloseTo(evaluateHeuristic(bothTwo), 12);

    // 对称性校验：在轮中同回合偏移消除后，(player=1, dealer=2) 与 (player=2, dealer=1) 的 logit 严格互为相反数
    const pLow = evaluateHeuristic(
      makeState({
        maxHp: 4,
        playerHp: 1,
        dealerHp: 2,
        live: 1,
        blank: 0,
        turn: 'player',
      }),
    );
    const dLow = evaluateHeuristic(
      makeState({
        maxHp: 4,
        playerHp: 2,
        dealerHp: 1,
        live: 1,
        blank: 0,
        turn: 'dealer',
      }),
    );
    expect(pLow + dLow).toBeCloseTo(1.0, 12);

    // 确认 1 血确实有额外修正：2v1 与 3v2 虽同为 +1 血差，但 2v1（庄家 1 血）估值必须严格高于 3v2
    const dealerAt1 = evaluateHeuristic(
      makeState({ maxHp: 4, playerHp: 2, dealerHp: 1, live: 0, blank: 0, known: [] }),
    );
    const dealerAt2 = evaluateHeuristic(
      makeState({ maxHp: 4, playerHp: 3, dealerHp: 2, live: 0, blank: 0, known: [] }),
    );
    expect(dealerAt1).toBeGreaterThan(dealerAt2);
  });

  it('估值单调性：多血或增加道具时估值严格上升', () => {
    const base = evaluateHeuristic(
      makeState({ maxHp: 4, playerHp: 2, dealerHp: 2, live: 0, blank: 0, known: [] }),
    );
    const moreHp = evaluateHeuristic(
      makeState({ maxHp: 4, playerHp: 3, dealerHp: 2, live: 0, blank: 0, known: [] }),
    );
    const moreCuff = evaluateHeuristic(
      makeState({
        maxHp: 4,
        playerHp: 2,
        dealerHp: 2,
        live: 0,
        blank: 0,
        known: [],
        playerItems: { cuff: 1 },
      }),
    );
    expect(moreHp).toBeGreaterThan(base);
    expect(moreCuff).toBeGreaterThan(base);
  });
});

describe('dealer AI & dealerSlot0 three-state rules', () => {
  it('庄家非对称视野（修正 #2）：我方已知第 1 发为空，庄家未知但有放大镜 -> 查看并落入 blank 分支', () => {
    const s = makeState({
      live: 1,
      blank: 1,
      known: [2, 0], // 我方已知第 1 发空
      dealerSlot0: 'unknown',
      turn: 'dealer',
      dealerItems: { mag: 1 },
    });

    const step = getDealerStep(s);
    expect(step.actionLabel).toBe('庄家使用放大镜');
    expect(step.branches).toHaveLength(1);
    expect(step.branches[0].prob).toBe(1);
    expect(step.branches[0].nextState.dealerSlot0).toBe('blank');
    expect(step.branches[0].nextState.dealerItems.mag).toBe(0);
  });

  it('庄家未知放大镜展开实/空两分支写入 dealerSlot0，消费第 1 发后重置为 unknown', () => {
    const s = makeState({
      live: 1,
      blank: 1,
      known: [0, 0],
      dealerSlot0: 'unknown',
      turn: 'dealer',
      dealerItems: { mag: 1 },
    });

    const step = getDealerStep(s);
    expect(step.actionLabel).toBe('庄家使用放大镜');
    expect(step.branches).toHaveLength(2);
    expect(step.branches[0].prob).toBeCloseTo(0.5, 12);
    expect(step.branches[0].nextState.dealerSlot0).toBe('live');
    expect(step.branches[1].prob).toBeCloseTo(0.5, 12);
    expect(step.branches[1].nextState.dealerSlot0).toBe('blank');

    // 在 live 分支下，庄家下一步应打我方，且开枪后 dealerSlot0 重置为 unknown
    const liveBranch = step.branches[0].nextState;
    const shootStep = getDealerStep(liveBranch);
    expect(shootStep.actionLabel).toBe('庄家朝我方开枪');
    expect(shootStep.branches).toHaveLength(1);
    expect(shootStep.branches[0].nextState.dealerSlot0).toBe('unknown');
    expect(shootStep.branches[0].nextState.playerHp).toBe(liveBranch.playerHp - 1);
  });

  it('庄家喝啤酒不重置 isSawed，且 1 血时不吃过期药', () => {
    const sawBeerDealer = makeState({
      live: 1,
      blank: 1,
      known: [0, 0],
      dealerSlot0: 'blank',
      isSawed: true,
      turn: 'dealer',
      dealerItems: { beer: 1 },
    });
    const step = getDealerStep(sawBeerDealer);
    expect(step.actionLabel).toBe('庄家喝啤酒');
    expect(step.branches[0].nextState.isSawed).toBe(true);
    expect(step.branches[0].nextState.dealerSlot0).toBe('unknown');

    // 庄家 1 血时跳过过期药，直接走后续开枪逻辑
    const oneHpMedDealer = makeState({
      maxHp: 4,
      dealerHp: 1,
      live: 1,
      blank: 0,
      known: [1],
      turn: 'dealer',
      dealerItems: { med: 1 },
    });
    const step2 = getDealerStep(oneHpMedDealer);
    expect(step2.actionLabel).toBe('庄家朝我方开枪');
  });

  it('庄家肾上腺素按优先级偷取，且 P_dealer === 0.5 均势按 50/50 展开开枪分支', () => {
    // 庄家掉血且实弹概率 > 0.5，我方同时有手锯和香烟 -> 优先偷手锯
    const stealState = makeState({
      maxHp: 4,
      dealerHp: 2,
      live: 2,
      blank: 1,
      turn: 'dealer',
      dealerItems: { adrenaline: 1 },
      playerItems: { saw: 1, cig: 1 },
    });
    const stealStep = getDealerStep(stealState);
    expect(stealStep.actionLabel).toBe('庄家肾上腺素偷手锯');
    expect(stealStep.branches[0].nextState.isSawed).toBe(true);
    expect(stealStep.branches[0].nextState.playerItems.saw).toBe(0);
    expect(stealStep.branches[0].nextState.dealerItems.adrenaline).toBe(0);

    // 均势 1实1空，无道具 -> 50% 打玩家 + 50% 打自己，总概率和为 1.0
    const tieState = makeState({
      live: 1,
      blank: 1,
      turn: 'dealer',
    });
    const tieStep = getDealerStep(tieState);
    expect(tieStep.actionLabel).toContain('50/50');
    expect(tieStep.branches).toHaveLength(4);
    const totalProb = tieStep.branches.reduce((acc, b) => acc + b.prob, 0);
    expect(totalProb).toBeCloseTo(1.0, 12);
  });

  it('一次性手机仅展开第 2~N 发未知槽位，结合已知槽位条件概率校正，且后序全已知时禁用', () => {
    const s = makeState({
      live: 2,
      blank: 2,
      known: [1, 0, 0, 0], // 第1发已知实弹，剩余未知池为 1实2空
      playerItems: { phone: 1 },
    });
    const phoneAct = getLegalPlayerActions(s).find(
      (a) => a.type === 'item' && a.item === 'phone',
    )!;
    expect(phoneAct).toBeDefined();

    const branches = getActionTransitions(s, phoneAct);
    expect(branches).toHaveLength(6); // 槽位 1,2,3 各实/空
    expect(branches.every((b) => b.outcome?.kind === 'phone' && b.outcome.slotIndex >= 1)).toBe(
      true,
    );
    const sumProb = branches.reduce((acc, b) => acc + b.prob, 0);
    expect(sumProb).toBeCloseTo(1.0, 12);
    // 任一槽位实弹概率应为 (1/3) * (1/3) = 1/9
    const slot1Live = branches.find(
      (b) => b.outcome?.kind === 'phone' && b.outcome.slotIndex === 1 && b.outcome.isLive,
    )!;
    expect(slot1Live.prob).toBeCloseTo(1 / 9, 12);

    // 后序全已知时禁用自有手机
    const allLaterKnown = makeState({
      live: 2,
      blank: 2,
      known: [0, 1, 2, 1],
      playerItems: { phone: 1 },
    });
    expect(
      getLegalPlayerActions(allLaterKnown).some(
        (a) => a.type === 'item' && a.item === 'phone',
      ),
    ).toBe(false);
  });
});

describe('Expectimax solver acceptance benchmarks', () => {
  it('1实1空验证：无道具 2v2 严格平局；我方持手锯或庄家持手锯时朝自己开枪显著占优', () => {
    // 1) 无道具 2v2 1实1空：无论打自己还是打庄家，结果分布均为 50% (2,1) + 50% (1,2)
    const bare = makeState({
      maxHp: 2,
      playerHp: 2,
      dealerHp: 2,
      live: 1,
      blank: 1,
    });
    const bareRes = solve(bare);
    const bareSelf = bareRes.ranked.find(
      (r) => r.action.type === 'shoot' && r.action.target === 'self',
    )!;
    const bareDealer = bareRes.ranked.find(
      (r) => r.action.type === 'shoot' && r.action.target === 'dealer',
    )!;
    expect(bareSelf.ev).toBeCloseTo(bareDealer.ev, 12);

    // 2) 我方持手锯（1实1空，双方2血）：朝自己开枪（空弹留回合+锯管直接2血斩杀）显著高于朝庄家开枪
    const withPlayerSaw = makeState({
      maxHp: 2,
      playerHp: 2,
      dealerHp: 2,
      live: 1,
      blank: 1,
      playerItems: { saw: 1 },
    });
    const pSawRes = solve(withPlayerSaw);
    expect(pSawRes.ranked[0].action).toMatchObject({
      type: 'shoot',
      target: 'self',
    });
    const pSawDealer = pSawRes.ranked.find(
      (r) => r.action.type === 'shoot' && r.action.target === 'dealer',
    )!;
    expect(pSawRes.ranked[0].ev).toBeGreaterThan(pSawDealer.ev + 0.02);

    // 3) 庄家持手锯（1实1空，双方2血）：朝自己开枪避免庄家拿到必中实弹锯管秒杀，显著高于朝庄家开枪
    const withDealerSaw = makeState({
      maxHp: 2,
      playerHp: 2,
      dealerHp: 2,
      live: 1,
      blank: 1,
      dealerItems: { saw: 1 },
    });
    const dSawRes = solve(withDealerSaw);
    expect(dSawRes.ranked[0].action).toMatchObject({
      type: 'shoot',
      target: 'self',
    });
    const dSawDealer = dSawRes.ranked.find(
      (r) => r.action.type === 'shoot' && r.action.target === 'dealer',
    )!;
    expect(dSawRes.ranked[0].ev).toBeGreaterThan(dSawDealer.ev + 0.05);
  });

  it('逆转器斩杀：庄家 2 血、1实2空（第1发已知空）、我方手锯+逆转器 -> 100.0% 必胜', () => {
    const s = makeState({
      maxHp: 4,
      playerHp: 2,
      dealerHp: 2,
      live: 1,
      blank: 2,
      known: [2, 0, 0],
      playerItems: { saw: 1, inv: 1 },
    });

    const res = solve(s);
    expect(res.truncated).toBe(false);
    expect(res.ranked[0].ev).toBeCloseTo(1.0, 12);
    expect(res.ranked[0].action.type).toBe('item');
    expect(['saw', 'inv']).toContain(
      res.ranked[0].action.type === 'item' ? res.ranked[0].action.item : '',
    );
  });

  it('肾上腺素防资敌：我方有肾上腺素、庄家有手锯且下轮可斩杀 -> 偷庄家手锯优于普通开枪', () => {
    const s = makeState({
      maxHp: 4,
      playerHp: 2,
      dealerHp: 4,
      live: 2,
      blank: 0,
      known: [1, 1],
      playerItems: { adrenaline: 1 },
      dealerItems: { saw: 1 },
    });

    const res = solve(s);
    const stealSaw = res.ranked.find(
      (r) => r.action.type === 'adrenaline' && r.action.steal === 'saw',
    )!;
    const shootDealer = res.ranked.find(
      (r) => r.action.type === 'shoot' && r.action.target === 'dealer',
    )!;

    expect(stealSaw).toBeDefined();
    expect(res.ranked[0].action).toMatchObject({
      type: 'adrenaline',
      steal: 'saw',
    });
    expect(shootDealer.ev).toBeCloseTo(0.0, 12);
    expect(stealSaw.ev).toBeGreaterThan(shootDealer.ev + 0.2);
  });

  it('满血偷烟实战收益：我方满血有肾上腺素、庄家残血有香烟 -> 偷烟高于直接开枪', () => {
    const s = makeState({
      maxHp: 4,
      playerHp: 4,
      dealerHp: 2,
      live: 1,
      blank: 1,
      known: [1, 2],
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
    expect(stealCig.ev).toBeGreaterThan(shootDealer.ev);
  });

  it('预算均分与防缓存污染（修正 #3）：截断子树绝不写入 memo，且不饿死后续候选动作', () => {
    const s = makeState({
      maxHp: 4,
      playerHp: 3,
      dealerHp: 3,
      live: 2,
      blank: 2,
      playerItems: { mag: 1, saw: 1, beer: 1, cuff: 1, inv: 1 },
      dealerItems: { mag: 1, saw: 1, cig: 1 },
    });

    // 1) 极小预算求解（强制大量截断），传入共享 memo
    const sharedMemo = new Map<string, number>();
    const tinyBudgetRes = solve(s, { nodeBudget: 25, memo: sharedMemo });
    expect(tinyBudgetRes.truncated).toBe(true);

    // 验证所有候选动作（包括排在最后的开枪动作）都获得了至少 1 个预算额度（未饿死）
    for (const r of tinyBudgetRes.ranked) {
      expect(r.nodesUsed).toBeGreaterThanOrEqual(1);
    }

    // 2) 复用同一 sharedMemo 以充裕预算精确求解，与全新干净 memo 结果必须完全一致
    const fullWithShared = solve(s, { nodeBudget: 200000, memo: sharedMemo });
    const fullClean = solve(s, { nodeBudget: 200000 });
    expect(fullClean.truncated).toBe(false);
    expect(fullWithShared.truncated).toBe(false);
    expect(fullWithShared.ranked[0].ev).toBeCloseTo(fullClean.ranked[0].ev, 12);

    // 校验 sharedMemo 中每个条目的值与干净求解一致
    const rootKey = serializeState(s);
    expect(sharedMemo.get(rootKey)).toBeUndefined(); // 根节点由 solve 分支循环求值，不直接写根 key
    for (const r of fullClean.ranked) {
      const matched = fullWithShared.ranked.find(
        (x) => x.action.label === r.action.label,
      )!;
      expect(matched.ev).toBeCloseTo(r.ev, 12);
    }
  });

  it('条件预案（Layer 4）：随机最优动作展开各结果分支的后续推荐动作与对应胜率', () => {
    const s = makeState({
      maxHp: 4,
      playerHp: 2,
      dealerHp: 2,
      live: 1,
      blank: 1,
      playerItems: { mag: 1, saw: 1 },
    });

    const res = solve(s);
    expect(res.ranked[0].action).toMatchObject({ type: 'item', item: 'mag' });
    expect(res.topBranches).toHaveLength(2);

    const liveBranch = res.topBranches.find((b) => b.name === '看到实弹')!;
    const blankBranch = res.topBranches.find((b) => b.name === '看到空弹')!;
    expect(liveBranch.prob).toBeCloseTo(0.5, 12);
    expect(liveBranch.val).toBeCloseTo(1.0, 12);
    expect(liveBranch.followUp).toBe('使用手锯');
    expect(blankBranch.prob).toBeCloseTo(0.5, 12);
    expect(blankBranch.val).toBeCloseTo(1.0, 12);
  });

  it('性能基准：3实3空、双方各持 6 件随机道具 -> 单次 solve() 耗时 < 100ms', () => {
    const scenarios: GameState[] = [
      makeState({
        maxHp: 5,
        playerHp: 4,
        dealerHp: 4,
        live: 3,
        blank: 3,
        playerItems: { mag: 1, saw: 1, beer: 1, cuff: 1, inv: 1, adrenaline: 1 },
        dealerItems: { mag: 1, saw: 1, cig: 1, cuff: 1, med: 1, beer: 1 },
      }),
      makeState({
        maxHp: 6,
        playerHp: 3,
        dealerHp: 5,
        live: 3,
        blank: 3,
        playerItems: { mag: 2, saw: 1, cig: 1, phone: 1, med: 1 },
        dealerItems: { adrenaline: 1, saw: 2, inv: 1, beer: 1, cig: 1 },
      }),
    ];

    // 预热一次 JIT
    solve(scenarios[0]);

    for (const sc of scenarios) {
      const res = solve(sc);
      expect(res.ranked.length).toBeGreaterThan(0);
      expect(res.ms).toBeLessThan(100);
    }
  });
});
