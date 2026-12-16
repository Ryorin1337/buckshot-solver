import {
  ITEM_META,
  MED_DAMAGE_AMOUNT,
  MED_HEAL_AMOUNT,
  MED_HEAL_PROB,
  STEALABLE_ITEM_KEYS,
} from './constants';
import {
  cloneState,
  getTrueSlot0LiveProb,
  getUnknownLaterSlotIndices,
  getUnknownLaterSlotLiveProb,
  isProbStochastic,
  popSlot0,
  resolveMagReveal,
} from './probability';
import type {
  Action,
  ActionOutcome,
  GameState,
  StealableItemKey,
  TurnOwner,
} from './types';

const EPS = 1e-12;

export interface ActionBranch {
  name: string;
  prob: number;
  nextState: GameState;
  outcome?: ActionOutcome;
}

/**
 * 开枪后的回合与手铐状态结算：
 * - 自击空弹：保持回合，不触发手铐消耗或冷却重置；
 * - 回合结束：先将当前行动方自身的冷却手铐 (2) 归零 (0)；
 *   再检查对手是否处于已铐住状态 (1)：若是则跳过对手回合并将对手手铐置为冷却 (2)，
 *   行动方继续回合；否则回合交给对手。
 */
export function resolveTurnAfterShot(
  next: GameState,
  shooter: TurnOwner,
  hitSelfBlank: boolean,
): GameState {
  if (next.playerHp <= 0 || next.dealerHp <= 0) {
    return next;
  }
  if (next.live + next.blank === 0) {
    // 弹匣打空换弹已在 popSlot0 中清零手铐、手锯并将回合置为 player
    return next;
  }
  if (hitSelfBlank) {
    next.turn = shooter;
    return next;
  }

  if (shooter === 'player') {
    if (next.playerCuff === 2) {
      next.playerCuff = 0;
    }
    if (next.dealerCuff === 1) {
      next.dealerCuff = 2;
      next.turn = 'player';
    } else {
      next.turn = 'dealer';
    }
  } else {
    if (next.dealerCuff === 2) {
      next.dealerCuff = 0;
    }
    if (next.playerCuff === 1) {
      next.playerCuff = 2;
      next.turn = 'dealer';
    } else {
      next.turn = 'player';
    }
  }

  return next;
}

/**
 * 执行一次开枪（适用于我方或庄家）：
 * - 开枪后无论实弹空弹，isSawed 必定重置为 false；
 * - 实际弹种按 isInverted 逆向扣减原始弹匣计数。
 */
export function applyShot(
  state: GameState,
  shooter: TurnOwner,
  victim: TurnOwner,
  actualIsLive: boolean,
): GameState {
  const dmg = state.isSawed ? 2 : 1;
  const next = popSlot0(state, actualIsLive, true);

  if (actualIsLive) {
    if (victim === 'dealer') {
      next.dealerHp = Math.max(0, next.dealerHp - dmg);
    } else {
      next.playerHp = Math.max(0, next.playerHp - dmg);
    }
  }

  const hitSelfBlank = !actualIsLive && shooter === victim;
  return resolveTurnAfterShot(next, shooter, hitSelfBlank);
}

/**
 * 执行逆转器对弹匣和极性的修改（不扣减道具数量，由调用方扣减）：
 * - 若我方或庄家已知第 1 发，直接翻转该已知状态并互换 live/blank 计数，保持 isInverted = false；
 * - 若双方均未知第 1 发，翻转 isInverted 延迟结算标记。
 */
export function applyInverterEffect(
  state: GameState,
  actor: TurnOwner,
): GameState {
  const next = cloneState(state);

  if (actor === 'dealer') {
    // 庄家只在自身确知当前为空弹时使用逆转器
    if (next.isInverted) {
      next.isInverted = false;
      next.dealerSlot0 = 'live';
    } else {
      next.blank = Math.max(0, next.blank - 1);
      next.live += 1;
      next.dealerSlot0 = 'live';
      if (next.known.length > 0 && next.known[0] === 2) {
        next.known[0] = 1;
      }
    }
    return next;
  }

  // 我方使用逆转器
  if (next.known.length > 0 && next.known[0] !== 0) {
    if (next.isInverted) {
      next.isInverted = false;
    } else if (next.known[0] === 1) {
      next.known[0] = 2;
      next.live = Math.max(0, next.live - 1);
      next.blank += 1;
      if (next.dealerSlot0 === 'live') {
        next.dealerSlot0 = 'blank';
      }
    } else {
      next.known[0] = 1;
      next.blank = Math.max(0, next.blank - 1);
      next.live += 1;
      if (next.dealerSlot0 === 'blank') {
        next.dealerSlot0 = 'live';
      }
    }
    return next;
  }

  if (next.dealerSlot0 !== 'unknown') {
    if (next.isInverted) {
      next.isInverted = false;
    } else if (next.dealerSlot0 === 'live') {
      next.dealerSlot0 = 'blank';
      next.live = Math.max(0, next.live - 1);
      next.blank += 1;
    } else {
      next.dealerSlot0 = 'live';
      next.blank = Math.max(0, next.blank - 1);
      next.live += 1;
    }
    return next;
  }

  next.isInverted = !next.isInverted;
  return next;
}

/**
 * 生成我方当前回合的所有合法动作（含防偷/销毁保留，剪除明显无意义操作）：
 * - 满血时允许用肾上腺素偷庄家香烟消耗（销毁庄家回血）；
 * - 庄家有肾上腺素时允许满血抽自有香烟/已知空弹上自有手锯防被偷；
 * - 冷却中不可用手铐；已锯管不可再用或偷手锯；已知当前发不用自有放大镜；
 *   不可用肾上腺素偷肾上腺素；后序无未知弹位时不用自有手机。
 */
export function getLegalPlayerActions(state: GameState): Action[] {
  const total = state.live + state.blank;
  if (
    state.turn !== 'player' ||
    state.playerHp <= 0 ||
    state.dealerHp <= 0 ||
    total <= 0
  ) {
    return [];
  }

  const actions: Action[] = [];
  const pi = state.playerItems;
  const di = state.dealerItems;
  const pTrue = getTrueSlot0LiveProb(state);
  const slot0Stochastic = isProbStochastic(pTrue);
  const dealerHasAdrenaline = di.adrenaline > 0;
  const needPhoneCheck =
    total >= 2 && (pi.phone > 0 || (pi.adrenaline > 0 && di.phone > 0));
  const unknownLater = needPhoneCheck ? getUnknownLaterSlotIndices(state) : [];
  const pLaterLive = unknownLater.length > 0 ? getUnknownLaterSlotLiveProb(state) : 0;
  const phoneStochastic =
    unknownLater.length > 0 &&
    (unknownLater.length > 1 || isProbStochastic(pLaterLive));

  // 优先排列信息类、强控类与高爆发类道具，帮助非根节点尽早命中 1.0 短路
  if (
    pi.mag > 0 &&
    (state.known[0] ?? 0) === 0 &&
    (slot0Stochastic || (dealerHasAdrenaline && state.live > 0 && state.blank > 0))
  ) {
    actions.push({
      type: 'item',
      item: 'mag',
      label: '使用放大镜',
      stochastic: slot0Stochastic,
    });
  }

  if (pi.cuff > 0 && state.dealerCuff === 0) {
    actions.push({
      type: 'item',
      item: 'cuff',
      label: '手铐锁庄家',
      stochastic: false,
    });
  }

  if (
    pi.saw > 0 &&
    !state.isSawed &&
    (pTrue > EPS ||
      pi.inv > 0 ||
      pi.beer > 0 ||
      dealerHasAdrenaline ||
      (pi.adrenaline > 0 && (di.inv > 0 || di.beer > 0)))
  ) {
    actions.push({
      type: 'item',
      item: 'saw',
      label: '使用手锯',
      stochastic: false,
    });
  }

  if (pi.inv > 0 && !state.isInverted) {
    actions.push({
      type: 'item',
      item: 'inv',
      label: '使用逆转器',
      stochastic: false,
    });
  }

  if (pi.cig > 0 && (state.playerHp < state.maxHp || dealerHasAdrenaline)) {
    actions.push({
      type: 'item',
      item: 'cig',
      label: '抽香烟 (+1血)',
      stochastic: false,
    });
  }

  if (pi.adrenaline > 0) {
    for (const steal of STEALABLE_ITEM_KEYS) {
      if (di[steal] <= 0) continue;
      if (steal === 'saw' && state.isSawed) continue;
      if (steal === 'cuff' && state.dealerCuff !== 0) continue;
      if (steal === 'inv' && state.isInverted) continue;

      let stochastic = false;
      if (steal === 'mag') {
        stochastic = (state.known[0] ?? 0) === 0 && slot0Stochastic;
      } else if (steal === 'beer') {
        stochastic = slot0Stochastic;
      } else if (steal === 'med') {
        stochastic = true;
      } else if (steal === 'phone') {
        stochastic = phoneStochastic;
      }

      actions.push({
        type: 'adrenaline',
        steal,
        label: `肾上腺素偷${ITEM_META[steal].name}`,
        stochastic,
      });
    }
  }

  if (pi.beer > 0) {
    actions.push({
      type: 'item',
      item: 'beer',
      label: '喝啤酒退弹',
      stochastic: slot0Stochastic,
    });
  }

  if (pi.phone > 0 && unknownLater.length > 0) {
    actions.push({
      type: 'item',
      item: 'phone',
      label: '使用一次性手机',
      stochastic: phoneStochastic,
    });
  }

  if (pi.med > 0 && (state.playerHp < state.maxHp || dealerHasAdrenaline)) {
    actions.push({
      type: 'item',
      item: 'med',
      label: '吃过期药',
      stochastic: true,
    });
  }

  actions.push({
    type: 'shoot',
    target: 'dealer',
    label: '朝庄家开枪',
    stochastic: slot0Stochastic,
  });

  actions.push({
    type: 'shoot',
    target: 'self',
    label: '朝自己开枪',
    stochastic: slot0Stochastic,
  });

  return actions;
}

function expandPlayerItemEffect(
  base: GameState,
  item: StealableItemKey,
): ActionBranch[] {
  // base 已由调用方克隆，单分支操作直接原地修改避免双重克隆
  switch (item) {
    case 'cig': {
      base.playerHp = Math.min(base.maxHp, base.playerHp + 1);
      return [{ name: '回复 1 血', prob: 1, nextState: base }];
    }

    case 'saw': {
      base.isSawed = true;
      return [{ name: '锯断枪管', prob: 1, nextState: base }];
    }

    case 'cuff': {
      base.dealerCuff = 1;
      return [{ name: '铐住庄家', prob: 1, nextState: base }];
    }

    case 'inv': {
      const next = applyInverterEffect(base, 'player');
      return [{ name: '逆转当前弹', prob: 1, nextState: next }];
    }

    case 'mag': {
      if ((base.known[0] ?? 0) !== 0) {
        const actualIsLive =
          base.known[0] === 1 ? !base.isInverted : base.isInverted;
        const next = resolveMagReveal(base, 'player', actualIsLive);
        return [
          {
            name: actualIsLive ? '看到实弹' : '看到空弹',
            prob: 1,
            nextState: next,
            outcome: { kind: 'shell', isLive: actualIsLive },
          },
        ];
      }
      const pLive = getTrueSlot0LiveProb(base);
      const branches: ActionBranch[] = [];
      if (pLive > EPS) {
        branches.push({
          name: '看到实弹',
          prob: pLive,
          nextState: resolveMagReveal(base, 'player', true),
          outcome: { kind: 'shell', isLive: true },
        });
      }
      if (1 - pLive > EPS) {
        branches.push({
          name: '看到空弹',
          prob: 1 - pLive,
          nextState: resolveMagReveal(base, 'player', false),
          outcome: { kind: 'shell', isLive: false },
        });
      }
      return branches;
    }

    case 'beer': {
      const pLive = getTrueSlot0LiveProb(base);
      const branches: ActionBranch[] = [];
      if (pLive > EPS) {
        // 喝啤酒不重置 isSawed（除非弹匣打空换弹，由 popSlot0 内部处理）
        branches.push({
          name: '退出实弹',
          prob: pLive,
          nextState: popSlot0(base, true, false),
          outcome: { kind: 'shell', isLive: true },
        });
      }
      if (1 - pLive > EPS) {
        branches.push({
          name: '退出空弹',
          prob: 1 - pLive,
          nextState: popSlot0(base, false, false),
          outcome: { kind: 'shell', isLive: false },
        });
      }
      return branches;
    }

    case 'med': {
      const hurtState = cloneState(base);
      hurtState.playerHp = Math.max(0, hurtState.playerHp - MED_DAMAGE_AMOUNT);

      base.playerHp = Math.min(
        base.maxHp,
        base.playerHp + MED_HEAL_AMOUNT,
      );

      return [
        {
          name: `生效 (+${MED_HEAL_AMOUNT}血)`,
          prob: MED_HEAL_PROB,
          nextState: base,
          outcome: { kind: 'med', healed: true },
        },
        {
          name: `失效 (-${MED_DAMAGE_AMOUNT}血)`,
          prob: 1 - MED_HEAL_PROB,
          nextState: hurtState,
          outcome: { kind: 'med', healed: false },
        },
      ];
    }

    case 'phone': {
      const unknownIndices = getUnknownLaterSlotIndices(base);
      if (unknownIndices.length === 0) {
        return [
          {
            name: '无新弹位信息',
            prob: 1,
            nextState: base,
          },
        ];
      }

      const slotWeight = 1 / unknownIndices.length;
      const pLaterLive = getUnknownLaterSlotLiveProb(base);
      const branches: ActionBranch[] = [];

      for (const idx of unknownIndices) {
        if (pLaterLive > EPS) {
          const next = cloneState(base);
          next.known[idx] = 1;
          branches.push({
            name: `第 ${idx + 1} 发实弹`,
            prob: slotWeight * pLaterLive,
            nextState: next,
            outcome: { kind: 'phone', slotIndex: idx, isLive: true },
          });
        }
        if (1 - pLaterLive > EPS) {
          const next = cloneState(base);
          next.known[idx] = 2;
          branches.push({
            name: `第 ${idx + 1} 发空弹`,
            prob: slotWeight * (1 - pLaterLive),
            nextState: next,
            outcome: { kind: 'phone', slotIndex: idx, isLive: false },
          });
        }
      }
      return branches;
    }
  }
}

/**
 * 展开我方一个合法动作的所有可能后继状态与概率权重。
 */
export function getActionTransitions(
  state: GameState,
  action: Action,
): ActionBranch[] {
  if (action.type === 'shoot') {
    const pLive = getTrueSlot0LiveProb(state);
    const victim: TurnOwner = action.target === 'dealer' ? 'dealer' : 'player';
    const branches: ActionBranch[] = [];
    if (pLive > EPS) {
      branches.push({
        name: action.target === 'dealer' ? '实弹击中庄家' : '实弹击中自己',
        prob: pLive,
        nextState: applyShot(state, 'player', victim, true),
        outcome: { kind: 'shell', isLive: true },
      });
    }
    if (1 - pLive > EPS) {
      branches.push({
        name: action.target === 'dealer' ? '空弹未命中' : '空弹保留回合',
        prob: 1 - pLive,
        nextState: applyShot(state, 'player', victim, false),
        outcome: { kind: 'shell', isLive: false },
      });
    }
    return branches;
  }

  if (action.type === 'item') {
    const base = cloneState(state);
    base.playerItems[action.item] = Math.max(0, base.playerItems[action.item] - 1);
    return expandPlayerItemEffect(base, action.item);
  }

  // adrenaline
  const base = cloneState(state);
  base.playerItems.adrenaline = Math.max(0, base.playerItems.adrenaline - 1);
  base.dealerItems[action.steal] = Math.max(0, base.dealerItems[action.steal] - 1);
  return expandPlayerItemEffect(base, action.steal);
}

/**
 * 确定性状态转移入口（供前端“一键推进”及单测直接调用）。
 * 若动作含随机性，需传入 outcome 指定实际发生的分支结果。
 */
export function applyAction(
  state: GameState,
  action: Action,
  outcome?: ActionOutcome,
): GameState {
  if (action.type === 'shoot') {
    const victim: TurnOwner = action.target === 'dealer' ? 'dealer' : 'player';
    if (outcome?.kind === 'shell') {
      return applyShot(state, 'player', victim, outcome.isLive);
    }
    const branches = getActionTransitions(state, action);
    if (branches.length === 1) return branches[0].nextState;
    throw new Error('随机开枪动作必须提供 shell outcome');
  }

  const base = cloneState(state);
  let effectiveItem: StealableItemKey;
  if (action.type === 'item') {
    base.playerItems[action.item] = Math.max(0, base.playerItems[action.item] - 1);
    effectiveItem = action.item;
  } else {
    base.playerItems.adrenaline = Math.max(0, base.playerItems.adrenaline - 1);
    base.dealerItems[action.steal] = Math.max(0, base.dealerItems[action.steal] - 1);
    effectiveItem = action.steal;
  }

  if (effectiveItem === 'mag' && outcome?.kind === 'shell') {
    return resolveMagReveal(base, 'player', outcome.isLive);
  }
  if (effectiveItem === 'beer' && outcome?.kind === 'shell') {
    return popSlot0(base, outcome.isLive, false);
  }
  if (effectiveItem === 'med' && outcome?.kind === 'med') {
    if (outcome.healed) {
      base.playerHp = Math.min(base.maxHp, base.playerHp + MED_HEAL_AMOUNT);
    } else {
      base.playerHp = Math.max(0, base.playerHp - MED_DAMAGE_AMOUNT);
    }
    return base;
  }
  if (effectiveItem === 'phone' && outcome?.kind === 'phone') {
    if (outcome.slotIndex >= 0 && outcome.slotIndex < base.known.length) {
      base.known[outcome.slotIndex] = outcome.isLive ? 1 : 2;
    }
    return base;
  }

  const branches = expandPlayerItemEffect(base, effectiveItem);
  if (branches.length === 1) {
    return branches[0].nextState;
  }
  throw new Error(`随机动作 "${action.label}" 必须提供对应的 outcome`);
}
