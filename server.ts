import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { CrashRoomServer } from './server/crashRoom';
import {
  computeAdminInsights,
  createOtpForPhone,
  hashPinServer,
  issueSessionToken,
  loadServerState,
  maskIp,
  saveServerState,
  verifyOtpForPhone,
  verifyPinServer,
  verifySessionToken,
} from './server/store';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadEnvWithPlaceholderOverride() {
  try {
    const envPath = path.resolve(__dirname, '.env');
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const k = trimmed.slice(0, eq).trim();
      let v = trimmed.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      const current = process.env[k]?.trim() || '';
      if (!current || current.endsWith('_PLACEHOLDER')) {
        process.env[k] = v;
      }
    }
  } catch {
    // .env optional
  }
}

loadEnvWithPlaceholderOverride();

function cleanEnvKey(name: string): string {
  const val = process.env[name]?.trim() || '';
  return val.endsWith('_PLACEHOLDER') ? '' : val;
}

const PORT = Number(process.env.APP_PORT || 3000);
const HOST = '0.0.0.0';

interface CacheEntry {
  expiresAt: number;
  data: unknown;
}

const cache = new Map<string, CacheEntry>();

function getCached(key: string): unknown | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    cache.delete(key);
    return null;
  }
  return hit.data;
}

function setCached(key: string, data: unknown, ttlMs: number) {
  cache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

async function fetchJsonWithTimeout(
  url: string,
  headers: Record<string, string> = {},
  timeoutMs = 8500
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate, br',
        'User-Agent': 'WinPari/1.0',
        ...headers,
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const MAJOR_LEAGUE_HINTS = [
  'premier league',
  'champions league',
  'europa league',
  'conference league',
  'laliga',
  'la liga',
  'serie a',
  'bundesliga',
  'ligue 1',
  'eredivisie',
  'primeira liga',
  'championship',
  'nbc',
  'tanzania',
  'uganda',
  'kenya',
  'caf',
  'nba',
  'euroleague',
  'mls',
  'brasileirao',
  'saudi',
  'atp',
  'wta',
  'nhl',
];

function scoreMoviMatch(m: Record<string, unknown>): number {
  let score = 0;
  if (m.in_play) score += 1000;
  const lg = String(m.league || '').toLowerCase();
  if (MAJOR_LEAGUE_HINTS.some((h) => lg.includes(h))) score += 500;
  const quotes = Array.isArray(m.quotes) ? m.quotes.length : 0;
  score += Math.min(quotes, 30);
  const ko = Date.parse(String(m.kickoff_utc || ''));
  if (!Number.isNaN(ko)) {
    const diffHours = (ko - Date.now()) / 3_600_000;
    if (diffHours >= -3 && diffHours <= 24) score += 200;
    else if (diffHours > 24 && diffHours <= 72) score += 80;
  }
  return score;
}

function compactMoviPayload(payload: unknown, maxMatches = 260): unknown {
  if (!payload || typeof payload !== 'object') return payload;
  const obj = payload as Record<string, unknown>;
  const list = obj.matches as Array<Record<string, unknown>> | undefined;
  if (!Array.isArray(list)) return payload;

  const valid = list.filter((m) => Array.isArray(m.quotes) && m.quotes.length > 0);
  valid.sort((a, b) => scoreMoviMatch(b) - scoreMoviMatch(a));

  return {
    generated_at: obj.generated_at,
    match_count: valid.length,
    matches: valid.slice(0, maxMatches),
  };
}

async function fetchMoviOddsPayloads(): Promise<{ payloads: unknown[]; configured: boolean }> {
  const apiKey = cleanEnvKey('MOVIODDS_API_KEY');
  if (!apiKey) return { payloads: [], configured: false };

  const cached = getCached('moviodds_payloads') as { payloads: unknown[]; configured: boolean } | null;
  if (cached) return cached;

  const headers = { 'X-API-Key': apiKey };
  // Extended groups include 1X2 (40/1777), goals (421/981), DC (10115), BTTS (10561), Draw No Bet / Corners / Cards / Half-Time
  const urls = [
    'https://moviodds.com/odds?sport=all&in_play=1',
    'https://moviodds.com/odds?sport=soccer&groups=40,1777,421,981,10115,10561,10114,47,65',
    'https://moviodds.com/odds?sport=basketball',
    'https://moviodds.com/odds?sport=tennis',
  ];

  const settled = await Promise.allSettled(urls.map((u) => fetchJsonWithTimeout(u, headers, 10000)));
  const payloads = settled
    .filter((r): r is PromiseFulfilledResult<unknown> => r.status === 'fulfilled')
    .map((r, idx) => compactMoviPayload(r.value, idx === 0 ? 220 : 220));

  const out = { payloads, configured: true };
  if (payloads.length > 0) {
    setCached('moviodds_payloads', out, 20_000);
  }
  return out;
}

async function fetchFanlinePayloads(): Promise<{ payloads: unknown[]; configured: boolean }> {
  const apiKey = cleanEnvKey('FANLINEWIRE_API_KEY');
  const cached = getCached('fanline_payloads') as { payloads: unknown[]; configured: boolean } | null;
  if (cached) return cached;

  const requests: Array<Promise<unknown>> = [
    fetchJsonWithTimeout('https://fanlinewire.com/odds.json', {}, 8000),
  ];

  if (apiKey) {
    requests.push(
      fetchJsonWithTimeout(
        'https://api.fanlinewire.com/v1/nj/markets?category=moneyline,spread,total&period=game',
        { 'x-api-key': apiKey },
        8500
      ),
      fetchJsonWithTimeout('https://api.fanlinewire.com/v1/board.json', { 'x-api-key': apiKey }, 8500)
    );
  }

  const settled = await Promise.allSettled(requests);
  const payloads = settled
    .filter((r): r is PromiseFulfilledResult<unknown> => r.status === 'fulfilled' && r.value != null)
    .map((r) => r.value);

  const out = { payloads, configured: Boolean(apiKey) };
  if (payloads.length > 0) {
    setCached('fanline_payloads', out, 20_000);
  }
  return out;
}

const API_FOOTBALL_BASE = 'https://v3.football.api-sports.io';
const API_FOOTBALL_TARGET_MARKETS = [
  'match winner',
  'fulltime result',
  'goals over/under',
  'both teams score',
  'double chance',
  'draw no bet',
];

function compactApiFootballFixture(item: Record<string, unknown>) {
  const fixture = (item.fixture as Record<string, unknown>) || {};
  const league = (item.league as Record<string, unknown>) || {};
  const teams = (item.teams as Record<string, unknown>) || {};
  const goals = (item.goals as Record<string, unknown>) || {};
  const home = (teams.home as Record<string, unknown>) || {};
  const away = (teams.away as Record<string, unknown>) || {};
  const status = (fixture.status as Record<string, unknown>) || {};

  return {
    fixture: {
      id: fixture.id,
      date: fixture.date,
      timestamp: fixture.timestamp,
      status: {
        short: status.short,
        long: status.long,
        elapsed: status.elapsed,
      },
    },
    league: {
      id: league.id,
      name: league.name,
      country: league.country,
      logo: league.logo,
      flag: league.flag,
    },
    teams: {
      home: { id: home.id, name: home.name, logo: home.logo },
      away: { id: away.id, name: away.name, logo: away.logo },
    },
    goals: {
      home: goals.home,
      away: goals.away,
    },
  };
}

function scoreApiFootballFixture(item: ReturnType<typeof compactApiFootballFixture>): number {
  let score = 0;
  const st = String(item.fixture.status.short || '').toUpperCase();
  if (['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE'].includes(st)) score += 1000;
  const lg = `${String(item.league.name || '')} ${String(item.league.country || '')}`.toLowerCase();
  if (MAJOR_LEAGUE_HINTS.some((h) => lg.includes(h))) score += 500;
  const ko = Date.parse(String(item.fixture.date || ''));
  if (!Number.isNaN(ko)) {
    const diffHours = (ko - Date.now()) / 3_600_000;
    if (diffHours >= -3 && diffHours <= 12) score += 200;
    else if (diffHours > 12 && diffHours <= 36) score += 80;
  }
  return score;
}

function compactApiFootballLiveOdds(item: Record<string, unknown>) {
  const fixture = (item.fixture as Record<string, unknown>) || {};
  const status = (item.status as Record<string, unknown>) || {};
  const rawOdds = Array.isArray(item.odds) ? (item.odds as Array<Record<string, unknown>>) : [];
  const filteredOdds = rawOdds
    .filter((m) => API_FOOTBALL_TARGET_MARKETS.some((t) => String(m.name || '').toLowerCase().includes(t)))
    .slice(0, 6)
    .map((m) => ({
      id: m.id,
      name: m.name,
      values: Array.isArray(m.values) ? (m.values as Array<Record<string, unknown>>).slice(0, 10) : [],
    }));
  return {
    fixtureId: Number(fixture.id || 0),
    stopped: Boolean(status.stopped),
    blocked: Boolean(status.blocked),
    odds: filteredOdds,
  };
}

function compactApiFootballPrematchOdds(item: Record<string, unknown>) {
  const fixture = (item.fixture as Record<string, unknown>) || {};
  const bookmakers = Array.isArray(item.bookmakers) ? (item.bookmakers as Array<Record<string, unknown>>) : [];
  const preferred =
    bookmakers.find((b) => String(b.name || '').toLowerCase().includes('bet365')) ||
    bookmakers.find((b) => Array.isArray(b.bets) && b.bets.length > 0) ||
    bookmakers[0];
  const rawBets = Array.isArray(preferred?.bets) ? (preferred.bets as Array<Record<string, unknown>>) : [];
  const bets = rawBets
    .filter((m) => API_FOOTBALL_TARGET_MARKETS.some((t) => String(m.name || '').toLowerCase().includes(t)))
    .slice(0, 6)
    .map((m) => ({
      id: m.id,
      name: m.name,
      values: Array.isArray(m.values) ? (m.values as Array<Record<string, unknown>>).slice(0, 10) : [],
    }));
  return {
    fixtureId: Number(fixture.id || 0),
    bookmaker: String(preferred?.name || ''),
    bets,
  };
}

async function fetchApiFootballBundle(): Promise<{
  configured: boolean;
  liveFixtures: unknown[];
  todayFixtures: unknown[];
  liveOdds: unknown[];
  todayOdds: unknown[];
}> {
  const apiKey = cleanEnvKey('API_FOOTBALL_KEY');
  if (!apiKey) {
    return { configured: false, liveFixtures: [], todayFixtures: [], liveOdds: [], todayOdds: [] };
  }

  const headers = { 'x-apisports-key': apiKey };
  const todayIso = new Date().toISOString().slice(0, 10);

  let liveSnap = getCached('apifootball_live') as { liveFixtures: unknown[]; liveOdds: unknown[] } | null;
  if (!liveSnap) {
    const [liveFixRes, liveOddsRes] = await Promise.allSettled([
      fetchJsonWithTimeout(`${API_FOOTBALL_BASE}/fixtures?live=all`, headers, 9000),
      fetchJsonWithTimeout(`${API_FOOTBALL_BASE}/odds/live`, headers, 9000),
    ]);

    const fixRaw =
      liveFixRes.status === 'fulfilled' && liveFixRes.value && typeof liveFixRes.value === 'object'
        ? ((liveFixRes.value as Record<string, unknown>).response as Array<Record<string, unknown>>) || []
        : [];
    const oddsRaw =
      liveOddsRes.status === 'fulfilled' && liveOddsRes.value && typeof liveOddsRes.value === 'object'
        ? ((liveOddsRes.value as Record<string, unknown>).response as Array<Record<string, unknown>>) || []
        : [];

    const compactedLiveFix = fixRaw
      .map(compactApiFootballFixture)
      .sort((a, b) => scoreApiFootballFixture(b) - scoreApiFootballFixture(a))
      .slice(0, 140);
    const compactedLiveOdds = oddsRaw.map(compactApiFootballLiveOdds).filter((x) => x.fixtureId > 0 && x.odds.length > 0);

    liveSnap = { liveFixtures: compactedLiveFix, liveOdds: compactedLiveOdds };
    if (compactedLiveFix.length > 0 || compactedLiveOdds.length > 0) {
      setCached('apifootball_live', liveSnap, 90_000);
    }
  }

  let dailySnap = getCached(`apifootball_daily_${todayIso}`) as {
    todayFixtures: unknown[];
    todayOdds: unknown[];
  } | null;
  if (!dailySnap) {
    const [todayFixRes, todayOddsRes] = await Promise.allSettled([
      fetchJsonWithTimeout(`${API_FOOTBALL_BASE}/fixtures?date=${todayIso}`, headers, 9500),
      fetchJsonWithTimeout(`${API_FOOTBALL_BASE}/odds?date=${todayIso}`, headers, 9500),
    ]);

    const fixRaw =
      todayFixRes.status === 'fulfilled' && todayFixRes.value && typeof todayFixRes.value === 'object'
        ? ((todayFixRes.value as Record<string, unknown>).response as Array<Record<string, unknown>>) || []
        : [];
    const oddsRaw =
      todayOddsRes.status === 'fulfilled' && todayOddsRes.value && typeof todayOddsRes.value === 'object'
        ? ((todayOddsRes.value as Record<string, unknown>).response as Array<Record<string, unknown>>) || []
        : [];

    const compactedTodayFix = fixRaw
      .map(compactApiFootballFixture)
      .sort((a, b) => scoreApiFootballFixture(b) - scoreApiFootballFixture(a))
      .slice(0, 160);
    const compactedTodayOdds = oddsRaw
      .map(compactApiFootballPrematchOdds)
      .filter((x) => x.fixtureId > 0 && x.bets.length > 0);

    dailySnap = { todayFixtures: compactedTodayFix, todayOdds: compactedTodayOdds };
    if (compactedTodayFix.length > 0 || compactedTodayOdds.length > 0) {
      setCached(`apifootball_daily_${todayIso}`, dailySnap, 1_800_000);
    }
  }

  return {
    configured: true,
    liveFixtures: liveSnap.liveFixtures,
    todayFixtures: dailySnap.todayFixtures,
    liveOdds: liveSnap.liveOdds,
    todayOdds: dailySnap.todayOdds,
  };
}

const ESPN_LEAGUE_MAP: Record<string, { path: string; name: string; country: string; sport: string }> = {
  'premier-league': { path: 'soccer/eng.1', name: 'Premier League', country: 'England', sport: 'football' },
  laliga: { path: 'soccer/esp.1', name: 'LaLiga EA Sports', country: 'Spain', sport: 'football' },
  'serie-a': { path: 'soccer/ita.1', name: 'Serie A', country: 'Italy', sport: 'football' },
  bundesliga: { path: 'soccer/ger.1', name: 'Bundesliga', country: 'Germany', sport: 'football' },
  'ligue-1': { path: 'soccer/fra.1', name: 'Ligue 1', country: 'France', sport: 'football' },
  'champions-league': { path: 'soccer/uefa.champions', name: 'UEFA Champions League', country: 'Europe', sport: 'football' },
};

function formatDateYmd(offsetDays: number): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return d.toISOString().slice(0, 10).replace(/-/g, '');
}

async function fetchSportsbookBundle() {
  const cached = getCached('sportsbook_bundle');
  if (cached) return cached;

  const d0 = formatDateYmd(0);
  const d1 = formatDateYmd(1);
  const d2 = formatDateYmd(2);

  const espnFeeds: Array<{
    leagueId: string;
    leagueName: string;
    country: string;
    sportSlug: string;
    sportName: string;
    url: string;
  }> = [];

  const soccerLeagues = [
    { id: 'eng.1', name: 'Premier League', country: 'England' },
    { id: 'esp.1', name: 'LaLiga EA Sports', country: 'Spain' },
    { id: 'ita.1', name: 'Serie A', country: 'Italy' },
    { id: 'ger.1', name: 'Bundesliga', country: 'Germany' },
    { id: 'fra.1', name: 'Ligue 1', country: 'France' },
    { id: 'uefa.champions', name: 'UEFA Champions League', country: 'Europe' },
    { id: 'usa.1', name: 'MLS', country: 'USA' },
  ];

  for (const lg of soccerLeagues) {
    espnFeeds.push({
      leagueId: `espn-${lg.id}`,
      leagueName: lg.name,
      country: lg.country,
      sportSlug: 'football',
      sportName: 'Football',
      url: `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.id}/scoreboard`,
    });
    for (const d of [d1, d2]) {
      espnFeeds.push({
        leagueId: `espn-${lg.id}`,
        leagueName: lg.name,
        country: lg.country,
        sportSlug: 'football',
        sportName: 'Football',
        url: `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg.id}/scoreboard?dates=${d}`,
      });
    }
  }

  for (const d of [d0, d1]) {
    espnFeeds.push({
      leagueId: 'espn-nba',
      leagueName: 'NBA',
      country: 'USA',
      sportSlug: 'basketball',
      sportName: 'Basketball',
      url: `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${d}`,
    });
  }

  const [moviBundle, fanlineBundle, apiFootballBundle, espnSettled, ssFootball, ssBasketball, ssTennis, ssCricket] =
    await Promise.all([
      fetchMoviOddsPayloads().catch(() => ({ payloads: [], configured: false })),
      fetchFanlinePayloads().catch(() => ({ payloads: [], configured: false })),
      fetchApiFootballBundle().catch(() => ({
        configured: false,
        liveFixtures: [],
        todayFixtures: [],
        liveOdds: [],
        todayOdds: [],
      })),
      Promise.allSettled(espnFeeds.map((f) => fetchJsonWithTimeout(f.url, {}, 7500))),
      fetchJsonWithTimeout('https://sportscore.com/api/widget/matches/?sport=football&limit=50&src=winpari', {}, 7500).catch(() => null),
      fetchJsonWithTimeout('https://sportscore.com/api/widget/matches/?sport=basketball&limit=30&src=winpari', {}, 7500).catch(() => null),
      fetchJsonWithTimeout('https://sportscore.com/api/widget/matches/?sport=tennis&limit=30&src=winpari', {}, 7500).catch(() => null),
      fetchJsonWithTimeout('https://sportscore.com/api/widget/matches/?sport=cricket&limit=20&src=winpari', {}, 7500).catch(() => null),
    ]);

  const espnPayloads = espnSettled
    .map((r, i) => (r.status === 'fulfilled' ? { meta: espnFeeds[i], payload: r.value } : null))
    .filter(Boolean);

  const st = loadServerState();

  const bundle = {
    fetchedAt: new Date().toISOString(),
    controls: st.controls,
    moviodds: moviBundle.payloads,
    fanline: fanlineBundle.payloads,
    apifootball: apiFootballBundle,
    espn: espnPayloads,
    sportscore: {
      football: ssFootball,
      basketball: ssBasketball,
      tennis: ssTennis,
      cricket: ssCricket,
    },
  };

  setCached('sportsbook_bundle', bundle, 20_000);
  return bundle;
}

// Per-IP sliding-window rate limiter on /api/*
const rateMap = new Map<string, number[]>();
function apiRateLimiter(req: Request, res: Response, next: NextFunction) {
  if (req.path === '/stream/sportsbook' || req.path === '/health') {
    next();
    return;
  }
  const ip = req.ip || 'local';
  const now = Date.now();
  const windowMs = 60_000;
  const maxReqs = 140;
  const hits = (rateMap.get(ip) || []).filter((t) => now - t < windowMs);
  if (hits.length >= maxReqs) {
    res.status(429).json({ error: 'Maombi mengi sana. Subiri sekunde chache.' });
    return;
  }
  hits.push(now);
  rateMap.set(ip, hits);
  next();
}

function getBearerAuth(req: Request) {
  const hdr = req.headers.authorization || '';
  const token = hdr.startsWith('Bearer ') ? hdr.slice(7).trim() : '';
  return verifySessionToken(token);
}

function isAdminAuth(auth: ReturnType<typeof getBearerAuth>): boolean {
  if (!auth) return false;
  return auth.roles.includes('admin') || auth.phone === '255626615508';
}

function runAutoSettlementScan(bundle: Record<string, unknown>) {
  const st = loadServerState();
  const espnArr = (bundle.espn as Array<{ payload?: { events?: Array<Record<string, unknown>> } }>) || [];
  let changed = false;

  for (const entry of espnArr) {
    const events = entry?.payload?.events || [];
    for (const ev of events) {
      const comps = (ev.competitions as Array<Record<string, unknown>>) || [];
      const comp = comps[0];
      if (!comp) continue;
      const state = String(((comp.status as Record<string, unknown>)?.type as Record<string, unknown>)?.state || '').toLowerCase();
      if (state !== 'post') continue;

      const matchId = `espn-${String(ev.id || '')}`;
      if (st.settlementAudit.some((a) => a.matchId === matchId)) continue;

      const competitors = (comp.competitors as Array<Record<string, unknown>>) || [];
      const h = competitors.find((c) => c.homeAway === 'home') ?? competitors[0];
      const a = competitors.find((c) => c.homeAway === 'away') ?? competitors[1];
      const hs = Number.parseInt(String(h?.score ?? '0'), 10) || 0;
      const as = Number.parseInt(String(a?.score ?? '0'), 10) || 0;
      const hName = String((h?.team as Record<string, unknown>)?.displayName || 'Home');
      const aName = String((a?.team as Record<string, unknown>)?.displayName || 'Away');

      let betsSettled = 0;
      for (const snap of Object.values(st.userSnapshots)) {
        const bets = Array.isArray(snap.bets) ? (snap.bets as Array<Record<string, unknown>>) : [];
        for (const bet of bets) {
          if (bet.status === 'pending') {
            const legs = Array.isArray(bet.legs) ? (bet.legs as Array<Record<string, unknown>>) : [];
            if (legs.some((l) => l.matchId === matchId)) betsSettled += 1;
          }
        }
      }

      st.settlementAudit.unshift({
        id: `set-${crypto.randomBytes(4).toString('hex')}`,
        matchId,
        matchLabel: `${hName} vs ${aName}`,
        score: `${hs}-${as}`,
        betsSettled,
        source: 'auto',
        settledAt: new Date().toISOString(),
      });
      if (st.settlementAudit.length > 60) st.settlementAudit.length = 60;
      changed = true;
    }
  }

  const apifObj = (bundle.apifootball as { todayFixtures?: Array<Record<string, unknown>> }) || {};
  for (const item of apifObj.todayFixtures || []) {
    const fixture = (item.fixture as Record<string, unknown>) || {};
    const status = (fixture.status as Record<string, unknown>) || {};
    const shortSt = String(status.short || '').toUpperCase();
    if (!['FT', 'AET', 'PEN'].includes(shortSt)) continue;

    const matchId = `apif-${String(fixture.id || '')}`;
    if (!fixture.id || st.settlementAudit.some((a) => a.matchId === matchId)) continue;

    const teams = (item.teams as Record<string, unknown>) || {};
    const goals = (item.goals as Record<string, unknown>) || {};
    const hName = String((teams.home as Record<string, unknown>)?.name || 'Home');
    const aName = String((teams.away as Record<string, unknown>)?.name || 'Away');
    const hs = Number(goals.home ?? 0) || 0;
    const as = Number(goals.away ?? 0) || 0;

    let betsSettled = 0;
    for (const snap of Object.values(st.userSnapshots)) {
      const bets = Array.isArray(snap.bets) ? (snap.bets as Array<Record<string, unknown>>) : [];
      for (const bet of bets) {
        if (bet.status === 'pending') {
          const legs = Array.isArray(bet.legs) ? (bet.legs as Array<Record<string, unknown>>) : [];
          if (legs.some((l) => l.matchId === matchId)) betsSettled += 1;
        }
      }
    }

    st.settlementAudit.unshift({
      id: `set-${crypto.randomBytes(4).toString('hex')}`,
      matchId,
      matchLabel: `${hName} vs ${aName}`,
      score: `${hs}-${as}`,
      betsSettled,
      source: 'auto',
      settledAt: new Date().toISOString(),
    });
    if (st.settlementAudit.length > 60) st.settlementAudit.length = 60;
    changed = true;
  }

  if (changed) saveServerState();
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const crashRoom = new CrashRoomServer();

  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname === '/ws/crash') {
      crashRoom.handleUpgrade(req, socket, head);
    }
  });

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Iframe-safe security headers (#44)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=()');
    res.setHeader('Content-Security-Policy', 'frame-ancestors *');
    next();
  });

  app.use('/api', apiRateLimiter);

  app.get('/api/health', (_req, res) => {
    const st = loadServerState();
    res.json({
      ok: true,
      service: 'winpari-web',
      syncedUsers: Object.keys(st.userSnapshots).length,
      crashPlayers: crashRoom.getSnapshot().connectedPlayers,
      feeds: {
        moviodds: Boolean(cleanEnvKey('MOVIODDS_API_KEY')),
        fanline: Boolean(cleanEnvKey('FANLINEWIRE_API_KEY')),
        apifootball: Boolean(cleanEnvKey('API_FOOTBALL_KEY')),
      },
    });
  });

  // Aggregated real sports & odds endpoint (MoviOdds + FanLineWire + API-Football + ESPN + SportScore)
  app.get('/api/feeds/sportsbook', async (_req, res) => {
    try {
      const bundle = (await fetchSportsbookBundle()) as Record<string, unknown>;
      runAutoSettlementScan(bundle);
      res.json(bundle);
    } catch {
      res.json({
        moviodds: [],
        fanline: [],
        apifootball: { configured: false, liveFixtures: [], todayFixtures: [], liveOdds: [], todayOdds: [] },
        espn: [],
        sportscore: {},
        controls: loadServerState().controls,
      });
    }
  });

  // Real-time SSE sportsbook live score & odds delta push (#1)
  app.get('/api/stream/sportsbook', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const pushHeartbeat = async () => {
      try {
        const bundle = (await fetchSportsbookBundle()) as Record<string, unknown>;
        const payload = {
          ts: new Date().toISOString(),
          controls: loadServerState().controls,
          announcements: loadServerState().announcements.filter((a) => a.active),
          movioddsCount: Array.isArray(bundle.moviodds) ? bundle.moviodds.length : 0,
        };
        res.write(`event: sportsbook-sync\ndata: ${JSON.stringify(payload)}\n\n`);
      } catch {
        res.write(`event: ping\ndata: {"ok":true}\n\n`);
      }
    };

    pushHeartbeat();
    const timer = setInterval(pushHeartbeat, 10_000);
    req.on('close', () => {
      clearInterval(timer);
    });
  });

  // MoviOdds proxy
  app.get('/api/feeds/moviodds', async (_req, res) => {
    const out = await fetchMoviOddsPayloads();
    res.json({ payloads: out.payloads, source: 'moviodds', configured: out.configured });
  });

  // FanLine Wire proxy
  app.get('/api/feeds/fanline', async (_req, res) => {
    const out = await fetchFanlinePayloads();
    res.json({ payloads: out.payloads, data: out.payloads[0] ?? null, source: 'fanline', configured: out.configured });
  });

  // API-Football v3 proxy (dashboard.api-football.com)
  app.get('/api/feeds/apifootball', async (_req, res) => {
    try {
      const out = await fetchApiFootballBundle();
      res.json({ ...out, source: 'apifootball' });
    } catch {
      res.json({
        configured: Boolean(cleanEnvKey('API_FOOTBALL_KEY')),
        liveFixtures: [],
        todayFixtures: [],
        liveOdds: [],
        todayOdds: [],
        source: 'apifootball',
      });
    }
  });

  // SportScore matches proxy
  app.get('/api/feeds/sportscore/matches', async (req, res) => {
    const sport = String(req.query.sport || 'football');
    const limit = Math.min(50, Math.max(5, Number(req.query.limit || 40) || 40));
    const cacheKey = `ss_matches_${sport}_${limit}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json({ data: cached, ok: true });
      return;
    }

    try {
      const data = await fetchJsonWithTimeout(
        `https://sportscore.com/api/widget/matches/?sport=${encodeURIComponent(sport)}&limit=${limit}&src=winpari`,
        {},
        8000
      );
      setCached(cacheKey, data, 30_000);
      res.json({ data, ok: true });
    } catch {
      res.json({ data: [], ok: false });
    }
  });

  // SportScore match detail proxy (includes lineups, stats & H2H #38, #39)
  app.get('/api/feeds/sportscore/match/:id', async (req, res) => {
    const id = encodeURIComponent(req.params.id);
    const sport = encodeURIComponent(String(req.query.sport || 'football'));
    const cacheKey = `ss_match_${sport}_${id}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json({ data: cached, ok: true });
      return;
    }

    try {
      const data = await fetchJsonWithTimeout(
        `https://sportscore.com/api/widget/match/?sport=${sport}&id=${id}&src=winpari`,
        {},
        8000
      );
      setCached(cacheKey, data, 25_000);
      res.json({ data, ok: true });
    } catch {
      res.json({ data: null, ok: false });
    }
  });

  // Standings & Top Scorers proxies
  app.get('/api/feeds/sportscore/standings', async (req, res) => {
    const league = String(req.query.league || 'premier-league').toLowerCase();
    const cacheKey = `standings_${league}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json({ data: cached, ok: true });
      return;
    }

    try {
      const ssData = (await fetchJsonWithTimeout(
        `https://sportscore.com/api/widget/standings/?sport=football&slug=${encodeURIComponent(league)}&src=winpari`,
        {},
        6500
      )) as Record<string, unknown>;
      const rows = (ssData?.standings as unknown[]) || (ssData?.table as unknown[]) || [];
      if (Array.isArray(rows) && rows.length > 0) {
        setCached(cacheKey, rows, 120_000);
        res.json({ data: rows, ok: true });
        return;
      }
    } catch {
      // fallback
    }

    const espnCfg = ESPN_LEAGUE_MAP[league] ?? ESPN_LEAGUE_MAP['premier-league'];
    try {
      const espnData = (await fetchJsonWithTimeout(
        `https://site.api.espn.com/apis/v2/sports/${espnCfg.path}/standings`,
        {},
        8000
      )) as Record<string, unknown>;
      const children = (espnData.children as Array<Record<string, unknown>>) || [];
      const standingsObj = (children[0]?.standings as Record<string, unknown>) || (espnData.standings as Record<string, unknown>);
      const entries = (standingsObj?.entries as Array<Record<string, unknown>>) || [];
      if (entries.length > 0) {
        const rows = entries.map((entry, idx) => {
          const team = (entry.team as Record<string, unknown>) || {};
          const stats = (entry.stats as Array<Record<string, unknown>>) || [];
          const statVal = (name: string) => {
            const found = stats.find((s) => s.name === name);
            return Number(found?.value ?? 0) || 0;
          };
          return {
            position: statVal('rank') || idx + 1,
            team_name: String(team.displayName || team.name || 'Team'),
            played: statVal('gamesPlayed'),
            won: statVal('wins'),
            drawn: statVal('ties'),
            lost: statVal('losses'),
            gd: statVal('pointDifferential'),
            points: statVal('points'),
          };
        });
        setCached(cacheKey, rows, 120_000);
        res.json({ data: rows, ok: true });
        return;
      }
    } catch {
      // ignore
    }
    res.json({ data: [], ok: false });
  });

  app.get('/api/feeds/sportscore/topscorers', async (req, res) => {
    const league = String(req.query.league || 'premier-league').toLowerCase();
    const cacheKey = `topscorers_${league}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json({ data: cached, ok: true });
      return;
    }

    try {
      const ssData = (await fetchJsonWithTimeout(
        `https://sportscore.com/api/widget/topscorers/?sport=football&slug=${encodeURIComponent(league)}&limit=20&stat=goals&src=winpari`,
        {},
        6500
      )) as Record<string, unknown>;
      const scorers = (ssData?.scorers as unknown[]) || (ssData?.topscorers as unknown[]) || [];
      if (Array.isArray(scorers) && scorers.length > 0) {
        setCached(cacheKey, scorers, 120_000);
        res.json({ data: scorers, ok: true });
        return;
      }
    } catch {
      // fallback
    }

    const espnCfg = ESPN_LEAGUE_MAP[league] ?? ESPN_LEAGUE_MAP['premier-league'];
    try {
      const espnData = (await fetchJsonWithTimeout(
        `https://site.api.espn.com/apis/v2/sports/${espnCfg.path}/statistics`,
        {},
        8500
      )) as Record<string, unknown>;
      const statsArr = (espnData.stats as Array<Record<string, unknown>>) || [];
      const goalCat = statsArr.find((s) => String(s.name || '').toLowerCase().includes('goal')) ?? statsArr[0];
      const leaders = (goalCat?.leaders as Array<Record<string, unknown>>) || [];
      if (leaders.length > 0) {
        const rows = leaders.slice(0, 20).map((l) => {
          const athlete = (l.athlete as Record<string, unknown>) || {};
          const team = (athlete.team as Record<string, unknown>) || (l.team as Record<string, unknown>) || {};
          return {
            player_name: String(athlete.displayName || athlete.shortName || 'Player'),
            team_name: String(team.displayName || team.name || ''),
            goals: Number(l.value ?? 0) || 0,
          };
        });
        setCached(cacheKey, rows, 120_000);
        res.json({ data: rows, ok: true });
        return;
      }
    } catch {
      // ignore
    }
    res.json({ data: [], ok: false });
  });

  // --- Server-Side Sync, Auth, OTP & Active Sessions (#12, #13, #20) ---
  app.post('/api/auth/session', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const userId = String(body.userId || '').trim();
    const phone = String(body.phone || '').replace(/\D/g, '');
    const pin = String(body.pin || '');
    const roles = Array.isArray(body.roles) ? body.roles.map(String) : ['user'];
    const mode = String(body.mode || 'login');
    const deviceLabel = String(req.headers['user-agent'] || 'Web Browser').slice(0, 80);

    if (!userId || !phone || !/^\d{4}$/.test(pin)) {
      res.status(400).json({ error: 'Invalid credentials payload' });
      return;
    }

    const st = loadServerState();
    const existingPinHash = st.pinHashes[userId];
    if (mode === 'login' && existingPinHash && !verifyPinServer(pin, userId, existingPinHash)) {
      res.status(401).json({ error: 'PIN si sahihi' });
      return;
    }

    if (!existingPinHash || mode === 'register') {
      st.pinHashes[userId] = hashPinServer(pin, userId);
    }
    st.phoneToUserId[phone] = userId;

    const sessionId = `ses-${crypto.randomBytes(6).toString('hex')}`;
    st.sessions.unshift({
      sessionId,
      userId,
      deviceLabel,
      ipMask: maskIp(req.ip),
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      revoked: false,
    });
    if (st.sessions.length > 200) st.sessions.length = 200;
    saveServerState();

    const token = issueSessionToken(userId, sessionId, phone, roles);
    res.json({
      token,
      sessionId,
      snapshot: st.userSnapshots[userId] ?? null,
    });
  });

  app.get('/api/auth/sessions', (req, res) => {
    const auth = getBearerAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const st = loadServerState();
    const list = st.sessions
      .filter((s) => s.userId === auth.uid)
      .slice(0, 12)
      .map((s) => ({ ...s, isCurrent: s.sessionId === auth.sid }));
    res.json({ sessions: list });
  });

  app.post('/api/auth/sessions/revoke', (req, res) => {
    const auth = getBearerAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const targetId = String((req.body || {}).sessionId || '');
    const st = loadServerState();
    const found = st.sessions.find((s) => s.sessionId === targetId && s.userId === auth.uid);
    if (found) {
      found.revoked = true;
      saveServerState();
    }
    res.json({ ok: true });
  });

  app.post('/api/auth/otp/send', async (req, res) => {
    const phone = String((req.body || {}).phone || '').replace(/\D/g, '');
    if (phone.length < 9) {
      res.status(400).json({ error: 'Weka namba sahihi ya simu' });
      return;
    }
    const { otp, expiresInSec } = createOtpForPhone(phone);
    const beemKey = cleanEnvKey('BEEM_API_KEY');
    const beemSecret = cleanEnvKey('BEEM_SECRET_KEY');

    let provider = 'sandbox-sms';
    if (beemKey && beemSecret) {
      try {
        const authHdr = Buffer.from(`${beemKey}:${beemSecret}`).toString('base64');
        await fetch('https://apisms.beem.africa/v1/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Basic ${authHdr}` },
          body: JSON.stringify({
            source_addr: 'WINPARI',
            encoding: 0,
            schedule_time: '',
            message: `WinPari OTP yako ni ${otp}. Usishiriki na mtu yeyote.`,
            recipients: [{ recipient_id: 1, dest_addr: phone }],
          }),
        });
        provider = 'beem-sms';
      } catch {
        // fallback cleanly
      }
    }

    res.json({
      ok: true,
      provider,
      expiresInSec,
      // Sandbox preview code shown only when SMS gateway is in local test mode
      sandboxOtp: provider === 'sandbox-sms' ? otp : undefined,
    });
  });

  app.post('/api/auth/otp/reset-pin', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const phone = String(body.phone || '').replace(/\D/g, '');
    const otp = String(body.otp || '');
    const newPin = String(body.newPin || '');
    if (!/^\d{4}$/.test(newPin)) {
      res.status(400).json({ error: 'PIN mpya lazima iwe tarakimu 4' });
      return;
    }
    if (!verifyOtpForPhone(phone, otp)) {
      res.status(400).json({ error: 'OTP si sahihi au imeisha muda' });
      return;
    }
    const st = loadServerState();
    const uid = st.phoneToUserId[phone];
    if (uid) {
      st.pinHashes[uid] = hashPinServer(newPin, uid);
      saveServerState();
    }
    res.json({ ok: true, updatedUserId: uid || null });
  });

  app.post('/api/sync/push', (req, res) => {
    const auth = getBearerAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const userRecord = (req.body || {}).user as Record<string, unknown> | undefined;
    if (!userRecord || userRecord.id !== auth.uid) {
      res.status(400).json({ error: 'Invalid sync user payload' });
      return;
    }
    const st = loadServerState();
    st.userSnapshots[auth.uid] = { ...userRecord, pinHash: undefined };
    st.phoneToUserId[String(userRecord.phone || auth.phone)] = auth.uid;
    saveServerState();
    res.json({ ok: true, syncedAt: new Date().toISOString() });
  });

  app.get('/api/sync/pull', (req, res) => {
    const auth = getBearerAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const st = loadServerState();
    res.json({ user: st.userSnapshots[auth.uid] ?? null });
  });

  // --- Mobile Money STK Push, Webhook & Reference Claim (#11, #14, #15) ---
  app.post('/api/payments/stk-push', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const amount = Number(body.amount || 0);
    const phone = String(body.phone || '').replace(/\D/g, '');
    const currency = String(body.currency || 'TZS');
    const gateway = String(body.gateway || 'SONICPESA');
    const network = String(body.network || 'M-Pesa');
    const userId = String(body.userId || 'guest');

    if (!Number.isFinite(amount) || amount < 500 || phone.length < 9) {
      res.status(400).json({ error: 'Kiasi au namba ya simu si sahihi' });
      return;
    }

    const st = loadServerState();
    const txRef = `WP${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const intent: typeof st.paymentIntents[number] = {
      txRef,
      userId,
      phone,
      amount,
      currency,
      gateway,
      network,
      status: 'pending',
      createdAt: new Date().toISOString(),
      completedAt: null,
    };
    st.paymentIntents.unshift(intent);
    if (st.paymentIntents.length > 200) st.paymentIntents.length = 200;
    saveServerState();

    const liveGateway = Boolean(cleanEnvKey('SONICPESA_API_KEY') || cleanEnvKey('TAIFAPAY_API_KEY'));
    res.json({ ok: true, intent, liveGateway });
  });

  app.post('/api/payments/webhook', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const txRef = String(body.txRef || '').trim();
    const status = String(body.status || 'completed') as 'completed' | 'failed';
    const st = loadServerState();
    const intent = st.paymentIntents.find((p) => p.txRef === txRef);
    if (!intent) {
      res.status(404).json({ error: 'Transaction not found' });
      return;
    }
    intent.status = status === 'failed' ? 'failed' : 'completed';
    intent.completedAt = new Date().toISOString();
    saveServerState();
    res.json({ ok: true, intent });
  });

  app.get('/api/payments/status/:txRef', (req, res) => {
    const st = loadServerState();
    const intent = st.paymentIntents.find((p) => p.txRef === req.params.txRef);
    if (!intent) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.json({ intent });
  });

  app.post('/api/payments/claim-ref', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const ref = String(body.reference || '').trim().toUpperCase();
    const amount = Number(body.amount || 0);
    const userId = String(body.userId || 'guest');

    if (!/^[A-Z0-9]{7,16}$/.test(ref) || !Number.isFinite(amount) || amount < 500 || amount > 5_000_000) {
      res.status(400).json({ error: 'Weka kumbukumbu sahihi ya M-Pesa / TigoPesa / Airtel (herufi 7-16)' });
      return;
    }
    const st = loadServerState();
    if (st.claimedRefs[ref]) {
      res.status(409).json({ error: 'Kumbukumbu hii imeshatumika tayari!' });
      return;
    }
    st.claimedRefs[ref] = { userId, amount, claimedAt: new Date().toISOString() };
    saveServerState();
    res.json({ ok: true, reference: ref, amount });
  });

  // --- Jackpot Pool Submissions (#3) ---
  app.get('/api/jackpot/entries', (_req, res) => {
    const st = loadServerState();
    res.json({ entries: st.jackpotSubmissions.slice(0, 30) });
  });

  app.post('/api/jackpot/submit', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const userId = String(body.userId || 'guest');
    const phoneMask = String(body.phoneMask || 'WinPari Player');
    const poolId = String(body.poolId || 'jp-13');
    const stake = Number(body.stake || 1000);
    const picks = (body.picks || {}) as Record<string, string>;
    if (Object.keys(picks).length < 5) {
      res.status(400).json({ error: 'Chagua mechi zote za Jackpot kwanza' });
      return;
    }
    const st = loadServerState();
    const entry = {
      id: `jp-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      userId,
      phoneMask,
      poolId,
      picks,
      stake,
      createdAt: new Date().toISOString(),
    };
    st.jackpotSubmissions.unshift(entry);
    if (st.jackpotSubmissions.length > 200) st.jackpotSubmissions.length = 200;
    saveServerState();
    res.json({ ok: true, entry });
  });

  // --- Support Ticketing (#48) ---
  app.get('/api/support/tickets', (req, res) => {
    const auth = getBearerAuth(req);
    const st = loadServerState();
    if (auth && isAdminAuth(auth) && req.query.all === '1') {
      res.json({ tickets: st.supportTickets });
      return;
    }
    const uid = auth?.uid || String(req.query.userId || '');
    const tickets = st.supportTickets.filter((t) => !uid || t.userId === uid);
    res.json({ tickets: tickets.slice(0, 30) });
  });

  app.post('/api/support/tickets', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const subject = String(body.subject || '').trim().slice(0, 120);
    const category = String(body.category || 'general').slice(0, 40);
    const message = String(body.message || '').trim().slice(0, 600);
    const userId = String(body.userId || 'guest');
    const userPhone = String(body.userPhone || 'Guest');
    if (!subject || !message) {
      res.status(400).json({ error: 'Jaza kichwa cha habari na ujumbe' });
      return;
    }
    const now = new Date().toISOString();
    const st = loadServerState();
    const ticket = {
      id: `SUP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      userId,
      userPhone,
      subject,
      category,
      status: 'open' as const,
      messages: [{ sender: 'user' as const, text: message, createdAt: now }],
      createdAt: now,
      updatedAt: now,
    };
    st.supportTickets.unshift(ticket);
    if (st.supportTickets.length > 200) st.supportTickets.length = 200;
    saveServerState();
    res.json({ ok: true, ticket });
  });

  app.post('/api/support/tickets/:id/reply', (req, res) => {
    const auth = getBearerAuth(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const text = String(body.message || '').trim().slice(0, 600);
    const sender = auth && isAdminAuth(auth) && body.asAgent ? 'agent' : 'user';
    if (!text) {
      res.status(400).json({ error: 'Andika jibu' });
      return;
    }
    const st = loadServerState();
    const ticket = st.supportTickets.find((t) => t.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found' });
      return;
    }
    const now = new Date().toISOString();
    ticket.messages.push({ sender, text, createdAt: now });
    if (sender === 'agent') ticket.status = body.close ? 'closed' : 'answered';
    ticket.updatedAt = now;
    saveServerState();
    res.json({ ok: true, ticket });
  });

  // --- Admin Controls, Announcements, Risk Insights & Audit (#41, #42, #43, #45, #46, #49) ---
  app.get('/api/sportsbook/announcements', (_req, res) => {
    const st = loadServerState();
    const now = Date.now();
    const active = st.announcements.filter((a) => {
      if (!a.active) return false;
      const s = Date.parse(a.startsAt);
      const e = Date.parse(a.endsAt);
      return (Number.isNaN(s) || s <= now) && (Number.isNaN(e) || e >= now);
    });
    res.json({ announcements: active, all: st.announcements });
  });

  app.get('/api/admin/insights', (_req, res) => {
    const st = loadServerState();
    res.json({
      insights: computeAdminInsights(),
      controls: st.controls,
      announcements: st.announcements,
      supportTickets: st.supportTickets.slice(0, 40),
    });
  });

  app.post('/api/admin/controls', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const st = loadServerState();
    if (Array.isArray(body.frozenMatchIds)) st.controls.frozenMatchIds = body.frozenMatchIds.map(String);
    if (Array.isArray(body.frozenMarkets)) st.controls.frozenMarkets = body.frozenMarkets.map(String);
    if (body.leagueMarginsPct && typeof body.leagueMarginsPct === 'object') {
      st.controls.leagueMarginsPct = body.leagueMarginsPct as Record<string, number>;
    }
    if (body.instantWithdrawLimitTzs != null) {
      st.controls.instantWithdrawLimitTzs = Math.max(0, Number(body.instantWithdrawLimitTzs) || 50_000);
    }
    saveServerState();
    res.json({ ok: true, controls: st.controls });
  });

  app.post('/api/admin/announcements', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const st = loadServerState();
    const textSw = String(body.textSw || '').trim();
    const textEn = String(body.textEn || textSw).trim();
    if (!textSw) {
      res.status(400).json({ error: 'Tangazo haliwezi kuwa tupu' });
      return;
    }
    const ann = {
      id: `ann-${Date.now().toString(36)}`,
      textSw,
      textEn,
      startsAt: String(body.startsAt || new Date().toISOString()),
      endsAt: String(body.endsAt || new Date(Date.now() + 7 * 86_400_000).toISOString()),
      active: true,
    };
    st.announcements.unshift(ann);
    saveServerState();
    res.json({ ok: true, announcement: ann, announcements: st.announcements });
  });

  app.post('/api/admin/settlement-audit', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const st = loadServerState();
    st.settlementAudit.unshift({
      id: `set-${crypto.randomBytes(4).toString('hex')}`,
      matchId: String(body.matchId || ''),
      matchLabel: String(body.matchLabel || 'Match'),
      score: String(body.score || '0-0'),
      betsSettled: Number(body.betsSettled || 0),
      source: 'manual',
      settledAt: new Date().toISOString(),
    });
    if (st.settlementAudit.length > 60) st.settlementAudit.length = 60;
    saveServerState();
    res.json({ ok: true, settlementAudit: st.settlementAudit });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, HOST, () => {
    console.log(`WinPari server running at http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start WinPari server:', err);
  process.exit(1);
});
