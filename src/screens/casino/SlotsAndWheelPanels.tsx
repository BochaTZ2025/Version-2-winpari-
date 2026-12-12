import React, { useState } from 'react';
import { CasinoSoundEngine } from '../../audio/casinoSoundEngine';
import { localEngine } from '../../data/localEngine';
import { MoneyFormatter } from '../../domain/businessLogic';
import { CasinoGameLogic } from '../../domain/casinoGameLogic';
import { type SlotSpinResult, type WheelSpinResult } from '../../domain/types';

export const SlotsPanel: React.FC<{
  gameId: string;
  gameName: string;
  balance: number;
  currency: string;
  signedIn: boolean;
  onLogin: () => void;
  onRefresh: () => void;
  onToast: (m: string) => void;
}> = ({ gameId, gameName, balance, currency, signedIn, onLogin, onRefresh, onToast }) => {
  const theme = CasinoGameLogic.slotThemeFor(gameId);
  const [stakeText, setStakeText] = useState('1000');
  const [spinning, setSpinning] = useState(false);
  const [spinResult, setSpinResult] = useState<SlotSpinResult | null>(null);

  const defaultGrid = [
    [theme.symbols[0].emoji, theme.symbols[1].emoji, theme.symbols[2].emoji],
    [theme.symbols[3].emoji, theme.symbols[5].emoji, theme.symbols[4].emoji],
    [theme.symbols[1].emoji, theme.symbols[2].emoji, theme.symbols[0].emoji],
  ];
  const grid = spinResult?.grid ?? defaultGrid;

  const spin = () => {
    if (!signedIn) {
      onLogin();
      return;
    }
    const amt = Number(stakeText) || 0;
    if (amt < 100 || amt > balance) {
      onToast('Dau si sahihi au salio halitoshi');
      return;
    }
    setSpinning(true);
    CasinoSoundEngine.playReelSpinTick();
    setTimeout(() => {
      try {
        const res = localEngine.playCasinoSlots(gameId, gameName, amt);
        setSpinResult(res);
        CasinoSoundEngine.playReelStop();
        if (res.payout > 0) CasinoSoundEngine.playWinFanfare();
        else CasinoSoundEngine.playLossThud();
        onRefresh();
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Hitilafu');
      } finally {
        setSpinning(false);
      }
    }, 650);
  };

  return (
    <div className="rounded-2xl border border-[#EAB308]/35 bg-[#191426] p-4 text-white space-y-4 shadow-xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-black">{theme.title}</h2>
          <p className="text-[11px] text-[#94A3B8]">{theme.subtitle}</p>
        </div>
        <span className="rounded-lg bg-black/35 px-3 py-1 text-xs font-extrabold text-[#EAB308]">
          {MoneyFormatter.money(balance, currency)}
        </span>
      </div>

      {/* 3x3 Slot Reel Grid */}
      <div className="grid grid-cols-3 gap-2 rounded-xl border border-white/15 bg-black/45 p-3">
        {grid.flat().map((sym, idx) => (
          <div
            key={idx}
            className={`flex h-20 items-center justify-center rounded-xl bg-[#221D34] text-3xl font-black shadow-inner ${
              spinning ? 'animate-pulse' : ''
            }`}
          >
            {sym}
          </div>
        ))}
      </div>

      {spinResult && (
        <div
          className={`rounded-xl p-2.5 text-center text-xs font-extrabold ${
            spinResult.payout > 0 ? 'bg-[#16A34A]/20 text-[#22C55E]' : 'bg-black/30 text-[#94A3B8]'
          }`}
        >
          {spinResult.summary} ·{' '}
          {spinResult.payout > 0
            ? `Umeshinda +${MoneyFormatter.money(spinResult.payout, currency)} (${spinResult.multiplier}x)`
            : 'Jaribu tena'}
        </div>
      )}

      <div className="flex gap-2">
        <input
          type="number"
          value={stakeText}
          onChange={(e) => setStakeText(e.target.value)}
          className="w-1/2 rounded-xl border border-white/15 bg-black/30 px-3 py-2.5 text-sm font-black"
        />
        <button
          type="button"
          disabled={spinning}
          onClick={spin}
          className="w-1/2 rounded-xl bg-[#EAB308] py-2.5 text-sm font-black text-[#2D1B06] shadow disabled:opacity-50"
        >
          {spinning ? 'INAZUNGUKA…' : 'SPIN REELS'}
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {[500, 1000, 5000, 10000].map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setStakeText(String(v))}
            className="rounded-lg bg-white/10 py-1.5 text-xs font-bold"
          >
            {MoneyFormatter.intComma(v)}
          </button>
        ))}
      </div>
    </div>
  );
};

export const WheelPanel: React.FC<{
  balance: number;
  currency: string;
  signedIn: boolean;
  onLogin: () => void;
  onRefresh: () => void;
  onToast: (m: string) => void;
}> = ({ balance, currency, signedIn, onLogin, onRefresh, onToast }) => {
  const [riskMode, setRiskMode] = useState<'LOW' | 'CLASSIC' | 'HIGH'>('CLASSIC');
  const [stakeText, setStakeText] = useState('1000');
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [result, setResult] = useState<WheelSpinResult | null>(null);

  const segments = CasinoGameLogic.wheelSegments(riskMode);

  const spin = () => {
    if (!signedIn) {
      onLogin();
      return;
    }
    const amt = Number(stakeText) || 0;
    if (amt < 100 || amt > balance) {
      onToast('Dau si sahihi au salio halitoshi');
      return;
    }
    setSpinning(true);
    CasinoSoundEngine.playWheelSpinTick();
    setRotation((r) => r + 1080 + Math.floor(Math.random() * 360));
    setTimeout(() => {
      try {
        const res = localEngine.playCasinoWheel(riskMode, amt);
        setResult(res);
        if (res.payout > 0) CasinoSoundEngine.playWinFanfare();
        else CasinoSoundEngine.playLossThud();
        onRefresh();
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Hitilafu');
      } finally {
        setSpinning(false);
      }
    }, 900);
  };

  return (
    <div className="rounded-2xl border border-[#A855F7]/35 bg-[#171226] p-4 text-white space-y-4 shadow-xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-black">Mega Wheel TZ</h2>
          <p className="text-[11px] text-[#94A3B8]">12-Segment Fortune Wheel · Up to 20x</p>
        </div>
        <span className="rounded-lg bg-black/35 px-3 py-1 text-xs font-extrabold text-[#EAB308]">
          {MoneyFormatter.money(balance, currency)}
        </span>
      </div>

      {/* Risk Mode */}
      <div className="grid grid-cols-3 gap-2">
        {(['LOW', 'CLASSIC', 'HIGH'] as const).map((rm) => (
          <button
            key={rm}
            type="button"
            onClick={() => setRiskMode(rm)}
            className={`rounded-lg py-1.5 text-xs font-extrabold ${
              riskMode === rm ? 'bg-[#A855F7] text-white' : 'bg-white/10 text-white/70'
            }`}
          >
            {rm}
          </button>
        ))}
      </div>

      {/* Visual Wheel & Segments */}
      <div className="flex flex-col items-center gap-3 rounded-xl bg-black/35 p-4">
        <div
          className="flex h-28 w-28 items-center justify-center rounded-full border-4 border-[#EAB308] bg-gradient-to-tr from-[#6D28D9] via-[#E11D48] to-[#F59E0B] shadow-lg transition-transform duration-1000"
          style={{ transform: `rotate(${rotation}deg)` }}
        >
          <span className="text-xl font-black text-white">
            {result ? result.segmentLabel : 'WIN'}
          </span>
        </div>
        <div className="flex flex-wrap justify-center gap-1.5">
          {segments.map((s, i) => (
            <span
              key={i}
              className="rounded px-2 py-0.5 text-[10px] font-black text-white"
              style={{ backgroundColor: `#${(s.colorHex & 0xffffff).toString(16).padStart(6, '0')}` }}
            >
              {s.label}
            </span>
          ))}
        </div>
      </div>

      {result && (
        <div className="rounded-xl bg-black/30 p-2.5 text-center text-xs font-extrabold">
          Landed: <span className="text-[#EAB308]">{result.segmentLabel}</span> ·{' '}
          {result.payout > 0 ? (
            <span className="text-[#22C55E]">+{MoneyFormatter.money(result.payout, currency)}</span>
          ) : (
            <span className="text-[#EF4444]">Jaribu tena</span>
          )}
        </div>
      )}

      <div className="flex gap-2">
        <input
          type="number"
          value={stakeText}
          onChange={(e) => setStakeText(e.target.value)}
          className="w-1/2 rounded-xl border border-white/15 bg-black/30 px-3 py-2.5 text-sm font-black"
        />
        <button
          type="button"
          disabled={spinning}
          onClick={spin}
          className="w-1/2 rounded-xl bg-[#16A34A] py-2.5 text-sm font-black text-white shadow disabled:opacity-50"
        >
          {spinning ? 'INAZUNGUKA…' : 'SPIN MEGA WHEEL'}
        </button>
      </div>
    </div>
  );
};
