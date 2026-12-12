import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface ServerSessionRecord {
  sessionId: string;
  userId: string;
  deviceLabel: string;
  ipMask: string;
  createdAt: string;
  lastActiveAt: string;
  revoked: boolean;
}

export interface ServerOtpRecord {
  phone: string;
  codeHash: string;
  expiresAt: number;
  attempts: number;
  previewHint?: string;
}

export interface PaymentIntentRecord {
  txRef: string;
  userId: string;
  phone: string;
  amount: number;
  currency: string;
  gateway: string;
  network: string;
  status: 'pending' | 'completed' | 'failed';
  createdAt: string;
  completedAt: string | null;
}

export interface SupportTicketRecord {
  id: string;
  userId: string;
  userPhone: string;
  subject: string;
  category: string;
  status: 'open' | 'answered' | 'closed';
  messages: Array<{ sender: 'user' | 'agent'; text: string; createdAt: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduledAnnouncement {
  id: string;
  textSw: string;
  textEn: string;
  startsAt: string;
  endsAt: string;
  active: boolean;
}

export interface SettlementAuditEntry {
  id: string;
  matchId: string;
  matchLabel: string;
  score: string;
  betsSettled: number;
  source: 'auto' | 'manual';
  settledAt: string;
}

export interface AdminSportsControls {
  frozenMatchIds: string[];
  frozenMarkets: string[];
  leagueMarginsPct: Record<string, number>;
  autoCashoutMaxTzs: number;
  instantWithdrawLimitTzs: number;
}

export interface ServerPersistState {
  userSnapshots: Record<string, Record<string, unknown>>;
  phoneToUserId: Record<string, string>;
  pinHashes: Record<string, string>;
  sessions: ServerSessionRecord[];
  paymentIntents: PaymentIntentRecord[];
  claimedRefs: Record<string, { userId: string; amount: number; claimedAt: string }>;
  supportTickets: SupportTicketRecord[];
  announcements: ScheduledAnnouncement[];
  settlementAudit: SettlementAuditEntry[];
  controls: AdminSportsControls;
  jackpotSubmissions: Array<{
    id: string;
    userId: string;
    phoneMask: string;
    poolId: string;
    picks: Record<string, string>;
    stake: number;
    createdAt: string;
  }>;
}

const DATA_FILE = path.resolve(process.cwd(), '.winpari-data.json');
const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const DEFAULT_STATE: ServerPersistState = {
  userSnapshots: {},
  phoneToUserId: {},
  pinHashes: {},
  sessions: [],
  paymentIntents: [],
  claimedRefs: {},
  supportTickets: [],
  announcements: [
    {
      id: 'ann-karibu',
      textSw: 'KARIBU BONUS 100% hadi TZS 200,000 + Super Jackpot TZS 100M kila wiki!',
      textEn: '100% WELCOME BONUS up to TZS 200,000 + Weekly TZS 100M Super Jackpot!',
      startsAt: new Date(Date.now() - 86_400_000).toISOString(),
      endsAt: new Date(Date.now() + 90 * 86_400_000).toISOString(),
      active: true,
    },
  ],
  settlementAudit: [],
  controls: {
    frozenMatchIds: [],
    frozenMarkets: [],
    leagueMarginsPct: {},
    autoCashoutMaxTzs: 2_500_000,
    instantWithdrawLimitTzs: 50_000,
  },
  jackpotSubmissions: [],
};

let stateCache: ServerPersistState | null = null;
const otpStore = new Map<string, ServerOtpRecord>();

export function loadServerState(): ServerPersistState {
  if (stateCache) return stateCache;
  try {
    if (fs.existsSync(DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) as Partial<ServerPersistState>;
      stateCache = {
        ...DEFAULT_STATE,
        ...parsed,
        controls: { ...DEFAULT_STATE.controls, ...(parsed.controls || {}) },
      };
      return stateCache;
    }
  } catch {
    // fallback to default state
  }
  stateCache = structuredClone(DEFAULT_STATE);
  return stateCache;
}

export function saveServerState(): void {
  const st = loadServerState();
  const tmpFile = `${DATA_FILE}.tmp.${process.pid}`;
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(st, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpFile, DATA_FILE);
  } catch {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // ignore cleanup
    }
  }
}

export function hashPinServer(pin: string, userId: string): string {
  const salt = crypto.createHash('sha256').update(`winpari-salt:${userId}`).digest('hex').slice(0, 16);
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPinServer(pin: string, userId: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hex] = parts;
  const derived = crypto.scryptSync(pin, salt, 32);
  const expected = Buffer.from(hex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function issueSessionToken(userId: string, sessionId: string, phone: string, roles: string[]): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, sid: sessionId, phone, roles, iat: Date.now() })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): {
  uid: string;
  sid: string;
  phone: string;
  roles: string[];
} | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid: string;
      sid: string;
      phone: string;
      roles: string[];
    };
    const st = loadServerState();
    const sess = st.sessions.find((s) => s.sessionId === data.sid && s.userId === data.uid);
    if (sess?.revoked) return null;
    if (sess) sess.lastActiveAt = new Date().toISOString();
    return data;
  } catch {
    return null;
  }
}

export function maskIp(ip: string | undefined): string {
  if (!ip) return '127.0.*.*';
  const clean = ip.replace('::ffff:', '');
  const parts = clean.split('.');
  if (parts.length === 4) return `${parts[0]}.${parts[1]}.*.*`;
  return `${clean.slice(0, 8)}***`;
}

export function createOtpForPhone(phone: string): { otp: string; expiresInSec: number } {
  const clean = phone.replace(/\D/g, '');
  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = crypto.createHash('sha256').update(`${clean}:${code}`).digest('hex');
  otpStore.set(clean, {
    phone: clean,
    codeHash,
    expiresAt: Date.now() + 5 * 60_000,
    attempts: 0,
  });
  return { otp: code, expiresInSec: 300 };
}

export function verifyOtpForPhone(phone: string, code: string): boolean {
  const clean = phone.replace(/\D/g, '');
  const rec = otpStore.get(clean);
  if (!rec) return false;
  if (Date.now() > rec.expiresAt || rec.attempts >= 5) {
    otpStore.delete(clean);
    return false;
  }
  rec.attempts += 1;
  const attemptHash = crypto.createHash('sha256').update(`${clean}:${code.trim()}`).digest('hex');
  if (attemptHash === rec.codeHash) {
    otpStore.delete(clean);
    return true;
  }
  return false;
}

export function computeAdminInsights() {
  const st = loadServerState();
  const users = Object.values(st.userSnapshots);
  const matchExposure = new Map<string, { matchId: string; matchLabel: string; stake: number; potentialLiability: number; betCount: number }>();
  const deviceToUsers = new Map<string, Set<string>>();
  const fraudAlerts: Array<{ id: string; severity: 'high' | 'medium'; reason: string; userPhone: string; detectedAt: string }> = [];
  const promoStats = new Map<string, { code: string; users: number; deposits: number; stakeVolume: number }>();

  for (const s of st.sessions) {
    const key = `${s.ipMask}|${s.deviceLabel.slice(0, 24)}`;
    const set = deviceToUsers.get(key) ?? new Set<string>();
    set.add(s.userId);
    deviceToUsers.set(key, set);
  }

  for (const [key, uids] of deviceToUsers.entries()) {
    if (uids.size >= 3) {
      fraudAlerts.push({
        id: `fr-dev-${key.slice(0, 8)}`,
        severity: 'high',
        reason: `${uids.size} accounts sharing device/IP cluster (${key})`,
        userPhone: `${uids.size} accounts`,
        detectedAt: new Date().toISOString(),
      });
    }
  }

  for (const snap of users) {
    const phone = String(snap.phone || 'Unknown');
    const bets = Array.isArray(snap.bets) ? (snap.bets as Array<Record<string, unknown>>) : [];
    const statements = Array.isArray(snap.statements) ? (snap.statements as Array<Record<string, unknown>>) : [];
    const referredBy = typeof snap.referredByPromo === 'string' && snap.referredByPromo ? snap.referredByPromo : null;

    if (referredBy) {
      const existing = promoStats.get(referredBy) ?? { code: referredBy, users: 0, deposits: 0, stakeVolume: 0 };
      existing.users += 1;
      existing.deposits += statements.filter((x) => x.type === 'deposit').reduce((a, b) => a + Math.abs(Number(b.amount || 0)), 0);
      existing.stakeVolume += bets.reduce((a, b) => a + Number(b.stake || 0), 0);
      promoStats.set(referredBy, existing);
    }

    let pendingHighCount = 0;
    for (const b of bets) {
      if (b.status === 'pending') {
        pendingHighCount += 1;
        const legs = Array.isArray(b.legs) ? (b.legs as Array<Record<string, unknown>>) : [];
        const stake = Number(b.stake || 0);
        const finalPayout = Number(b.finalPayout || 0);
        for (const leg of legs) {
          const mid = String(leg.matchId || 'unknown');
          const cur = matchExposure.get(mid) ?? {
            matchId: mid,
            matchLabel: String(leg.matchLabel || mid),
            stake: 0,
            potentialLiability: 0,
            betCount: 0,
          };
          cur.stake += stake;
          cur.potentialLiability += finalPayout / Math.max(1, legs.length);
          cur.betCount += 1;
          matchExposure.set(mid, cur);
        }
      }
    }

    if (pendingHighCount >= 12) {
      fraudAlerts.push({
        id: `fr-vel-${phone}`,
        severity: 'medium',
        reason: `High rapid ticket velocity (${pendingHighCount} open tickets)`,
        userPhone: phone,
        detectedAt: new Date().toISOString(),
      });
    }
  }

  return {
    exposure: Array.from(matchExposure.values())
      .sort((a, b) => b.potentialLiability - a.potentialLiability)
      .slice(0, 15),
    fraudAlerts: fraudAlerts.slice(0, 20),
    promoAnalytics: Array.from(promoStats.values()).sort((a, b) => b.stakeVolume - a.stakeVolume),
    settlementAudit: st.settlementAudit.slice(0, 30),
    activeSessionsCount: st.sessions.filter((s) => !s.revoked).length,
    openTicketsCount: st.supportTickets.filter((t) => t.status === 'open').length,
  };
}
