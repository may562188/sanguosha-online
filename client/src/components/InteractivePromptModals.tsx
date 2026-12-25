import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Clock,
  Sparkles,
  Stars,
} from 'lucide-react';
import type { CardInstance, EquipSlot, PendingPrompt } from '../../../shared/src/types';
import { audioEngine } from '../lib/audioEngine';
import { CardTile } from './CardTile';

function usePromptCountdown(deadlineAt?: number): number {
  const [sec, setSec] = useState(25);
  useEffect(() => {
    if (!deadlineAt) return;
    const tick = () => setSec(Math.max(0, Math.ceil((deadlineAt - Date.now()) / 1000)));
    tick();
    const t = window.setInterval(tick, 350);
    return () => window.clearInterval(t);
  }, [deadlineAt]);
  return sec;
}

// ============================================================
// 1. TargetCardPickerModal (顺手牵羊 / 过河拆桥 / 司马懿反馈)
// ============================================================

interface TargetCardPickerMeta {
  mode: 'guohe' | 'shunshou' | 'fankui';
  victimPlayerId: string;
  victimName: string;
  handCount: number;
  equips: {
    weapon: CardInstance | null;
    armor: CardInstance | null;
    plusHorse: CardInstance | null;
    minusHorse: CardInstance | null;
  };
  judgeZone: CardInstance[];
}

type SelectedTargetChoice =
  | { zone: 'hand'; handIndex: number }
  | { zone: 'equip'; slot: EquipSlot; card: CardInstance }
  | { zone: 'judge'; cardId: string; card: CardInstance };

const EQUIP_SLOT_LABELS: { slot: EquipSlot; label: string }[] = [
  { slot: 'weapon', label: '武器' },
  { slot: 'armor', label: '防具' },
  { slot: 'plusHorse', label: '+1防御马' },
  { slot: 'minusHorse', label: '-1进攻马' },
];

export function TargetCardPickerModal({
  prompt,
  onSubmit,
}: {
  prompt: PendingPrompt;
  onSubmit: (choice: Record<string, unknown>) => void;
}) {
  const meta = (prompt.metadata ?? {}) as Partial<TargetCardPickerMeta>;
  const mode = meta.mode ?? (prompt.type === 'guohe_choose' ? 'guohe' : prompt.type === 'fankui_choose' ? 'fankui' : 'shunshou');
  const handCount = meta.handCount ?? 0;
  const equips = meta.equips ?? { weapon: null, armor: null, plusHorse: null, minusHorse: null };
  const judgeZone = meta.judgeZone ?? [];

  const [selected, setSelected] = useState<SelectedTargetChoice | null>(null);
  const remainSec = usePromptCountdown(prompt.deadlineAt);

  useEffect(() => {
    setSelected(null);
  }, [prompt.id]);

  const equipItems = EQUIP_SLOT_LABELS.filter((e) => Boolean(equips[e.slot])).map((e) => ({
    slot: e.slot,
    label: e.label,
    card: equips[e.slot]!,
  }));

  const title =
    mode === 'shunshou' ? '顺手牵羊' : mode === 'guohe' ? '过河拆桥' : '司马懿 · 反馈';
  const verb = mode === 'guohe' ? '弃置' : '获得';

  const handleConfirm = () => {
    if (!selected) return;
    audioEngine.unlock();
    audioEngine.playClick();
    if (selected.zone === 'hand') {
      onSubmit({ zone: 'hand', handIndex: selected.handIndex });
    } else if (selected.zone === 'equip') {
      onSubmit({ zone: 'equip', slot: selected.slot });
    } else {
      onSubmit({ zone: 'judge', cardId: selected.cardId });
    }
  };

  const selectedLabel = !selected
    ? `请点选要${verb}的牌`
    : selected.zone === 'hand'
      ? `确认${verb}：第 ${selected.handIndex + 1} 张手牌`
      : `确认${verb}：【${selected.card.name}】`;

  return (
    <div className="fixed inset-0 z-40 bg-black/68 backdrop-blur-[2px] flex items-center justify-center p-3 safe-px">
      <div className="sgs-panel w-full max-w-md max-h-[82dvh] rounded-2xl overflow-hidden flex flex-col shadow-2xl border-2 border-[#e6be73]/75">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#2c1910] via-[#542919] to-[#2c1910] px-4 py-2.5 flex items-center justify-between border-b border-[#e6be73]/45 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#ffe08a] shrink-0" />
              <h3 className="font-serif-cn text-base font-black text-[#fff3d6] truncate">
                【{title}】自选目标牌
              </h3>
            </div>
            <p className="text-[11px] text-[#e8d5b3] truncate mt-0.5">
              目标：{meta.victimName || '对手'} · 点选任意区域的 1 张牌{verb}
            </p>
          </div>
          <div className="sgs-glass px-2 py-0.5 rounded-full flex items-center gap-1 text-xs font-mono font-bold text-[#ffe08a] shrink-0">
            <Clock className="w-3 h-3" /> {remainSec}s
          </div>
        </div>

        {/* Scrollable Zones */}
        <div className="p-3.5 space-y-3.5 overflow-y-auto flex-1">
          {/* Zone 1: Target's Face-Down Hand Cards */}
          {handCount > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-serif-cn font-bold text-[#ffe08a]">
                  对方手牌区（{handCount} 张暗牌）
                </span>
                <span className="text-[10px] text-[#cbb897]">点击任意一张抽取</span>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 px-0.5">
                {Array.from({ length: handCount }).map((_, idx) => {
                  const isSel = selected?.zone === 'hand' && selected.handIndex === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        audioEngine.unlock();
                        audioEngine.playCardSelect();
                        setSelected({ zone: 'hand', handIndex: idx });
                      }}
                      className={`relative shrink-0 w-[62px] h-[90px] rounded-[10px] border-2 overflow-hidden transition-all duration-150 flex flex-col items-center justify-center ${
                        isSel
                          ? 'border-[#ffe07d] -translate-y-1.5 scale-[1.05] shadow-[0_0_18px_rgba(255,224,125,0.75)]'
                          : 'border-[#b5873c]/75 active:scale-95'
                      }`}
                      style={{
                        background:
                          'radial-gradient(circle at 50% 45%, #5c2218 0%, #2e110c 68%, #1a0a07 100%)',
                      }}
                    >
                      <div className="absolute inset-1 rounded-[7px] border border-[#e6be73]/45 pointer-events-none" />
                      <span className="font-serif-cn text-base font-black text-[#f0c76e]/90 tracking-widest">
                        杀
                      </span>
                      <span className="text-[9px] text-[#d6be96] mt-1 font-mono">
                        手牌 #{idx + 1}
                      </span>
                      {isSel && (
                        <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#ffe07d] text-[#1c1106] flex items-center justify-center shadow">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Zone 2: Target's Visible Equipment Cards */}
          {equipItems.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-serif-cn font-bold text-[#7ce3ac]">
                  对方装备区（明牌可选）
                </span>
                <span className="text-[10px] text-[#cbb897]">精准拆/拿关键装备</span>
              </div>
              <div className="flex items-start gap-2.5 overflow-x-auto no-scrollbar py-1 px-0.5">
                {equipItems.map(({ slot, label, card }) => {
                  const isSel = selected?.zone === 'equip' && selected.slot === slot;
                  return (
                    <div key={slot} className="flex flex-col items-center gap-1 shrink-0">
                      <CardTile
                        card={card}
                        size="compact"
                        selected={isSel}
                        onClick={() => setSelected({ zone: 'equip', slot, card })}
                      />
                      <span className="text-[9.5px] font-semibold text-[#d6f5e5]">{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Zone 3: Target's Visible Judge Zone Cards */}
          {judgeZone.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-serif-cn font-bold text-amber-300">
                  对方判定区（延时锦囊）
                </span>
                <span className="text-[10px] text-[#cbb897]">可顺走/拆掉乐不思蜀或闪电</span>
              </div>
              <div className="flex items-start gap-2.5 overflow-x-auto no-scrollbar py-1 px-0.5">
                {judgeZone.map((card) => {
                  const isSel = selected?.zone === 'judge' && selected.cardId === card.id;
                  return (
                    <div key={card.id} className="flex flex-col items-center gap-1 shrink-0">
                      <CardTile
                        card={card}
                        size="compact"
                        selected={isSel}
                        onClick={() => setSelected({ zone: 'judge', cardId: card.id, card })}
                      />
                      <span className="text-[9.5px] font-semibold text-amber-200">判定区</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Confirm Footer */}
        <div className="p-3 bg-black/45 border-t border-[#e6be73]/30 shrink-0">
          <button
            type="button"
            disabled={!selected}
            onClick={handleConfirm}
            className="sgs-btn-gold w-full py-2.5 rounded-xl font-serif-cn text-sm font-black tracking-wide flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <Check className="w-4 h-4 stroke-[3]" />
            {selectedLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// 2. GuanxingModal (诸葛亮 · 观星 控顶控底交互排序面板)
// ============================================================

export function GuanxingModal({
  prompt,
  onSubmit,
}: {
  prompt: PendingPrompt;
  onSubmit: (topCardIds: string[], bottomCardIds: string[]) => void;
}) {
  const cards = prompt.candidateCards ?? [];
  const cardById = new Map(cards.map((c) => [c.id, c]));

  const [topIds, setTopIds] = useState<string[]>(() => cards.map((c) => c.id));
  const [bottomIds, setBottomIds] = useState<string[]>([]);
  const remainSec = usePromptCountdown(prompt.deadlineAt);

  useEffect(() => {
    setTopIds((prompt.candidateCards ?? []).map((c) => c.id));
    setBottomIds([]);
    audioEngine.playSkill();
    audioEngine.speakSkill('guanxing');
  }, [prompt.id]);

  const moveToBottom = (id: string) => {
    audioEngine.unlock();
    audioEngine.playCardSelect();
    setTopIds((prev) => prev.filter((x) => x !== id));
    setBottomIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const moveToTop = (id: string) => {
    audioEngine.unlock();
    audioEngine.playCardSelect();
    setBottomIds((prev) => prev.filter((x) => x !== id));
    setTopIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const shiftTop = (index: number, delta: -1 | 1) => {
    const next = index + delta;
    if (next < 0 || next >= topIds.length) return;
    audioEngine.unlock();
    audioEngine.playClick();
    setTopIds((prev) => {
      const arr = [...prev];
      const [item] = arr.splice(index, 1);
      arr.splice(next, 0, item);
      return arr;
    });
  };

  return (
    <div className="fixed inset-0 z-40 bg-black/72 backdrop-blur-[3px] flex items-center justify-center p-2.5 safe-px">
      <div className="sgs-panel w-full max-w-lg max-h-[86dvh] rounded-2xl overflow-hidden flex flex-col shadow-2xl border-2 border-[#7ad9e8]/75">
        {/* Starry Zhuge Liang Header */}
        <div className="bg-gradient-to-r from-[#0e2030] via-[#1c445c] to-[#0e2030] px-4 py-2.5 flex items-center justify-between border-b border-[#7ad9e8]/45 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Stars className="w-4 h-4 text-[#9be8ff] shrink-0" />
              <h3 className="font-serif-cn text-base font-black text-[#eafaff] truncate">
                【诸葛亮 · 观星】夜观天象
              </h3>
            </div>
            <p className="text-[10.5px] text-[#bfe9f5] mt-0.5">
              点击卡牌在「牌堆顶」与「牌堆底」切换，用左右箭头调整摸牌/判定顺序
            </p>
          </div>
          <div className="sgs-glass px-2 py-0.5 rounded-full flex items-center gap-1 text-xs font-mono font-bold text-[#9be8ff] shrink-0">
            <Clock className="w-3 h-3" /> {remainSec}s
          </div>
        </div>

        {/* Two Interactive Trays: Top of Deck vs Bottom of Deck */}
        <div className="p-3 space-y-3 overflow-y-auto flex-1">
          {/* TOP OF DECK */}
          <div className="rounded-xl bg-[#153145]/55 border border-[#7ad9e8]/45 p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-serif-cn font-bold text-[#a6f0ff]">
                <ArrowUp className="w-3.5 h-3.5" />
                牌堆顶（{topIds.length} 张 · 从左到右依次摸/判定）
              </div>
              {topIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playClick();
                    setBottomIds((b) => [...b, ...topIds]);
                    setTopIds([]);
                  }}
                  className="text-[10px] text-[#bfe9f5] underline"
                >
                  全部沉底
                </button>
              )}
            </div>

            {topIds.length === 0 ? (
              <div className="h-[108px] rounded-lg border border-dashed border-[#7ad9e8]/35 flex items-center justify-center text-xs text-[#9ac2d1]">
                当前无牌留在牌堆顶（点下方卡牌移回顶部）
              </div>
            ) : (
              <div className="flex items-start gap-2 overflow-x-auto no-scrollbar py-1 px-0.5">
                {topIds.map((id, idx) => {
                  const card = cardById.get(id);
                  if (!card) return null;
                  return (
                    <div key={id} className="flex flex-col items-center gap-1 shrink-0">
                      <span
                        className={`px-1.5 py-[1px] rounded-full text-[9.5px] font-bold ${
                          idx < 2
                            ? 'bg-emerald-500/85 text-[#082416]'
                            : 'bg-[#2a5473] text-[#d6f4ff]'
                        }`}
                      >
                        {idx === 0 ? '第1先摸' : idx === 1 ? '第2摸' : `顶#${idx + 1}`}
                      </span>
                      <CardTile
                        card={card}
                        size="compact"
                        highlight={idx < 2}
                        onClick={() => moveToBottom(id)}
                      />
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => shiftTop(idx, -1)}
                          className="p-1 rounded bg-black/55 border border-[#7ad9e8]/40 text-[#d6f4ff] disabled:opacity-25 active:scale-90"
                          aria-label="左移优先摸"
                        >
                          <ArrowLeft className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveToBottom(id)}
                          className="px-1.5 py-0.5 rounded bg-[#4a261f]/85 border border-red-300/40 text-[9px] text-red-100 active:scale-90"
                        >
                          沉底
                        </button>
                        <button
                          type="button"
                          disabled={idx === topIds.length - 1}
                          onClick={() => shiftTop(idx, 1)}
                          className="p-1 rounded bg-black/55 border border-[#7ad9e8]/40 text-[#d6f4ff] disabled:opacity-25 active:scale-90"
                          aria-label="右移延后摸"
                        >
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* BOTTOM OF DECK */}
          <div className="rounded-xl bg-black/45 border border-white/15 p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-serif-cn font-bold text-[#cbb897]">
                <ArrowDown className="w-3.5 h-3.5" />
                牌堆底（{bottomIds.length} 张 · 不想要的差牌放这里）
              </div>
              {bottomIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playClick();
                    setTopIds((t) => [...t, ...bottomIds]);
                    setBottomIds([]);
                  }}
                  className="text-[10px] text-[#e6be73] underline"
                >
                  全部放顶
                </button>
              )}
            </div>

            {bottomIds.length === 0 ? (
              <div className="h-[88px] rounded-lg border border-dashed border-white/15 flex items-center justify-center text-xs text-[#8f8069]">
                点击上方牌堆顶的卡牌即可将其沉入牌堆底
              </div>
            ) : (
              <div className="flex items-start gap-2 overflow-x-auto no-scrollbar py-1 px-0.5">
                {bottomIds.map((id) => {
                  const card = cardById.get(id);
                  if (!card) return null;
                  return (
                    <div key={id} className="flex flex-col items-center gap-1 shrink-0 opacity-85">
                      <CardTile
                        card={card}
                        size="compact"
                        onClick={() => moveToTop(id)}
                      />
                      <button
                        type="button"
                        onClick={() => moveToTop(id)}
                        className="px-1.5 py-0.5 rounded bg-[#1d4b5e]/85 border border-[#7ad9e8]/45 text-[9px] text-[#d6f4ff] active:scale-90"
                      >
                        移回顶部
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Confirm Button */}
        <div className="p-3 bg-black/50 border-t border-[#7ad9e8]/30 shrink-0">
          <button
            type="button"
            onClick={() => {
              audioEngine.unlock();
              audioEngine.playClick();
              onSubmit(topIds, bottomIds);
            }}
            className="sgs-btn-gold w-full py-2.5 rounded-xl font-serif-cn text-sm font-black tracking-wide flex items-center justify-center gap-1.5"
          >
            <Check className="w-4 h-4 stroke-[3]" />
            确认观星（牌堆顶 {topIds.length} 张 / 牌堆底 {bottomIds.length} 张）
          </button>
        </div>
      </div>
    </div>
  );
}
