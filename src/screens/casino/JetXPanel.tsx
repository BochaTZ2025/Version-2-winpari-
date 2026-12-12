import React, { useEffect, useRef, useState } from 'react';
import { CasinoSoundEngine } from '../../audio/casinoSoundEngine';
import { CrashGameFrame } from '../../components/CrashGameFrame';
import { localEngine } from '../../data/localEngine';
import { AviatorLogic, MoneyFormatter } from '../../domain/businessLogic';

export const JetXPanel: React.FC<{
  balance: number;
  currency: string;
  soundEnabled: boolean;
  signedIn: boolean;
  onLogin: () => void;
  onRefresh: () => void;
  onToast: (m: string) => void;
}> = ({ balance, currency, soundEnabled, signedIn, onLogin, onRefresh, onToast }) => {
  const [mode, setMode] = useState<'arcade' | 'wallet'>('arcade');
  const [stakeText, setStakeText] = useState('1000');
  const [phase, setPhase] = useState<'ready' | 'flying' | 'cashed' | 'crashed'>('ready');
  const [mult, setMult] = useState(1.0);
  const [crashPoint, setCrashPoint] = useState(1.0);
  const [roundId, setRoundId] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const startMsRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const launch = () => {
    if (!signedIn) {
      onLogin();
      return;
    }
    const amt = Number(stakeText) || 0;
    if (amt < 100 || amt > balance) {
      onToast('Dau si sahihi au salio halitoshi');
      return;
    }
    try {
      const { round, crashPoint: cp } = localEngine.aviatorStart(amt);
      onRefresh();
      CasinoSoundEngine.playTakeoff();
      setRoundId(round.id);
      setCrashPoint(cp);
      setMult(1.0);
      setPhase('flying');
      startMsRef.current = Date.now();

      timerRef.current = window.setInterval(() => {
        const m = AviatorLogic.multiplierAt(Date.now() - startMsRef.current);
        if (m >= cp) {
          if (timerRef.current) clearInterval(timerRef.current);
          localEngine.aviatorMarkCrashed(round.id, cp);
          CasinoSoundEngine.playCrashBoom();
          setMult(cp);
          setPhase('crashed');
        } else {
          setMult(m);
        }
      }, 60);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Imeshindikana');
    }
  };

  const cashout = () => {
    if (!roundId || phase !== 'flying') return;
    if (timerRef.current) clearInterval(timerRef.current);
    try {
      const settled = localEngine.aviatorCashout(roundId, mult);
      CasinoSoundEngine.playCashoutChime();
      onRefresh();
      setPhase('cashed');
      onToast(`Umetoa ${MoneyFormatter.money(settled.payout, currency)} @${mult.toFixed(2)}x!`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Imeshindikana');
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#0F172A] p-1">
        <button
          type="button"
          onClick={() => setMode('arcade')}
          className={`rounded-lg py-2 text-xs font-extrabold ${
            mode === 'arcade' ? 'bg-[#06B6D4] text-[#070B19]' : 'text-white/70'
          }`}
        >
          🚀 JetX HTML5 Arcade
        </button>
        <button
          type="button"
          onClick={() => setMode('wallet')}
          className={`rounded-lg py-2 text-xs font-extrabold ${
            mode === 'wallet' ? 'bg-[#06B6D4] text-[#070B19]' : 'text-white/70'
          }`}
        >
          💰 JetX Real Wallet
        </button>
      </div>

      {mode === 'arcade' ? (
        <CrashGameFrame
          assetFileName="jetx.html"
          backgroundHex="#070B19"
          soundEnabled={soundEnabled}
          className="h-[580px] w-full"
        />
      ) : (
        <div className="rounded-2xl border border-[#06B6D4]/35 bg-[#070B19] p-4 text-white space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-lg font-black italic text-[#06B6D4]">JETX SPACE</span>
            <span className="rounded-lg bg-white/10 px-3 py-1 text-xs font-extrabold text-[#EAB308]">
              {MoneyFormatter.money(balance, currency)}
            </span>
          </div>

          <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-[#06B6D4]/25 bg-gradient-to-b from-[#0F172A] to-[#070B19]">
            <div
              className={`text-4xl font-black ${
                phase === 'crashed'
                  ? 'text-[#EF4444]'
                  : phase === 'cashed'
                    ? 'text-[#22C55E]'
                    : 'text-[#38BDF8]'
              }`}
            >
              {mult.toFixed(2)}x
            </div>
            <div className="mt-1 text-xs text-white/70">
              {phase === 'flying'
                ? 'Roketi ipo angani… Toa kabla haijalipuka!'
                : phase === 'crashed'
                  ? `Imelipuka @${crashPoint.toFixed(2)}x`
                  : phase === 'cashed'
                    ? 'Hongera! Umewahi!'
                    : 'Tayari kuruka'}
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="number"
              disabled={phase === 'flying'}
              value={stakeText}
              onChange={(e) => setStakeText(e.target.value)}
              className="w-1/2 rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 text-sm font-black"
            />
            {phase === 'flying' ? (
              <button
                type="button"
                onClick={cashout}
                className="w-1/2 rounded-xl bg-[#EAB308] py-2.5 text-sm font-black text-[#2D1B06]"
              >
                TOA PESA ({MoneyFormatter.money((Number(stakeText) || 0) * mult, currency)})
              </button>
            ) : (
              <button
                type="button"
                onClick={launch}
                className="w-1/2 rounded-xl bg-[#16A34A] py-2.5 text-sm font-black text-white"
              >
                WEKA DAU & RUKA
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
