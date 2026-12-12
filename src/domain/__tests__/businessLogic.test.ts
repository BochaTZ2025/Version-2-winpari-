import { describe, expect, it } from 'vitest';
import {
  CashoutHelper,
  CurrencyConverter,
  Cut1Helper,
  DEFAULT_PAYOUT_CONFIG,
  OddsFormatter,
  PayoutCalculator,
  SystemBetCalculator,
  TwoUpHelper,
  VipTierHelper,
} from '../businessLogic';
import { validateKycDocumentFormat } from '../jackpotAndPromos';
import type { BetRow, MatchRow, Selection } from '../types';

const makeSel = (matchId: string, price: number, label = '1', marketName = '1X2'): Selection => ({
  oddId: `${matchId}-${label}`,
  matchId,
  matchLabel: `Team A vs Team B (${matchId})`,
  marketName,
  label,
  price,
  kickoff: null,
});

describe('PayoutCalculator & SystemBetCalculator', () => {
  it('computes 3-leg acca payout with win bonus and Tanzania 10% tax', () => {
    const sels = [makeSel('m1', 2.0), makeSel('m2', 2.0), makeSel('m3', 1.5)];
    const res = PayoutCalculator.calculatePayout(1000, sels, DEFAULT_PAYOUT_CONFIG);
    // totalOdds = 6.0, rawPayout = 6000, bonusPct = 3% => winBonus = 180, gross = 6180
    // tax base = 6000 - 1000 = 5000, tax = 500, final = 5680
    expect(res.totalOdds).toBe(6);
    expect(res.validLegs).toBe(3);
    expect(res.bonusPct).toBe(3);
    expect(res.winBonus).toBe(180);
    expect(res.tax).toBe(500);
    expect(res.payout).toBe(5680);
  });

  it('computes Free Bet payout excluding stake from return', () => {
    const sels = [makeSel('m1', 2.5), makeSel('m2', 2.0)];
    const res = PayoutCalculator.calculatePayout(1000, sels, DEFAULT_PAYOUT_CONFIG, false, 1000);
    // totalOdds = 5.0 => rawPayout = 1000 * (5 - 1) = 4000, tax = 10% of 4000 = 400 => 3600
    expect(res.rawPayout).toBe(4000);
    expect(res.winBonus).toBe(0);
    expect(res.tax).toBe(400);
    expect(res.payout).toBe(3600);
  });

  it('computes System 2/3 combinations and average payout', () => {
    const sels = [makeSel('m1', 2.0), makeSel('m2', 2.0), makeSel('m3', 2.0)];
    const opts = SystemBetCalculator.optionsFor(sels);
    expect(opts).toHaveLength(1);
    expect(opts[0]).toMatchObject({ k: 2, n: 3, combinations: 3 });

    const sys = SystemBetCalculator.calculateSystemPayout(3000, sels, 2, DEFAULT_PAYOUT_CONFIG);
    // 3 combos * (1000 stake * 4.0 odds) = 12000 raw, tax = (12000 - 3000)*0.1 = 900 => 11100
    expect(sys.rawPayout).toBe(12000);
    expect(sys.tax).toBe(900);
    expect(sys.payout).toBe(11100);
  });
});

describe('CashoutHelper, Cut1Helper & TwoUpHelper', () => {
  const baseBet: BetRow = {
    id: 'bet-1',
    betCode: 'WP1234',
    verificationCode: 'TZ12345678901',
    countryPrefix: 'TZ',
    holderLabel: '+255 71***001',
    status: 'pending',
    stake: 2000,
    totalOdds: 6.0,
    potentialPayout: 12000,
    bonusPct: 0,
    winBonus: 0,
    taxRate: 10,
    taxAmount: 1000,
    finalPayout: 11000,
    payout: 0,
    betMode: 'MULTIPLE',
    systemK: null,
    freeBetAmount: 0,
    cashedOutAmount: null,
    placedAt: new Date().toISOString(),
    settledAt: null,
    legs: [
      { id: 'l1', matchId: 'm1', matchLabel: 'Simba vs Yanga', marketName: '1X2', selectionLabel: '1', price: 2.0, result: 'won' },
      { id: 'l2', matchId: 'm2', matchLabel: 'Arsenal vs Chelsea', marketName: '1X2', selectionLabel: '1', price: 3.0, result: 'pending' },
    ],
  };

  it('produces eligible cashout quote higher when pending live leg is leading', () => {
    const liveMap = new Map<string, MatchRow>([
      [
        'm2',
        {
          id: 'm2',
          kickoff: new Date().toISOString(),
          status: 'live',
          homeScore: 2,
          awayScore: 0,
          liveMinute: 68,
          livePeriod: '2H',
          league: { id: 'epl', name: 'Premier League', country: 'England', sport: { slug: 'football', name: 'Football' } },
          home: { name: 'Arsenal', shortName: 'ARS' },
          away: { name: 'Chelsea', shortName: 'CHE' },
          markets: [],
          stats: null,
        },
      ],
    ]);
    const quote = CashoutHelper.quoteForBet(baseBet, liveMap);
    expect(quote.eligible).toBe(true);
    expect(quote.wonLegs).toBe(1);
    expect(quote.amount).toBeGreaterThan(2000);
    expect(quote.amount).toBeLessThan(baseBet.finalPayout);
  });

  it('validates Cut-1 5+ legs eligibility and triggers refund on single lost leg', () => {
    const five = [1, 2, 3, 4, 5].map((i) => makeSel(`m${i}`, 1.4));
    expect(Cut1Helper.isTicketEligible(five)).toBe(true);
    expect(Cut1Helper.isTicketEligible(five.slice(0, 4))).toBe(false);

    const settledLegs = [
      { result: 'won', price: 1.5 },
      { result: 'won', price: 1.4 },
      { result: 'won', price: 1.8 },
      { result: 'won', price: 1.6 },
      { result: 'lost', price: 2.1 },
    ];
    expect(Cut1Helper.shouldTriggerRefund(settledLegs)).toBe(true);
    expect(Cut1Helper.shouldTriggerRefund([...settledLegs.slice(0, 3), { result: 'lost', price: 1.5 }, { result: 'lost', price: 2.1 }])).toBe(false);
  });

  it('triggers 2-Up Early Payout when selected 1X2 team leads by 2+ goals', () => {
    expect(TwoUpHelper.triggersEarlyPayout('1X2', '1', 2, 0)).toBe(true);
    expect(TwoUpHelper.triggersEarlyPayout('1X2', '1', 2, 1)).toBe(false);
    expect(TwoUpHelper.triggersEarlyPayout('1X2', '2', 1, 3)).toBe(true);
    expect(TwoUpHelper.triggersEarlyPayout('Over/Under 2.5', 'Over 2.5', 3, 0)).toBe(false);
  });
});

describe('OddsFormatter, VipTierHelper, CurrencyConverter & KYC Validator', () => {
  it('formats odds across decimal, fractional, and american formats', () => {
    expect(OddsFormatter.format(2.5, 'decimal')).toBe('2.50');
    expect(OddsFormatter.format(2.5, 'fractional')).toBe('3/2');
    expect(OddsFormatter.format(2.5, 'american')).toBe('+150');
    expect(OddsFormatter.format(1.5, 'american')).toBe('-200');
  });

  it('computes VIP tier progression and instant payout limits', () => {
    expect(VipTierHelper.computeFromTurnover(50_000).tier).toBe('Bronze');
    expect(VipTierHelper.computeFromTurnover(150_000).tier).toBe('Silver');
    expect(VipTierHelper.computeFromTurnover(500_000).tier).toBe('Gold');
    const diamond = VipTierHelper.computeFromTurnover(3_000_000);
    expect(diamond.tier).toBe('Diamond');
    expect(diamond.cashbackPct).toBe(12);
    expect(diamond.instantWithdrawLimitTzs).toBe(1_000_000);
  });

  it('converts TZS to UGX cleanly', () => {
    expect(CurrencyConverter.convertFromTzs(1000, 'TZS')).toBe(1000);
    expect(CurrencyConverter.convertFromTzs(1000, 'UGX')).toBe(1420);
  });

  it('validates TZ NIDA, UG NIN, and Passport formats', () => {
    expect(validateKycDocumentFormat('national_id', '19900101123450000123').valid).toBe(true);
    expect(validateKycDocumentFormat('national_id', 'CM90012345ABCD').valid).toBe(true);
    expect(validateKycDocumentFormat('national_id', '123').valid).toBe(false);
    expect(validateKycDocumentFormat('passport', 'AB123456').valid).toBe(true);
    expect(validateKycDocumentFormat('passport', '12').valid).toBe(false);
  });
});
