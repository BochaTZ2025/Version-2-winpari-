import React, { useMemo, useState } from 'react';
import { ArrowLeft, Crown, Gamepad2, Gift, Play, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { localEngine } from '../data/localEngine';
import { MoneyFormatter } from '../domain/businessLogic';
import { CasinoGameLogic } from '../domain/casinoGameLogic';
import { Lang } from '../domain/types';
import { useApp } from '../state/AppContext';
import { BlackjackPanel } from './casino/BlackjackPanel';
import { CasinoMyHistorySection } from './casino/CasinoHistoryAndFeed';
import { JetXPanel } from './casino/JetXPanel';
import { RoulettePanel } from './casino/RoulettePanel';
import { SlotsPanel, WheelPanel } from './casino/SlotsAndWheelPanels';
import { AviatorScreen } from './AviatorScreen';
import { Footer } from '../components/Footer';

export const CasinoScreen: React.FC = () => {
  const { lang, casinoGames, navigate, casinoFunMode, setCasinoFunMode } = useApp();
  const sw = lang === Lang.SW;
  const [cat, setCat] = useState('all');

  const filtered = useMemo(() => {
    if (cat === 'all') return casinoGames;
    return casinoGames.filter((g) => g.category === cat);
  }, [casinoGames, cat]);

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-3 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-black">{sw ? 'Kasino na Michezo ya Papo Hapo' : 'Casino & Instant Games'}</h1>
          <p className="text-xs text-[var(--wp-muted)]">
            {sw ? 'Chagua mchezo uanze kushinda mara moja' : 'Pick a game and play with real or demo balance'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCasinoFunMode(!casinoFunMode)}
            className={`rounded-lg px-3 py-1.5 text-xs font-extrabold ${
              casinoFunMode ? 'bg-[#EAB308] text-[#2D1B06]' : 'border border-[var(--wp-border)] bg-[var(--wp-surface)] text-[var(--wp-muted)]'
            }`}
          >
            {casinoFunMode ? '🎮 DEMO MODE ON' : 'Cheza Bure (Demo)'}
          </button>
          <Gamepad2 className="h-6 w-6 text-[var(--wp-gold)]" />
        </div>
      </div>

      {/* Quick Spin Wheel & Leaderboard shortcut */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => navigate('jackpot')}
          className="flex items-center justify-between rounded-xl border border-[#EAB308]/40 bg-[#EAB308]/10 p-3 text-left"
        >
          <div>
            <div className="text-xs font-black text-[#EAB308]">Spin & Win Wheel</div>
            <div className="text-[11px] text-[var(--wp-muted)]">Zungusha bure kila siku</div>
          </div>
          <Sparkles className="h-5 w-5 text-[#EAB308]" />
        </button>
        <button
          type="button"
          onClick={() => navigate('jackpot')}
          className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-left"
        >
          <div>
            <div className="text-xs font-black text-emerald-400">Weekly Jackpot & Top Wins</div>
            <div className="text-[11px] text-[var(--wp-muted)]">Zawadi hadi 100M TZS</div>
          </div>
          <Crown className="h-5 w-5 text-emerald-400" />
        </button>
      </div>

      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {[
          { id: 'all', label: sw ? 'Yote' : 'All' },
          { id: 'crash', label: 'Crash' },
          { id: 'slots', label: 'Slots' },
          { id: 'table', label: 'Table' },
          { id: 'live', label: 'Live Wheel' },
        ].map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCat(c.id)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-extrabold ${
              cat === c.id
                ? 'bg-[var(--wp-primary)] text-white'
                : 'bg-[var(--wp-surface-variant)] text-[var(--wp-muted)]'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {filtered.map((game) => (
          <button
            key={game.id}
            type="button"
            onClick={() => navigate(game.id === 'cg-aviator' ? 'aviator' : `casino/${game.id}`)}
            className="group overflow-hidden rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] text-left shadow-sm transition hover:border-[var(--wp-primary)]"
          >
            <div className="relative h-32 overflow-hidden bg-black">
              {game.imageUrl && (
                <img
                  src={game.imageUrl}
                  alt={game.name}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              )}
              <span className="absolute right-2 top-2 rounded bg-black/75 px-2 py-0.5 text-[10px] font-bold uppercase text-[#EAB308]">
                {game.category}
              </span>
            </div>
            <div className="p-3">
              <div className="text-sm font-black">{game.name}</div>
              <div className="text-[11px] text-[var(--wp-muted)]">{game.provider}</div>
              <div className="mt-2 inline-flex items-center gap-1 text-xs font-extrabold text-[var(--wp-success)]">
                <Play className="h-3.5 w-3.5 fill-current" />
                {casinoFunMode ? 'Play Demo' : sw ? 'Cheza Sasa' : 'Play Now'}
              </div>
            </div>
          </button>
        ))}
      </div>

      <Footer />
    </div>
  );
};

export const CasinoPlayScreen: React.FC<{ gameId: string }> = ({ gameId }) => {
  const {
    session,
    wallet,
    casinoGames,
    casinoHistory,
    casinoSoundEnabled,
    toggleCasinoSound,
    casinoFunMode,
    setCasinoFunMode,
    lang,
    navigate,
    refreshAll,
    showToast,
  } = useApp();

  const [demoBalance, setDemoBalance] = useState(100_000);
  const [demoStake, setDemoStake] = useState(1000);
  const [demoLastResult, setDemoLastResult] = useState<string | null>(null);

  if (gameId === 'cg-aviator') return <AviatorScreen />;

  const game = casinoGames.find((g) => g.id === gameId);
  const balance = wallet?.balance ?? 0;
  const currency = session?.currency || 'TZS';

  const playDemoRound = () => {
    if (demoStake > demoBalance || demoStake < 100) {
      showToast('Dau la demo si sahihi');
      return;
    }
    const res = CasinoGameLogic.spinSlot(gameId, demoStake);
    setDemoBalance((b) => b - demoStake + res.payout);
    setDemoLastResult(
      res.payout > 0
        ? `DEMO WIN +${MoneyFormatter.money(res.payout, currency)} (${res.multiplier}x)`
        : `DEMO: ${res.summary} — Jaribu tena!`
    );
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-3 py-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate('casino')}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--wp-muted)] hover:text-[var(--wp-text)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Kasino Zote
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCasinoFunMode(!casinoFunMode)}
            className={`rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold ${
              casinoFunMode ? 'bg-[#EAB308] text-[#2D1B06]' : 'border border-[var(--wp-border)] bg-[var(--wp-surface)]'
            }`}
          >
            {casinoFunMode ? 'FUN MODE ON' : 'Real Mode'}
          </button>
          <button
            type="button"
            onClick={toggleCasinoSound}
            className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] p-2"
          >
            {casinoSoundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          <span className="rounded-lg bg-[var(--wp-surface)] px-3 py-1.5 text-xs font-black text-[var(--wp-success)]">
            {MoneyFormatter.money(casinoFunMode ? demoBalance : balance, currency)}
          </span>
        </div>
      </div>

      {casinoFunMode ? (
        <div className="rounded-2xl border border-[#EAB308]/50 bg-[#191426] p-5 text-white text-center space-y-4">
          <div className="text-xs font-black uppercase text-[#EAB308]">FUN / PRACTICE MODE · NO REAL MONEY</div>
          <h2 className="text-lg font-black">{game?.name || 'Casino Demo'}</h2>
          {demoLastResult && (
            <div className="rounded-xl bg-black/40 p-3 text-xs font-bold text-[#22C55E]">{demoLastResult}</div>
          )}
          <div className="flex justify-center gap-2">
            {[500, 1000, 5000].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setDemoStake(s)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  demoStake === s ? 'bg-[#EAB308] text-black' : 'bg-black/40'
                }`}
              >
                {MoneyFormatter.intComma(s)}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={playDemoRound}
            className="rounded-xl bg-[#16A34A] px-6 py-3 text-sm font-black text-white"
          >
            SPIN DEMO ({MoneyFormatter.intComma(demoStake)})
          </button>
        </div>
      ) : gameId === 'cg-blackjack' ? (
        <BlackjackPanel
          balance={balance}
          currency={currency}
          signedIn={Boolean(session)}
          onLogin={() => navigate('auth?mode=login')}
          onRefresh={refreshAll}
          onToast={showToast}
        />
      ) : gameId === 'cg-roulette' ? (
        <RoulettePanel
          balance={balance}
          currency={currency}
          signedIn={Boolean(session)}
          onLogin={() => navigate('auth?mode=login')}
          onRefresh={refreshAll}
          onToast={showToast}
        />
      ) : gameId === 'cg-wheel' ? (
        <WheelPanel
          balance={balance}
          currency={currency}
          signedIn={Boolean(session)}
          onLogin={() => navigate('auth?mode=login')}
          onRefresh={refreshAll}
          onToast={showToast}
        />
      ) : gameId === 'cg-jetx' ? (
        <JetXPanel
          balance={balance}
          currency={currency}
          soundEnabled={casinoSoundEnabled}
          signedIn={Boolean(session)}
          onLogin={() => navigate('auth?mode=login')}
          onRefresh={refreshAll}
          onToast={showToast}
        />
      ) : (
        <SlotsPanel
          gameId={gameId}
          gameName={game?.name || 'WinPari Slots'}
          balance={balance}
          currency={currency}
          signedIn={Boolean(session)}
          onLogin={() => navigate('auth?mode=login')}
          onRefresh={refreshAll}
          onToast={showToast}
        />
      )}

      <CasinoMyHistorySection records={casinoHistory} currency={currency} lang={lang} />
    </div>
  );
};

export const PromotionsScreen: React.FC = () => {
  const { lang, bonusProgress, navigate, refreshAll, showToast } = useApp();
  const sw = lang === Lang.SW;
  const promos = localEngine.getPromotions();
  const campaigns = localEngine.getBonusCampaigns();
  const vip = localEngine.getVipInfo();
  const cashback = localEngine.getWeeklyCashbackQuote();

  return (
    <div className="mx-auto max-w-4xl space-y-4 px-3 pt-3 pb-24">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Gift className="h-5 w-5 text-[var(--wp-gold)]" />
          <h1 className="text-lg font-black">{sw ? 'Ofa, VIP & Cashback' : 'Promotions, VIP & Cashback'}</h1>
        </div>
        <span className="rounded-full bg-[#EAB308]/20 px-3 py-1 text-xs font-black text-[#EAB308]">
          VIP {vip.tier} ({vip.cashbackPct}% Cashback)
        </span>
      </div>

      {/* Weekly Cashback & Daily Wheel Highlight Cards (#24, #25) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2">
          <div className="text-xs font-black uppercase text-emerald-400">Weekly Net-Loss Cashback ({cashback.pct}%)</div>
          <div className="text-base font-black">TZS {MoneyFormatter.tsh(cashback.cashbackAmount)}</div>
          <p className="text-xs text-[var(--wp-muted)]">
            {cashback.alreadyClaimed
              ? 'Tayari umedai Cashback ya wiki hii.'
              : cashback.eligible
                ? 'Inapatikana kudai sasa moja kwa moja kwenye pochi!'
                : 'Cheza zaidi wiki hii — VIP Bronze–Diamond hurudishiwa 5%–12%.'}
          </p>
          {cashback.eligible && (
            <button
              type="button"
              onClick={() => {
                try {
                  const amt = localEngine.claimWeeklyCashback();
                  refreshAll();
                  showToast(`Cashback TZS ${MoneyFormatter.tsh(amt)} imewekwa!`);
                } catch (err) {
                  showToast(err instanceof Error ? err.message : 'Hitilafu');
                }
              }}
              className="rounded-lg bg-[#16A34A] px-4 py-1.5 text-xs font-extrabold text-white"
            >
              Dai Cashback Sasa
            </button>
          )}
        </div>

        <div className="rounded-2xl border border-[#EAB308]/40 bg-[#EAB308]/10 p-4 space-y-2">
          <div className="text-xs font-black uppercase text-[#EAB308]">Daily Spin & Weekly Jackpot 100M</div>
          <div className="text-base font-black">Zungusha Gurudumu Kila Siku</div>
          <p className="text-xs text-[var(--wp-muted)]">
            Jishindie Free Bets za bure, Cash prizes, na Jackpot ya mechi 13/17!
          </p>
          <button
            type="button"
            onClick={() => navigate('jackpot')}
            className="rounded-lg bg-[#EAB308] px-4 py-1.5 text-xs font-black text-[#2D1B06]"
          >
            Fungua Spin Wheel & Jackpot
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {promos.map((p) => (
          <div
            key={p.id}
            className="overflow-hidden rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] shadow-sm"
          >
            {p.imageUrl && (
              <div className="relative h-36 bg-black">
                <img src={p.imageUrl} alt={p.title} className="h-full w-full object-cover opacity-85" />
                {p.tag && (
                  <span className="absolute left-3 top-3 rounded-full bg-[#EAB308] px-2.5 py-0.5 text-[10px] font-black text-[#2D1B06]">
                    {p.tag}
                  </span>
                )}
              </div>
            )}
            <div className="p-4 space-y-2">
              <h2 className="text-base font-black">{p.title}</h2>
              {p.subtitle && <p className="text-xs text-[var(--wp-muted)]">{p.subtitle}</p>}
              {p.ctaText && (
                <button
                  type="button"
                  onClick={() => navigate(p.ctaLink || 'home')}
                  className="mt-1 rounded-lg bg-[var(--wp-primary)] px-4 py-2 text-xs font-extrabold text-white"
                >
                  {p.ctaText}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-4 space-y-3">
        <h3 className="text-sm font-black">{sw ? 'Code za Bonasi' : 'Active Bonus Codes'}</h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {campaigns.map((c) => (
            <div key={c.id} className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-bg)] p-3 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-black text-[var(--wp-gold)]">{c.code}</span>
                <span className="font-bold text-[var(--wp-success)]">{c.matchPct}% up to TZS {MoneyFormatter.intComma(c.maxBonus)}</span>
              </div>
              <div className="font-bold">{c.title}</div>
              <div className="text-[var(--wp-muted)]">{c.description}</div>
            </div>
          ))}
        </div>

        {bonusProgress.length > 0 && (
          <div className="pt-2 space-y-2">
            <h4 className="text-xs font-bold text-[var(--wp-muted)]">Rollover Yako</h4>
            {bonusProgress.map((bp) => (
              <div key={bp.id} className="rounded-lg bg-[var(--wp-surface-variant)] p-2.5 text-xs flex justify-between">
                <span className="font-bold">{bp.title}</span>
                <span className="font-black text-[var(--wp-gold)]">
                  {MoneyFormatter.intComma(bp.rolloverCompleted)} / {MoneyFormatter.intComma(bp.rolloverRequired)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <Footer />
    </div>
  );
};
