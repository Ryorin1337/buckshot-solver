import {
  DEALER_STEAL_PRIORITY,
  ITEM_META,
  MED_DAMAGE_AMOUNT,
  MED_HEAL_AMOUNT,
  MED_HEAL_PROB,
} from './constants';
import {
  cloneState,
  getDealerSlot0LiveProb,
  getTrueSlot0LiveProb,
  isProbCertainBlank,
  isProbCertainLive,
  popSlot0,
  resolveMagReveal,
} from './probability';
import { applyInverterEffect, applyShot } from './transition';
import type { GameState, StealableItemKey } from './types';

const EPS = 1e-12;

export interface DealerBranch {
  prob: number;
  nextState: GameState;
}

export interface DealerStep {
  actionLabel: string;
  branches: DealerBranch[];
}

function expandDealerItem(
  base: GameState,
  item: StealableItemKey,
): DealerBranch[] {
  // base 已由调用方克隆，单分支直接原地修改避免双重克隆
  switch (item) {
    case 'cig': {
      base.dealerHp = Math.min(base.maxHp, base.dealerHp + 1);
      return [{ prob: 1, nextState: base }];
    }

    case 'saw': {
      base.isSawed = true;
      return [{ prob: 1, nextState: base }];
    }

    case 'cuff': {
      base.playerCuff = 1;
      return [{ prob: 1, nextState: base }];
    }

    case 'inv': {
      return [{ prob: 1, nextState: applyInverterEffect(base, 'dealer') }];
    }

    case 'mag': {
      // 按真实条件概率展开实/空分支，并写入庄家三态字段 dealerSlot0
      const pTrue = getTrueSlot0LiveProb(base);
      const branches: DealerBranch[] = [];
      if (pTrue > EPS) {
        branches.push({
          prob: pTrue,
          nextState: resolveMagReveal(base, 'dealer', true),
        });
      }
      if (1 - pTrue > EPS) {
        branches.push({
          prob: 1 - pTrue,
          nextState: resolveMagReveal(base, 'dealer', false),
        });
      }
      return branches;
    }

    case 'med': {
      const hurt = cloneState(base);
      hurt.dealerHp = Math.max(0, hurt.dealerHp - MED_DAMAGE_AMOUNT);

      base.dealerHp = Math.min(base.maxHp, base.dealerHp + MED_HEAL_AMOUNT);

      return [
        { prob: MED_HEAL_PROB, nextState: base },
        { prob: 1 - MED_HEAL_PROB, nextState: hurt },
      ];
    }

    case 'beer': {
      // 喝啤酒按真实条件概率结算，且不重置 isSawed（除非换弹）
      const pTrue = getTrueSlot0LiveProb(base);
      const branches: DealerBranch[] = [];
      if (pTrue > EPS) {
        branches.push({
          prob: pTrue,
          nextState: popSlot0(base, true, false),
        });
      }
      if (1 - pTrue > EPS) {
        branches.push({
          prob: 1 - pTrue,
          nextState: popSlot0(base, false, false),
        });
      }
      return branches;
    }

    case 'phone': {
      return [{ prob: 1, nextState: base }];
    }
  }
}

function expandDealerShot(
  state: GameState,
  target: 'player' | 'dealer',
  weight: number,
): DealerBranch[] {
  const pTrue = getTrueSlot0LiveProb(state);
  const branches: DealerBranch[] = [];
  if (pTrue > EPS) {
    branches.push({
      prob: weight * pTrue,
      nextState: applyShot(state, 'dealer', target, true),
    });
  }
  if (1 - pTrue > EPS) {
    branches.push({
      prob: weight * (1 - pTrue),
      nextState: applyShot(state, 'dealer', target, false),
    });
  }
  return branches;
}

/**
 * 庄家 AI 单步固定策略树（严格按庄家自身视野决策，绝不偷看我方 known[]）：
 * 1. 香烟：掉血且有香烟 → 立即抽烟；
 * 2. 放大镜：庄家视角不确定且有放大镜 → 立即查看并展开 dealerSlot0；
 * 3. 肾上腺素：按 手锯 > 香烟 > 放大镜 > 手铐 > 逆转器 > 过期药 > 啤酒 偷取当前可用道具；
 * 4. 过期药：掉血、无香烟、当前血量 >= 2 且有过期药 → 吃过期药；
 * 5. 手铐：玩家未被铐 (0)、弹数 > 1 且庄家视角非已知空弹 → 锁手铐；
 * 6. 手锯：未锯管，且庄家已知实弹或 P_dealer > 0.5 → 上手锯；
 * 7. 逆转器：庄家已知空弹 → 立即逆转为实弹；
 * 8. 啤酒：庄家已知空弹（无逆转器）或庄家视角不确定且 P_dealer < 0.4 → 喝啤酒退弹；
 * 9. 开枪：P_dealer > 0.5 打玩家，P_dealer < 0.5 打自己，P_dealer == 0.5 各 50% 展开。
 */
export function getDealerStep(state: GameState): DealerStep {
  const total = state.live + state.blank;
  const di = state.dealerItems;
  const pi = state.playerItems;

  const pDealer = getDealerSlot0LiveProb(state);
  const dealerKnowsLive = isProbCertainLive(pDealer);
  const dealerKnowsBlank = isProbCertainBlank(pDealer);
  const dealerUncertain = !dealerKnowsLive && !dealerKnowsBlank;

  // 1. 香烟
  if (state.dealerHp < state.maxHp && di.cig > 0) {
    const base = cloneState(state);
    base.dealerItems.cig -= 1;
    return {
      actionLabel: '庄家抽香烟',
      branches: expandDealerItem(base, 'cig'),
    };
  }

  // 2. 放大镜
  if (dealerUncertain && di.mag > 0) {
    const base = cloneState(state);
    base.dealerItems.mag -= 1;
    return {
      actionLabel: '庄家使用放大镜',
      branches: expandDealerItem(base, 'mag'),
    };
  }

  // 3. 肾上腺素
  if (di.adrenaline > 0) {
    for (const steal of DEALER_STEAL_PRIORITY) {
      if (pi[steal] <= 0) continue;

      let useful = false;
      switch (steal) {
        case 'saw':
          useful = !state.isSawed && (dealerKnowsLive || pDealer > 0.5 + EPS);
          break;
        case 'cig':
          useful = state.dealerHp < state.maxHp;
          break;
        case 'mag':
          useful = dealerUncertain;
          break;
        case 'cuff':
          useful = state.playerCuff === 0 && total > 1 && !dealerKnowsBlank;
          break;
        case 'inv':
          useful = dealerKnowsBlank;
          break;
        case 'med':
          useful =
            state.dealerHp < state.maxHp && di.cig === 0 && state.dealerHp >= 2;
          break;
        case 'beer':
          useful =
            (dealerKnowsBlank && di.inv === 0) ||
            (dealerUncertain && pDealer < 0.4 - EPS);
          break;
        default:
          useful = false;
      }

      if (useful) {
        const base = cloneState(state);
        base.dealerItems.adrenaline -= 1;
        base.playerItems[steal] -= 1;
        return {
          actionLabel: `庄家肾上腺素偷${ITEM_META[steal].name}`,
          branches: expandDealerItem(base, steal),
        };
      }
    }
  }

  // 4. 过期药
  if (
    state.dealerHp < state.maxHp &&
    di.cig === 0 &&
    state.dealerHp >= 2 &&
    di.med > 0
  ) {
    const base = cloneState(state);
    base.dealerItems.med -= 1;
    return {
      actionLabel: '庄家吃过期药',
      branches: expandDealerItem(base, 'med'),
    };
  }

  // 5. 手铐
  if (state.playerCuff === 0 && total > 1 && !dealerKnowsBlank && di.cuff > 0) {
    const base = cloneState(state);
    base.dealerItems.cuff -= 1;
    return {
      actionLabel: '庄家上手铐',
      branches: expandDealerItem(base, 'cuff'),
    };
  }

  // 6. 手锯
  if (!state.isSawed && (dealerKnowsLive || pDealer > 0.5 + EPS) && di.saw > 0) {
    const base = cloneState(state);
    base.dealerItems.saw -= 1;
    return {
      actionLabel: '庄家使用手锯',
      branches: expandDealerItem(base, 'saw'),
    };
  }

  // 7. 逆转器
  if (dealerKnowsBlank && di.inv > 0) {
    const base = cloneState(state);
    base.dealerItems.inv -= 1;
    return {
      actionLabel: '庄家使用逆转器',
      branches: expandDealerItem(base, 'inv'),
    };
  }

  // 8. 啤酒
  if (
    di.beer > 0 &&
    ((dealerKnowsBlank && di.inv === 0) ||
      (dealerUncertain && pDealer < 0.4 - EPS))
  ) {
    const base = cloneState(state);
    base.dealerItems.beer -= 1;
    return {
      actionLabel: '庄家喝啤酒',
      branches: expandDealerItem(base, 'beer'),
    };
  }

  // 9. 开枪
  if (dealerKnowsLive || pDealer > 0.5 + EPS) {
    return {
      actionLabel: '庄家朝我方开枪',
      branches: expandDealerShot(state, 'player', 1),
    };
  }

  if (dealerKnowsBlank || pDealer < 0.5 - EPS) {
    return {
      actionLabel: '庄家朝自己开枪',
      branches: expandDealerShot(state, 'dealer', 1),
    };
  }

  // P_dealer === 0.5 均势：50% 打玩家，50% 打自己
  return {
    actionLabel: '庄家均势开枪 (50/50)',
    branches: [
      ...expandDealerShot(state, 'player', 0.5),
      ...expandDealerShot(state, 'dealer', 0.5),
    ],
  };
}
