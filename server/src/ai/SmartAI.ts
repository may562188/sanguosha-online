import type {
  CardInstance,
  GameActionPayload,
  PendingPrompt,
} from '../../../shared/src/types.js';
import { isBlackSuit, isRedSuit } from '../engine/cards.js';
import { GameEngine, InternalPlayer } from '../engine/GameEngine.js';
import { getGeneralById } from '../engine/generals.js';

const GENERAL_POWER_RANK: Record<string, number> = {
  sunquan: 98,
  guojia: 95,
  huatuo: 92,
  zhouyu: 90,
  lvbu: 89,
  diaochan: 88,
  liubei: 87,
  caocao: 86,
  zhenji: 85,
  zhaoyun: 84,
  zhangfei: 83,
  guanyu: 82,
  ganning: 81,
  zhugeliang: 80,
  simayi: 79,
  xiahoudun: 76,
};

function cardKeepValue(card: CardInstance): number {
  switch (card.key) {
    case 'peach':
      return 100;
    case 'wuxie':
      return 85;
    case 'dodge':
      return 78;
    case 'wuzhong':
      return 75;
    case 'shunshou':
    case 'lebusishu':
      return 68;
    case 'nanman':
    case 'wanjian':
    case 'juedou':
      return 64;
    case 'slash':
      return 55;
    case 'guohe':
    case 'taoyuan':
    case 'wugu':
      return 50;
    default:
      return 38;
  }
}

function getHostilityScore(
  engine: GameEngine,
  ai: InternalPlayer,
  candidate: InternalPlayer,
): number {
  if (!candidate.alive || candidate.playerId === ai.playerId) return -999;

  const alive = engine.getAlivePlayers();
  const aliveRebels = alive.filter((p) => p.identity === 'rebel').length;
  let score = 0;

  if (ai.identity === 'rebel') {
    if (candidate.identity === 'lord') score += 90;
    else if (candidate.identity === 'loyalist') score += 45;
    else if (candidate.identity === 'renegade') score += 25;
    else score -= 40; // Don't attack fellow rebels
  } else if (ai.identity === 'loyalist') {
    if (candidate.identity === 'lord') return -500; // Never attack Lord!
    if (candidate.identity === 'rebel') score += 70;
    else if (candidate.identity === 'renegade') score += 55;
  } else if (ai.identity === 'lord') {
    if (candidate.identity === 'rebel') score += 65;
    else if (candidate.identity === 'renegade') score += 50;
    else score -= 10; // Careful with loyalist
  } else if (ai.identity === 'renegade') {
    // Renegade keeps Lord alive while rebels exist, then fights Lord 1v1
    if (alive.length <= 2) {
      score += candidate.identity === 'lord' ? 100 : 80;
    } else if (aliveRebels > 0) {
      if (candidate.identity === 'lord') score -= 35;
      else if (candidate.identity === 'rebel') score += 75;
      else score += 55;
    } else {
      score += candidate.identity === 'loyalist' ? 80 : 60;
    }
  }

  // Prefer finishing low-HP targets
  score += Math.max(0, 5 - candidate.hp) * 10;
  // Slightly prefer targets with fewer hand cards (easier to hit)
  score += Math.max(0, 4 - candidate.hand.length) * 3;
  return score;
}

function isAllyForRescue(
  engine: GameEngine,
  ai: InternalPlayer,
  dying: InternalPlayer,
): boolean {
  if (dying.playerId === ai.playerId) return true;
  if (ai.identity === 'loyalist' && dying.identity === 'lord') return true;
  if (ai.identity === 'rebel' && dying.identity === 'rebel') return true;
  if (ai.identity === 'renegade' && dying.identity === 'lord') {
    // Save Lord if there are still other living players (otherwise Rebels win!)
    return engine.getAlivePlayers().length > 2;
  }
  return false;
}

export function decideAIAction(
  engine: GameEngine,
  aiPlayerId: string,
): Omit<GameActionPayload, 'actionId' | 'roomCode'> | null {
  const ai = engine.getPlayerOrNull(aiPlayerId);
  if (!ai) return null;

  // 1. General selection
  if (engine.state.stage === 'general_select') {
    const prompt = engine.state.pendingPrompt;
    if (!prompt || prompt.targetPlayerId !== aiPlayerId) return null;
    const sorted = [...ai.generalCandidates].sort(
      (a, b) => (GENERAL_POWER_RANK[b] ?? 70) - (GENERAL_POWER_RANK[a] ?? 70),
    );
    return {
      type: 'select_general',
      generalId: sorted[0] ?? ai.generalCandidates[0],
      promptId: prompt.id,
    };
  }

  // 2. Pending Prompt Response
  if (engine.state.pendingPrompt) {
    const prompt = engine.state.pendingPrompt;
    if (prompt.targetPlayerId !== aiPlayerId) return null;
    return decidePromptAction(engine, ai, prompt);
  }

  // 3. Active Turn Play Phase
  const currentTurn = engine.state.players[engine.state.currentTurnSeat];
  if (currentTurn.playerId !== aiPlayerId || !ai.alive) return null;

  if (engine.state.phase === 'discard') {
    const excess = ai.hand.length - Math.max(0, ai.hp);
    const toDiscard = [...ai.hand]
      .sort((a, b) => cardKeepValue(a) - cardKeepValue(b))
      .slice(0, Math.max(0, excess))
      .map((c) => c.id);
    return { type: 'discard_cards', cardIds: toDiscard };
  }

  if (engine.state.phase !== 'play') return null;

  return decidePlayPhaseMove(engine, ai);
}

function decidePromptAction(
  engine: GameEngine,
  ai: InternalPlayer,
  prompt: PendingPrompt,
): Omit<GameActionPayload, 'actionId' | 'roomCode'> {
  if (prompt.type === 'discard_cards') {
    const need = prompt.minCards ?? 1;
    const sorted = [...ai.hand].sort((a, b) => cardKeepValue(a) - cardKeepValue(b));
    return {
      type: 'discard_cards',
      cardIds: sorted.slice(0, need).map((c) => c.id),
      promptId: prompt.id,
    };
  }

  if (prompt.type === 'wugu_choose') {
    const pool = prompt.candidateCards ?? [];
    const best = [...pool].sort((a, b) => cardKeepValue(b) - cardKeepValue(a))[0];
    return {
      type: 'respond_prompt',
      cardIds: best ? [best.id] : [],
      promptId: prompt.id,
    };
  }

  if (prompt.type === 'guanxing_order') {
    const cards = [...(prompt.candidateCards ?? [])].sort(
      (a, b) => cardKeepValue(b) - cardKeepValue(a),
    );
    const keepTop = cards.slice(0, Math.min(2, cards.length)).map((c) => c.id);
    const sendBottom = cards.slice(keepTop.length).map((c) => c.id);
    return {
      type: 'respond_prompt',
      promptId: prompt.id,
      choice: { topCardIds: keepTop, bottomCardIds: sendBottom },
    };
  }

  if (
    prompt.type === 'shunshou_choose' ||
    prompt.type === 'guohe_choose' ||
    prompt.type === 'fankui_choose'
  ) {
    const meta = (prompt.metadata ?? {}) as {
      handCount?: number;
      equips?: Record<string, CardInstance | null>;
      judgeZone?: CardInstance[];
    };
    for (const slot of ['armor', 'plusHorse', 'weapon', 'minusHorse']) {
      if (meta.equips?.[slot]) {
        return {
          type: 'respond_prompt',
          promptId: prompt.id,
          choice: { zone: 'equip', slot },
        };
      }
    }
    if ((meta.handCount ?? 0) > 0) {
      return {
        type: 'respond_prompt',
        promptId: prompt.id,
        choice: { zone: 'hand', handIndex: 0 },
      };
    }
    if (meta.judgeZone && meta.judgeZone.length > 0) {
      return {
        type: 'respond_prompt',
        promptId: prompt.id,
        choice: { zone: 'judge', cardId: meta.judgeZone[0].id },
      };
    }
    return { type: 'pass_prompt', promptId: prompt.id };
  }

  if (prompt.type === 'respond_peach') {
    const dying = prompt.sourcePlayerId
      ? engine.getPlayerOrNull(prompt.sourcePlayerId)
      : null;
    if (dying && isAllyForRescue(engine, ai, dying)) {
      const isOutOfTurn =
        engine.state.players[engine.state.currentTurnSeat].playerId !== ai.playerId;
      const peachCard = ai.hand
        .filter((c) => engine.canCardActAsPeach(ai, c, isOutOfTurn))
        .sort((a, b) => (a.key === 'peach' ? -1 : 1) || cardKeepValue(a) - cardKeepValue(b))[0];
      if (peachCard) {
        return {
          type: 'respond_prompt',
          cardIds: [peachCard.id],
          promptId: prompt.id,
        };
      }
    }
    return { type: 'pass_prompt', promptId: prompt.id };
  }

  if (prompt.type === 'respond_dodge' || prompt.type === 'respond_wanjian') {
    const dodgeCard = ai.hand
      .filter((c) => engine.canCardActAsDodge(ai, c))
      .sort((a, b) => {
        // Prefer real dodge over converting slash/valuable black cards
        const aScore = a.key === 'dodge' ? 0 : cardKeepValue(a);
        const bScore = b.key === 'dodge' ? 0 : cardKeepValue(b);
        return aScore - bScore;
      })[0];
    if (dodgeCard) {
      return {
        type: 'respond_prompt',
        cardIds: [dodgeCard.id],
        promptId: prompt.id,
      };
    }
    return { type: 'pass_prompt', promptId: prompt.id };
  }

  if (prompt.type === 'respond_duel' || prompt.type === 'respond_nanman') {
    const slashCard = ai.hand
      .filter((c) => engine.canCardActAsSlash(ai, c))
      .sort((a, b) => {
        const aScore = a.key === 'slash' ? 0 : cardKeepValue(a);
        const bScore = b.key === 'slash' ? 0 : cardKeepValue(b);
        return aScore - bScore;
      })[0];
    if (slashCard) {
      return {
        type: 'respond_prompt',
        cardIds: [slashCard.id],
        promptId: prompt.id,
      };
    }
    return { type: 'pass_prompt', promptId: prompt.id };
  }

  if (prompt.type === 'respond_nullification') {
    const target = prompt.sourcePlayerId
      ? engine.getPlayerOrNull(prompt.sourcePlayerId)
      : null;
    const wuxie = ai.hand.find((c) => c.key === 'wuxie');
    if (wuxie && target) {
      // Nullify if target is self (harmful trick) or high-hostility enemy's wuzhong
      const isHarmfulToSelf = target.playerId === ai.playerId;
      const isBeneficialToEnemy =
        prompt.promptText.includes('无中生有') &&
        getHostilityScore(engine, ai, target) > 35;
      if (isHarmfulToSelf || isBeneficialToEnemy) {
        return {
          type: 'respond_prompt',
          cardIds: [wuxie.id],
          promptId: prompt.id,
        };
      }
    }
    return { type: 'pass_prompt', promptId: prompt.id };
  }

  return { type: 'pass_prompt', promptId: prompt.id };
}

function decidePlayPhaseMove(
  engine: GameEngine,
  ai: InternalPlayer,
): Omit<GameActionPayload, 'actionId' | 'roomCode'> {
  const others = engine
    .getAlivePlayers()
    .filter((p) => p.playerId !== ai.playerId)
    .sort(
      (a, b) =>
        getHostilityScore(engine, ai, b) - getHostilityScore(engine, ai, a),
    );
  const enemies = others.filter((p) => getHostilityScore(engine, ai, p) > 0);
  const topEnemy = enemies[0] ?? others[0];

  // 1. Heal self with Peach
  if (ai.hp < ai.maxHp) {
    const peach = ai.hand.find((c) => c.key === 'peach');
    if (peach) {
      return { type: 'play_card', cardIds: [peach.id] };
    }
  }

  // 2. 华佗【青囊】
  if (engine.hasSkill(ai, 'qingnang') && !(ai.skillUsedThisTurn.qingnang) && ai.hand.length > 0) {
    const healTarget =
      ai.hp < ai.maxHp
        ? ai
        : engine
            .getAlivePlayers()
            .find((p) => p.hp < p.maxHp && isAllyForRescue(engine, ai, p));
    if (healTarget) {
      const discard = [...ai.hand].sort((a, b) => cardKeepValue(a) - cardKeepValue(b))[0];
      if (discard && discard.key !== 'peach') {
        return {
          type: 'use_skill',
          skillId: 'qingnang',
          cardIds: [discard.id],
          targetIds: [healTarget.playerId],
        };
      }
    }
  }

  // 3. 无中生有 (Always great)
  const wuzhong = ai.hand.find((c) => c.key === 'wuzhong');
  if (wuzhong) {
    return { type: 'play_card', cardIds: [wuzhong.id] };
  }

  // 4. Equip beneficial gear
  for (const card of ai.hand) {
    if (card.category === 'equip' && card.equipSlot) {
      const current = ai.equips[card.equipSlot];
      if (!current) {
        return { type: 'play_card', cardIds: [card.id] };
      }
      // Upgrade weapon if longer range or switching to zhuge with >=2 slashes
      if (card.equipSlot === 'weapon') {
        const slashCount = ai.hand.filter((c) => engine.canCardActAsSlash(ai, c)).length;
        if (card.key === 'zhuge' && slashCount >= 2 && current.key !== 'zhuge') {
          return { type: 'play_card', cardIds: [card.id] };
        }
        if ((card.attackRange ?? 1) > (current.attackRange ?? 1) && current.key !== 'zhuge') {
          return { type: 'play_card', cardIds: [card.id] };
        }
      }
    }
  }

  // 5. 孙权【制衡】 — cycle low-value cards once per turn
  if (engine.hasSkill(ai, 'zhiheng') && !ai.skillUsedThisTurn.zhiheng && ai.hand.length >= 2) {
    const weakCards = ai.hand.filter(
      (c) => c.key !== 'peach' && c.key !== 'dodge' && c.key !== 'wuzhong',
    );
    if (weakCards.length > 0) {
      return {
        type: 'use_skill',
        skillId: 'zhiheng',
        cardIds: weakCards.slice(0, 3).map((c) => c.id),
      };
    }
  }

  // 6. 刘备【仁德】 — give 2 excess cards to ally to heal 1 HP
  if (engine.hasSkill(ai, 'rende') && ai.hp < ai.maxHp && ai.hand.length >= 3 && ai.rendeGivenThisTurn < 2) {
    const ally = others.find((p) => isAllyForRescue(engine, ai, p));
    if (ally) {
      const give = [...ai.hand]
        .sort((a, b) => cardKeepValue(a) - cardKeepValue(b))
        .slice(0, 2 - ai.rendeGivenThisTurn);
      if (give.length > 0) {
        return {
          type: 'use_skill',
          skillId: 'rende',
          cardIds: give.map((c) => c.id),
          targetIds: [ally.playerId],
        };
      }
    }
  }

  // 7. 顺手牵羊
  const shunshou = ai.hand.find((c) => c.key === 'shunshou');
  if (shunshou) {
    const target = enemies.find(
      (e) =>
        engine.getDistance(ai.playerId, e.playerId) <= 1 &&
        (e.hand.length > 0 || e.equips.weapon || e.equips.armor || e.equips.plusHorse || e.equips.minusHorse),
    );
    if (target) {
      return { type: 'play_card', cardIds: [shunshou.id], targetIds: [target.playerId] };
    }
  }

  // 8. 过河拆桥 / 甘宁【奇袭】
  const guohe = ai.hand.find((c) => c.key === 'guohe');
  if (guohe) {
    const target = enemies.find(
      (e) =>
        e.hand.length > 0 ||
        e.equips.weapon ||
        e.equips.armor ||
        e.equips.plusHorse ||
        e.equips.minusHorse,
    );
    if (target) {
      return { type: 'play_card', cardIds: [guohe.id], targetIds: [target.playerId] };
    }
  } else if (engine.hasSkill(ai, 'qixi') && topEnemy && (topEnemy.hand.length > 0 || topEnemy.equips.armor)) {
    const blackDisposable = ai.hand.find(
      (c) => isBlackSuit(c.suit) && c.key !== 'wuxie' && c.key !== 'slash',
    );
    if (blackDisposable) {
      return {
        type: 'play_card',
        cardIds: [blackDisposable.id],
        targetIds: [topEnemy.playerId],
        choice: { asCardKey: 'guohe' },
      };
    }
  }

  // 9. 乐不思蜀
  const lebu = ai.hand.find((c) => c.key === 'lebusishu');
  if (lebu) {
    const target = enemies.find((e) => !e.judgeZone.some((z) => z.key === 'lebusishu'));
    if (target) {
      return { type: 'play_card', cardIds: [lebu.id], targetIds: [target.playerId] };
    }
  }

  // 10. 桃园结义 (only if self is hurt or allies benefit more than enemies)
  const taoyuan = ai.hand.find((c) => c.key === 'taoyuan');
  if (taoyuan) {
    const hurtAllies =
      (ai.hp < ai.maxHp ? 1 : 0) +
      others.filter((p) => p.hp < p.maxHp && isAllyForRescue(engine, ai, p)).length;
    const hurtEnemies = enemies.filter((e) => e.hp < e.maxHp).length;
    if (hurtAllies >= hurtEnemies && hurtAllies > 0) {
      return { type: 'play_card', cardIds: [taoyuan.id] };
    }
  }

  // 11. 五谷丰登
  const wugu = ai.hand.find((c) => c.key === 'wugu');
  if (wugu) {
    return { type: 'play_card', cardIds: [wugu.id] };
  }

  // 12. 南蛮入侵 / 万箭齐发
  const nanman = ai.hand.find((c) => c.key === 'nanman');
  if (nanman && enemies.length >= 1) {
    return { type: 'play_card', cardIds: [nanman.id] };
  }
  const wanjian = ai.hand.find((c) => c.key === 'wanjian');
  if (wanjian && enemies.length >= 1) {
    return { type: 'play_card', cardIds: [wanjian.id] };
  }

  // 13. 貂蝉【离间】
  if (engine.hasSkill(ai, 'lijian') && !ai.skillUsedThisTurn.lijian && ai.hand.length >= 2) {
    const maleEnemies = enemies.filter((e) => {
      const g = e.generalId ? getGeneralById(e.generalId) : null;
      return g?.gender === 'male';
    });
    if (maleEnemies.length >= 2) {
      const drop = [...ai.hand].sort((a, b) => cardKeepValue(a) - cardKeepValue(b))[0];
      if (drop && drop.key !== 'peach') {
        return {
          type: 'use_skill',
          skillId: 'lijian',
          cardIds: [drop.id],
          targetIds: [maleEnemies[0].playerId, maleEnemies[1].playerId],
        };
      }
    }
  }

  // 14. 周瑜【反间】
  if (engine.hasSkill(ai, 'fanjian') && !ai.skillUsedThisTurn.fanjian && ai.hand.length >= 2 && topEnemy) {
    return {
      type: 'use_skill',
      skillId: 'fanjian',
      targetIds: [topEnemy.playerId],
    };
  }

  // 15. 决斗 (use when holding at least 1 slash or enemy has low hand)
  const juedou = ai.hand.find((c) => c.key === 'juedou');
  if (juedou) {
    const mySlashes = ai.hand.filter((c) => engine.canCardActAsSlash(ai, c)).length;
    const duelTarget = enemies.find(
      (e) =>
        !(engine.hasSkill(e, 'kongcheng') && e.hand.length === 0) &&
        (mySlashes >= 1 || e.hand.length <= 1),
    );
    if (duelTarget) {
      return { type: 'play_card', cardIds: [juedou.id], targetIds: [duelTarget.playerId] };
    }
  }

  // 16. 杀 (real Slash, or 关羽武圣 red non-peach card, or 赵云龙胆 excess Dodge)
  const canSlashNow = ai.slashUsedThisTurn < 1 || engine.hasUnlimitedSlash(ai);
  if (canSlashNow) {
    const slashTarget = enemies.find((e) => engine.canUseSlashOn(ai, e));
    if (slashTarget) {
      const realSlash = ai.hand.find((c) => c.key === 'slash');
      if (realSlash) {
        return {
          type: 'play_card',
          cardIds: [realSlash.id],
          targetIds: [slashTarget.playerId],
        };
      }
      if (engine.hasSkill(ai, 'wusheng')) {
        const redCard = ai.hand.find(
          (c) => isRedSuit(c.suit) && c.key !== 'peach' && c.key !== 'dodge',
        );
        if (redCard) {
          return {
            type: 'play_card',
            cardIds: [redCard.id],
            targetIds: [slashTarget.playerId],
            choice: { asCardKey: 'slash' },
          };
        }
      }
      if (engine.hasSkill(ai, 'longdan')) {
        const dodges = ai.hand.filter((c) => c.key === 'dodge');
        if (dodges.length >= 2) {
          return {
            type: 'play_card',
            cardIds: [dodges[0].id],
            targetIds: [slashTarget.playerId],
            choice: { asCardKey: 'slash' },
          };
        }
      }
    }
  }

  return { type: 'end_play_phase' };
}
