import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CloudRain,
  MessageSquare,
  Send,
  ShieldCheck,
  Users,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { CasinoSoundEngine } from '../audio/casinoSoundEngine';
import { CrashGameFrame } from '../components/CrashGameFrame';
import { localEngine } from '../data/localEngine';
import { AviatorLogic, MoneyFormatter } from '../domain/businessLogic';
import { type AviatorRound } from '../domain/types';
import { useApp } from '../state/AppContext';

interface WsBetRow {
  id: string;
  playerMask: string;
  countryFlag: string;
  stake: number;
  currency: string;
  cashedOutAt: number | null;
  payout: number;
}

interface WsChatMessage {
  id: string;
  sender: string;
  text: string;
  type: 'chat' | 'win' | 'rain';
  createdAt: string;
}

interface WsRainDrop {
  id: string;
  amount: number;
  currency: string;
  remainingClaims: number;
}

export const AviatorScreen: React.FC = () => {
  const {
    session,
    wallet,
    aviatorStatus,
    casinoSoundEnabled,
    toggleCasinoSound,
    casinoFunMode,
    setCasinoFunMode,
    navigate,
    refreshAll,
    showToast,
  } = useApp();

  const [mode, setMode] = useState<'wallet' | 'arcade'>('wallet');
  const [phase, setPhase] = useState<'ready' | 'flying' | 'cashed' | 'crashed'>('ready');
  const [mult, setMult] = useState(1.0);
  const [crashPoint, setCrashPoint] = useState(1.0);
  const [activePanel, setActivePanel] = useState<0 | 1 | null>(null);
  const [activeRoundId, setActiveRoundId] = useState<string | null>(null);
  const [roundStake, setRoundStake] = useState(0);

  const [panelTab0, setPanelTab0] = useState<'bet' | 'auto'>('bet');
  const [panelTab1, setPanelTab1] = useState<'bet' | 'auto'>('bet');
  const [stake0, setStake0] = useState('1000');
  const [stake1, setStake1] = useState('2000');
  const [autoCashout0, setAutoCashout0] = useState(false);
  const [autoCashout1, setAutoCashout1] = useState(false);
  const [autoTarget0, setAutoTarget0] = useState('2.00');
  const [autoTarget1, setAutoTarget1] = useState('3.00');

  const [past, setPast] = useState<AviatorRound[]>(() => localEngine.getAviatorRounds());
  const [historyFilter, setHistoryFilter] = useState<'all' | 'cashed' | 'crashed'>('all');
  const [recentCrashChips, setRecentCrashChips] = useState<number[]>([2.45, 1.32, 6.84, 1.85, 11.2, 1.15, 3.4]);
  const [verifyRound, setVerifyRound] = useState<{
    id: string;
    crashPoint: number;
    seedHash: string;
    revealedSeed?: string | null;
  } | null>(null);

  // Multiplayer WebSocket Room State (#21, #22, #23)
  const [wsConnected, setWsConnected] = useState(false);
  const [roomPhase, setRoomPhase] = useState<'waiting' | 'flying' | 'crashed'>('waiting');
  const [roomMult, setRoomMult] = useState(1.0);
  const [roomCountdownMs, setRoomCountdownMs] = useState(0);
  const [roomPlayers, setRoomPlayers] = useState(24);
  const [roomBets, setRoomBets] = useState<WsBetRow[]>([]);
  const [roomChat, setRoomChat] = useState<WsChatMessage[]>([]);
  const [roomSeedHash, setRoomSeedHash] = useState('');
  const [roomRevealedSeed, setRoomRevealedSeed] = useState<string | null>(null);
  const [activeRain, setActiveRain] = useState<WsRainDrop | null>(null);
  const [chatText, setChatText] = useState('');
  const [demoBalance, setDemoBalance] = useState(100_000);

  const wsRef = useRef<WebSocket | null>(null);
  const timerRef = useRef<number | null>(null);
  const startMsRef = useRef(0);
  const currency = session?.currency || 'TZS';
  const effectiveBalance = casinoFunMode ? demoBalance : (wallet?.balance ?? 0);

  useEffect(() => {
    setPast(localEngine.getAviatorRounds());
  }, [session?.userId, phase]);

  // Connect to Shared Multiplayer Crash WebSocket (/ws/crash)
  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/crash`;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => setWsConnected(false);
      ws.onerror = () => setWsConnected(false);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as { type: string; payload: Record<string, unknown> };
          const p = msg.payload;
          if (!p) return;
          if (msg.type === 'rain_claimed') {
            showToast(`🌧️ Free Bet Rain claimed (+${String(p.currency)} ${String(p.amount)})!`);
            return;
          }
          setRoomPhase((p.phase as 'waiting' | 'flying' | 'crashed') || 'waiting');
          setRoomMult(Number(p.multiplier || 1.0));
          setRoomCountdownMs(Number(p.countdownMs || 0));
          setRoomPlayers(Number(p.connectedPlayers || 18));
          if (Array.isArray(p.bets)) setRoomBets(p.bets as WsBetRow[]);
          if (Array.isArray(p.chat)) setRoomChat(p.chat as WsChatMessage[]);
          if (typeof p.serverSeedHash === 'string') setRoomSeedHash(p.serverSeedHash);
          if (p.revealedSeed !== undefined) setRoomRevealedSeed((p.revealedSeed as string | null) ?? null);
          setActiveRain((p.activeRain as WsRainDrop | null) ?? null);
          if (Array.isArray(p.history) && p.history.length > 0) {
            setRecentCrashChips(
              (p.history as Array<{ crashPoint: number }>).map((h) => h.crashPoint).slice(0, 12)
            );
          }
        } catch {
          // ignore
        }
      };
    } catch {
      setWsConnected(false);
    }

    return () => {
      if (ws && ws.readyState < 2) ws.close();
      wsRef.current = null;
    };
  }, [showToast]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const triggerCashout = (rId: string, curMult: number) => {
    stopTimer();
    if (casinoFunMode) {
      const payout = Math.round(roundStake * curMult * 100) / 100;
      setDemoBalance((b) => b + payout);
      CasinoSoundEngine.playCashoutChime();
      setPhase('cashed');
      setActivePanel(null);
      setActiveRoundId(null);
      showToast(`DEMO Cashout +${MoneyFormatter.money(payout, currency)} @${curMult.toFixed(2)}x!`);
      return;
    }
    try {
      const settled = localEngine.aviatorCashout(rId, curMult);
      if (wsRef.current?.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'cashout', betId: rId }));
      }
      CasinoSoundEngine.playCashoutChime();
      setPhase('cashed');
      setActivePanel(null);
      setActiveRoundId(null);
      refreshAll();
      setPast(localEngine.getAviatorRounds());
      showToast(`Umepata +${MoneyFormatter.money(settled.payout, currency)} @${curMult.toFixed(2)}x!`);
    } catch {
      // ignore
    }
  };

  const startRound = (panelIdx: 0 | 1) => {
    if (!casinoFunMode && !session) {
      navigate('auth?mode=login');
      return;
    }
    const stakeVal = Number(panelIdx === 0 ? stake0 : stake1) || 0;
    if (!AviatorLogic.validStake(stakeVal, aviatorStatus.minStake, aviatorStatus.maxStake, effectiveBalance)) {
      showToast('Dau si sahihi au salio halitoshi');
      return;
    }
    try {
      let roundId = `demo-${Date.now()}`;
      let cp = localEngine.generateCrashPoint();

      if (casinoFunMode) {
        setDemoBalance((b) => b - stakeVal);
      } else {
        const res = localEngine.aviatorStart(stakeVal);
        roundId = res.round.id;
        cp = res.crashPoint;
        refreshAll();
      }

      if (wsRef.current?.readyState === 1) {
        wsRef.current.send(
          JSON.stringify({
            type: 'join_bet',
            betId: roundId,
            playerMask: session ? session.phone.slice(0, 5) + '***' : 'DemoPlayer',
            countryFlag: session?.country === 'UG' ? '🇺🇬' : '🇹🇿',
            stake: stakeVal,
            currency,
          })
        );
      }

      CasinoSoundEngine.playTakeoff();
      setActivePanel(panelIdx);
      setActiveRoundId(roundId);
      setRoundStake(stakeVal);
      setCrashPoint(cp);
      setMult(1.0);
      setPhase('flying');
      startMsRef.current = Date.now();

      const autoOn = panelIdx === 0 ? autoCashout0 : autoCashout1;
      const autoMult = Number(panelIdx === 0 ? autoTarget0 : autoTarget1) || 2.0;

      stopTimer();
      timerRef.current = window.setInterval(() => {
        const nextMult = AviatorLogic.multiplierAt(Date.now() - startMsRef.current);
        if (autoOn && nextMult >= Math.max(1.1, autoMult) && nextMult < cp) {
          triggerCashout(roundId, nextMult);
          return;
        }
        if (nextMult >= cp) {
          stopTimer();
          if (!casinoFunMode) localEngine.aviatorMarkCrashed(roundId, cp);
          CasinoSoundEngine.playCrashBoom();
          setMult(cp);
          setPhase('crashed');
          setActivePanel(null);
          setActiveRoundId(null);
          setRecentCrashChips((prev) => [cp, ...prev.slice(0, 11)]);
          setPast(localEngine.getAviatorRounds());
          return;
        }
        setMult(nextMult);
      }, 60);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Hitilafu');
    }
  };

  const sendChatMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    if (wsRef.current?.readyState === 1) {
      wsRef.current.send(
        JSON.stringify({
          type: 'chat',
          sender: session ? session.phone.slice(-4) : 'Guest',
          text: chatText.trim(),
        })
      );
      setChatText('');
    } else {
      showToast('Multiplayer chat inaunganishwa…');
    }
  };

  const claimRain = () => {
    if (!activeRain || wsRef.current?.readyState !== 1) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'claim_rain',
        claimer: session?.userId || 'guest',
      })
    );
  };

  const filteredPast = useMemo(() => {
    if (historyFilter === 'all') return past;
    return past.filter((r) => r.status === historyFilter);
  }, [past, historyFilter]);

  const renderPanel = (idx: 0 | 1) => {
    const panelTab = idx === 0 ? panelTab0 : panelTab1;
    const setTab = idx === 0 ? setPanelTab0 : setPanelTab1;
    const stake = idx === 0 ? stake0 : stake1;
    const setStake = idx === 0 ? setStake0 : setStake1;
    const autoCashout = idx === 0 ? autoCashout0 : autoCashout1;
    const setAutoCashout = idx === 0 ? setAutoCashout0 : setAutoCashout1;
    const autoTarget = idx === 0 ? autoTarget0 : autoTarget1;
    const setAutoTarget = idx === 0 ? setAutoTarget0 : setAutoTarget1;
    const ownsRound = activePanel === idx && phase === 'flying' && activeRoundId != null;
    const amount = Number(stake) || 0;

    return (
      <div
        key={idx}
        className={`rounded-2xl border bg-[#1E1F24] p-3 text-white space-y-2.5 ${
          ownsRound ? 'border-[#EAB308]' : 'border-white/10'
        }`}
      >
        <div className="flex items-center justify-between">
          <div className="flex rounded-full bg-[#121214] p-0.5 text-xs font-bold">
            {(['bet', 'auto'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-full px-3.5 py-1 capitalize ${
                  panelTab === t ? 'bg-[#2A2B32] text-white' : 'text-[#A1A1AA]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-[#A1A1AA]">Dau {idx + 1}</span>
            <button
              type="button"
              onClick={() => setStake(String(Math.max(100, Math.round(amount / 2))))}
              className="rounded bg-[#121214] px-2 py-1 font-extrabold text-[#38BDF8]"
            >
              ½
            </button>
            <button
              type="button"
              onClick={() => setStake(String(Math.min(aviatorStatus.maxStake, Math.max(100, amount) * 2)))}
              className="rounded bg-[#121214] px-2 py-1 font-extrabold text-[#38BDF8]"
            >
              2x
            </button>
          </div>
        </div>

        <div className="flex items-stretch gap-2.5">
          <div className="flex-1 space-y-2">
            <input
              type="number"
              disabled={phase === 'flying'}
              value={stake}
              onChange={(e) => setStake(e.target.value)}
              className="w-full rounded-lg bg-[#121214] px-3 py-2 text-center text-sm font-black text-white focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-1.5">
              {[500, 1000, 5000, 20000].map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={phase === 'flying'}
                  onClick={() => setStake(String(p))}
                  className="rounded bg-[#121214] py-1 text-[11px] font-bold hover:bg-[#2A2B32]"
                >
                  {MoneyFormatter.intComma(p)}
                </button>
              ))}
            </div>
          </div>

          {!casinoFunMode && !session ? (
            <button
              type="button"
              onClick={() => navigate('auth?mode=login')}
              className="w-36 rounded-xl bg-[#16A34A] px-3 text-xs font-extrabold text-white"
            >
              Ingia / Jisajili
            </button>
          ) : ownsRound ? (
            <button
              type="button"
              onClick={() => triggerCashout(activeRoundId!, mult)}
              className="w-36 rounded-xl bg-[#EAB308] px-3 text-xs font-black text-[#2D1B06] shadow"
            >
              <div>Toa Pesa</div>
              <div className="mt-0.5">{MoneyFormatter.money(roundStake * mult, currency)}</div>
            </button>
          ) : (
            <button
              type="button"
              disabled={phase === 'flying'}
              onClick={() => startRound(idx)}
              className="w-36 rounded-xl bg-[#16A34A] px-3 text-xs font-black text-white shadow disabled:opacity-50"
            >
              <div>{phase === 'flying' ? 'Subiri' : casinoFunMode ? 'Play Demo' : 'Weka dau'}</div>
              <div className="mt-0.5">{MoneyFormatter.money(amount, currency)}</div>
            </button>
          )}
        </div>

        {panelTab === 'auto' && (
          <div className="rounded-lg bg-[#121214] p-2.5 text-xs flex items-center justify-between">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={autoCashout}
                onChange={(e) => setAutoCashout(e.target.checked)}
                className="accent-[#38BDF8]"
              />
              Auto Cashout
            </label>
            <input
              type="text"
              value={autoTarget}
              onChange={(e) => setAutoTarget(e.target.value)}
              className="w-16 rounded border border-[#2A2B32] bg-[#1E1F24] px-2 py-1 text-center font-bold text-[#38BDF8]"
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-4xl space-y-3 bg-[#121214] px-3 py-3 pb-24 text-white min-h-screen">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xl font-black italic text-[#E61E2A]">Aviator</span>
          <span className="inline-flex items-center gap-1 rounded bg-[#1E1F24] px-2 py-0.5 text-[10px] font-bold text-[#22C55E]">
            <Wifi className="h-3 w-3" />
            {wsConnected ? `LIVE ROOM (${roomPlayers})` : 'LOCAL FAIR'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCasinoFunMode(!casinoFunMode)}
            className={`rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold ${
              casinoFunMode ? 'bg-[#EAB308] text-[#2D1B06]' : 'bg-[#1E1F24] text-[#9BA6B8]'
            }`}
          >
            {casinoFunMode ? 'FUN/DEMO MODE' : 'REAL WALLET'}
          </button>
          <button
            type="button"
            onClick={toggleCasinoSound}
            className="rounded-lg bg-[#1E1F24] p-2 text-white/80 hover:text-white"
          >
            {casinoSoundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          <span className="rounded-lg bg-[#1E1F24] px-3 py-1.5 text-xs font-black text-[#22C55E]">
            {casinoFunMode ? 'DEMO ' : ''}
            {MoneyFormatter.money(effectiveBalance, currency)}
          </span>
        </div>
      </div>

      {/* Mode Switch */}
      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#1E1F24] p-1">
        <button
          type="button"
          onClick={() => setMode('wallet')}
          className={`rounded-lg py-2 text-xs font-extrabold ${
            mode === 'wallet' ? 'bg-[#E61E2A] text-white' : 'text-[#A1A1AA]'
          }`}
        >
          ✈️ Multiplayer Crash Room
        </button>
        <button
          type="button"
          onClick={() => setMode('arcade')}
          className={`rounded-lg py-2 text-xs font-extrabold ${
            mode === 'arcade' ? 'bg-[#E61E2A] text-white' : 'text-[#A1A1AA]'
          }`}
        >
          🎮 Spribe HTML5 Arcade
        </button>
      </div>

      {mode === 'arcade' ? (
        <CrashGameFrame
          assetFileName="aviator.html"
          backgroundHex="#0b0e14"
          soundEnabled={casinoSoundEnabled}
          className="h-[600px] w-full"
        />
      ) : (
        <>
          {/* Crash Multiplier Chips + Provably Fair Check */}
          <div className="flex items-center gap-2">
            <div className="no-scrollbar flex flex-1 gap-1.5 overflow-x-auto py-1">
              {recentCrashChips.map((chip, i) => (
                <span
                  key={i}
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                    chip >= 5
                      ? 'bg-[#C084FC]/20 text-[#C084FC]'
                      : chip >= 2
                        ? 'bg-[#38BDF8]/20 text-[#38BDF8]'
                        : 'bg-[#E61E2A]/20 text-[#E61E2A]'
                  }`}
                >
                  {chip.toFixed(2)}x
                </span>
              ))}
            </div>
            {roomSeedHash && (
              <button
                type="button"
                onClick={() =>
                  setVerifyRound({
                    id: 'live-room',
                    crashPoint: roomPhase === 'crashed' ? roomMult : crashPoint,
                    seedHash: roomSeedHash,
                    revealedSeed: roomRevealedSeed,
                  })
                }
                className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-[#1E1F24] px-2.5 py-1 text-[10px] font-bold text-[#38BDF8]"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Verify Seed
              </button>
            )}
          </div>

          {/* Active Free Bet Rain Drop Banner (#23) */}
          {activeRain && (
            <div className="flex items-center justify-between rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3 py-2 text-xs">
              <span className="flex items-center gap-2 font-extrabold text-cyan-300">
                <CloudRain className="h-4 w-4 animate-bounce" />
                FREE BET RAIN: {activeRain.currency} {activeRain.amount} ({activeRain.remainingClaims} left)
              </span>
              <button
                type="button"
                onClick={claimRain}
                className="rounded-lg bg-cyan-400 px-3 py-1 text-[11px] font-black text-black"
              >
                DAI BURE
              </button>
            </div>
          )}

          {/* Flight Stage */}
          <div className="relative flex h-56 flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[radial-gradient(circle_at_bottom_left,#3b0a14,#121214_70%)] p-4">
            <img
              src="/assets/img_aviator_plane.png"
              alt="Aviator Plane"
              className={`h-14 w-auto object-contain transition-transform duration-300 ${
                phase === 'flying'
                  ? 'translate-x-4 -translate-y-2 scale-110'
                  : phase === 'crashed'
                    ? 'translate-x-24 -translate-y-14 opacity-25'
                    : ''
              }`}
            />
            <div
              className={`mt-2 text-4xl font-black tracking-tight ${
                phase === 'crashed'
                  ? 'text-[#E61E2A]'
                  : phase === 'cashed'
                    ? 'text-[#16A34A]'
                    : 'text-white'
              }`}
            >
              {phase === 'ready' && wsConnected
                ? roomPhase === 'waiting'
                  ? `Next Flight ${(roomCountdownMs / 1000).toFixed(1)}s`
                  : `${roomMult.toFixed(2)}x`
                : `${mult.toFixed(2)}x`}
            </div>
            <div className="mt-1 text-xs font-bold text-[#A1A1AA]">
              {phase === 'crashed'
                ? 'NDEGE IMERUKA!'
                : phase === 'cashed'
                  ? 'UMESHINDA! PESA IMEINGIA'
                  : phase === 'flying'
                    ? 'Inapaa angani…'
                    : 'Weka dau la kuanza mzunguko'}
            </div>
          </div>

          {/* Dual Bet Panels */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {renderPanel(0)}
            {renderPanel(1)}
          </div>

          {/* Live Multiplayer Room Board + Chat (#21, #23) */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-xl bg-[#1E1F24] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-extrabold">
                <span className="flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-[#38BDF8]" />
                  Live Room Bets ({roomBets.length})
                </span>
                <span className="text-[11px] text-[#22C55E]">{roomPhase.toUpperCase()}</span>
              </div>
              <div className="max-h-52 space-y-1 overflow-y-auto text-xs">
                {roomBets.map((b) => (
                  <div
                    key={b.id}
                    className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 ${
                      b.cashedOutAt ? 'bg-[#16A34A]/15 text-[#22C55E]' : 'bg-[#121214]'
                    }`}
                  >
                    <span className="font-bold">
                      {b.countryFlag} {b.playerMask}
                    </span>
                    <span className="text-[#9BA6B8]">
                      {MoneyFormatter.intComma(b.stake)} {b.currency}
                    </span>
                    <span className="font-black">
                      {b.cashedOutAt ? `@${b.cashedOutAt.toFixed(2)}x` : 'Flying…'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-[#1E1F24] p-3 flex flex-col justify-between space-y-2">
              <div className="text-xs font-extrabold flex items-center gap-1.5">
                <MessageSquare className="h-3.5 w-3.5 text-[#EAB308]" />
                Crash Room Chat
              </div>
              <div className="max-h-40 space-y-1.5 overflow-y-auto text-xs">
                {roomChat.map((c) => (
                  <div key={c.id} className="rounded bg-[#121214] px-2.5 py-1.5">
                    <span className={`font-black ${c.type === 'rain' ? 'text-cyan-400' : c.type === 'win' ? 'text-[#22C55E]' : 'text-[#EAB308]'}`}>
                      {c.sender}:{' '}
                    </span>
                    <span className="text-white/90">{c.text}</span>
                  </div>
                ))}
              </div>
              <form onSubmit={sendChatMessage} className="flex gap-1.5">
                <input
                  type="text"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Andika ujumbe kwa wachezaji…"
                  className="flex-1 rounded-lg bg-[#121214] px-2.5 py-1.5 text-xs focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#E61E2A] px-3 py-1.5 text-xs font-bold text-white"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </div>

          {/* History */}
          {past.length > 0 && (
            <div className="rounded-xl bg-[#1E1F24] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">Historia ya Aviator Yako ({filteredPast.length})</span>
                <div className="flex gap-1.5 text-[11px]">
                  {[
                    { k: 'all' as const, label: 'Zote' },
                    { k: 'cashed' as const, label: 'Umetoa' },
                    { k: 'crashed' as const, label: 'Imeruka' },
                  ].map((f) => (
                    <button
                      key={f.k}
                      type="button"
                      onClick={() => setHistoryFilter(f.k)}
                      className={`rounded-full px-2.5 py-0.5 font-bold ${
                        historyFilter === f.k ? 'bg-[#E61E2A] text-white' : 'bg-[#121214] text-[#A1A1AA]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-[#2A2B32] text-xs">
                {filteredPast.slice(0, 10).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() =>
                      setVerifyRound({
                        id: r.id,
                        crashPoint: r.crashPoint ?? 1,
                        seedHash: r.serverSeedHash || AviatorLogic.fairHash(r.id, r.crashPoint ?? 1),
                      })
                    }
                    className="flex w-full items-center justify-between py-2 text-left"
                  >
                    <span className="flex items-center gap-1.5 font-semibold">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#38BDF8]" />
                      Dau {MoneyFormatter.money(r.stake, currency)}
                    </span>
                    <span className={`font-black ${r.status === 'cashed' ? 'text-[#22C55E]' : 'text-[#E61E2A]'}`}>
                      {r.status === 'cashed'
                        ? `+${MoneyFormatter.money(r.payout, currency)} (${(r.cashoutMultiplier ?? 1).toFixed(2)}x)`
                        : `Imeruka ${(r.crashPoint ?? 1).toFixed(2)}x`}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Provably Fair Verification Dialog (#22) */}
      {verifyRound && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-2xl border border-white/15 bg-[#1E1F24] p-4 text-white">
            <div className="flex items-center gap-2 font-extrabold">
              <ShieldCheck className="h-5 w-5 text-[#38BDF8]" />
              Provably Fair SHA-256 Verifier
            </div>
            <div className="text-xs space-y-1.5">
              <div>Round ID: {verifyRound.id}</div>
              <div className="font-bold text-[#22C55E]">Crash Point: {verifyRound.crashPoint.toFixed(2)}x</div>
              <div className="text-[#A1A1AA]">Committed Seed Hash:</div>
              <div className="rounded bg-[#121214] p-2 font-mono text-[11px] break-all">
                {verifyRound.seedHash}
              </div>
              {verifyRound.revealedSeed && (
                <>
                  <div className="text-[#A1A1AA]">Revealed Server Seed:</div>
                  <div className="rounded bg-[#121214] p-2 font-mono text-[11px] break-all text-[#EAB308]">
                    {verifyRound.revealedSeed}
                  </div>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setVerifyRound(null)}
              className="w-full rounded-lg bg-[#16A34A] py-2 text-xs font-extrabold"
            >
              Sawa
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
