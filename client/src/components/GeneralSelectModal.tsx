import { useEffect, useState } from 'react';
import { Check, Clock, Crown, Shield, Sparkles, Swords } from 'lucide-react';
import type { ClientGameView, Identity, Kingdom } from '../../../shared/src/types';
import { BATTLEFIELD_THEMES, getGeneralArt } from '../assets/artRegistry';
import { audioEngine } from '../lib/audioEngine';

const IDENTITY_INFO: Record<Identity, { name: string; goal: string; badge: string }> = {
  lord: {
    name: '主公',
    goal: '消灭所有反贼与内奸（体力上限 +1）',
    badge: 'from-[#f0c55b] to-[#a66e14] text-[#211306] border-[#fff0b8]',
  },
  loyalist: {
    name: '忠臣',
    goal: '誓死护卫主公，消灭反贼与内奸',
    badge: 'from-[#d97b29] to-[#7d3b0b] text-white border-[#ffd099]',
  },
  rebel: {
    name: '反贼',
    goal: '合力击杀主公即获胜',
    badge: 'from-[#288f5a] to-[#134a2d] text-white border-[#99f0bf]',
  },
  renegade: {
    name: '内奸',
    goal: '先清场，最后单挑击杀主公',
    badge: 'from-[#3c68a8] to-[#1c355c] text-white border-[#a3c7fa]',
  },
};

const KINGDOM_LABEL: Record<Kingdom, { label: string; cls: string }> = {
  wei: { label: '魏', cls: 'bg-[#2a5b94] text-[#eaf4ff] border-[#8cc1fa]' },
  shu: { label: '蜀', cls: 'bg-[#b33025] text-[#fff2e0] border-[#f5a973]' },
  wu: { label: '吴', cls: 'bg-[#25734f] text-[#e6fff4] border-[#8ce6bd]' },
  qun: { label: '群', cls: 'bg-[#8f6b28] text-[#fff8e0] border-[#f5da89]' },
};

interface GeneralSelectModalProps {
  game: ClientGameView;
  onSelect: (generalId: string) => void;
}

export function GeneralSelectModal({ game, onSelect }: GeneralSelectModalProps) {
  const idInfo = IDENTITY_INFO[game.myIdentity];
  const isMyPick = game.pendingPrompt?.targetPlayerId === game.myPlayerId;
  const pickingPlayer = game.players.find(
    (p) => p.playerId === game.pendingPrompt?.targetPlayerId,
  );
  const myPlayer = game.players[game.mySeatIndex];
  const options = game.generalOptions ?? [];

  const [previewId, setPreviewId] = useState<string>(options[0]?.id ?? '');
  const [remainingSec, setRemainingSec] = useState<number>(25);

  useEffect(() => {
    if (options.length > 0 && !options.some((o) => o.id === previewId)) {
      setPreviewId(options[0].id);
    }
  }, [options, previewId]);

  // Countdown timer synced to server prompt deadline
  useEffect(() => {
    const deadline = game.pendingPrompt?.deadlineAt;
    if (!deadline) return;
    const update = () => {
      setRemainingSec(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    };
    update();
    const timer = window.setInterval(update, 400);
    return () => window.clearInterval(timer);
  }, [game.pendingPrompt?.deadlineAt]);

  const previewGen =
    options.find((o) => o.id === previewId) ?? myPlayer?.general ?? options[0] ?? null;
  const previewArt = previewGen ? getGeneralArt(previewGen.id) : null;
  const previewHp = previewGen
    ? previewGen.maxHp + (game.myIdentity === 'lord' ? 1 : 0)
    : 4;
  const previewKingdom = previewGen ? KINGDOM_LABEL[previewGen.kingdom] : null;

  return (
    <div className="sgs-viewport-h relative flex flex-col overflow-hidden select-none">
      {/* FULL-SCREEN HERO ARTWORK BACKDROP (Commercial Sanguosha Hero Showcase!) */}
      <img
        src={previewArt?.portraitUrl || BATTLEFIELD_THEMES.chibi.bgUrl}
        key={previewGen?.id || 'bg'}
        alt={previewGen?.name || '选将背景'}
        draggable={false}
        className="absolute inset-0 w-full h-full object-cover object-top animate-hero-reveal pointer-events-none"
      />
      {/* Rich atmospheric vignette: keeps hero face crystal clear while ensuring text readability */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/15 to-[#0d0907]/96 pointer-events-none" />

      {/* 1. TOP FLOATING IDENTITY & COUNTDOWN BAR */}
      <header className="relative z-20 px-3 pt-2 pb-1.5 safe-pt safe-px flex items-center justify-between gap-2 max-w-2xl mx-auto w-full shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border bg-gradient-to-b text-xs font-black shadow-lg shrink-0 ${idInfo.badge}`}
          >
            {game.myIdentity === 'lord' ? (
              <Crown className="w-3.5 h-3.5" />
            ) : game.myIdentity === 'loyalist' ? (
              <Shield className="w-3.5 h-3.5" />
            ) : (
              <Swords className="w-3.5 h-3.5" />
            )}
            {idInfo.name}
          </span>
          <span className="text-[11px] text-[#f5e7cb] text-shadow-strong truncate">
            {idInfo.goal}
          </span>
        </div>

        <div className="sgs-glass px-2.5 py-1 rounded-full flex items-center gap-1 text-xs font-mono font-bold text-[#ffe08a] shrink-0">
          <Clock className="w-3.5 h-3.5" />
          <span>{remainingSec}s</span>
        </div>
      </header>

      {/* 2. HERO TITLE, HP MAGATAMA & SKILLS OVERLAY (Upper/Mid Stage) */}
      <main className="relative z-10 flex-1 min-h-0 flex flex-col justify-between px-3.5 pb-2 max-w-2xl mx-auto w-full">
        {previewGen && previewKingdom ? (
          <div className="pt-1 flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className={`w-6 h-6 rounded-full border text-xs font-black flex items-center justify-center shadow-md ${previewKingdom.cls}`}
                >
                  {previewKingdom.label}
                </span>
                <h1 className="font-serif-cn text-3xl sm:text-4xl font-black text-[#fff7e3] text-shadow-strong tracking-wider">
                  {previewGen.name}
                </h1>
              </div>
              <div className="flex items-center gap-2 mt-1.5">
                <span className="text-xs font-medium text-[#ffe08a] text-shadow-strong">
                  {previewGen.title}
                </span>
                <div className="flex items-center gap-1">
                  {Array.from({ length: previewHp }).map((_, i) => (
                    <span
                      key={i}
                      className="w-3 h-3 rounded-full bg-gradient-to-b from-[#6ef5a9] to-[#1e8c50] border border-[#d6ffe8] shadow-[0_0_6px_rgba(94,242,158,0.65)]"
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="sgs-glass px-2 py-1 rounded-lg text-[10.5px] font-mono text-[#e8d9be] shrink-0">
              房号 {game.roomCode}
            </div>
          </div>
        ) : (
          <div />
        )}

        {/* Skill Preview Scroll Card right above the Bottom Picker Dock */}
        {previewGen && previewArt && (
          <div className="mt-auto mb-2 rounded-2xl bg-[#16100c]/82 backdrop-blur-md border border-[#e0b45c]/45 p-3 shadow-2xl space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#cbb794] line-clamp-1">{previewArt.lore}</span>
              <span className="text-[10px] font-bold text-[#ffe08a] shrink-0 flex items-center gap-0.5">
                <Sparkles className="w-3 h-3" /> 武将技能
              </span>
            </div>
            <div className="space-y-1 max-h-[110px] overflow-y-auto no-scrollbar">
              {previewGen.skills.map((sk) => (
                <div key={sk.id} className="text-[11.5px] leading-snug text-[#f7ecd6]">
                  <span className="inline-block px-1.5 py-[1px] mr-1.5 rounded bg-[#d4a857]/28 border border-[#f0c76e]/50 text-[#ffe294] font-bold text-[10.5px]">
                    {sk.name}
                  </span>
                  {sk.description}
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* 3. BOTTOM COMMERCIAL PICKER DOCK (Horizontal Portrait Strip + Confirm Button) */}
      <section className="relative z-20 bg-gradient-to-t from-[#090705] via-[#140e0a]/96 to-[#1c140f]/88 border-t border-[#e0b45c]/50 px-3 pt-2.5 pb-2.5 safe-pb safe-px shrink-0">
        <div className="max-w-2xl mx-auto w-full space-y-2.5">
          {isMyPick && options.length > 0 ? (
            <>
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-serif-cn font-bold text-[#ffe08a]">
                  点选下方武将预览，点击确定出战
                </span>
                <span className="text-[#cbb897]">{options.length} 位候选</span>
              </div>

              {/* Horizontal Candidate Portrait Strip */}
              <div className="flex items-center justify-between sm:justify-center gap-2 overflow-x-auto no-scrollbar py-0.5">
                {options.map((gen) => {
                  const art = getGeneralArt(gen.id);
                  const k = KINGDOM_LABEL[gen.kingdom];
                  const active = gen.id === previewGen?.id;
                  return (
                    <button
                      key={gen.id}
                      type="button"
                      onClick={() => {
                        audioEngine.unlock();
                        audioEngine.playClick();
                        setPreviewId(gen.id);
                      }}
                      className={`relative shrink-0 w-[68px] sm:w-[76px] h-[94px] sm:h-[104px] rounded-xl overflow-hidden border-2 transition-all duration-150 ${
                        active
                          ? 'border-[#ffe08a] scale-[1.06] shadow-[0_0_18px_rgba(255,224,138,0.65)] z-10'
                          : 'border-white/20 opacity-80 active:scale-95'
                      }`}
                    >
                      <img
                        src={art.portraitUrl}
                        alt={gen.name}
                        draggable={false}
                        className="w-full h-full object-cover object-top"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/25 pointer-events-none" />
                      <span
                        className={`absolute top-1 left-1 w-4 h-4 rounded-full border text-[8.5px] font-black flex items-center justify-center ${k.cls}`}
                      >
                        {k.label}
                      </span>
                      <div className="absolute inset-x-0 bottom-0.5 text-center font-serif-cn text-[11px] font-bold text-[#fff5df] text-shadow-strong truncate px-0.5">
                        {gen.name}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Golden Confirm Button */}
              <button
                type="button"
                disabled={!previewGen}
                onClick={() => {
                  if (!previewGen) return;
                  audioEngine.unlock();
                  audioEngine.playBattleStart();
                  onSelect(previewGen.id);
                }}
                className="sgs-btn-gold w-full py-3 rounded-xl font-serif-cn text-base font-black tracking-widest flex items-center justify-center gap-2 shadow-xl disabled:opacity-45"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                确定出战 · {previewGen?.name}
              </button>
            </>
          ) : (
            <div className="space-y-2.5 text-center">
              <div className="text-xs text-[#f2e2c2]">
                {myPlayer?.general
                  ? `已锁定【${myPlayer.general.name}】，等待 `
                  : '正在按座次登坛点将，等待 '}
                <span className="text-[#ffe08a] font-bold">
                  {pickingPlayer
                    ? `${pickingPlayer.seatIndex + 1}号位「${pickingPlayer.nickname}」`
                    : '其他玩家'}
                </span>{' '}
                选将...
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {game.players.map((p) => {
                  const art = p.general ? getGeneralArt(p.general.id) : null;
                  return (
                    <div
                      key={p.playerId}
                      className={`rounded-xl overflow-hidden border ${
                        p.general
                          ? 'border-emerald-400/70 bg-black/55'
                          : 'border-white/15 bg-black/35'
                      }`}
                    >
                      <div className="h-14 bg-black/45 flex items-center justify-center overflow-hidden">
                        {art ? (
                          <img
                            src={art.portraitUrl}
                            alt={p.general?.name}
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          <span className="text-[10px] text-[#9c8a6e]">选将中</span>
                        )}
                      </div>
                      <div className="py-0.5 px-1 text-[9.5px] font-serif-cn font-bold text-[#f7eedc] truncate">
                        {p.general ? p.general.name : `${p.seatIndex + 1}号`}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
