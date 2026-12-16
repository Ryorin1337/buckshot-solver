import { HEURISTIC_WEIGHTS, ITEM_KEYS, ITEM_META } from './constants';
import { getTrueSlot0LiveProb } from './probability';
import type { GameState, ItemCounts } from './types';

function evaluateSideItems(items: ItemCounts, hp: number, maxHp: number): number {
  let total = 0;
  for (const key of ITEM_KEYS) {
    const count = items[key];
    if (count <= 0) continue;

    let unitValue = ITEM_META[key].heuristicValue;
    if (key === 'cig' && hp >= maxHp) {
      unitValue *= HEURISTIC_WEIGHTS.fullHpCigFactor;
    } else if (key === 'med') {
      if (hp <= 1) {
        unitValue *= HEURISTIC_WEIGHTS.oneHpMedFactor;
      } else if (hp >= maxHp) {
        unitValue *= HEURISTIC_WEIGHTS.fullHpMedFactor;
      }
    }
    total += count * unitValue;
  }
  return total;
}

/**
 * 跨轮次残局估值函数（亦用于节点预算截断兜底）：
 * 1. 相对血量差 (H_p - H_d) / H_max；
 * 2. 1 血危险修正对我方和庄家严格双向对称（我方 1 血扣分，庄家 1 血加等量分）；
 * 3. 换弹匣（live + blank === 0）时不继承任何手铐或锯管状态，固定按我方先手计入红利；
 * 4. 双方剩余道具价值按同一规则对称计差；
 * 5. 经 Sigmoid 映射至 (0, 1)。
 */
export function evaluateHeuristic(state: GameState): number {
  if (state.dealerHp <= 0) return 1.0;
  if (state.playerHp <= 0) return 0.0;

  const maxHp = Math.max(1, state.maxHp);
  const hpDiff = (state.playerHp - state.dealerHp) / maxHp;
  let score = hpDiff * HEURISTIC_WEIGHTS.hpDiffWeight;

  // 1 血额外修正：严格双向对称
  if (state.playerHp === 1) {
    score -= HEURISTIC_WEIGHTS.oneHpPenalty;
  }
  if (state.dealerHp === 1) {
    score += HEURISTIC_WEIGHTS.oneHpPenalty;
  }

  // 回合先手红利：换弹时固定我方先手（且严格不继承手铐、锯管或情报）；
  // 轮中截断时按当前回合归属、已生效手铐、已锯枪管与已知弹位信息对称修正，防止信息/控制类动作在浅截断下被压低
  const isReload = state.live + state.blank === 0;
  if (isReload) {
    score += HEURISTIC_WEIGHTS.reloadFirstMoverBase / Math.sqrt(maxHp);
  } else {
    score +=
      state.turn === 'player'
        ? HEURISTIC_WEIGHTS.midRoundTurnBonus
        : -HEURISTIC_WEIGHTS.midRoundTurnBonus;

    // 轮中已生效手铐（双向对称）
    if (state.dealerCuff === 1) {
      score += ITEM_META.cuff.heuristicValue * 0.95;
    }
    if (state.playerCuff === 1) {
      score -= ITEM_META.cuff.heuristicValue * 0.95;
    }

    // 轮中已锯枪管（双向对称，按当前实弹概率加权）
    if (state.isSawed) {
      const pLive = getTrueSlot0LiveProb(state);
      const sawBonus = ITEM_META.saw.heuristicValue * (0.35 + 0.65 * pLive);
      score += state.turn === 'player' ? sawBonus : -sawBonus;
    }

    // 轮中情报价值（仅在弹匣同时含实/空弹时有实际信息增益，且对双方视角对称）
    if (state.live > 0 && state.blank > 0) {
      if ((state.known[0] ?? 0) !== 0) {
        score += ITEM_META.mag.heuristicValue * 0.9;
      }
      for (let i = 1; i < state.known.length; i++) {
        if (state.known[i] !== 0) {
          score += ITEM_META.phone.heuristicValue * 0.85;
        }
      }
      if (state.dealerSlot0 !== 'unknown') {
        score -= ITEM_META.mag.heuristicValue * 0.9;
      }
    }
  }

  // 剩余道具价值差（对称定价）
  const playerItemVal = evaluateSideItems(state.playerItems, state.playerHp, maxHp);
  const dealerItemVal = evaluateSideItems(state.dealerItems, state.dealerHp, maxHp);
  score += playerItemVal - dealerItemVal;

  return 1 / (1 + Math.exp(-HEURISTIC_WEIGHTS.sigmoidK * score));
}
