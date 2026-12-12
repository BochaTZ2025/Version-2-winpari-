import React, { useState } from 'react';
import { CasinoSoundEngine } from '../../audio/casinoSoundEngine';
import { localEngine } from '../../data/localEngine';
import { MoneyFormatter } from '../../domain/businessLogic';
import { CasinoGameLogic } from '../../domain/casinoGameLogic';
import { type RouletteChipBet, type RouletteSpinResult } from '../../domain/types';

export const RoulettePanel: React.FC<{
  balance: number;
  currency: string;
  signedIn: boolean;
  onLogin: () => void;
  onRefresh: () => void;
  onToast: (m: string) => void;
}> = ({ balance, currency, signedIn, onLogin, onRefresh, onToast }) => {
  const [chip, setChip] = useState(1000);
  const [bets, setBets] = useState<RouletteChipBet[]>([]);
  const [spinning, setSpinning] = useState(false);
  const [wheelAngle, setWheelAngle] = useState(0);
  const [result, setResult] = useState<RouletteSpinResult | null>(null);

  const totalStake = bets.reduce((s, b) => s + b.amount, 0);

  const addChipBet = (target: string, label: string) => {
    CasinoSoundEngine.playChipClick();
    setBets((prev) => {
      const idx = prev.findIndex((b) => b.target === target);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], amount: copy[idx].amount + chip };
        return copy;
      }
      return [...prev, { target, label, amount: chip }];
    });
  };

  const spin = () => {
    if (!signedIn) {
      onLogin();
      return;
    }
    if (bets.length === 0) {
      onToast('Chagua angalau namba au rangi');
      return;
    }
    if (totalStake > balance) {
      onToast('Salio halitoshi');
      return;
    }
    setSpinning(true);
    CasinoSoundEngine.playWheelSpinTick();
    setWheelAngle((a) => a + 720 + Math.floor(Math.random() * 360));
    setTimeout(() => {
      try {
        const res = localEngine.playCasinoRoulette(bets);
        setResult(res);
        if (res.won) CasinoSoundEngine.playWinFanfare();
        else CasinoSoundEngine.playLossThud();
        onRefresh();
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Hitilafu');
      } finally {
        setSpinning(false);
      }
    }, 950);
  };

  const wheelNumbers = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36];

  return (
    <div className="rounded-2xl border border-[#EAB308]/35 bg-[#121926] p-4 text-white space-y-4 shadow-xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-black">Speed Roulette · European</h2>
          <p className="text-[11px] text-[#94A3B8]">Single Zero (0) · Straight Up Pays 36x</p>
        </div>
        <span className="rounded-lg bg-black/35 px-3 py-1 text-xs font-extrabold text-[#EAB308]">
          {MoneyFormatter.money(balance, currency)}
        </span>
      </div>

      {/* Animated Wheel & Result */}
      <div className="flex items-center justify-center gap-5 rounded-xl bg-black/30 p-4">
        <div
          className="flex h-24 w-24 items-center justify-center rounded-full border-4 border-[#EAB308] bg-gradient-to-br from-[#1E293B] to-[#0B1018] shadow-inner transition-transform duration-1000"
          style={{ transform: `rotate(${wheelAngle}deg)` }}
        >
          <span className="text-2xl font-black text-[#EAB308]">
            {result ? result.winningNumber : '🎡'}
          </span>
        </div>
        <div className="text-xs space-y-1">
          {result ? (
            <>
              <div className="text-base font-black">
                Number {result.winningNumber} ({result.color.toUpperCase()})
              </div>
              <div className={result.won ? 'font-extrabold text-[#22C55E]' : 'text-[#EF4444]'}>
                {result.won
                  ? `Umeshinda +${MoneyFormatter.money(result.payout, currency)}!`
                  : 'Jaribu tena mzunguko ujao'}
              </div>
            </>
          ) : (
            <div className="text-[#94A3B8]">Weka chips kwenye rangi au namba kisha SPIN</div>
          )}
        </div>
      </div>

      {/* Chip Selector */}
      <div className="grid grid-cols-4 gap-2">
        {[500, 1000, 5000, 10000].map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => {
              CasinoSoundEngine.playChipClick();
              setChip(v);
            }}
            className={`rounded-full py-1.5 text-xs font-black ${
              chip === v ? 'bg-[#EAB308] text-[#2D1B06]' : 'bg-[#1E2530] text-white'
            }`}
          >
            {MoneyFormatter.intComma(v)}
          </button>
        ))}
      </div>

      {/* Outside Bets */}
      <div className="grid grid-cols-3 gap-2 text-xs font-extrabold">
        {[
          { target: 'RED', label: 'RED (2x)', cls: 'bg-[#E11D48]' },
          { target: 'BLACK', label: 'BLACK (2x)', cls: 'bg-[#1F2937]' },
          { target: 'EVEN', label: 'EVEN (2x)', cls: 'bg-[#262E3B]' },
          { target: 'ODD', label: 'ODD (2x)', cls: 'bg-[#262E3B]' },
          { target: 'LOW', label: '1-18 (2x)', cls: 'bg-[#262E3B]' },
          { target: 'HIGH', label: '19-36 (2x)', cls: 'bg-[#262E3B]' },
          { target: 'D1', label: '1st 12 (3x)', cls: 'bg-[#1D4ED8]/70' },
          { target: 'D2', label: '2nd 12 (3x)', cls: 'bg-[#1D4ED8]/70' },
          { target: 'D3', label: '3rd 12 (3x)', cls: 'bg-[#1D4ED8]/70' },
        ].map((o) => {
          const activeAmt = bets.find((b) => b.target === o.target)?.amount;
          return (
            <button
              key={o.target}
              type="button"
              onClick={() => addChipBet(o.target, o.label)}
              className={`rounded-lg py-2.5 px-1 ${o.cls} ${activeAmt ? 'ring-2 ring-[#EAB308]' : ''}`}
            >
              <div>{o.label}</div>
              {activeAmt && <div className="text-[10px] text-[#EAB308]">{MoneyFormatter.intComma(activeAmt)}</div>}
            </button>
          );
        })}
      </div>

      {/* Straight Numbers Grid */}
      <div className="grid grid-cols-7 gap-1 text-[11px] font-bold">
        {wheelNumbers.map((num) => {
          const col = CasinoGameLogic.rouletteColor(num);
          const bg =
            col === 'green' ? 'bg-[#16A34A]' : col === 'red' ? 'bg-[#E11D48]' : 'bg-[#1E293B]';
          const amt = bets.find((b) => b.target === `NUM_${num}`)?.amount;
          return (
            <button
              key={num}
              type="button"
              onClick={() => addChipBet(`NUM_${num}`, `#${num}`)}
              className={`rounded py-1.5 ${bg} ${amt ? 'ring-2 ring-[#EAB308]' : ''}`}
            >
              {num}
            </button>
          );
        })}
      </div>

      {/* Action Bar */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setBets([])}
          className="rounded-xl bg-[#1E2530] px-4 py-3 text-xs font-bold text-[#94A3B8]"
        >
          Futa ({bets.length})
        </button>
        <button
          type="button"
          disabled={spinning}
          onClick={spin}
          className="flex-1 rounded-xl bg-[#16A34A] py-3 text-sm font-black text-white shadow disabled:opacity-50"
        >
          {spinning ? 'INAZUNGUKA…' : `SPIN WHEEL (${MoneyFormatter.money(totalStake, currency)})`}
        </button>
      </div>
    </div>
  );
};
