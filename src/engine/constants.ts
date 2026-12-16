import type { ItemCounts, ItemKey, StealableItemKey } from './types';

export const ITEM_KEYS: readonly ItemKey[] = [
  'mag',
  'saw',
  'beer',
  'cuff',
  'cig',
  'inv',
  'adrenaline',
  'med',
  'phone',
] as const;

export const STEALABLE_ITEM_KEYS: readonly StealableItemKey[] = [
  'mag',
  'saw',
  'beer',
  'cuff',
  'cig',
  'inv',
  'med',
  'phone',
] as const;

/** 庄家使用肾上腺素偷取我方道具时的优先级 */
export const DEALER_STEAL_PRIORITY: readonly StealableItemKey[] = [
  'saw',
  'cig',
  'mag',
  'cuff',
  'inv',
  'med',
  'beer',
] as const;

export interface ItemMeta {
  key: ItemKey;
  name: string;
  shortName: string;
  /** 跨轮次残局估值基础权重 */
  heuristicValue: number;
}

export const ITEM_META: Record<ItemKey, ItemMeta> = {
  mag: { key: 'mag', name: '放大镜', shortName: '放大镜', heuristicValue: 0.30 },
  saw: { key: 'saw', name: '手锯', shortName: '手锯', heuristicValue: 0.40 },
  beer: { key: 'beer', name: '啤酒', shortName: '啤酒', heuristicValue: 0.16 },
  cuff: { key: 'cuff', name: '手铐', shortName: '手铐', heuristicValue: 0.42 },
  cig: { key: 'cig', name: '香烟', shortName: '香烟', heuristicValue: 0.28 },
  inv: { key: 'inv', name: '逆转器', shortName: '逆转器', heuristicValue: 0.26 },
  adrenaline: { key: 'adrenaline', name: '肾上腺素', shortName: '肾上腺素', heuristicValue: 0.36 },
  med: { key: 'med', name: '过期药', shortName: '过期药', heuristicValue: 0.10 },
  phone: { key: 'phone', name: '一次性手机', shortName: '手机', heuristicValue: 0.15 },
};

/** 过期药生效概率常量：40% 回 2 血 / 60% 扣 1 血 */
export const MED_HEAL_PROB = 0.4;
export const MED_HEAL_AMOUNT = 2;
export const MED_DAMAGE_AMOUNT = 1;

/** 求解器默认总节点预算 */
export const DEFAULT_NODE_BUDGET = 40000;

/** 跨轮次残局估值权重配置（集中管理便于调参） */
export const HEURISTIC_WEIGHTS = {
  /** 相对血量差 (H_p - H_d) / H_max 系数 */
  hpDiffWeight: 3.2,
  /** 1 血双向对称危险修正（我方 1 血扣分，庄家 1 血加等量分） */
  oneHpPenalty: 0.55,
  /** 换弹匣时我方固定先手的基础红利（除以 sqrt(maxHp)） */
  reloadFirstMoverBase: 0.55,
  /** 轮中截断时的当前回合归属修正（双向对称） */
  midRoundTurnBonus: 0.22,
  /** 满血时香烟折价系数 */
  fullHpCigFactor: 0.65,
  /** 1 血时过期药折价系数（60% 致死） */
  oneHpMedFactor: 0.25,
  /** 满血时过期药折价系数 */
  fullHpMedFactor: 0.40,
  /** Sigmoid 斜率系数 */
  sigmoidK: 1.0,
} as const;

export function createEmptyItems(): ItemCounts {
  return {
    mag: 0,
    saw: 0,
    beer: 0,
    cuff: 0,
    cig: 0,
    inv: 0,
    adrenaline: 0,
    med: 0,
    phone: 0,
  };
}
