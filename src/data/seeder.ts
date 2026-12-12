import {
  type BonusCampaign,
  type CasinoGame,
  type CountryLimits,
  type League,
  type Market,
  type MatchEvent,
  type MatchRow,
  type MatchStats,
  type Promotion,
  type SiteSettings,
} from '../domain/types';

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteName: 'WinPari',
  tagline: 'Tanzania #1 Sportsbook & Aviator',
  taglineEn: 'Tanzania #1 Sportsbook & Aviator',
  announcement: 'KARIBU BONUS 100% hadi TZS 200,000 + Free Bet TZS 1,000 kwa usajili mpya!',
  announcementEn: '100% WELCOME BONUS up to TZS 200,000 + TZS 1,000 Free Bet on signup!',
  stripText: 'Malipo papo hapo: M-Pesa · Mixx by Yas · Airtel Money · HaloPesa | Kodi 10% pekee kwenye faida',
  stripTextEn: 'Instant payouts: M-Pesa · Mixx by Yas · Airtel Money · HaloPesa | 10% tax on winnings only',
  supportPhone: '0708989251',
  supportEmail: 'Bongowintz@gmail.com',
  footerTitle: 'WinPari Tanzania',
  footerMessageSw: 'Jukwaa lako la kuaminika la kubashiri michezo, Aviator, Kasino na Michezo Pepe kwa TZS.',
  footerMessageEn: 'Your trusted East African sportsbook for Football, Aviator, Casino & Virtuals in TZS.',
  footerBackSw: 'Rudi juu',
  footerBackEn: 'Back to top',
  heroSlideUrls: [
    '/assets/img_hero_stadium.jpg',
    '/assets/img_aviator_cover.jpg',
    '/assets/img_casino_wheel.jpg',
  ],
};

export const DEFAULT_COUNTRY_LIMITS: Record<string, CountryLimits> = {
  TZ: {
    minBet: 100,
    maxBet: 5_000_000,
    minDeposit: 500,
    maxDeposit: 10_000_000,
    minWithdrawal: 1_000,
    maxWithdrawal: 10_000_000,
  },
  UG: {
    minBet: 500,
    maxBet: 10_000_000,
    minDeposit: 2_000,
    maxDeposit: 20_000_000,
    minWithdrawal: 5_000,
    maxWithdrawal: 20_000_000,
  },
};

export const SEEDED_LEAGUES: League[] = [
  { id: 'lg-tz-nbc', name: 'NBC Premier League', country: 'Tanzania', sport: { slug: 'football', name: 'Football' } },
  { id: 'lg-eng-epl', name: 'Premier League', country: 'England', sport: { slug: 'football', name: 'Football' } },
  { id: 'lg-esp-liga', name: 'LaLiga EA Sports', country: 'Spain', sport: { slug: 'football', name: 'Football' } },
  { id: 'lg-ita-seriea', name: 'Serie A', country: 'Italy', sport: { slug: 'football', name: 'Football' } },
  { id: 'lg-uefa-ucl', name: 'UEFA Champions League', country: 'Europe', sport: { slug: 'football', name: 'Football' } },
  { id: 'lg-usa-nba', name: 'NBA', country: 'USA', sport: { slug: 'basketball', name: 'Basketball' } },
  { id: 'lg-efootball', name: 'GT Sports League (8 mins)', country: 'International', sport: { slug: 'efootball', name: 'eFootball' } },
  { id: 'lg-atp', name: 'ATP Tour', country: 'International', sport: { slug: 'tennis', name: 'Tennis' } },
];

export const SEEDED_CASINO_GAMES: CasinoGame[] = [
  {
    id: 'cg-aviator',
    name: 'Aviator',
    provider: 'Spribe',
    category: 'crash',
    imageUrl: '/assets/img_casino_aviator.jpg',
    description: 'Paa angani na toa pesa kabla ndege haijaruka!',
    active: true,
  },
  {
    id: 'cg-jetx',
    name: 'JetX',
    provider: 'SmartSoft',
    category: 'crash',
    imageUrl: '/assets/img_casino_jetx.jpg',
    description: 'Roketi ya kasi kubwa na ushindi wa papo hapo.',
    active: true,
  },
  {
    id: 'cg-fruits',
    name: 'Fruit Party 777',
    provider: 'Pragmatic',
    category: 'slots',
    imageUrl: '/assets/img_casino_fruits.jpg',
    description: 'Zungusha matunda ya bahati ushinde hadi mara 500x.',
    active: true,
  },
  {
    id: 'cg-golden7',
    name: 'Golden 7s',
    provider: 'Amatic',
    category: 'slots',
    imageUrl: '/assets/img_casino_golden7.jpg',
    description: 'Sloti ya dhahabu yenye jackpot ya kila saa.',
    active: true,
  },
  {
    id: 'cg-lion',
    name: 'Serengeti Gold',
    provider: 'WinPari Originals',
    category: 'slots',
    imageUrl: '/assets/img_casino_lion.jpg',
    description: 'Sloti maalum ya Tanzania yenye Simba na dhahabu.',
    active: true,
  },
  {
    id: 'cg-roulette',
    name: 'Speed Roulette',
    provider: 'Evolution',
    category: 'table',
    imageUrl: '/assets/img_casino_roulette.jpg',
    description: 'Meza ya haraka ya Roulette moja kwa moja.',
    active: true,
  },
  {
    id: 'cg-blackjack',
    name: 'Blackjack Classic',
    provider: 'Evolution',
    category: 'table',
    imageUrl: '/assets/img_casino_blackjack.jpg',
    description: 'Fikia 21 umshinde muuzaji papo hapo.',
    active: true,
  },
  {
    id: 'cg-wheel',
    name: 'Mega Wheel TZ',
    provider: 'Pragmatic Live',
    category: 'live',
    imageUrl: '/assets/img_casino_wheel.jpg',
    description: 'Gurudumu la bahati lenye vizidisho hadi 40x.',
    active: true,
  },
];

export const SEEDED_PROMOTIONS: Promotion[] = [
  {
    id: 'promo-welcome',
    title: 'Bonasi ya Karibu 100% hadi TZS 200,000',
    subtitle: 'Weka amana ya kwanza kuanzia TZS 1,000 upate mara mbili papo hapo + Free Bet ya TZS 1,000!',
    tag: 'KARIBU',
    ctaText: 'Dai Bonasi Sasa',
    ctaLink: 'wallet?tab=deposit',
    imageUrl: '/assets/img_hero_stadium.jpg',
  },
  {
    id: 'promo-multibet',
    title: 'Win Bonus hadi 100% kwenye Multibet',
    subtitle: 'Weka mechi 3+ zenye odds kuanzia 1.30 upate nyongeza ya ushindi hadi 100%!',
    tag: 'ACCUMULATOR',
    ctaText: 'Tengeneza Mkeka',
    ctaLink: 'home',
    imageUrl: '/assets/img_casino_wheel.jpg',
  },
  {
    id: 'promo-aviator',
    title: 'Mashindano ya Aviator Rain · Kila Ijumaa',
    subtitle: 'Shindania zawadi za bure kila unaporuka juu zaidi kwenye Aviator!',
    tag: 'AVIATOR',
    ctaText: 'Cheza Aviator',
    ctaLink: 'aviator',
    imageUrl: '/assets/img_aviator_cover.jpg',
  },
];

export const SEEDED_BONUS_CAMPAIGNS: BonusCampaign[] = [
  {
    id: 'bc-karibu',
    code: 'KARIBU',
    title: 'Karibu Welcome Bonus 100%',
    description: '100% match bonus on first deposit up to TZS 200,000.',
    type: 'deposit_match',
    matchPct: 100,
    maxBonus: 200_000,
    minDeposit: 1_000,
    rolloverMultiple: 5,
    minLegs: 3,
    minOdds: 1.4,
    validDays: 14,
  },
  {
    id: 'bc-win100',
    code: 'WIN100',
    title: 'Weekend Reload 50%',
    description: '50% reload bonus up to TZS 100,000.',
    type: 'deposit_match',
    matchPct: 50,
    maxBonus: 100_000,
    minDeposit: 2_000,
    rolloverMultiple: 4,
    minLegs: 2,
    minOdds: 1.35,
    validDays: 7,
  },
];

function footballMarkets(matchId: string, h: number, d: number, a: number): Market[] {
  const dc1x = Math.round((1 / (1 / h + 1 / d) * 0.94) * 100) / 100;
  const dc12 = Math.round((1 / (1 / h + 1 / a) * 0.94) * 100) / 100;
  const dcx2 = Math.round((1 / (1 / d + 1 / a) * 0.94) * 100) / 100;
  return [
    {
      id: `${matchId}-1x2`,
      code: '1X2',
      name: '1X2',
      odds: [
        { id: `${matchId}-1`, label: '1', price: h, status: 'open' },
        { id: `${matchId}-x`, label: 'X', price: d, status: 'open' },
        { id: `${matchId}-2`, label: '2', price: a, status: 'open' },
      ],
    },
    {
      id: `${matchId}-ou25`,
      code: 'O/U 2.5',
      name: 'Total Goals O/U 2.5',
      odds: [
        { id: `${matchId}-o25`, label: 'Over 2.5', price: 1.85, status: 'open' },
        { id: `${matchId}-u25`, label: 'Under 2.5', price: 1.92, status: 'open' },
      ],
    },
    {
      id: `${matchId}-ou15`,
      code: 'O/U 1.5',
      name: 'Total Goals O/U 1.5',
      odds: [
        { id: `${matchId}-o15`, label: 'Over 1.5', price: 1.32, status: 'open' },
        { id: `${matchId}-u15`, label: 'Under 1.5', price: 3.15, status: 'open' },
      ],
    },
    {
      id: `${matchId}-btts`,
      code: 'GG/NG',
      name: 'Both Teams to Score (GG/NG)',
      odds: [
        { id: `${matchId}-gg`, label: 'GG (Yes)', price: 1.78, status: 'open' },
        { id: `${matchId}-ng`, label: 'NG (No)', price: 1.96, status: 'open' },
      ],
    },
    {
      id: `${matchId}-dc`,
      code: 'DC',
      name: 'Double Chance',
      odds: [
        { id: `${matchId}-1x`, label: '1X', price: Math.max(1.08, dc1x), status: 'open' },
        { id: `${matchId}-12`, label: '12', price: Math.max(1.12, dc12), status: 'open' },
        { id: `${matchId}-x2`, label: 'X2', price: Math.max(1.14, dcx2), status: 'open' },
      ],
    },
    {
      id: `${matchId}-htft`,
      code: 'HT/FT',
      name: 'Half Time / Full Time',
      odds: [
        { id: `${matchId}-11`, label: '1/1', price: Math.round(h * 1.45 * 100) / 100, status: 'open' },
        { id: `${matchId}-x1`, label: 'X/1', price: Math.round(h * 2.3 * 100) / 100, status: 'open' },
        { id: `${matchId}-xx`, label: 'X/X', price: 4.8, status: 'open' },
        { id: `${matchId}-22`, label: '2/2', price: Math.round(a * 1.45 * 100) / 100, status: 'open' },
      ],
    },
  ];
}

function twoWayMarkets(matchId: string, h: number, a: number, lineLabel: string): Market[] {
  return [
    {
      id: `${matchId}-ml`,
      code: 'ML',
      name: 'Winner',
      odds: [
        { id: `${matchId}-1`, label: '1', price: h, status: 'open' },
        { id: `${matchId}-2`, label: '2', price: a, status: 'open' },
      ],
    },
    {
      id: `${matchId}-tot`,
      code: 'TOTAL',
      name: lineLabel,
      odds: [
        { id: `${matchId}-over`, label: 'Over', price: 1.88, status: 'open' },
        { id: `${matchId}-under`, label: 'Under', price: 1.88, status: 'open' },
      ],
    },
  ];
}

function buildSeedStats(matchId: string, homeScore: number, awayScore: number, minute: number): MatchStats {
  const events: MatchEvent[] = [];
  if (homeScore > 0) {
    events.push({
      id: `${matchId}-ev-1`,
      minute: Math.max(4, Math.min(minute, 18)),
      type: 'goal',
      team: 'home',
      playerName: 'Striker #9',
      detail: 'Open play',
    });
  }
  if (awayScore > 0) {
    events.push({
      id: `${matchId}-ev-2`,
      minute: Math.max(12, Math.min(minute, 37)),
      type: 'goal',
      team: 'away',
      playerName: 'Forward #11',
      detail: 'Counter attack',
    });
  }
  if (minute >= 25) {
    events.push({
      id: `${matchId}-ev-yc`,
      minute: 24,
      type: 'yellow_card',
      team: 'away',
      playerName: 'Midfielder #6',
      detail: 'Tactical foul',
    });
  }
  return {
    possessionHome: 54,
    possessionAway: 46,
    shotsHome: 6 + homeScore * 2,
    shotsAway: 5 + awayScore * 2,
    shotsOnTargetHome: 2 + homeScore,
    shotsOnTargetAway: 2 + awayScore,
    cornersHome: 4,
    cornersAway: 3,
    foulsHome: 7,
    foulsAway: 9,
    yellowCardsHome: 1,
    yellowCardsAway: 2,
    redCardsHome: 0,
    redCardsAway: 0,
    xgHome: Math.round((0.85 + homeScore * 0.45) * 100) / 100,
    xgAway: Math.round((0.68 + awayScore * 0.4) * 100) / 100,
    events,
  };
}

export function buildSeededMatches(nowMs = Date.now()): MatchRow[] {
  const byId = new Map(SEEDED_LEAGUES.map((l) => [l.id, l]));
  const tz = byId.get('lg-tz-nbc')!;
  const epl = byId.get('lg-eng-epl')!;
  const liga = byId.get('lg-esp-liga')!;
  const seriea = byId.get('lg-ita-seriea')!;
  const ucl = byId.get('lg-uefa-ucl')!;
  const nba = byId.get('lg-usa-nba')!;
  const efoot = byId.get('lg-efootball')!;
  const atp = byId.get('lg-atp')!;

  const isoPlusMin = (min: number) => new Date(nowMs + min * 60_000).toISOString();
  const isoPlusHrs = (hrs: number) => new Date(nowMs + hrs * 3_600_000).toISOString();

  return [
    {
      id: 'm-live-simba-yanga',
      kickoff: isoPlusMin(-42),
      status: 'live',
      homeScore: 1,
      awayScore: 1,
      liveMinute: 42,
      livePeriod: '1H',
      league: tz,
      home: { name: 'Simba SC', shortName: 'SIM' },
      away: { name: 'Young Africans', shortName: 'YAN' },
      markets: footballMarkets('m-live-simba-yanga', 2.45, 2.95, 2.75),
      stats: buildSeedStats('m-live-simba-yanga', 1, 1, 42),
    },
    {
      id: 'm-live-arsenal-city',
      kickoff: isoPlusMin(-67),
      status: 'live',
      homeScore: 2,
      awayScore: 1,
      liveMinute: 67,
      livePeriod: '2H',
      league: epl,
      home: { name: 'Arsenal', shortName: 'ARS' },
      away: { name: 'Manchester City', shortName: 'MCI' },
      markets: footballMarkets('m-live-arsenal-city', 1.68, 3.6, 4.7),
      stats: buildSeedStats('m-live-arsenal-city', 2, 1, 67),
    },
    {
      id: 'm-live-efoot-1',
      kickoff: isoPlusMin(-5),
      status: 'live',
      homeScore: 2,
      awayScore: 2,
      liveMinute: 6,
      livePeriod: '2H',
      league: efoot,
      home: { name: 'Real Madrid (Vortex)', shortName: 'RMA' },
      away: { name: 'PSG (Nova)', shortName: 'PSG' },
      markets: footballMarkets('m-live-efoot-1', 2.35, 3.1, 2.65),
      stats: buildSeedStats('m-live-efoot-1', 2, 2, 55),
    },
    {
      id: 'm-up-azam-coastal',
      kickoff: isoPlusHrs(1),
      status: 'scheduled',
      homeScore: 0,
      awayScore: 0,
      liveMinute: null,
      livePeriod: null,
      league: tz,
      home: { name: 'Azam FC', shortName: 'AZA' },
      away: { name: 'Coastal Union', shortName: 'CST' },
      markets: footballMarkets('m-up-azam-coastal', 1.52, 3.75, 5.8),
      stats: null,
    },
    {
      id: 'm-up-liverpool-chelsea',
      kickoff: isoPlusHrs(2),
      status: 'scheduled',
      homeScore: 0,
      awayScore: 0,
      liveMinute: null,
      livePeriod: null,
      league: epl,
      home: { name: 'Liverpool', shortName: 'LIV' },
      away: { name: 'Chelsea', shortName: 'CHE' },
      markets: footballMarkets('m-up-liverpool-chelsea', 1.72, 3.85, 4.3),
      stats: null,
    },
    {
      id: 'm-up-barca-madrid',
      kickoff: isoPlusHrs(4),
      status: 'scheduled',
      homeScore: 0,
      awayScore: 0,
      liveMinute: null,
      livePeriod: null,
      league: liga,
      home: { name: 'FC Barcelona', shortName: 'BAR' },
      away: { name: 'Real Madrid', shortName: 'RMA' },
      markets: footballMarkets('m-up-barca-madrid', 2.35, 3.55, 2.75),
      stats: null,
    },
    {
      id: 'm-up-inter-milan',
      kickoff: isoPlusHrs(5),
      status: 'scheduled',
      homeScore: 0,
      awayScore: 0,
      liveMinute: null,
      livePeriod: null,
      league: seriea,
      home: { name: 'Inter Milan', shortName: 'INT' },
      away: { name: 'AC Milan', shortName: 'MIL' },
      markets: footballMarkets('m-up-inter-milan', 1.9, 3.45, 3.85),
      stats: null,
    },
    {
      id: 'm-up-bayern-psg',
      kickoff: isoPlusHrs(8),
      status: 'scheduled',
      homeScore: 0,
      awayScore: 0,
      liveMinute: null,
      livePeriod: null,
      league: ucl,
      home: { name: 'Bayern Munich', shortName: 'BAY' },
      away: { name: 'Paris Saint-Germain', shortName: 'PSG' },
      markets: footballMarkets('m-up-bayern-psg', 2.05, 3.6, 3.25),
      stats: null,
    },
    {
      id: 'm-up-lakers-celtics',
      kickoff: isoPlusHrs(6),
      status: 'scheduled',
      homeScore: 0,
      awayScore: 0,
      liveMinute: null,
      livePeriod: null,
      league: nba,
      home: { name: 'Los Angeles Lakers', shortName: 'LAL' },
      away: { name: 'Boston Celtics', shortName: 'BOS' },
      markets: twoWayMarkets('m-up-lakers-celtics', 2.22, 1.66, 'Total Points O/U 221.5'),
      stats: null,
    },
    {
      id: 'm-up-nuggets-bucks',
      kickoff: isoPlusHrs(26),
      status: 'scheduled',
      homeScore: 0,
      awayScore: 0,
      liveMinute: null,
      livePeriod: null,
      league: nba,
      home: { name: 'Denver Nuggets', shortName: 'DEN' },
      away: { name: 'Milwaukee Bucks', shortName: 'MIL' },
      markets: twoWayMarkets('m-up-nuggets-bucks', 1.78, 2.04, 'Total Points O/U 228.5'),
      stats: null,
    },
    {
      id: 'm-up-efoot-2',
      kickoff: isoPlusMin(25),
      status: 'scheduled',
      homeScore: 0,
      awayScore: 0,
      liveMinute: null,
      livePeriod: null,
      league: efoot,
      home: { name: 'Arsenal (Apex)', shortName: 'ARS' },
      away: { name: 'Bayern (Pulse)', shortName: 'BAY' },
      markets: footballMarkets('m-up-efoot-2', 2.15, 3.2, 2.95),
      stats: null,
    },
    {
      id: 'm-up-atp-1',
      kickoff: isoPlusHrs(3),
      status: 'scheduled',
      homeScore: 0,
      awayScore: 0,
      liveMinute: null,
      livePeriod: null,
      league: atp,
      home: { name: 'Carlos Alcaraz', shortName: 'ALC' },
      away: { name: 'Jannik Sinner', shortName: 'SIN' },
      markets: twoWayMarkets('m-up-atp-1', 1.88, 1.9, 'Total Games O/U 22.5'),
      stats: null,
    },
  ];
}
