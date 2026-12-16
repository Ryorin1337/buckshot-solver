export type ItemKey =
  | 'mag'
  | 'saw'
  | 'beer'
  | 'cuff'
  | 'cig'
  | 'inv'
  | 'adrenaline'
  | 'med'
  | 'phone';

export type StealableItemKey = Exclude<ItemKey, 'adrenaline'>;

export type ItemCounts = Record<ItemKey, number>;

/** 0 = 未知, 1 = 实弹, 2 = 空弹（仅表示我方视角已知信息） */
export type KnownShell = 0 | 1 | 2;

/** 庄家对当前第 1 发弹药的已知状态（仅引擎内部使用） */
export type DealerSlot0 = 'unknown' | 'live' | 'blank';

/** 手铐三态: 0 = 无, 1 = 已铐住（下轮跳过）, 2 = 冷却中（不可连铐） */
export type CuffState = 0 | 1 | 2;

export type TurnOwner = 'player' | 'dealer';

export interface GameState {
  maxHp: number;
  playerHp: number;
  dealerHp: number;
  live: number;
  blank: number;
  known: KnownShell[];
  dealerSlot0: DealerSlot0;
  isInverted: boolean;
  isSawed: boolean;
  dealerCuff: CuffState;
  playerCuff: CuffState;
  turn: TurnOwner;
  playerItems: ItemCounts;
  dealerItems: ItemCounts;
}

export type ShootAction = {
  type: 'shoot';
  target: 'dealer' | 'self';
  label: string;
  stochastic: boolean;
};

export type UseItemAction = {
  type: 'item';
  item: Exclude<ItemKey, 'adrenaline'>;
  label: string;
  stochastic: boolean;
};

export type StealItemAction = {
  type: 'adrenaline';
  steal: StealableItemKey;
  label: string;
  stochastic: boolean;
};

export type Action = ShootAction | UseItemAction | StealItemAction;

export type ActionOutcome =
  | { kind: 'shell'; isLive: boolean }
  | { kind: 'med'; healed: boolean }
  | { kind: 'phone'; slotIndex: number; isLive: boolean };

export interface OutcomeBranch {
  name: string;
  prob: number;
  followUp: string | null;
  val: number;
  outcome: ActionOutcome;
}

export interface RankedAction {
  action: Action;
  ev: number;
  truncated: boolean;
  nodesUsed: number;
}

export interface SolveOptions {
  /** 根节点总搜索节点预算，默认 40000（按合法动作均分，防排行失真） */
  nodeBudget?: number;
  /** 外部可选共享精确缓存（仅写入非截断精确结果） */
  memo?: Map<string, number>;
}

export interface SolveResult {
  terminal: 'win' | 'loss' | 'reload' | null;
  stateEv: number;
  ms: number;
  nodesVisited: number;
  truncated: boolean;
  slot0LiveProb: number;
  ranked: RankedAction[];
  topBranches: OutcomeBranch[];
}
