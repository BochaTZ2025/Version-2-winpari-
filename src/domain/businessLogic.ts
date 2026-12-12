import {
  type BonusRule,
  type BetRow,
  type CashoutQuote,
  Lang,
  type League,
  type MatchRow,
  type Odd,
  type Payout,
  type PayoutConfig,
  type Selection,
  type SystemBetOption,
} from './types';

export interface CountrySpec {
  code: 'TZ' | 'UG' | 'KE' | 'RW';
  displayName: string;
  flag: string;
  currency: string;
  dialPrefix: string;
  localDigits: number;
  placeholder: string;
  active: boolean;
}

export const COUNTRY_SPECS: Record<CountrySpec['code'], CountrySpec> = {
  TZ: {
    code: 'TZ',
    displayName: 'Tanzania (+255)',
    flag: '🇹🇿',
    currency: 'TZS',
    dialPrefix: '255',
    localDigits: 9,
    placeholder: '0712 345 678',
    active: true,
  },
  UG: {
    code: 'UG',
    displayName: 'Uganda (+256)',
    flag: '🇺🇬',
    currency: 'UGX',
    dialPrefix: '256',
    localDigits: 9,
    placeholder: '0772 123 456',
    active: true,
  },
  KE: {
    code: 'KE',
    displayName: 'Kenya (+254)',
    flag: '🇰🇪',
    currency: 'KES',
    dialPrefix: '254',
    localDigits: 9,
    placeholder: '0712 345 678',
    active: false,
  },
  RW: {
    code: 'RW',
    displayName: 'Rwanda (+250)',
    flag: '🇷🇼',
    currency: 'RWF',
    dialPrefix: '250',
    localDigits: 9,
    placeholder: '0782 123 456',
    active: false,
  },
};

export const ACTIVE_COUNTRIES: CountrySpec[] = [COUNTRY_SPECS.TZ, COUNTRY_SPECS.UG];

export function getCountryByCode(code?: string | null): CountrySpec {
  const upper = (code || '').trim().toUpperCase();
  if (upper === 'UG') return COUNTRY_SPECS.UG;
  if (upper === 'KE') return COUNTRY_SPECS.KE;
  if (upper === 'RW') return COUNTRY_SPECS.RW;
  return COUNTRY_SPECS.TZ;
}

export interface MobileNetwork {
  id: 'VODACOM' | 'TIGO' | 'AIRTEL' | 'HALOTEL';
  name: string;
  wallet: string;
  gateway: string;
}

const NETWORKS: Record<MobileNetwork['id'], MobileNetwork> = {
  VODACOM: { id: 'VODACOM', name: 'Vodacom', wallet: 'M-Pesa', gateway: 'SonicPesa' },
  TIGO: { id: 'TIGO', name: 'Tigo', wallet: 'Mixx by Yas', gateway: 'TaifaPay' },
  AIRTEL: { id: 'AIRTEL', name: 'Airtel', wallet: 'Airtel Money', gateway: 'TaifaPay' },
  HALOTEL: { id: 'HALOTEL', name: 'Halotel', wallet: 'HaloPesa', gateway: 'TaifaPay' },
};

const TZ_PREFIX_TO_NET = new Map<string, MobileNetwork>([
  ['074', NETWORKS.VODACOM],
  ['075', NETWORKS.VODACOM],
  ['076', NETWORKS.VODACOM],
  ['079', NETWORKS.VODACOM],
  ['071', NETWORKS.TIGO],
  ['065', NETWORKS.TIGO],
  ['067', NETWORKS.TIGO],
  ['077', NETWORKS.TIGO],
  ['078', NETWORKS.AIRTEL],
  ['068', NETWORKS.AIRTEL],
  ['069', NETWORKS.AIRTEL],
  ['061', NETWORKS.HALOTEL],
  ['062', NETWORKS.HALOTEL],
]);

export const NetworkHelper = {
  allNetworks(): MobileNetwork[] {
    return [NETWORKS.VODACOM, NETWORKS.TIGO, NETWORKS.AIRTEL, NETWORKS.HALOTEL];
  },

  detectNetwork(raw?: string | null): MobileNetwork | null {
    if (!raw) return null;
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 3) return null;
    const local = digits.startsWith('255') ? `0${digits.slice(3)}` : digits;
    if (local.length < 3) return null;
    return TZ_PREFIX_TO_NET.get(local.slice(0, 3)) ?? null;
  },

  formatLocalPhone(raw: string): string {
    let digits = raw.replace(/\D/g, '');
    if (digits.startsWith('255')) digits = `0${digits.slice(3)}`;
    if (!digits.startsWith('0') && (digits.startsWith('6') || digits.startsWith('7'))) {
      digits = `0${digits}`;
    }
    digits = digits.slice(0, 10);
    if (digits.length <= 4) return digits;
    if (digits.length <= 7) return `${digits.slice(0, 4)} ${digits.slice(4)}`;
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  },
};

export const CountryHelper = {
  normalizePhoneForCountry(raw: string, country: CountrySpec): string | null {
    let digits = raw.replace(/\D/g, '');
    if (!digits) return null;
    if (digits.startsWith(country.dialPrefix)) {
      digits = digits.slice(country.dialPrefix.length);
    }
    if (digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    if (digits.length !== country.localDigits) return null;
    if (country.code === 'TZ') {
      if (!digits.startsWith('6') && !digits.startsWith('7')) return null;
      return `${country.dialPrefix}${digits}`;
    }
    if (country.code === 'UG') {
      if (!digits.startsWith('7')) return null;
      return `${country.dialPrefix}${digits}`;
    }
    return `${country.dialPrefix}${digits}`;
  },

  formatDisplayPhone(e164Digits?: string | null): string {
    if (!e164Digits) return '';
    const d = e164Digits.replace(/\D/g, '');
    if (d.startsWith('255') && d.length === 12) {
      return `0${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9, 12)}`;
    }
    if (d.startsWith('256') && d.length === 12) {
      return `0${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9, 12)}`;
    }
    return e164Digits;
  },
};

export const PhoneAuthHelper = {
  validPin(pin: string): boolean {
    return /^\d{4}$/.test(pin);
  },

  formatTzDisplay(phone?: string | null): string {
    if (!phone) return '';
    const d = phone.replace(/\D/g, '');
    if (d.startsWith('255') && d.length === 12) {
      return `+255 ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}`;
    }
    if (d.startsWith('256') && d.length === 12) {
      return `+256 ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}`;
    }
    return phone;
  },
};

const TICKET_CHARSET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function randomFromCharset(length: number): string {
  let out = '';
  const buf = new Uint32Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < length; i++) {
      out += TICKET_CHARSET[buf[i] % TICKET_CHARSET.length];
    }
  } else {
    for (let i = 0; i < length; i++) {
      out += TICKET_CHARSET[Math.floor(Math.random() * TICKET_CHARSET.length)];
    }
  }
  return out;
}

export const TicketCodeHelper = {
  countryPrefix(countryCode?: string | null): string {
    return (countryCode || '').trim().toUpperCase() === 'UG' ? 'UG' : 'TZ';
  },

  countryNameFromPrefix(prefix?: string | null): string {
    return (prefix || '').trim().toUpperCase() === 'UG' ? 'Uganda' : 'Tanzania';
  },

  generateTicketId(): string {
    return `W${randomFromCharset(7)}`;
  },

  buildVerificationCode(countryPrefix: string, ticketId: string): string {
    const p = this.countryPrefix(countryPrefix);
    const body = ticketId.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 8);
    const suffix = randomFromCharset(3);
    return `${p}${body}${suffix}`;
  },

  maskPhone(phone?: string | null): string {
    const d = (phone || '').replace(/\D/g, '');
    if (d.length < 7) return 'WinPari Winner';
    const prefix = d.slice(0, 3);
    const tail = d.slice(-3);
    return `+${prefix} *** ${tail}`;
  },
};

export type PaymentGatewayChoice = 'SONICPESA' | 'ABLINER' | 'TAIFAPAY';

export interface DepositRouting {
  network: MobileNetwork;
  gateway: PaymentGatewayChoice;
  gatewayLabel: string;
}

export const PaymentRouting = {
  resolveDepositRouting(phoneDigits: string, country: CountrySpec = COUNTRY_SPECS.TZ): DepositRouting {
    if (country.code === 'UG') {
      const d = phoneDigits.replace(/\D/g, '');
      const local = d.startsWith('256') ? `0${d.slice(3)}` : d;
      const isAirtelUg = local.startsWith('070') || local.startsWith('074') || local.startsWith('075');
      const net = isAirtelUg ? NETWORKS.AIRTEL : NETWORKS.VODACOM;
      return {
        network: {
          ...net,
          name: isAirtelUg ? 'Airtel UG' : 'MTN MoMo',
          wallet: isAirtelUg ? 'Airtel Money UG' : 'MTN Mobile Money',
        },
        gateway: 'TAIFAPAY',
        gatewayLabel: 'TaifaPay',
      };
    }
    const net = NetworkHelper.detectNetwork(phoneDigits) ?? NETWORKS.VODACOM;
    return net.id === 'VODACOM'
      ? { network: net, gateway: 'SONICPESA', gatewayLabel: 'SonicPesa' }
      : { network: net, gateway: 'ABLINER', gatewayLabel: 'Abliner Pay' };
  },
};

export const DEFAULT_PAYOUT_CONFIG: PayoutConfig = {
  minLegs: 3,
  minOddsPerLeg: 1.3,
  bonusRules: [
    { minLegs: 3, pct: 3.0 },
    { minLegs: 4, pct: 5.0 },
    { minLegs: 5, pct: 10.0 },
    { minLegs: 6, pct: 15.0 },
    { minLegs: 8, pct: 25.0 },
    { minLegs: 10, pct: 40.0 },
    { minLegs: 12, pct: 60.0 },
    { minLegs: 15, pct: 80.0 },
    { minLegs: 20, pct: 100.0 },
  ],
  taxEnabled: true,
  taxRate: 10.0,
  taxIncludeBonus: false,
  maxPayout: 50_000_000.0,
};

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export const PayoutCalculator = {
  calculatePayout(
    stake: number,
    selections: Selection[],
    cfg: PayoutConfig = DEFAULT_PAYOUT_CONFIG,
    isBetBuilder = false,
    freeBetStake = 0.0
  ): Payout {
    if (!Number.isFinite(stake) || stake <= 0 || selections.length === 0) {
      return {
        totalOdds: 0,
        validLegs: 0,
        bonusPct: 0,
        rawPayout: 0,
        winBonus: 0,
        gross: 0,
        taxable: 0,
        tax: 0,
        payout: 0,
        taxEnabled: cfg.taxEnabled,
        taxRate: cfg.taxRate,
      };
    }

    const totalOdds = selections.reduce((acc, s) => acc * s.price, 1.0);
    const validLegsCount = isBetBuilder
      ? (() => {
          const matchGroups = new Map<string, Selection[]>();
          for (const sel of selections) {
            const list = matchGroups.get(sel.matchId) ?? [];
            list.push(sel);
            matchGroups.set(sel.matchId, list);
          }
          let count = 0;
          matchGroups.forEach((legs) => {
            const combined = legs.reduce((a, b) => a * b.price, 1.0);
            if (combined >= cfg.minOddsPerLeg) count++;
          });
          return count;
        })()
      : selections.filter((s) => s.price >= cfg.minOddsPerLeg).length;

    let bonusPct = 0.0;
    const sortedRules: BonusRule[] = [...cfg.bonusRules].sort((a, b) => a.minLegs - b.minLegs);
    for (const rule of sortedRules) {
      if (validLegsCount >= rule.minLegs && rule.pct > bonusPct) {
        bonusPct = rule.pct;
      }
    }

    const isFreeBet = freeBetStake > 0.0;
    const rawPayout = isFreeBet
      ? Math.max(0.0, round2(stake * (totalOdds - 1.0)))
      : round2(stake * totalOdds);
    const winBonus = !isFreeBet && bonusPct > 0.0 ? round2((rawPayout * bonusPct) / 100.0) : 0.0;
    let gross = round2(rawPayout + winBonus);
    if (cfg.maxPayout > 0.0 && gross > cfg.maxPayout) {
      gross = cfg.maxPayout;
    }

    let taxable = 0.0;
    let tax = 0.0;
    if (cfg.taxEnabled && cfg.taxRate > 0.0) {
      const effectiveStake = isFreeBet ? 0.0 : stake;
      const base = cfg.taxIncludeBonus ? gross : rawPayout;
      taxable = Math.max(0.0, round2(base - effectiveStake));
      tax = round2((taxable * cfg.taxRate) / 100.0);
    }

    const finalPayout = Math.max(0.0, round2(gross - tax));
    return {
      totalOdds,
      validLegs: validLegsCount,
      bonusPct,
      rawPayout,
      winBonus,
      gross,
      taxable,
      tax,
      payout: finalPayout,
      taxEnabled: cfg.taxEnabled,
      taxRate: cfg.taxRate,
    };
  },
};

export const BetBuilderHelper = {
  buildGroups(selections: Selection[]): Array<{ matchId: string; matchLabel: string; legs: Selection[]; combinedOdds: number }> {
    const map = new Map<string, Selection[]>();
    for (const s of selections) {
      const list = map.get(s.matchId) ?? [];
      list.push(s);
      map.set(s.matchId, list);
    }
    return Array.from(map.entries()).map(([matchId, legs]) => ({
      matchId,
      matchLabel: legs[0]?.matchLabel || '',
      legs,
      combinedOdds: legs.reduce((acc, l) => acc * l.price, 1.0),
    }));
  },

  hasSameMatchMultiple(selections: Selection[]): boolean {
    const counts = new Map<string, number>();
    for (const s of selections) {
      counts.set(s.matchId, (counts.get(s.matchId) ?? 0) + 1);
    }
    for (const v of counts.values()) {
      if (v > 1) return true;
    }
    return false;
  },
};

export const SystemBetCalculator = {
  nCr(n: number, k: number): number {
    if (k < 0 || k > n) return 0;
    if (k === 0 || k === n) return 1;
    let res = 1;
    for (let i = 1; i <= Math.min(k, n - k); i++) {
      res = Math.floor((res * (n - i + 1)) / i);
    }
    return res;
  },

  optionsFor(selections: Selection[]): SystemBetOption[] {
    const n = selections.length;
    if (n < 3) return [];
    const distinctMatches = new Set(selections.map((s) => s.matchId)).size;
    if (distinctMatches < n) return [];
    const options: SystemBetOption[] = [];
    for (let k = 2; k < n; k++) {
      const c = this.nCr(n, k);
      if (c >= 2 && c <= 120) {
        options.push({ k, n, combinations: c, label: `System ${k}/${n} (${c} bets)` });
      }
    }
    return options;
  },

  calculateSystemPayout(
    totalStake: number,
    selections: Selection[],
    k: number,
    cfg: PayoutConfig = DEFAULT_PAYOUT_CONFIG
  ): Payout {
    const n = selections.length;
    const combos = this.generateCombinations(selections, k);
    if (combos.length === 0 || totalStake <= 0) {
      return PayoutCalculator.calculatePayout(0, [], cfg);
    }
    const perComboStake = totalStake / combos.length;
    let rawSum = 0.0;
    let avgOdds = 0.0;
    for (const combo of combos) {
      const odds = combo.reduce((acc, s) => acc * s.price, 1.0);
      avgOdds += odds;
      rawSum += perComboStake * odds;
    }
    rawSum = round2(rawSum);
    const totalOdds = round2(avgOdds / combos.length);
    let tax = 0.0;
    let taxable = 0.0;
    if (cfg.taxEnabled && cfg.taxRate > 0.0) {
      taxable = Math.max(0.0, round2(rawSum - totalStake));
      tax = round2((taxable * cfg.taxRate) / 100.0);
    }
    const finalPayout = Math.max(0.0, round2(Math.min(rawSum, cfg.maxPayout) - tax));
    return {
      totalOdds,
      validLegs: n,
      bonusPct: 0.0,
      rawPayout: rawSum,
      winBonus: 0.0,
      gross: rawSum,
      taxable,
      tax,
      payout: finalPayout,
      taxEnabled: cfg.taxEnabled,
      taxRate: cfg.taxRate,
    };
  },

  generateCombinations<T>(items: T[], k: number): T[][] {
    if (k <= 0 || k > items.length) return [];
    const result: T[][] = [];
    const current: T[] = [];
    function backtrack(start: number) {
      if (current.length === k) {
        result.push([...current]);
        return;
      }
      for (let i = start; i < items.length; i++) {
        current.push(items[i]);
        backtrack(i + 1);
        current.pop();
      }
    }
    backtrack(0);
    return result;
  },
};

export const CashoutHelper = {
  quoteForBet(bet: BetRow, liveMatchesById: Map<string, MatchRow>): CashoutQuote {
    if (bet.status !== 'pending') {
      return {
        eligible: false,
        reason: 'Tiketi imeshakamilika',
        amount: 0,
        wonLegs: 0,
        pendingLegs: 0,
        lostLegs: 0,
        cashoutPct: 0,
      };
    }
    if (bet.freeBetAmount > 0) {
      return {
        eligible: false,
        reason: 'Cash Out haipatikani kwa Free Bet',
        amount: 0,
        wonLegs: 0,
        pendingLegs: 0,
        lostLegs: 0,
        cashoutPct: 0,
      };
    }
    const lost = bet.legs.filter((l) => l.result === 'lost').length;
    if (lost > 0) {
      return {
        eligible: false,
        reason: 'Mechi moja imeshapoteza',
        amount: 0,
        wonLegs: 0,
        pendingLegs: 0,
        lostLegs: lost,
        cashoutPct: 0,
      };
    }

    const wonLegs = bet.legs.filter((l) => l.result === 'won').length;
    const pendingLegs = bet.legs.filter((l) => l.result === 'pending').length;

    let liveMomentum = 1.0;
    for (const leg of bet.legs) {
      if (leg.result === 'pending') {
        const match = liveMatchesById.get(leg.matchId);
        if (match && match.status === 'live') {
          const homeAhead = match.homeScore > match.awayScore;
          const awayAhead = match.awayScore > match.homeScore;
          const lbl = leg.selectionLabel.trim().toLowerCase();
          if (lbl === '1' && homeAhead) liveMomentum *= 1.18;
          else if (lbl === '2' && awayAhead) liveMomentum *= 1.18;
          else if (lbl === 'x' && match.homeScore === match.awayScore) liveMomentum *= 1.14;
          else if ((lbl === '1' && awayAhead) || (lbl === '2' && homeAhead)) liveMomentum *= 0.72;
          else liveMomentum *= 0.96;
        }
      }
    }

    const progressRatio = bet.legs.length === 0 ? 0 : wonLegs / bet.legs.length;
    const baseFactor = (0.76 + progressRatio * 0.18) * Math.min(Math.max(liveMomentum, 0.55), 1.3);
    const wonOdds = bet.legs
      .filter((l) => l.result === 'won')
      .reduce((acc, l) => acc * l.price, 1.0);
    const fairEarned = bet.stake * wonOdds * 0.92;
    const riskAdjusted = bet.finalPayout * baseFactor * (wonLegs > 0 ? 0.52 + progressRatio * 0.42 : 0.25);

    let quote = Math.max(bet.stake * 0.65, Math.max(fairEarned * 0.85, riskAdjusted));
    quote = Math.min(quote, bet.finalPayout * 0.93);
    const rounded = Math.round(quote * 100) / 100;
    const pct = bet.finalPayout > 0 ? Math.min(99, Math.max(1, Math.round((rounded / bet.finalPayout) * 100))) : 0;

    return {
      eligible: rounded >= 50.0,
      reason: '',
      amount: rounded,
      wonLegs,
      pendingLegs,
      lostLegs: 0,
      cashoutPct: pct,
    };
  },
};

export interface OddSlot {
  header: string;
  odd: Odd | null;
}

export interface MarketRow {
  marketName: string;
  headers: string[];
  slots: OddSlot[];
}

export const MarketViewHelper = {
  matchesCode(marketCode: string, wantCode: string): boolean {
    const code = marketCode.trim().toUpperCase();
    const want = wantCode.trim().toUpperCase();
    if (want === 'ALL') return true;
    if (want === '1X2') return code === '1X2' || code === 'ML';
    if (want.startsWith('O/U') || want === 'TOTAL') {
      return code === want || code.startsWith('O/U') || code === 'TOTAL';
    }
    return code === want;
  },

  pickFeaturedRow(match: MatchRow, preferredMarket = 'all'): MarketRow {
    const want = (preferredMarket || 'all').trim().toUpperCase();
    const preferred =
      want !== 'ALL'
        ? match.markets.find((mk) => mk.code.trim().toUpperCase() === want) ??
          match.markets.find((mk) => this.matchesCode(mk.code, want))
        : undefined;

    const m =
      preferred ??
      match.markets.find((mk) => mk.code === '1X2') ??
      match.markets.find((mk) => mk.code === 'ML') ??
      match.markets[0];
    if (!m) return { marketName: '1X2', headers: ['1', 'X', '2'], slots: [] };

    if (m.code === '1X2') {
      const headers = ['1', 'X', '2'];
      return {
        marketName: m.name,
        headers,
        slots: headers.map((h) => ({ header: h, odd: m.odds.find((o) => o.label === h) ?? null })),
      };
    }

    if (m.code === 'DC') {
      const headers = ['1X', '12', 'X2'];
      return {
        marketName: m.name,
        headers,
        slots: headers.map((h) => ({ header: h, odd: m.odds.find((o) => o.label === h) ?? null })),
      };
    }

    const top = m.odds.slice(0, 3);
    return {
      marketName: m.name,
      headers: top.map((o) => o.label),
      slots: top.map((o) => ({ header: o.label, odd: o })),
    };
  },

  totalOddsCount(match: MatchRow): number {
    return match.markets.reduce((sum, mk) => sum + mk.odds.length, 0);
  },
};

export interface QuickMatchSummary {
  featuredCount: number;
  upcomingCount: number;
  upcoming6hCount: number;
  liveCount: number;
}

export const MatchFilterHelper = {
  normalizeStatus(status?: string | null): string {
    return (status || '').trim().toLowerCase();
  },

  isLive(m: MatchRow): boolean {
    const s = this.normalizeStatus(m.status);
    return s === 'live' || s === 'in_play';
  },

  isUpcoming(m: MatchRow): boolean {
    const s = this.normalizeStatus(m.status);
    return s === 'scheduled' || s === 'upcoming';
  },

  bySport(matches: MatchRow[], sportSlug: string): MatchRow[] {
    if (!sportSlug || sportSlug === 'all') return matches;
    const want = sportSlug.trim().toLowerCase();
    return matches.filter((m) => {
      const s = m.league.sport.slug.trim().toLowerCase();
      if (want === 'efootball') return s === 'efootball' || s === 'esoccer';
      return s === want;
    });
  },

  withMarketAndOdds(matches: MatchRow[], marketFilter: string, maxOdds: number | null): MatchRow[] {
    return matches.filter((m) => {
      if (marketFilter !== 'all') {
        if (!m.markets.some((mk) => MarketViewHelper.matchesCode(mk.code, marketFilter))) return false;
      }
      if (maxOdds != null) {
        const scopedMarkets =
          marketFilter !== 'all'
            ? m.markets.filter((mk) => MarketViewHelper.matchesCode(mk.code, marketFilter))
            : m.markets;
        const prices = scopedMarkets.flatMap((mk) => mk.odds).map((o) => o.price);
        if (!prices.some((p) => p <= maxOdds)) return false;
      }
      return true;
    });
  },

  withinHours(matches: MatchRow[], hours: number, nowMs = Date.now()): MatchRow[] {
    const cutoff = nowMs + hours * 3_600_000;
    return matches.filter((m) => {
      const t = TimeFormatter.parseIsoMs(m.kickoff);
      if (t == null) return false;
      return t >= nowMs - 1_800_000 && t <= cutoff;
    });
  },

  upcomingWindow(matches: MatchRow[], windowKey: string, nowMs = Date.now()): MatchRow[] {
    if (windowKey === 'all') return matches;
    const eatFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Dar_es_Salaam',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const todayStr = eatFmt.format(new Date(nowMs));
    const tomorrowStr = eatFmt.format(new Date(nowMs + 86_400_000));

    return matches.filter((m) => {
      const ms = TimeFormatter.parseIsoMs(m.kickoff);
      if (ms == null) return false;
      if (windowKey === '6h') return ms >= nowMs - 1_800_000 && ms <= nowMs + 6 * 3_600_000;
      const dateStr = eatFmt.format(new Date(ms));
      if (windowKey === 'today') return dateStr === todayStr;
      if (windowKey === 'tomorrow') return dateStr === tomorrowStr;
      if (windowKey === 'weekend') {
        const wd = new Intl.DateTimeFormat('en-US', {
          timeZone: 'Africa/Dar_es_Salaam',
          weekday: 'short',
        }).format(new Date(ms));
        return wd === 'Fri' || wd === 'Sat' || wd === 'Sun';
      }
      return true;
    });
  },

  search(matches: MatchRow[], query: string): MatchRow[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return matches.filter(
      (m) =>
        m.home.name.toLowerCase().includes(q) ||
        m.away.name.toLowerCase().includes(q) ||
        m.league.name.toLowerCase().includes(q) ||
        (m.league.country || '').toLowerCase().includes(q)
    );
  },

  sortByKickoff(matches: MatchRow[]): MatchRow[] {
    return [...matches].sort(
      (a, b) => (TimeFormatter.parseIsoMs(a.kickoff) ?? Number.MAX_SAFE_INTEGER) - (TimeFormatter.parseIsoMs(b.kickoff) ?? Number.MAX_SAFE_INTEGER)
    );
  },

  leaguePriority(league: League): number {
    const n = league.name.toLowerCase();
    const id = league.id.toLowerCase();
    const country = (league.country || '').toLowerCase();
    if (n.includes('nbc premier') || id.includes('tz-nbc')) return 1;
    if (n === 'premier league' || id.includes('eng.1') || id.includes('eng-epl') || (n.includes('premier league') && country.includes('england'))) return 2;
    if (n.includes('champions league') || id.includes('uefa.champions') || id.includes('ucl')) return 3;
    if (n.includes('europa league') || n.includes('conference league')) return 4;
    if (n.includes('laliga') || n.includes('la liga') || id.includes('esp.1') || id.includes('esp-liga')) return 5;
    if (n === 'serie a' || id.includes('ita.1') || id.includes('ita-seriea')) return 6;
    if (n.includes('bundesliga') || id.includes('ger.1')) return 7;
    if (n.includes('ligue 1') || id.includes('fra.1')) return 8;
    if (n.includes('caf') || country.includes('tanzania') || country.includes('uganda')) return 9;
    if (n === 'nba' || id.includes('nba')) return 10;
    if (n === 'mls' || id.includes('usa.1')) return 11;
    if (league.sport.slug === 'basketball') return 12;
    if (league.sport.slug === 'tennis') return 13;
    if (league.sport.slug === 'cricket') return 14;
    if (league.sport.slug === 'hockey') return 15;
    if (league.sport.slug === 'efootball') return 16;
    return 50;
  },

  groupAndSortByLeague(matches: MatchRow[]): Array<{ league: League; matches: MatchRow[]; liveCount: number }> {
    const map = new Map<string, { league: League; matches: MatchRow[]; liveCount: number }>();
    for (const m of matches) {
      const isLiveMatch = this.isLive(m);
      const existing = map.get(m.league.id);
      if (existing) {
        existing.matches.push(m);
        if (isLiveMatch) existing.liveCount += 1;
      } else {
        map.set(m.league.id, {
          league: m.league,
          matches: [m],
          liveCount: isLiveMatch ? 1 : 0,
        });
      }
    }

    const groups = Array.from(map.values());
    for (const g of groups) {
      g.matches.sort((a, b) => {
        const al = this.isLive(a) ? 0 : 1;
        const bl = this.isLive(b) ? 0 : 1;
        if (al !== bl) return al - bl;
        if (al === 0) {
          return (b.liveMinute ?? 0) - (a.liveMinute ?? 0);
        }
        return (
          (TimeFormatter.parseIsoMs(a.kickoff) ?? Number.MAX_SAFE_INTEGER) -
          (TimeFormatter.parseIsoMs(b.kickoff) ?? Number.MAX_SAFE_INTEGER)
        );
      });
    }

    groups.sort((a, b) => {
      const pa = this.leaguePriority(a.league);
      const pb = this.leaguePriority(b.league);
      if (pa !== pb) return pa - pb;
      if (a.liveCount !== b.liveCount) return b.liveCount - a.liveCount;
      return a.league.name.localeCompare(b.league.name);
    });

    return groups;
  },

  summary(matches: MatchRow[], nowMs = Date.now()): QuickMatchSummary {
    const upcoming = matches.filter((m) => this.isUpcoming(m));
    const live = matches.filter((m) => this.isLive(m));
    const upcoming6h = this.withinHours(upcoming, 6, nowMs);
    const featured = upcoming.length + live.length;
    return {
      featuredCount: featured,
      upcomingCount: upcoming.length,
      upcoming6hCount: upcoming6h.length,
      liveCount: live.length,
    };
  },
};

const TZ = 'Africa/Dar_es_Salaam';

export const TimeFormatter = {
  parseIsoMs(iso?: string | null): number | null {
    if (!iso) return null;
    const ms = Date.parse(iso);
    return Number.isNaN(ms) ? null : ms;
  },

  kickoffDateAndTime(iso?: string | null): { date: string; time: string } {
    const ms = this.parseIsoMs(iso);
    if (ms == null) return { date: '', time: '' };
    const d = new Date(ms);
    const date = new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ,
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
    }).format(d);
    const time = new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
    return { date, time };
  },

  ticketTime(iso?: string | null): string {
    const ms = this.parseIsoMs(iso);
    if (ms == null) return iso || '';
    const d = new Date(ms);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${get('day')} ${get('month')} ${get('year')} · ${get('hour')}:${get('minute')}`;
  },

  statementDate(iso?: string | null): string {
    const ms = this.parseIsoMs(iso);
    if (ms == null) return iso || '';
    const d = new Date(ms);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ,
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${get('day')} ${get('month')}, ${get('hour')}:${get('minute')}`;
  },
};

export const MoneyFormatter = {
  tsh(amount: number): string {
    const n = Number.isFinite(amount) ? amount : 0;
    return n.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  },

  money(amount: number, currency = 'TZS'): string {
    return `${currency} ${this.tsh(amount)}`;
  },

  intComma(n: number): string {
    return Math.round(n).toLocaleString('en-US');
  },

  signedAmount(amount: number): string {
    return `${amount >= 0 ? '+' : '-'}${this.tsh(Math.abs(amount))}`;
  },
};

export const AviatorLogic = {
  multiplierAt(elapsedMs: number): number {
    if (elapsedMs <= 0) return 1.0;
    const sec = elapsedMs / 1000.0;
    const raw = Math.exp(0.085 * sec);
    return Math.round(Math.max(1.0, raw) * 100) / 100;
  },

  validStake(stake: number, min: number, max: number, balance: number): boolean {
    return Number.isFinite(stake) && stake >= min && stake <= max && stake <= balance;
  },

  fairHash(roundId: string, crashPoint: number): string {
    const seed = `${roundId}:${crashPoint.toFixed(2)}:winpari-fair-v1`;
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < seed.length; i++) {
      const ch = seed.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    const hex = (v: number) => (v >>> 0).toString(16).padStart(8, '0');
    return `${hex(h1)}${hex(h2)}`.slice(0, 16);
  },
};

export const StatementHelper = {
  typeLabel(type: string, lang: Lang): string {
    const sw = lang === Lang.SW;
    switch (type) {
      case 'deposit':
        return sw ? 'Kuweka' : 'Deposit';
      case 'withdrawal':
        return sw ? 'Kutoa' : 'Withdraw';
      case 'bet_stake':
        return sw ? 'Dau' : 'Bet stake';
      case 'bet_win':
        return sw ? 'Ushindi' : 'Bet win';
      case 'cashout':
        return 'Cash Out';
      case 'aviator_stake':
        return 'Aviator dau';
      case 'aviator_win':
        return 'Aviator ushindi';
      case 'casino_stake':
        return 'Kasino dau';
      case 'casino_win':
        return 'Kasino ushindi';
      case 'bonus_credit':
        return 'Bonus';
      default:
        return type;
    }
  },

  toCsv(rows: Array<{ id: string; type: string; amount: number; balanceBefore: number; balanceAfter: number; reference: string | null; description: string | null; createdAt: string }>): string {
    const escape = (raw?: string | null) => {
      if (!raw) return '""';
      const cleaned = raw.trimStart();
      const guarded = ['=', '+', '-', '@', '\t', '\r'].includes(cleaned.charAt(0)) ? `'${raw}` : raw;
      return `"${guarded.replace(/"/g, '""')}"`;
    };
    const header = 'ID,Type,Amount,Balance Before,Balance After,Reference,Description,Created At';
    const body = rows.map((r) =>
      [
        escape(r.id),
        escape(r.type),
        r.amount.toFixed(2),
        r.balanceBefore.toFixed(2),
        r.balanceAfter.toFixed(2),
        escape(r.reference),
        escape(r.description),
        escape(r.createdAt),
      ].join(',')
    );
    return [header, ...body].join('\n');
  },
};

export const StringsDict = {
  t(lang: Lang, key: string): string {
    const sw = lang === Lang.SW;
    switch (key) {
      case 'sports': return sw ? 'Michezo' : 'Sports';
      case 'live': return 'Live';
      case 'aviator': return 'Aviator';
      case 'casino': return sw ? 'Kasino' : 'Casino';
      case 'virtuals': return sw ? 'Michezo pepe' : 'Virtuals';
      case 'promotions': return sw ? 'Ofa' : 'Offers';
      case 'upcoming': return sw ? 'Zijazo' : 'Upcoming';
      case 'help': return sw ? 'Msaada' : 'Help';
      case 'joinNow': return 'JOIN NOW';
      case 'login': return 'LOGIN';
      case 'betslip': return sw ? 'Mkeka' : 'Betslip';
      case 'placeBet': return sw ? 'WEKA DAU' : 'PLACE BET';
      case 'myBets': return sw ? 'Bets Zangu' : 'My Bets';
      case 'wallet': return sw ? 'Pochi' : 'Wallet';
      case 'account': return sw ? 'Akaunti' : 'Account';
      case 'deposit': return sw ? 'Weka Pesa' : 'Deposit';
      case 'withdraw': return sw ? 'Toa Pesa' : 'Withdraw';
      case 'search': return sw ? 'Tafuta' : 'Search';
      case 'menu': return 'Menu';
      case 'home': return 'Home';
      case 'games': return sw ? 'Michezo' : 'Games';
      case 'me': return sw ? 'Mimi' : 'Me';
      case 'jackpot': return 'Jackpot';
      default: return key;
    }
  },
};

export const OddsFormatter = {
  format(decimalPrice: number, fmt: 'decimal' | 'fractional' | 'american' = 'decimal'): string {
    const p = Number.isFinite(decimalPrice) && decimalPrice > 1 ? decimalPrice : 1.01;
    if (fmt === 'decimal') return p.toFixed(2);
    if (fmt === 'american') {
      if (p >= 2.0) return `+${Math.round((p - 1) * 100)}`;
      return `-${Math.round(100 / Math.max(0.01, p - 1))}`;
    }
    // Fractional approximation (nearest /10 or /20 simplified)
    const num = Math.round((p - 1) * 20);
    const den = 20;
    const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
    const g = gcd(num, den) || 1;
    return `${Math.max(1, Math.round(num / g))}/${Math.max(1, Math.round(den / g))}`;
  },
};

export const Cut1Helper = {
  /** Cut-1 Multi-Bet Insurance (#29): 5+ legs with min odds >= 1.25 refunds 100% stake as Free Bet if exactly 1 leg loses */
  isTicketEligible(selections: Selection[]): boolean {
    if (selections.length < 5) return false;
    const uniqueMatches = new Set(selections.map((s) => s.matchId)).size;
    if (uniqueMatches < 5) return false;
    return selections.filter((s) => s.price >= 1.25).length >= 5;
  },

  shouldTriggerRefund(legs: Array<{ result: string; price: number }>, minLegs = 5): boolean {
    if (legs.length < minLegs) return false;
    const lost = legs.filter((l) => l.result === 'lost');
    const wonOrVoid = legs.filter((l) => l.result === 'won' || l.result === 'void');
    return lost.length === 1 && wonOrVoid.length === legs.length - 1;
  },
};

export const TwoUpHelper = {
  /** 2-Up Early Payout (#2): Pre-match 1X2 home ('1') or away ('2') wins early if team leads by 2+ goals */
  isEligibleLeg(marketName: string, selectionLabel: string): boolean {
    const m = marketName.trim().toUpperCase();
    const l = selectionLabel.trim();
    return (m === '1X2' || m === 'FULLTIME RESULT') && (l === '1' || l === '2');
  },

  triggersEarlyPayout(
    marketName: string,
    selectionLabel: string,
    homeScore: number,
    awayScore: number
  ): boolean {
    if (!this.isEligibleLeg(marketName, selectionLabel)) return false;
    const l = selectionLabel.trim();
    if (l === '1' && homeScore - awayScore >= 2) return true;
    if (l === '2' && awayScore - homeScore >= 2) return true;
    return false;
  },
};

export const CurrencyConverter = {
  // Approximate fixed East Africa sportsbook FX ratio for quick currency display switcher
  TZS_TO_UGX: 1.42,
  convertFromTzs(amountTzs: number, targetCurrency: string): number {
    return targetCurrency.toUpperCase() === 'UGX'
      ? Math.round(amountTzs * this.TZS_TO_UGX)
      : Math.round(amountTzs);
  },
};

export const VipTierHelper = {
  computeFromTurnover(turnoverTzs: number): {
    tier: 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond';
    points: number;
    nextTierPoints: number;
    cashbackPct: number;
    instantWithdrawLimitTzs: number;
  } {
    const points = Math.floor(Math.max(0, turnoverTzs) / 1000);
    if (points >= 2500) {
      return { tier: 'Diamond', points, nextTierPoints: 2500, cashbackPct: 12, instantWithdrawLimitTzs: 1_000_000 };
    }
    if (points >= 1000) {
      return { tier: 'Platinum', points, nextTierPoints: 2500, cashbackPct: 10, instantWithdrawLimitTzs: 500_000 };
    }
    if (points >= 350) {
      return { tier: 'Gold', points, nextTierPoints: 1000, cashbackPct: 8, instantWithdrawLimitTzs: 250_000 };
    }
    if (points >= 100) {
      return { tier: 'Silver', points, nextTierPoints: 350, cashbackPct: 6, instantWithdrawLimitTzs: 100_000 };
    }
    return { tier: 'Bronze', points, nextTierPoints: 100, cashbackPct: 5, instantWithdrawLimitTzs: 50_000 };
  },
};

