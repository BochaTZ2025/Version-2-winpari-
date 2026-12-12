import React, { useRef, useState } from 'react';
import { CasinoSoundEngine } from '../../audio/casinoSoundEngine';
import { localEngine } from '../../data/localEngine';
import { MoneyFormatter } from '../../domain/businessLogic';
import { CasinoGameLogic } from '../../domain/casinoGameLogic';
import { type BlackjackState, type PlayingCard } from '../../domain/types';

const CardView: React.FC<{ card: PlayingCard; hidden?: boolean }> = ({ card, hidden }) => {
  if (hidden) {
    return (
      <div className="flex h-20 w-14 items-center justify-center rounded-lg border-2 border-[#EAB308]/60 bg-[#1B263B] text-xl font-black text-[#EAB308] shadow">
        ?
      </div>
    );
  }
  const red = card.suit === '♥' || card.suit === '♦';
  return (
    <div className="flex h-20 w-14 flex-col items-center justify-between rounded-lg border border-black/15 bg-white p-1.5 shadow">
      <span className={`self-start text-xs font-black ${red ? 'text-[#E11D48]' : 'text-[#0F172A]'}`}>
        {card.rank}
      </span>
      <span className={`text-xl ${red ? 'text-[#E11D48]' : 'text-[#0F172A]'}`}>{card.suit}</span>
      <span className={`self-end text-[10px] font-bold ${red ? 'text-[#E11D48]' : 'text-[#0F172A]'}`}>
        {card.rank}
      </span>
    </div>
  );
};

export const BlackjackPanel: React.FC<{
  balance: number;
  currency: string;
  signedIn: boolean;
  onLogin: () => void;
  onRefresh: () => void;
  onToast: (m: string) => void;
}> = ({ balance, currency, signedIn, onLogin, onRefresh, onToast }) => {
  const deckRef = useRef<PlayingCard[]>([]);
  const [stakeText, setStakeText] = useState('1000');
  const [state, setState] = useState<BlackjackState>({
    phase: 'idle',
    stake: 1000,
    doubled: false,
    playerCards: [],
    dealerCards: [],
    dealerHidden: true,
    playerScore: 0,
    dealerScore: 0,
    resultText: 'Weka dau uanze kucheza Blackjack 21',
    payout: 0,
  });

  const drawCard = (): PlayingCard => {
    if (deckRef.current.length === 0) {
      deckRef.current = CasinoGameLogic.createShuffledDeck();
    }
    return deckRef.current.pop()!;
  };

  const settleHand = (
    pCards: PlayingCard[],
    dCards: PlayingCard[],
    totalStake: number,
    summaryOverride?: string
  ) => {
    const pScore = CasinoGameLogic.scoreHand(pCards);
    const dScore = CasinoGameLogic.scoreHand(dCards);
    const pBj = CasinoGameLogic.isBlackjack(pCards);
    const dBj = CasinoGameLogic.isBlackjack(dCards);

    let outcome: 'win' | 'loss' | 'push' = 'loss';
    let payout = 0;
    let msg = summaryOverride || '';

    if (pScore > 21) {
      outcome = 'loss';
      payout = 0;
      msg = `Umezidi 21 (${pScore}) · Umepoteza`;
    } else if (pBj && !dBj) {
      outcome = 'win';
      payout = Math.round(totalStake * 2.5);
      msg = 'BLACKJACK! Umelipa 2.5x!';
    } else if (dScore > 21 || pScore > dScore) {
      outcome = 'win';
      payout = totalStake * 2;
      msg = `Umeshinda ${pScore} dhidi ya ${dScore}!`;
    } else if (pScore === dScore) {
      outcome = 'push';
      payout = totalStake;
      msg = `Sare (Push ${pScore}) · Dau limerudi`;
    } else {
      outcome = 'loss';
      payout = 0;
      msg = `Muuzaji ameshinda ${dScore} dhidi ya ${pScore}`;
    }

    if (outcome === 'win') CasinoSoundEngine.playWinFanfare();
    else if (outcome === 'loss') CasinoSoundEngine.playLossThud();

    localEngine.finishCasinoBlackjack(totalStake, payout, outcome, msg);
    onRefresh();

    setState({
      phase: 'finished',
      stake: totalStake,
      doubled: false,
      playerCards: pCards,
      dealerCards: dCards,
      dealerHidden: false,
      playerScore: pScore,
      dealerScore: dScore,
      resultText: msg,
      payout,
    });
  };

  const deal = () => {
    if (!signedIn) {
      onLogin();
      return;
    }
    const amt = Number(stakeText) || 0;
    if (amt < 100 || amt > balance) {
      onToast('Dau si sahihi au salio halitoshi');
      return;
    }
    if (!localEngine.debitCasinoStake('cg-blackjack', 'Blackjack Classic', amt)) {
      onToast('Salio halitoshi');
      return;
    }
    onRefresh();
    CasinoSoundEngine.playCardDeal();
    deckRef.current = CasinoGameLogic.createShuffledDeck();
    const pCards = [drawCard(), drawCard()];
    const dCards = [drawCard(), drawCard()];
    const pScore = CasinoGameLogic.scoreHand(pCards);

    if (CasinoGameLogic.isBlackjack(pCards)) {
      settleHand(pCards, dCards, amt);
      return;
    }

    setState({
      phase: 'player_turn',
      stake: amt,
      doubled: false,
      playerCards: pCards,
      dealerCards: dCards,
      dealerHidden: true,
      playerScore: pScore,
      dealerScore: dCards[0].value,
      resultText: 'Chagua Hit, Stand au Double',
      payout: 0,
    });
  };

  const hit = () => {
    CasinoSoundEngine.playCardDeal();
    const nextCards = [...state.playerCards, drawCard()];
    const score = CasinoGameLogic.scoreHand(nextCards);
    if (score >= 21) {
      let dCards = [...state.dealerCards];
      if (score <= 21) {
        while (CasinoGameLogic.scoreHand(dCards) < 17) {
          dCards.push(drawCard());
        }
      }
      settleHand(nextCards, dCards, state.stake);
    } else {
      setState((prev) => ({
        ...prev,
        playerCards: nextCards,
        playerScore: score,
      }));
    }
  };

  const stand = () => {
    const dCards = [...state.dealerCards];
    while (CasinoGameLogic.scoreHand(dCards) < 17) {
      dCards.push(drawCard());
    }
    settleHand(state.playerCards, dCards, state.stake);
  };

  const doubleDown = () => {
    if (balance < state.stake) {
      onToast('Salio halitoshi ku-double');
      return;
    }
    if (!localEngine.debitCasinoStake('cg-blackjack', 'Blackjack Double', state.stake)) return;
    onRefresh();
    CasinoSoundEngine.playCardDeal();
    const nextCards = [...state.playerCards, drawCard()];
    const totalStake = state.stake * 2;
    const dCards = [...state.dealerCards];
    if (CasinoGameLogic.scoreHand(nextCards) <= 21) {
      while (CasinoGameLogic.scoreHand(dCards) < 17) {
        dCards.push(drawCard());
      }
    }
    settleHand(nextCards, dCards, totalStake);
  };

  return (
    <div className="rounded-2xl border border-[#22C55E]/30 bg-[#0D3B26] p-4 text-white space-y-4 shadow-xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-black">Blackjack Classic · 21</h2>
          <p className="text-[11px] text-white/75">Blackjack pays 2.5x · Dealer stands on 17</p>
        </div>
        <span className="rounded-lg bg-black/30 px-3 py-1 text-xs font-extrabold text-[#EAB308]">
          {MoneyFormatter.money(balance, currency)}
        </span>
      </div>

      {/* Dealer Hand */}
      <div className="rounded-xl bg-black/25 p-3 space-y-2">
        <div className="text-xs font-bold text-white/75">
          Dealer ({state.dealerHidden && state.phase === 'player_turn' ? `${state.dealerCards[0]?.value ?? 0}+?` : state.dealerScore})
        </div>
        <div className="flex flex-wrap gap-2">
          {state.dealerCards.map((c, idx) => (
            <CardView key={idx} card={c} hidden={state.dealerHidden && idx === 1} />
          ))}
        </div>
      </div>

      {/* Status Banner */}
      <div className="rounded-lg bg-black/35 py-2 text-center text-xs font-extrabold text-[#EAB308]">
        {state.resultText}
      </div>

      {/* Player Hand */}
      <div className="rounded-xl bg-black/25 p-3 space-y-2">
        <div className="text-xs font-bold text-white/75">Player ({state.playerScore})</div>
        <div className="flex flex-wrap gap-2">
          {state.playerCards.map((c, idx) => (
            <CardView key={idx} card={c} />
          ))}
        </div>
      </div>

      {state.phase === 'player_turn' ? (
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={hit}
            className="rounded-xl bg-[#16A34A] py-3 text-xs font-black text-white shadow"
          >
            HIT
          </button>
          <button
            type="button"
            onClick={stand}
            className="rounded-xl bg-[#EAB308] py-3 text-xs font-black text-[#2D1B06] shadow"
          >
            STAND
          </button>
          <button
            type="button"
            disabled={state.playerCards.length !== 2}
            onClick={doubleDown}
            className="rounded-xl bg-[#38BDF8] py-3 text-xs font-black text-[#06121E] shadow disabled:opacity-40"
          >
            DOUBLE
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex gap-2">
            <input
              type="number"
              value={stakeText}
              onChange={(e) => setStakeText(e.target.value)}
              className="w-1/2 rounded-xl border border-white/20 bg-black/30 px-3 py-2.5 text-sm font-black text-white"
            />
            <button
              type="button"
              onClick={deal}
              className="w-1/2 rounded-xl bg-[#EAB308] py-2.5 text-sm font-black text-[#2D1B06] shadow"
            >
              DEAL CARDS
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[500, 1000, 5000, 20000].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => {
                  CasinoSoundEngine.playChipClick();
                  setStakeText(String(v));
                }}
                className="rounded-lg bg-black/30 py-1.5 text-xs font-bold hover:bg-black/50"
              >
                {MoneyFormatter.intComma(v)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
