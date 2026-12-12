import {
  AviatorLogic,
  CashoutHelper,
  CountryHelper,
  CurrencyConverter,
  Cut1Helper,
  DEFAULT_PAYOUT_CONFIG,
  PayoutCalculator,
  PhoneAuthHelper,
  SystemBetCalculator,
  TicketCodeHelper,
  TwoUpHelper,
  VipTierHelper,
  getCountryByCode,
} from '../domain/businessLogic';
import { CasinoGameLogic } from '../domain/casinoGameLogic';
import { DAILY_SPIN_SEGMENTS } from '../domain/jackpotAndPromos';
import {
  type AdminKycRow,
  type AdminOverview,
  type AdminWithdrawalRow,
  type AgentDashboard,
  type AppNotification,
  type AuthSession,
  type AviatorRound,
  type BetLeg,
  type BetMode,
  type BetRow,
  type BonusProgress,
  type CasinoGame,
  type CasinoPlayRecord,
  type FreeBetVoucher,
  type KycInfo,
  type League,
  type MatchEvent,
  type MatchRow,
  type ResponsibleLimits,
  type RouletteChipBet,
  type RouletteSpinResult,
  type SavedSlip,
  type Selection,
  type SiteSettings,
  type SlotSpinResult,
  type StatementRow,
  type VerifiedBetSlip,
  type VirtualBetRecord,
  type VirtualFixture,
  type WalletInfo,
  type WheelSpinResult,
  isSessionAdmin,
} from '../domain/types';
import {
  DEFAULT_COUNTRY_LIMITS,
  DEFAULT_SITE_SETTINGS,
  SEEDED_BONUS_CAMPAIGNS,
  SEEDED_CASINO_GAMES,
  SEEDED_LEAGUES,
  SEEDED_PROMOTIONS,
  buildSeededMatches,
} from './seeder';
import {
  type StoredDatabase,
  type StoredUserRecord,
  hashPin,
  readServerToken,
  readStoredDb,
  writeServerToken,
  writeStoredDb,
} from './storage';

function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

class LocalBackendEngineImpl {
  private db: StoredDatabase;
  private remoteMatches: MatchRow[] = [];
  private remoteLeagues: League[] = [];

  constructor() {
    const existing = readStoredDb();
    if (existing && Array.isArray(existing.matches) && existing.matches.length > 0) {
      this.db = existing;
      if (!this.db.settings) this.db.settings = { ...DEFAULT_SITE_SETTINGS };
      if (!this.db.leagues || this.db.leagues.length === 0) this.db.leagues = [...SEEDED_LEAGUES];
      if (!this.db.casinoGames || this.db.casinoGames.length === 0) this.db.casinoGames = [...SEEDED_CASINO_GAMES];
      if (!this.db.bookingRegistry) this.db.bookingRegistry = {};
      if (!this.db.withdrawals) this.db.withdrawals = [];

      // Keep localStorage lean: prune old remote matches that aren't tied to pending bets
      const pendingIds = new Set<string>();
      for (const u of this.db.users) {
        for (const b of u.bets) {
          if (b.status === 'pending') {
            for (const leg of b.legs) pendingIds.add(leg.matchId);
          }
        }
      }
      const localOnly = this.db.matches.filter((m) => m.id.startsWith('m-') || pendingIds.has(m.id));
      if (localOnly.length !== this.db.matches.length) {
        this.db.matches = localOnly.length > 0 ? localOnly : buildSeededMatches();
        this.save();
      }
    } else {
      this.db = {
        users: [],
        activeSession: null,
        settings: { ...DEFAULT_SITE_SETTINGS },
        leagues: [...SEEDED_LEAGUES],
        matches: buildSeededMatches(),
        casinoGames: [...SEEDED_CASINO_GAMES],
        withdrawals: [],
        bookingRegistry: {},
      };
      this.save();
    }
  }

  private save() {
    writeStoredDb(this.db);
    this.scheduleServerPush();
  }

  private pushTimer: ReturnType<typeof setTimeout> | null = null;

  private scheduleServerPush() {
    const token = readServerToken();
    const u = this.activeUser();
    if (!token || !u) return;
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => {
      fetch('/api/sync/push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ user: u }),
      }).catch(() => {});
    }, 800);
  }

  async syncSessionWithServer(pin: string, mode: 'login' | 'register', session: AuthSession) {
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: session.userId,
          phone: session.phone,
          pin,
          roles: session.roles,
          mode,
        }),
      });
      if (!res.ok) return;
      const json = (await res.json()) as { token?: string; snapshot?: StoredUserRecord | null };
      if (json.token) writeServerToken(json.token);
      if (json.snapshot && mode === 'login') {
        const idx = this.db.users.findIndex((u) => u.id === session.userId);
        if (idx >= 0) {
          this.db.users[idx] = {
            ...this.db.users[idx],
            ...json.snapshot,
            pinHash: this.db.users[idx].pinHash,
          };
          writeStoredDb(this.db);
        }
      }
    } catch {
      // keep working offline seamlessly
    }
  }

  private activeUser(): StoredUserRecord | null {
    const sid = this.db.activeSession?.userId;
    if (!sid) return null;
    return this.db.users.find((u) => u.id === sid) ?? null;
  }

  private requireUser(): StoredUserRecord {
    const u = this.activeUser();
    if (!u) throw new Error('Tafadhali ingia kwenye akaunti kwanza');
    return u;
  }

  private addNotification(user: StoredUserRecord, title: string, body: string, type = 'info') {
    user.notifications.unshift({
      id: uid('ntf'),
      title,
      body,
      type,
      read: false,
      createdAt: new Date().toISOString(),
    });
    if (user.notifications.length > 60) {
      user.notifications.length = 60;
    }
  }

  private addStatement(
    user: StoredUserRecord,
    type: string,
    amount: number,
    balanceBefore: number,
    balanceAfter: number,
    reference: string | null,
    description: string | null
  ) {
    user.statements.unshift({
      id: uid('st'),
      type,
      amount: round2(amount),
      balanceBefore: round2(balanceBefore),
      balanceAfter: round2(balanceAfter),
      reference,
      description,
      createdAt: new Date().toISOString(),
    });
    if (user.statements.length > 150) {
      user.statements.length = 150;
    }
  }

  getSession(): AuthSession | null {
    return this.db.activeSession;
  }

  getSiteSettings(): SiteSettings {
    return this.db.settings;
  }

  getLeagues(): League[] {
    const byId = new Map<string, League>();
    for (const l of this.remoteLeagues) byId.set(l.id, l);
    for (const l of this.db.leagues) {
      if (!byId.has(l.id)) byId.set(l.id, l);
    }
    return Array.from(byId.values());
  }

  getMatches(): MatchRow[] {
    if (this.remoteMatches.length === 0) return this.db.matches;
    const byId = new Map<string, MatchRow>();
    const hasRealFeed = this.remoteMatches.some((m) => !m.id.startsWith('m-'));
    for (const m of this.remoteMatches) {
      byId.set(m.id, m);
    }
    for (const existing of this.db.matches) {
      const isSeededFallback = existing.id.startsWith('m-live-') || existing.id.startsWith('m-up-');
      if (hasRealFeed && isSeededFallback) continue;
      if (!byId.has(existing.id)) {
        byId.set(existing.id, existing);
      }
    }
    return Array.from(byId.values());
  }

  getCasinoGames(): CasinoGame[] {
    return this.db.casinoGames;
  }

  getPromotions() {
    return SEEDED_PROMOTIONS;
  }

  getBonusCampaigns() {
    return SEEDED_BONUS_CAMPAIGNS;
  }

  mergeRemoteMatches(incoming: MatchRow[]) {
    if (incoming.length === 0) return;

    let dbTouched = false;
    const activeRemote: MatchRow[] = [];
    const leagueMap = new Map<string, League>();

    for (const m of incoming) {
      if (m.status === 'finished') {
        if (this.settleBetsForMatch(m)) {
          dbTouched = true;
        }
      } else {
        activeRemote.push(m);
      }
      if (!leagueMap.has(m.league.id)) {
        leagueMap.set(m.league.id, m.league);
      }
    }

    this.remoteMatches = activeRemote;
    this.remoteLeagues = Array.from(leagueMap.values());
    if (dbTouched) {
      this.save();
    }
  }

  signUp(
    rawPhone: string,
    pin: string,
    confirmPin: string,
    promoCode: string,
    ageConfirmed: boolean,
    countryCode: 'TZ' | 'UG' = 'TZ'
  ): AuthSession {
    if (!ageConfirmed) throw new Error('Lazima uthibitishe kuwa una miaka 18 au zaidi');
    if (!PhoneAuthHelper.validPin(pin)) throw new Error('PIN lazima iwe tarakimu 4');
    if (pin !== confirmPin) throw new Error('PIN hazifanani');

    const country = getCountryByCode(countryCode);
    const normalized = CountryHelper.normalizePhoneForCountry(rawPhone, country);
    if (!normalized) {
      throw new Error(
        country.code === 'UG'
          ? 'Weka namba sahihi ya Uganda (mf. 0772 123 456)'
          : 'Weka namba sahihi ya Tanzania (mf. 0712 345 678)'
      );
    }

    if (this.db.users.some((u) => u.phone === normalized)) {
      throw new Error('Namba hii tayari imesajiliwa. Tafadhali ingia (Login).');
    }

    const userId = uid('usr');
    const roles = ['user'];
    if (normalized === '255626615508') roles.push('admin');

    const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const newUser: StoredUserRecord = {
      id: userId,
      phone: normalized,
      country: country.code,
      currency: country.currency,
      pinHash: hashPin(pin, userId),
      roles,
      agentPromoCode: normalized === '255626615508' ? 'WIN255' : null,
      referredByPromo: promoCode.trim().toUpperCase() || null,
      createdAt: new Date().toISOString(),
      wallet: {
        balance: 0,
        bonusBalance: 0,
        lockedBalance: 0,
        currency: country.currency,
        withdrawalUnlocked: true,
        country: country.code,
        kycStatus: 'not_verified',
      },
      limits: {
        dailyDepositLimit: null,
        weeklyDepositLimit: null,
        dailyLossLimit: null,
        coolOffUntil: null,
        selfExcludedUntil: null,
      },
      kyc: {
        kycStatus: 'not_verified',
        docType: null,
        docNumber: null,
        rejectionReason: null,
        submittedAt: null,
        verifiedAt: null,
      },
      vouchers: [
        {
          id: uid('fb'),
          title: 'Free Bet ya Karibu',
          amount: country.code === 'UG' ? 3000 : 1000,
          minOdds: 1.5,
          minLegs: 2,
          expiresAt,
          used: false,
          usedAt: null,
        },
      ],
      bonusProgress: [],
      notifications: [],
      savedSlips: [],
      bets: [],
      statements: [],
      aviatorRounds: [],
      casinoPlays: [],
      virtualBets: [],
    };

    this.addNotification(
      newUser,
      'Karibu WinPari!',
      `Umepokea Free Bet ya ${country.currency} ${country.code === 'UG' ? '3,000' : '1,000'}! Weka amana yako ya kwanza upate Bonus 100%.`,
      'bonus'
    );

    this.db.users.push(newUser);
    const session: AuthSession = {
      userId: newUser.id,
      phone: newUser.phone,
      country: newUser.country,
      currency: newUser.currency,
      roles: newUser.roles,
    };
    this.db.activeSession = session;
    this.save();
    return session;
  }

  signIn(rawPhone: string, pin: string, countryCode: 'TZ' | 'UG' = 'TZ'): AuthSession {
    const country = getCountryByCode(countryCode);
    const normalized = CountryHelper.normalizePhoneForCountry(rawPhone, country);
    if (!normalized) throw new Error('Namba ya simu si sahihi');
    if (!PhoneAuthHelper.validPin(pin)) throw new Error('Weka PIN ya tarakimu 4');

    const user = this.db.users.find((u) => u.phone === normalized);
    if (!user) throw new Error('Akaunti haijapatikana. Tafadhali jiunge (Join Now).');
    if (user.pinHash !== hashPin(pin, user.id)) {
      throw new Error('PIN si sahihi');
    }

    const session: AuthSession = {
      userId: user.id,
      phone: user.phone,
      country: user.country,
      currency: user.currency,
      roles: user.roles,
    };
    this.db.activeSession = session;
    this.save();
    return session;
  }

  signOut() {
    this.db.activeSession = null;
    writeServerToken('');
    this.save();
  }

  resetLocalPinByPhone(rawPhone: string, newPin: string): boolean {
    const digits = rawPhone.replace(/\D/g, '').slice(-9);
    const target = this.db.users.find((u) => u.phone.endsWith(digits));
    if (!target || !PhoneAuthHelper.validPin(newPin)) return false;
    target.pinHash = hashPin(newPin, target.id);
    this.save();
    return true;
  }

  deleteAccount() {
    const u = this.requireUser();
    this.db.users = this.db.users.filter((x) => x.id !== u.id);
    this.db.activeSession = null;
    writeServerToken('');
    this.save();
  }

  getWallet(): WalletInfo | null {
    return this.activeUser()?.wallet ?? null;
  }

  getCountryLimits(countryCode?: string) {
    return DEFAULT_COUNTRY_LIMITS[(countryCode || 'TZ').toUpperCase()] ?? DEFAULT_COUNTRY_LIMITS.TZ;
  }

  getResponsibleLimits(): ResponsibleLimits {
    const u = this.activeUser();
    return (
      u?.limits ?? {
        dailyDepositLimit: null,
        weeklyDepositLimit: null,
        dailyLossLimit: null,
        coolOffUntil: null,
        selfExcludedUntil: null,
      }
    );
  }

  saveResponsibleLimits(limits: ResponsibleLimits) {
    const u = this.requireUser();
    u.limits = { ...limits };
    this.addNotification(u, 'Responsible Gaming', 'Mipangilio ya uwajibikaji imehifadhiwa.', 'security');
    this.save();
  }

  deposit(amount: number, promoCode?: string): { wallet: WalletInfo; bonusAwarded: number } {
    const u = this.requireUser();
    const limits = this.getCountryLimits(u.country);
    if (!Number.isFinite(amount) || amount < limits.minDeposit || amount > limits.maxDeposit) {
      throw new Error(`Kiasi cha kuweka lazima kiwe kati ya ${limits.minDeposit} na ${limits.maxDeposit}`);
    }

    const now = Date.now();
    if (u.limits.selfExcludedUntil && Date.parse(u.limits.selfExcludedUntil) > now) {
      throw new Error('Akaunti ipo kwenye Self-Exclusion');
    }
    if (u.limits.coolOffUntil && Date.parse(u.limits.coolOffUntil) > now) {
      throw new Error('Upo kwenye muda wa kupumzika (Cool-Off)');
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const todayDeps = u.statements
      .filter((s) => s.type === 'deposit' && s.createdAt.startsWith(todayStr))
      .reduce((acc, s) => acc + Math.abs(s.amount), 0);
    if (u.limits.dailyDepositLimit != null && todayDeps + amount > u.limits.dailyDepositLimit) {
      throw new Error(`Umevuka kikomo cha kuweka kwa siku (${u.limits.dailyDepositLimit})`);
    }

    const before = u.wallet.balance;
    u.wallet.balance = round2(before + amount);
    u.wallet.withdrawalUnlocked = true;
    const ref = `DEP-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    this.addStatement(u, 'deposit', amount, before, u.wallet.balance, ref, 'Mobile Money Deposit');

    let bonusAwarded = 0;
    const cleanPromo = (promoCode || '').trim().toUpperCase();
    const campaign =
      SEEDED_BONUS_CAMPAIGNS.find((c) => c.code === cleanPromo) ??
      (u.statements.filter((s) => s.type === 'deposit').length === 1 ? SEEDED_BONUS_CAMPAIGNS[0] : null);

    if (campaign && amount >= campaign.minDeposit) {
      bonusAwarded = Math.min(campaign.maxBonus, round2((amount * campaign.matchPct) / 100));
      u.wallet.bonusBalance = round2(u.wallet.bonusBalance + bonusAwarded);
      u.bonusProgress.unshift({
        id: uid('bp'),
        code: campaign.code,
        title: campaign.title,
        bonusAmount: bonusAwarded,
        rolloverRequired: round2(bonusAwarded * campaign.rolloverMultiple),
        rolloverCompleted: 0,
        status: 'active',
        expiresAt: new Date(now + campaign.validDays * 86_400_000).toISOString(),
      });
      this.addStatement(
        u,
        'bonus_credit',
        bonusAwarded,
        u.wallet.balance,
        u.wallet.balance,
        campaign.code,
        `${campaign.title}`
      );
      this.addNotification(
        u,
        'Bonus Imewekwa!',
        `Umepata ${u.currency} ${bonusAwarded.toLocaleString()} kutoka ${campaign.title}.`,
        'bonus'
      );
    }

    this.addNotification(
      u,
      'Amana Imefanikiwa',
      `${u.currency} ${amount.toLocaleString()} imeongezwa kwenye salio lako.`,
      'wallet'
    );
    this.save();
    return { wallet: { ...u.wallet }, bonusAwarded };
  }

  withdraw(amount: number, network: string, accountNumber: string): WalletInfo {
    const u = this.requireUser();
    const limits = this.getCountryLimits(u.country);
    if (!Number.isFinite(amount) || amount < limits.minWithdrawal || amount > limits.maxWithdrawal) {
      throw new Error(`Kiasi cha kutoa lazima kiwe kati ya ${limits.minWithdrawal} na ${limits.maxWithdrawal}`);
    }
    if (amount > u.wallet.balance) {
      throw new Error('Salio halitoshi');
    }
    if (accountNumber.replace(/\D/g, '').length < 7) {
      throw new Error('Weka namba sahihi ya kupokea malipo');
    }

    const before = u.wallet.balance;
    u.wallet.balance = round2(before - amount);
    const vip = this.getVipInfo();
    const limitTzs = u.kyc.kycStatus === 'verified' ? vip.instantWithdrawLimitTzs : 25_000;
    const isInstantApproved = amount <= (u.currency === 'UGX' ? limitTzs * 1.42 : limitTzs);

    const reqId = uid('wd');
    this.db.withdrawals.unshift({
      id: reqId,
      userId: u.id,
      userPhone: u.phone,
      amount: round2(amount),
      network,
      accountNumber,
      status: isInstantApproved ? 'approved' : 'pending',
      createdAt: new Date().toISOString(),
    });
    this.addStatement(
      u,
      'withdrawal',
      -amount,
      before,
      u.wallet.balance,
      reqId,
      `${network} -> ${accountNumber}${isInstantApproved ? ' (Auto-Instant)' : ''}`
    );
    this.addNotification(
      u,
      isInstantApproved ? 'Pesa Imetumwa Papo Hapo!' : 'Ombi la Kutoa Pesa',
      isInstantApproved
        ? `${u.currency} ${amount.toLocaleString()} imetumwa papo hapo (${vip.tier} Instant Payout).`
        : `Ombi la ${u.currency} ${amount.toLocaleString()} kupitia ${network} linasubiri uhakiki.`,
      'wallet'
    );
    this.save();
    return { ...u.wallet };
  }

  claimDepositReference(reference: string, amount: number): WalletInfo {
    const u = this.requireUser();
    const cleanRef = reference.trim().toUpperCase();
    if (!/^[A-Z0-9]{7,16}$/.test(cleanRef)) {
      throw new Error('Weka kumbukumbu sahihi (mf. BH89K2L90Q)');
    }
    if (!Number.isFinite(amount) || amount < 500 || amount > 5_000_000) {
      throw new Error('Kiasi kiwe kati ya 500 na 5,000,000');
    }
    if (u.statements.some((s) => (s.reference || '').toUpperCase() === cleanRef)) {
      throw new Error('Kumbukumbu hii imeshatumika kwenye akaunti yako');
    }
    const before = u.wallet.balance;
    u.wallet.balance = round2(before + amount);
    this.addStatement(u, 'deposit', amount, before, u.wallet.balance, cleanRef, `Manual Ref Claim (${cleanRef})`);
    this.addNotification(u, 'Muamala Umethibitishwa', `Ref ${cleanRef}: +${u.currency} ${amount.toLocaleString()}`, 'wallet');
    this.save();
    return { ...u.wallet };
  }

  switchUserCurrency(target: 'TZS' | 'UGX'): AuthSession {
    const u = this.requireUser();
    if (u.currency === target) {
      return this.db.activeSession!;
    }
    const factor = target === 'UGX' ? CurrencyConverter.TZS_TO_UGX : 1 / CurrencyConverter.TZS_TO_UGX;
    u.currency = target;
    u.country = target === 'UGX' ? 'UG' : 'TZ';
    u.wallet.currency = target;
    u.wallet.country = u.country;
    u.wallet.balance = round2(u.wallet.balance * factor);
    u.wallet.bonusBalance = round2(u.wallet.bonusBalance * factor);
    if (this.db.activeSession) {
      this.db.activeSession = {
        ...this.db.activeSession,
        currency: target,
        country: u.country,
      };
    }
    this.save();
    return this.db.activeSession!;
  }

  getVipInfo() {
    const u = this.activeUser();
    if (!u) return VipTierHelper.computeFromTurnover(0);
    const sportsVol = u.bets.reduce((a, b) => a + b.stake, 0);
    const casinoVol = u.casinoPlays.reduce((a, b) => a + b.stake, 0) + u.aviatorRounds.reduce((a, b) => a + b.stake, 0);
    const extraPts = (u.vipBonusPoints || 0) * 1000;
    return VipTierHelper.computeFromTurnover(sportsVol + casinoVol + extraPts);
  }

  spinDailyLoyaltyWheel(): { segment: (typeof DAILY_SPIN_SEGMENTS)[number]; message: string } {
    const u = this.requireUser();
    const today = new Date().toISOString().slice(0, 10);
    if (u.lastSpinDate === today) {
      throw new Error('Tayari umezungusha gurudumu leo. Rudi kesho!');
    }
    const seg = DAILY_SPIN_SEGMENTS[Math.floor(Math.random() * DAILY_SPIN_SEGMENTS.length)];
    u.lastSpinDate = today;
    if (seg.type === 'freebet') {
      u.vouchers.unshift({
        id: uid('fb'),
        title: 'Daily Wheel Free Bet',
        amount: seg.value,
        minOdds: 1.4,
        minLegs: 2,
        expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        used: false,
        usedAt: null,
      });
    } else if (seg.type === 'bonus') {
      u.wallet.bonusBalance = round2(u.wallet.bonusBalance + seg.value);
    } else if (seg.type === 'vip') {
      u.vipBonusPoints = (u.vipBonusPoints || 0) + seg.value;
    } else if (seg.type === 'cash') {
      const before = u.wallet.balance;
      u.wallet.balance = round2(before + seg.value);
      this.addStatement(u, 'bonus_credit', seg.value, before, u.wallet.balance, 'SPIN-WHEEL', 'Daily Spin Cash Prize');
    }
    this.addNotification(u, 'Daily Spin Wheel', `Matokeo: ${seg.label}`, 'bonus');
    this.save();
    return { segment: seg, message: seg.value > 0 ? `Hongera! Umepata ${seg.label}!` : 'Bahati haikuwa yako leo — jaribu kesho!' };
  }

  getWeeklyCashbackQuote(): { eligible: boolean; netLoss: number; cashbackAmount: number; pct: number; alreadyClaimed: boolean } {
    const u = this.activeUser();
    if (!u) return { eligible: false, netLoss: 0, cashbackAmount: 0, pct: 5, alreadyClaimed: false };
    const weekAgo = Date.now() - 7 * 86_400_000;
    const recentBets = u.bets.filter((b) => Date.parse(b.placedAt) >= weekAgo && b.status !== 'pending');
    const staked = recentBets.reduce((a, b) => a + b.stake, 0);
    const returned = recentBets.reduce((a, b) => a + b.payout, 0);
    const netLoss = Math.max(0, round2(staked - returned));
    const vip = this.getVipInfo();
    const weekKey = new Date().toISOString().slice(0, 10).slice(0, 8);
    const alreadyClaimed = u.lastCashbackClaimWeek === weekKey;
    const cashbackAmount = round2((netLoss * vip.cashbackPct) / 100);
    return {
      eligible: cashbackAmount >= 200 && !alreadyClaimed,
      netLoss,
      cashbackAmount,
      pct: vip.cashbackPct,
      alreadyClaimed,
    };
  }

  claimWeeklyCashback(): number {
    const u = this.requireUser();
    const quote = this.getWeeklyCashbackQuote();
    if (!quote.eligible) throw new Error('Hakuna cashback inayostahili kudaiwa kwa sasa');
    const weekKey = new Date().toISOString().slice(0, 10).slice(0, 8);
    u.lastCashbackClaimWeek = weekKey;
    const before = u.wallet.balance;
    u.wallet.balance = round2(before + quote.cashbackAmount);
    this.addStatement(u, 'bonus_credit', quote.cashbackAmount, before, u.wallet.balance, 'CASHBACK', `Weekly ${quote.pct}% Cashback`);
    this.addNotification(u, 'Weekly Cashback', `Umepokea ${u.currency} ${quote.cashbackAmount.toLocaleString()}!`, 'bonus');
    this.save();
    return quote.cashbackAmount;
  }

  placeJackpotTicket(poolId: string, title: string, stake: number, picks: Record<string, '1' | 'X' | '2'>): string {
    const u = this.requireUser();
    if (stake > u.wallet.balance) throw new Error('Salio halitoshi kuweka Jackpot');
    const before = u.wallet.balance;
    u.wallet.balance = round2(before - stake);
    const id = uid('jp');
    if (!u.jackpotTickets) u.jackpotTickets = [];
    u.jackpotTickets.unshift({ id, poolId, title, stake, picks, createdAt: new Date().toISOString() });
    this.addStatement(u, 'bet_stake', -stake, before, u.wallet.balance, id, `${title} (${Object.keys(picks).length} picks)`);
    this.addNotification(u, 'Tiketi ya Jackpot', `Tiketi #${id} imewekwa kwenye ${title}!`, 'bet');
    this.save();
    return id;
  }

  getJackpotTickets() {
    return this.activeUser()?.jackpotTickets ?? [];
  }

  getBonusProgress(): BonusProgress[] {
    return this.activeUser()?.bonusProgress ?? [];
  }

  releaseBonusToReal(bonusId: string): boolean {
    const u = this.requireUser();
    const b = u.bonusProgress.find((x) => x.id === bonusId);
    if (!b || b.status !== 'active' || b.rolloverCompleted < b.rolloverRequired) return false;
    b.status = 'completed';
    const amt = Math.min(b.bonusAmount, u.wallet.bonusBalance);
    u.wallet.bonusBalance = round2(Math.max(0, u.wallet.bonusBalance - amt));
    const before = u.wallet.balance;
    u.wallet.balance = round2(before + amt);
    this.addStatement(u, 'bonus_credit', amt, before, u.wallet.balance, b.code, 'Bonus converted to real cash');
    this.save();
    return true;
  }

  getStatements(): StatementRow[] {
    return this.activeUser()?.statements ?? [];
  }

  getVouchers(): FreeBetVoucher[] {
    return this.activeUser()?.vouchers ?? [];
  }

  getNotifications(): AppNotification[] {
    return this.activeUser()?.notifications ?? [];
  }

  markAllNotificationsRead() {
    const u = this.activeUser();
    if (!u) return;
    u.notifications.forEach((n) => {
      n.read = true;
    });
    this.save();
  }

  getKyc(): KycInfo {
    const u = this.activeUser();
    if (!u) {
      return {
        kycStatus: 'not_verified',
        docType: null,
        docNumber: null,
        rejectionReason: null,
        submittedAt: null,
        verifiedAt: null,
      };
    }
    return { ...u.kyc };
  }

  submitKyc(docType: string, docNumber: string, frontUri: string, backUri?: string | null): boolean {
    const u = this.requireUser();
    const now = new Date().toISOString();
    u.kyc = {
      kycStatus: 'pending',
      docType,
      docNumber: docNumber.trim(),
      rejectionReason: null,
      submittedAt: now,
      verifiedAt: null,
      frontUri,
      backUri: backUri ?? null,
    };
    u.wallet.kycStatus = 'pending';
    this.addNotification(u, 'Nyaraka za KYC', 'Nyaraka zako zimetumwa kukaguliwa.', 'kyc');
    this.save();
    return true;
  }

  getAgentDashboard(): AgentDashboard {
    const u = this.activeUser();
    if (!u) {
      return {
        isAgent: false,
        promoCode: '',
        referralUrl: null,
        commissionPct: 15,
        registrations: 0,
        depositingUsers: 0,
        commissionPending: 0,
        commissionApproved: 0,
        commissionPaid: 0,
        commissionToday: 0,
        commissionWeek: 0,
        commissionMonth: 0,
      };
    }
    const code = u.agentPromoCode || '';
    const regs = code ? this.db.users.filter((x) => x.referredByPromo === code) : [];
    const depositors = regs.filter((x) => x.statements.some((s) => s.type === 'deposit'));
    return {
      isAgent: Boolean(code),
      promoCode: code,
      referralUrl: code ? `https://winpari.tz/join?promo=${code}` : null,
      commissionPct: 25,
      registrations: regs.length,
      depositingUsers: depositors.length,
      commissionPending: depositors.length * 2500,
      commissionApproved: depositors.length * 1500,
      commissionPaid: 0,
      commissionToday: 0,
      commissionWeek: depositors.length * 2500,
      commissionMonth: depositors.length * 4000,
    };
  }

  activateAgentPromo(customCode?: string): string {
    const u = this.requireUser();
    const code = (customCode || `WIN${u.phone.slice(-4)}`).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    u.agentPromoCode = code;
    this.save();
    return code;
  }

  placeBet(
    stake: number,
    selections: Selection[],
    betMode: BetMode,
    systemK: number | null,
    voucherId: string | null
  ): BetRow {
    const u = this.requireUser();
    if (selections.length === 0) throw new Error('Chagua angalau mechi moja');

    let freeBetAmount = 0;
    let effectiveStake = stake;
    let voucher: FreeBetVoucher | undefined;
    if (voucherId) {
      voucher = u.vouchers.find((v) => v.id === voucherId && !v.used);
      if (!voucher) throw new Error('Free Bet haipatikani tena');
      if (selections.length < voucher.minLegs) {
        throw new Error(`Free Bet inahitaji angalau mechi ${voucher.minLegs}`);
      }
      freeBetAmount = voucher.amount;
      effectiveStake = voucher.amount;
    } else {
      const limits = this.getCountryLimits(u.country);
      if (!Number.isFinite(stake) || stake < limits.minBet || stake > limits.maxBet) {
        throw new Error(`Dau lazima liwe kati ya ${limits.minBet} na ${limits.maxBet}`);
      }
      if (stake > u.wallet.balance) {
        throw new Error('Salio halitoshi');
      }
    }

    const payout =
      betMode === 'SYSTEM' && systemK != null
        ? SystemBetCalculator.calculateSystemPayout(effectiveStake, selections, systemK, DEFAULT_PAYOUT_CONFIG)
        : PayoutCalculator.calculatePayout(
            effectiveStake,
            selections,
            DEFAULT_PAYOUT_CONFIG,
            betMode === 'BET_BUILDER',
            freeBetAmount
          );

    if (voucher) {
      voucher.used = true;
      voucher.usedAt = new Date().toISOString();
    } else {
      const before = u.wallet.balance;
      u.wallet.balance = round2(before - effectiveStake);
      this.addStatement(u, 'bet_stake', -effectiveStake, before, u.wallet.balance, null, `Sportsbook (${selections.length} legs)`);
      u.bonusProgress.forEach((bp) => {
        if (bp.status === 'active') {
          bp.rolloverCompleted = round2(bp.rolloverCompleted + effectiveStake);
        }
      });
    }

    const prefix = TicketCodeHelper.countryPrefix(u.country);
    const betCode = TicketCodeHelper.generateTicketId();
    const verifyCode = TicketCodeHelper.buildVerificationCode(prefix, betCode);
    const legs: BetLeg[] = selections.map((s) => ({
      id: uid('leg'),
      matchId: s.matchId,
      matchLabel: s.matchLabel,
      marketName: s.marketName,
      selectionLabel: s.label,
      price: s.price,
      result: 'pending',
    }));

    const bet: BetRow = {
      id: uid('bet'),
      betCode,
      verificationCode: verifyCode,
      countryPrefix: prefix,
      holderLabel: TicketCodeHelper.maskPhone(u.phone),
      status: 'pending',
      stake: effectiveStake,
      totalOdds: round2(payout.totalOdds),
      potentialPayout: payout.rawPayout,
      bonusPct: payout.bonusPct,
      winBonus: payout.winBonus,
      taxRate: payout.taxRate,
      taxAmount: payout.tax,
      finalPayout: payout.payout,
      payout: 0,
      betMode,
      systemK,
      freeBetAmount,
      cashedOutAmount: null,
      placedAt: new Date().toISOString(),
      settledAt: null,
      legs,
    };

    u.bets.unshift(bet);
    this.addNotification(
      u,
      `Tiketi #${betCode}`,
      `Imewekwa kwa mafanikio! Verify Code: ${verifyCode}`,
      'bet'
    );
    this.save();
    return bet;
  }

  getBets(): BetRow[] {
    return this.activeUser()?.bets ?? [];
  }

  getBetById(id: string): BetRow | null {
    return this.activeUser()?.bets.find((b) => b.id === id) ?? null;
  }

  cashoutBet(betId: string, amount: number, fractionPct = 100): BetRow {
    const u = this.requireUser();
    const bet = u.bets.find((b) => b.id === betId);
    if (!bet || bet.status !== 'pending') throw new Error('Cash Out haipatikani');

    const pct = Math.min(100, Math.max(10, Math.round(fractionPct)));
    const receiveAmount = round2((amount * pct) / 100);
    if (receiveAmount <= 0) throw new Error('Kiasi si sahihi');

    const before = u.wallet.balance;
    u.wallet.balance = round2(before + receiveAmount);

    if (pct < 100) {
      const remainRatio = (100 - pct) / 100;
      bet.stake = round2(bet.stake * remainRatio);
      bet.potentialPayout = round2(bet.potentialPayout * remainRatio);
      bet.winBonus = round2(bet.winBonus * remainRatio);
      bet.taxAmount = round2(bet.taxAmount * remainRatio);
      bet.finalPayout = round2(bet.finalPayout * remainRatio);
      bet.partialCashoutsTotal = round2((bet.partialCashoutsTotal || 0) + receiveAmount);
      this.addStatement(u, 'cashout', receiveAmount, before, u.wallet.balance, bet.betCode, `Partial Cash Out ${pct}% #${bet.betCode}`);
      this.addNotification(u, `Partial Cash Out #${bet.betCode}`, `Umepokea ${u.currency} ${receiveAmount.toLocaleString()} (${pct}%).`, 'win');
    } else {
      bet.status = 'cashed_out';
      bet.cashedOutAmount = round2((bet.partialCashoutsTotal || 0) + receiveAmount);
      bet.payout = round2(bet.cashedOutAmount);
      bet.settledAt = new Date().toISOString();
      this.addStatement(u, 'cashout', receiveAmount, before, u.wallet.balance, bet.betCode, `Cash Out #${bet.betCode}`);
      this.addNotification(u, `Cash Out #${bet.betCode}`, `Umepokea ${u.currency} ${receiveAmount.toLocaleString()}.`, 'win');
    }

    this.save();
    return { ...bet };
  }

  setAutoCashoutTarget(betId: string, targetAmount: number | null): BetRow {
    const u = this.requireUser();
    const bet = u.bets.find((b) => b.id === betId);
    if (!bet || bet.status !== 'pending') throw new Error('Tiketi haipo tena');
    bet.autoCashoutTarget = targetAmount && targetAmount > 0 ? round2(targetAmount) : null;
    this.save();
    return { ...bet };
  }

  verifyBetByCode(code: string): VerifiedBetSlip | null {
    const clean = code.trim().toUpperCase();
    for (const u of this.db.users) {
      const b = u.bets.find(
        (x) =>
          x.verificationCode.toUpperCase() === clean ||
          (x.betCode || '').toUpperCase() === clean
      );
      if (b) {
        return {
          ticketId: b.betCode || b.id.slice(0, 8),
          verificationCode: b.verificationCode,
          countryCode: b.countryPrefix,
          countryName: TicketCodeHelper.countryNameFromPrefix(b.countryPrefix),
          holderLabel: b.holderLabel,
          status: b.status,
          stake: b.stake,
          totalOdds: b.totalOdds,
          winBonus: b.winBonus,
          taxAmount: b.taxAmount,
          finalPayout: b.finalPayout,
          payout: b.payout,
          betMode: b.betMode,
          freeBetAmount: b.freeBetAmount,
          placedAt: b.placedAt,
          settledAt: b.settledAt,
          legs: b.legs,
        };
      }
    }
    return null;
  }

  createBookingCode(selections: Selection[], stake: number, saveToAccount: boolean): string {
    const code = TicketCodeHelper.generateTicketId();
    this.db.bookingRegistry[code] = { stake, selections: [...selections] };
    const u = this.activeUser();
    if (u && saveToAccount) {
      u.savedSlips.unshift({
        id: uid('slip'),
        name: `Mkeka ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        code,
        stake,
        createdAt: new Date().toISOString(),
        selections: [...selections],
      });
    }
    this.save();
    return code;
  }

  loadBookingCode(code: string): { stake: number; selections: Selection[] } | null {
    const clean = code.trim().toUpperCase().replace('WINPARI:BOOK:', '');
    return this.db.bookingRegistry[clean] ?? null;
  }

  getSavedSlips(): SavedSlip[] {
    return this.activeUser()?.savedSlips ?? [];
  }

  deleteSavedSlip(id: string) {
    const u = this.activeUser();
    if (!u) return;
    u.savedSlips = u.savedSlips.filter((s) => s.id !== id);
    this.save();
  }

  refreshLiveOddsForSelections(selections: Selection[]): Selection[] {
    const byOddId = new Map<string, number>();
    for (const m of this.getMatches()) {
      for (const mk of m.markets) {
        for (const o of mk.odds) {
          byOddId.set(o.id, o.price);
        }
      }
    }
    return selections.map((s) => ({
      ...s,
      price: byOddId.get(s.oddId) ?? s.price,
    }));
  }

  // Aviator / Crash
  generateCrashPoint(): number {
    const r = Math.random();
    if (r < 0.04) return 1.05;
    const raw = 0.96 / (1.0 - r);
    return Math.round(Math.min(18.5, Math.max(1.12, raw)) * 100) / 100;
  }

  aviatorStart(stake: number): { round: AviatorRound; crashPoint: number } {
    const u = this.requireUser();
    if (stake < 100 || stake > u.wallet.balance) {
      throw new Error('Dau si sahihi au salio halitoshi');
    }
    const before = u.wallet.balance;
    u.wallet.balance = round2(before - stake);
    const id = uid('av');
    const crashPoint = this.generateCrashPoint();
    const round: AviatorRound = {
      id,
      stake,
      cashoutMultiplier: null,
      crashPoint,
      payout: 0,
      status: 'flying',
      serverSeedHash: AviatorLogic.fairHash(id, crashPoint),
      createdAt: new Date().toISOString(),
    };
    u.aviatorRounds.unshift(round);
    this.addStatement(u, 'aviator_stake', -stake, before, u.wallet.balance, id, 'Aviator stake');
    this.save();
    return { round, crashPoint };
  }

  aviatorCashout(roundId: string, mult: number): AviatorRound {
    const u = this.requireUser();
    const r = u.aviatorRounds.find((x) => x.id === roundId);
    if (!r || r.status !== 'flying') throw new Error('Round haipatikani');
    const payout = Math.min(50_000_000, round2(r.stake * mult));
    r.status = 'cashed';
    r.cashoutMultiplier = mult;
    r.payout = payout;
    const before = u.wallet.balance;
    u.wallet.balance = round2(before + payout);
    this.addStatement(u, 'aviator_win', payout, before, u.wallet.balance, roundId, `Aviator @${mult.toFixed(2)}x`);
    this.save();
    return { ...r };
  }

  aviatorMarkCrashed(roundId: string, crashPoint: number) {
    const u = this.activeUser();
    if (!u) return;
    const r = u.aviatorRounds.find((x) => x.id === roundId);
    if (r && r.status === 'flying') {
      r.status = 'crashed';
      r.crashPoint = crashPoint;
      this.save();
    }
  }

  getAviatorRounds(): AviatorRound[] {
    return this.activeUser()?.aviatorRounds ?? [];
  }

  // Casino
  getCasinoHistory(): CasinoPlayRecord[] {
    return this.activeUser()?.casinoPlays ?? [];
  }

  private recordCasino(
    u: StoredUserRecord,
    gameId: string,
    gameName: string,
    stake: number,
    multiplier: number,
    payout: number,
    outcome: 'win' | 'loss' | 'push',
    summary: string
  ) {
    u.casinoPlays.unshift({
      id: uid('cas'),
      gameId,
      gameName,
      stake,
      multiplier,
      payout,
      outcome,
      summary,
      createdAt: new Date().toISOString(),
    });
    if (u.casinoPlays.length > 80) u.casinoPlays.length = 80;
  }

  playCasinoSlots(gameId: string, gameName: string, stake: number): SlotSpinResult {
    const u = this.requireUser();
    if (stake < 100 || stake > u.wallet.balance) throw new Error('Salio halitoshi');
    const b1 = u.wallet.balance;
    u.wallet.balance = round2(b1 - stake);
    this.addStatement(u, 'casino_stake', -stake, b1, u.wallet.balance, gameId, gameName);

    const result = CasinoGameLogic.spinSlot(gameId, stake);
    if (result.payout > 0) {
      const b2 = u.wallet.balance;
      u.wallet.balance = round2(b2 + result.payout);
      this.addStatement(u, 'casino_win', result.payout, b2, u.wallet.balance, gameId, `${gameName} (${result.multiplier}x)`);
    }
    this.recordCasino(
      u,
      gameId,
      gameName,
      stake,
      result.multiplier,
      result.payout,
      result.payout > 0 ? 'win' : 'loss',
      result.summary
    );
    this.save();
    return result;
  }

  playCasinoRoulette(bets: RouletteChipBet[]): RouletteSpinResult {
    const u = this.requireUser();
    const totalStake = bets.reduce((s, b) => s + b.amount, 0);
    if (totalStake < 100 || totalStake > u.wallet.balance) throw new Error('Salio halitoshi');

    const b1 = u.wallet.balance;
    u.wallet.balance = round2(b1 - totalStake);
    this.addStatement(u, 'casino_stake', -totalStake, b1, u.wallet.balance, 'cg-roulette', 'Speed Roulette');

    const winningNumber = Math.floor(Math.random() * 37);
    const color = CasinoGameLogic.rouletteColor(winningNumber);
    let payout = 0;
    for (const bet of bets) {
      const mult = CasinoGameLogic.evaluateRouletteBetMultiplier(bet.target, winningNumber);
      if (mult > 0) payout += bet.amount * mult;
    }
    payout = round2(payout);
    if (payout > 0) {
      const b2 = u.wallet.balance;
      u.wallet.balance = round2(b2 + payout);
      this.addStatement(u, 'casino_win', payout, b2, u.wallet.balance, 'cg-roulette', `Roulette #${winningNumber} (${color})`);
    }
    const mult = totalStake > 0 ? round2(payout / totalStake) : 0;
    this.recordCasino(
      u,
      'cg-roulette',
      'Speed Roulette',
      totalStake,
      mult,
      payout,
      payout > 0 ? 'win' : 'loss',
      `Number ${winningNumber} (${color})`
    );
    this.save();
    return { winningNumber, color, totalStake, payout, won: payout > 0 };
  }

  playCasinoWheel(riskMode: string, stake: number): WheelSpinResult {
    const u = this.requireUser();
    if (stake < 100 || stake > u.wallet.balance) throw new Error('Salio halitoshi');

    const b1 = u.wallet.balance;
    u.wallet.balance = round2(b1 - stake);
    this.addStatement(u, 'casino_stake', -stake, b1, u.wallet.balance, 'cg-wheel', 'Mega Wheel TZ');

    const segments = CasinoGameLogic.wheelSegments(riskMode);
    const idx = Math.floor(Math.random() * segments.length);
    const seg = segments[idx];
    const payout = round2(stake * seg.multiplier);
    if (payout > 0) {
      const b2 = u.wallet.balance;
      u.wallet.balance = round2(b2 + payout);
      this.addStatement(u, 'casino_win', payout, b2, u.wallet.balance, 'cg-wheel', `Mega Wheel ${seg.label}`);
    }
    this.recordCasino(
      u,
      'cg-wheel',
      'Mega Wheel TZ',
      stake,
      seg.multiplier,
      payout,
      payout > 0 ? 'win' : 'loss',
      `Landed ${seg.label} (${riskMode})`
    );
    this.save();
    return { segmentIndex: idx, multiplier: seg.multiplier, segmentLabel: seg.label, stake, payout };
  }

  debitCasinoStake(gameId: string, gameName: string, stake: number): boolean {
    const u = this.requireUser();
    if (stake <= 0 || stake > u.wallet.balance) return false;
    const b1 = u.wallet.balance;
    u.wallet.balance = round2(b1 - stake);
    this.addStatement(u, 'casino_stake', -stake, b1, u.wallet.balance, gameId, gameName);
    this.save();
    return true;
  }

  finishCasinoBlackjack(stake: number, payout: number, outcome: 'win' | 'loss' | 'push', summary: string) {
    const u = this.requireUser();
    if (payout > 0) {
      const b1 = u.wallet.balance;
      u.wallet.balance = round2(b1 + payout);
      this.addStatement(u, 'casino_win', payout, b1, u.wallet.balance, 'cg-blackjack', summary);
    }
    const mult = stake > 0 ? round2(payout / stake) : 0;
    this.recordCasino(u, 'cg-blackjack', 'Blackjack Classic', stake, mult, payout, outcome, summary);
    this.save();
  }

  // Virtuals
  getVirtualBets(): VirtualBetRecord[] {
    return this.activeUser()?.virtualBets ?? [];
  }

  placeVirtualBet(
    season: number,
    matchday: number,
    fixtureId: string,
    matchLabel: string,
    pickLabel: string,
    odds: number,
    stake: number
  ): VirtualBetRecord {
    const u = this.requireUser();
    if (stake < 100 || stake > u.wallet.balance) throw new Error('Salio halitoshi');
    const b1 = u.wallet.balance;
    u.wallet.balance = round2(b1 - stake);
    this.addStatement(u, 'bet_stake', -stake, b1, u.wallet.balance, fixtureId, `Virtual ${matchLabel} (${pickLabel})`);

    const rec: VirtualBetRecord = {
      id: uid('vb'),
      season,
      matchday,
      fixtureId,
      matchLabel,
      pickLabel,
      odds,
      stake,
      payout: 0,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    u.virtualBets.unshift(rec);
    this.save();
    return rec;
  }

  settleVirtualFixtures(season: number, matchday: number, fixtures: VirtualFixture[]) {
    for (const u of this.db.users) {
      for (const vb of u.virtualBets) {
        if (vb.status !== 'pending' || vb.season !== season || vb.matchday !== matchday) continue;
        const fx = fixtures.find((f) => f.id === vb.fixtureId);
        if (!fx) continue;
        const hg = fx.homeGoals;
        const ag = fx.awayGoals;
        let won = false;
        if (vb.pickLabel === '1') won = hg > ag;
        else if (vb.pickLabel === 'X') won = hg === ag;
        else if (vb.pickLabel === '2') won = ag > hg;
        else if (vb.pickLabel === 'Over 2.5') won = hg + ag >= 3;
        else if (vb.pickLabel === 'GG') won = hg > 0 && ag > 0;

        if (won) {
          vb.status = 'won';
          vb.payout = round2(vb.stake * vb.odds);
          const before = u.wallet.balance;
          u.wallet.balance = round2(before + vb.payout);
          this.addStatement(u, 'bet_win', vb.payout, before, u.wallet.balance, vb.id, `Virtual Win ${vb.matchLabel}`);
        } else {
          vb.status = 'lost';
        }
      }
    }
    this.save();
  }

  // Live Ticker & Match Settlement (only simulates local fallback/admin matches; real feeds update from /api/feeds/sportsbook)
  tickLiveMatchesAndSettle(): { goalScored: boolean; changed: boolean } {
    const now = Date.now();
    let goalScored = false;
    let changed = false;

    for (const m of this.db.matches) {
      if (!m.id.startsWith('m-')) continue;

      if (m.status === 'scheduled') {
        const ko = Date.parse(m.kickoff);
        if (!Number.isNaN(ko) && ko <= now) {
          m.status = 'live';
          m.liveMinute = 1;
          m.livePeriod = '1H';
          changed = true;
        }
      } else if (m.status === 'live') {
        const min = (m.liveMinute ?? 1) + 1;
        m.liveMinute = min;
        m.livePeriod = min > 45 ? '2H' : '1H';
        changed = true;

        if (Math.random() < 0.085) {
          goalScored = true;
          const homeScored = Math.random() < 0.54;
          if (homeScored) m.homeScore += 1;
          else m.awayScore += 1;

          const ev: MatchEvent = {
            id: uid('ev'),
            minute: min,
            type: 'goal',
            team: homeScored ? 'home' : 'away',
            playerName: homeScored ? `${m.home.shortName || 'Home'} #9` : `${m.away.shortName || 'Away'} #10`,
            detail: 'Live Goal',
          };
          if (m.stats) {
            m.stats.events.unshift(ev);
          }
        }

        for (const mk of m.markets) {
          for (const o of mk.odds) {
            const delta = (Math.random() - 0.5) * 0.06;
            o.price = round2(Math.min(18, Math.max(1.04, o.price + delta)));
          }
        }

        if (min >= 90) {
          m.status = 'finished';
          this.settleBetsForMatch(m);
        }
      }
    }

    // Check 2-Up Early Payout (#2) & Auto-Cashout triggers (#4) on live matches
    const liveMap = new Map<string, MatchRow>();
    for (const m of this.getMatches()) {
      liveMap.set(m.id, m);
    }
    for (const u of this.db.users) {
      for (const bet of u.bets) {
        if (bet.status !== 'pending') continue;
        let betChanged = false;
        for (const leg of bet.legs) {
          if (leg.result !== 'pending') continue;
          const lm = liveMap.get(leg.matchId);
          if (lm && lm.status === 'live' && TwoUpHelper.triggersEarlyPayout(leg.marketName, leg.selectionLabel, lm.homeScore, lm.awayScore)) {
            leg.result = 'won';
            leg.earlyPayout2Up = true;
            betChanged = true;
            this.addNotification(u, `2-UP Early Payout!`, `${leg.matchLabel} imetimia uongozi wa magoli 2!`, 'win');
          }
        }
        if (betChanged) {
          this.finalizeBetIfComplete(u, bet);
          changed = true;
        }
        if (bet.status === 'pending' && bet.autoCashoutTarget && bet.autoCashoutTarget > 0) {
          const q = CashoutHelper.quoteForBet(bet, liveMap);
          if (q.eligible && q.amount >= bet.autoCashoutTarget) {
            bet.status = 'cashed_out';
            bet.cashedOutAmount = round2((bet.partialCashoutsTotal || 0) + q.amount);
            bet.payout = bet.cashedOutAmount;
            bet.settledAt = new Date().toISOString();
            const before = u.wallet.balance;
            u.wallet.balance = round2(before + q.amount);
            this.addStatement(u, 'cashout', q.amount, before, u.wallet.balance, bet.betCode, `Auto Cash Out #${bet.betCode}`);
            this.addNotification(u, `Auto Cash Out #${bet.betCode}`, `Imefunga kiotomatiki @ ${u.currency} ${q.amount.toLocaleString()}!`, 'win');
            changed = true;
          }
        }
      }
    }

    if (changed) this.save();
    return { goalScored, changed };
  }

  private settleBetsForMatch(match: MatchRow): boolean {
    let anySettled = false;
    for (const u of this.db.users) {
      for (const bet of u.bets) {
        if (bet.status !== 'pending') continue;
        let touched = false;
        for (const leg of bet.legs) {
          if (leg.matchId === match.id && leg.result === 'pending') {
            touched = true;
            leg.result = this.evaluateLegResult(leg.marketName, leg.selectionLabel, match) ? 'won' : 'lost';
          }
        }
        if (touched) {
          anySettled = true;
          this.finalizeBetIfComplete(u, bet);
        }
      }
    }
    return anySettled;
  }

  private evaluateLegResult(marketName: string, label: string, m: MatchRow): boolean {
    const hs = m.homeScore;
    const as = m.awayScore;
    const total = hs + as;
    const l = label.trim().toLowerCase();
    if (l === '1') return hs > as;
    if (l === 'x') return hs === as;
    if (l === '2') return as > hs;
    if (l === '1x') return hs >= as;
    if (l === 'x2') return as >= hs;
    if (l === '12') return hs !== as;
    if (l === 'dnb 1') return hs >= as;
    if (l === 'dnb 2') return as >= hs;
    if (l.includes('over 2.5')) return total >= 3;
    if (l.includes('under 2.5')) return total <= 2;
    if (l.includes('over 1.5')) return total >= 2;
    if (l.includes('under 1.5')) return total <= 1;
    if (l.includes('gg') || l.includes('yes')) return hs > 0 && as > 0;
    if (l.includes('ng') || l.includes('no')) return hs === 0 || as === 0;
    if (marketName.toLowerCase().includes('total')) return total >= 2;
    return hs >= as;
  }

  private finalizeBetIfComplete(u: StoredUserRecord, bet: BetRow) {
    if (bet.legs.some((l) => l.result === 'lost')) {
      // If all legs have finished and Cut-1 insurance qualifies, award 100% Free Bet refund (#29)
      const allResolved = bet.legs.every((l) => l.result !== 'pending');
      if (allResolved && !bet.cut1Refunded && Cut1Helper.shouldTriggerRefund(bet.legs)) {
        bet.cut1Refunded = true;
        u.vouchers.unshift({
          id: uid('fb-c1'),
          title: `Cut-1 Insurance (#${bet.betCode})`,
          amount: bet.stake,
          minOdds: 1.35,
          minLegs: 2,
          expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
          used: false,
          usedAt: null,
        });
        this.addNotification(
          u,
          `Cut-1 Insurance #${bet.betCode}!`,
          `Umekosa mechi 1 tu! Umerejeshewa ${u.currency} ${bet.stake.toLocaleString()} kama Free Bet!`,
          'bonus'
        );
      } else {
        this.addNotification(u, `Tiketi #${bet.betCode}`, 'Bahati mbaya, tiketi haijashinda.', 'bet');
      }
      bet.status = 'lost';
      bet.payout = 0;
      bet.settledAt = new Date().toISOString();
      return;
    }
    if (bet.legs.every((l) => l.result === 'won' || l.result === 'void')) {
      bet.status = 'won';
      bet.payout = bet.finalPayout;
      bet.settledAt = new Date().toISOString();
      const before = u.wallet.balance;
      u.wallet.balance = round2(before + bet.payout);
      this.addStatement(u, 'bet_win', bet.payout, before, u.wallet.balance, bet.betCode, `Won #${bet.betCode}`);
      this.addNotification(
        u,
        `USHINDI #${bet.betCode}!`,
        `Hongera! Umeshinda ${u.currency} ${bet.payout.toLocaleString()}.`,
        'win'
      );
    }
  }

  // Admin Console
  private requireAdmin() {
    if (!isSessionAdmin(this.db.activeSession)) {
      throw new Error('Ruhusa ya Admin pekee');
    }
  }

  adminOverview(): AdminOverview {
    this.requireAdmin();
    let totalBets = 0;
    let pendingBets = 0;
    let pendingKyc = 0;
    let totalDeposits = 0;
    let totalWithdrawals = 0;
    let totalStaked = 0;
    let totalPaidOut = 0;
    let aviatorStaked = 0;
    let aviatorPaidOut = 0;
    let casinoStaked = 0;
    let casinoPaidOut = 0;

    for (const u of this.db.users) {
      if (u.kyc.kycStatus === 'pending') pendingKyc++;
      totalBets += u.bets.length;
      for (const b of u.bets) {
        if (b.status === 'pending') pendingBets++;
        totalStaked += b.stake;
        totalPaidOut += b.payout;
      }
      for (const st of u.statements) {
        if (st.type === 'deposit') totalDeposits += Math.abs(st.amount);
        if (st.type === 'withdrawal') totalWithdrawals += Math.abs(st.amount);
      }
      for (const av of u.aviatorRounds) {
        aviatorStaked += av.stake;
        aviatorPaidOut += av.payout;
      }
      for (const cp of u.casinoPlays) {
        casinoStaked += cp.stake;
        casinoPaidOut += cp.payout;
      }
    }

    return {
      totalUsers: this.db.users.length,
      totalBets,
      pendingBets,
      pendingWithdrawals: this.db.withdrawals.filter((w) => w.status === 'pending').length,
      pendingKyc,
      totalDeposits: round2(totalDeposits),
      totalWithdrawals: round2(totalWithdrawals),
      totalStaked: round2(totalStaked),
      totalPaidOut: round2(totalPaidOut),
      aviatorStaked: round2(aviatorStaked),
      aviatorPaidOut: round2(aviatorPaidOut),
      casinoStaked: round2(casinoStaked),
      casinoPaidOut: round2(casinoPaidOut),
    };
  }

  adminPendingWithdrawals(): AdminWithdrawalRow[] {
    this.requireAdmin();
    return this.db.withdrawals.filter((w) => w.status === 'pending');
  }

  adminResolveWithdrawal(id: string, approve: boolean) {
    this.requireAdmin();
    const w = this.db.withdrawals.find((x) => x.id === id);
    if (!w || w.status !== 'pending') return;
    w.status = approve ? 'approved' : 'rejected';
    const u = this.db.users.find((x) => x.id === w.userId);
    if (u && !approve) {
      const before = u.wallet.balance;
      u.wallet.balance = round2(before + w.amount);
      this.addStatement(u, 'deposit', w.amount, before, u.wallet.balance, w.id, 'Refunded rejected withdrawal');
    }
    this.save();
  }

  adminKycQueue(): AdminKycRow[] {
    this.requireAdmin();
    return this.db.users
      .filter((u) => u.kyc.kycStatus === 'pending')
      .map((u) => ({
        userId: u.id,
        phone: u.phone,
        docType: u.kyc.docType || 'national_id',
        docNumber: u.kyc.docNumber || '',
        frontUri: u.kyc.frontUri || '',
        backUri: u.kyc.backUri || null,
        submittedAt: u.kyc.submittedAt || '',
      }));
  }

  adminReviewKyc(userId: string, approve: boolean, reason?: string) {
    this.requireAdmin();
    const u = this.db.users.find((x) => x.id === userId);
    if (!u) return;
    u.kyc.kycStatus = approve ? 'verified' : 'rejected';
    u.kyc.verifiedAt = approve ? new Date().toISOString() : null;
    u.kyc.rejectionReason = approve ? null : reason || 'Nyaraka hazijakidhi vigezo';
    u.wallet.kycStatus = u.kyc.kycStatus;
    this.addNotification(
      u,
      approve ? 'KYC Imethibitishwa' : 'KYC Imekataliwa',
      approve ? 'Akaunti yako imethibitishwa kikamilifu.' : u.kyc.rejectionReason || '',
      'kyc'
    );
    this.save();
  }

  adminUpdateSiteSettings(patch: Partial<SiteSettings>) {
    this.requireAdmin();
    this.db.settings = { ...this.db.settings, ...patch };
    this.save();
  }

  adminForceSettleMatch(matchId: string, homeScore: number, awayScore: number) {
    this.requireAdmin();
    const m = this.remoteMatches.find((x) => x.id === matchId) ?? this.db.matches.find((x) => x.id === matchId);
    if (!m) return;
    m.homeScore = homeScore;
    m.awayScore = awayScore;
    m.status = 'finished';
    this.settleBetsForMatch(m);
    this.save();
  }

  adminGrantFreeBet(phone: string, title: string, amount: number) {
    this.requireAdmin();
    const digits = phone.replace(/\D/g, '');
    const target = this.db.users.find((u) => u.phone.endsWith(digits.slice(-9)));
    if (!target) throw new Error('Mtumiaji hajapatikana');
    target.vouchers.unshift({
      id: uid('fb'),
      title: title || 'VIP Free Bet',
      amount,
      minOdds: 1.4,
      minLegs: 2,
      expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      used: false,
      usedAt: null,
    });
    this.addNotification(target, 'Zawadi ya Free Bet!', `Umepokea Free Bet ya ${target.currency} ${amount.toLocaleString()}!`, 'bonus');
    this.save();
  }

  adminAddFixture(homeName: string, awayName: string, leagueId: string, odd1: number, oddX: number, odd2: number) {
    this.requireAdmin();
    const league = this.db.leagues.find((l) => l.id === leagueId) ?? this.db.leagues[0];
    const id = uid('m-adm');
    const kickoff = new Date(Date.now() + 2 * 3_600_000).toISOString();
    this.db.matches.unshift({
      id,
      kickoff,
      status: 'scheduled',
      homeScore: 0,
      awayScore: 0,
      liveMinute: null,
      livePeriod: null,
      league,
      home: { name: homeName, shortName: homeName.slice(0, 3).toUpperCase() },
      away: { name: awayName, shortName: awayName.slice(0, 3).toUpperCase() },
      markets: [
        {
          id: `${id}-1x2`,
          code: '1X2',
          name: '1X2',
          odds: [
            { id: `${id}-1`, label: '1', price: odd1, status: 'open' },
            { id: `${id}-x`, label: 'X', price: oddX, status: 'open' },
            { id: `${id}-2`, label: '2', price: odd2, status: 'open' },
          ],
        },
      ],
      stats: null,
    });
    this.save();
  }
}

export const localEngine = new LocalBackendEngineImpl();
