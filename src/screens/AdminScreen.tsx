import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Megaphone,
  MessageSquare,
  Send,
  ShieldAlert,
  Sliders,
} from 'lucide-react';
import { localEngine } from '../data/localEngine';
import { readServerToken } from '../data/storage';
import { MoneyFormatter, TimeFormatter } from '../domain/businessLogic';
import { isSessionAdmin } from '../domain/types';
import { useApp } from '../state/AppContext';

interface AdminInsights {
  totalLiabilityTzs: number;
  maxExposureMatchLabel: string;
  maxExposureTzs: number;
  fraudAlerts: Array<{ userId: string; reason: string; severity: 'high' | 'medium' }>;
  promoRoi: Array<{ code: string; redemptions: number; stakeVolumeTzs: number }>;
  recentAudit: Array<{
    id: string;
    matchId: string;
    matchLabel: string;
    score: string;
    betsSettled: number;
    source: 'auto' | 'manual';
    settledAt: string;
  }>;
}

interface AdminControls {
  frozenMatchIds: string[];
  frozenMarkets: string[];
  leagueMarginsPct: Record<string, number>;
  instantWithdrawLimitTzs: number;
}

interface SupportTicketAdminRow {
  id: string;
  userPhone: string;
  subject: string;
  category: string;
  status: 'open' | 'answered' | 'closed';
  messages: Array<{ sender: 'user' | 'agent'; text: string; createdAt: string }>;
  createdAt: string;
}

export const AdminScreen: React.FC = () => {
  const { session, leagues, matches, siteSettings, refreshAll, showToast } = useApp();
  const [homeTeam, setHomeTeam] = useState('');
  const [awayTeam, setAwayTeam] = useState('');
  const [leagueId, setLeagueId] = useState(leagues[0]?.id || 'lg-tz-nbc');
  const [grantPhone, setGrantPhone] = useState('');
  const [grantAmt, setGrantAmt] = useState('2000');
  const [announcementDraft, setAnnouncementDraft] = useState(siteSettings.announcement);

  // Server Insights & Controls state (#41, #42, #43, #45, #46, #48, #49)
  const [insights, setInsights] = useState<AdminInsights | null>(null);
  const [controls, setControls] = useState<AdminControls>({
    frozenMatchIds: [],
    frozenMarkets: [],
    leagueMarginsPct: {},
    instantWithdrawLimitTzs: 50_000,
  });
  const [tickets, setTickets] = useState<SupportTicketAdminRow[]>([]);
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});

  // Scheduled bilingual announcement inputs (#46)
  const [schedSw, setSchedSw] = useState('');
  const [schedEn, setSchedEn] = useState('');

  // Margin override inputs (#42)
  const [marginLeagueId, setMarginLeagueId] = useState(leagues[0]?.id || 'lg-tz-nbc');
  const [marginValue, setMarginValue] = useState('5');

  const loadAdminServerData = useCallback(async () => {
    try {
      const token = readServerToken();
      const [insRes, tktRes] = await Promise.all([
        fetch('/api/admin/insights'),
        fetch('/api/support/tickets?all=1', {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }),
      ]);
      if (insRes.ok) {
        const data = (await insRes.json()) as {
          insights?: AdminInsights;
          controls?: AdminControls;
          supportTickets?: SupportTicketAdminRow[];
        };
        if (data.insights) setInsights(data.insights);
        if (data.controls) setControls(data.controls);
        if (data.supportTickets && !tktRes.ok) setTickets(data.supportTickets);
      }
      if (tktRes.ok) {
        const tData = (await tktRes.json()) as { tickets?: SupportTicketAdminRow[] };
        if (tData.tickets) setTickets(tData.tickets);
      }
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    if (isSessionAdmin(session)) {
      void loadAdminServerData();
    }
  }, [session, loadAdminServerData]);

  if (!isSessionAdmin(session)) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 text-center space-y-3">
        <ShieldAlert className="mx-auto h-10 w-10 text-[#EF4444]" />
        <h1 className="text-lg font-black">Ruhusa ya Admin Pekee</h1>
        <p className="text-xs text-[var(--wp-muted)]">
          Ingia kwa akaunti yenye jukumu la Admin (mf. 0626615508) kuona dashibodi hii.
        </p>
      </div>
    );
  }

  const overview = localEngine.adminOverview();
  const withdrawals = localEngine.adminPendingWithdrawals();
  const kycQueue = localEngine.adminKycQueue();

  const saveControls = async (next: AdminControls, toastMsg: string) => {
    setControls(next);
    try {
      const res = await fetch('/api/admin/controls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      if (res.ok) {
        showToast(toastMsg);
      }
    } catch {
      showToast('Imeshindikana kuhifadhi mipangilio ya server');
    }
  };

  const toggleMatchFreeze = (matchId: string) => {
    const exists = controls.frozenMatchIds.includes(matchId);
    const nextIds = exists
      ? controls.frozenMatchIds.filter((id) => id !== matchId)
      : [...controls.frozenMatchIds, matchId];
    void saveControls(
      { ...controls, frozenMatchIds: nextIds },
      exists ? 'Mechi imefunguliwa (Unfrozen)' : 'Mechi imezuiwa (Frozen)'
    );
  };

  const handlePublishScheduledAnnouncement = async () => {
    if (!schedSw.trim()) return;
    try {
      const res = await fetch('/api/admin/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ textSw: schedSw.trim(), textEn: schedEn.trim() || schedSw.trim() }),
      });
      if (res.ok) {
        setSchedSw('');
        setSchedEn('');
        showToast('Tangazo la moja kwa moja limechapishwa!');
      }
    } catch {
      showToast('Imeshindikana kuchapisha tangazo');
    }
  };

  const handleReplySupportTicket = async (id: string, close = false) => {
    const text = (ticketReplies[id] || '').trim();
    if (!text) return;
    const token = readServerToken();
    try {
      const res = await fetch(`/api/support/tickets/${encodeURIComponent(id)}/reply`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ message: text, asAgent: true, close }),
      });
      const data = (await res.json()) as { ticket?: SupportTicketAdminRow };
      if (res.ok && data.ticket) {
        setTickets((prev) => prev.map((t) => (t.id === id ? data.ticket! : t)));
        setTicketReplies((prev) => ({ ...prev, [id]: '' }));
        showToast('Jibu limetumwa kwa mchezaji!');
      }
    } catch {
      showToast('Imeshindikana kutuma jibu');
    }
  };

  const handleManualSettle = async (m: (typeof matches)[number]) => {
    const hs = Math.max(1, m.homeScore);
    const as = m.awayScore;
    localEngine.adminForceSettleMatch(m.id, hs, as);
    try {
      await fetch('/api/admin/settlement-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          matchId: m.id,
          matchLabel: `${m.home.name} vs ${m.away.name}`,
          score: `${hs}-${as}`,
          betsSettled: 1,
        }),
      });
      await loadAdminServerData();
    } catch {
      // ignore offline
    }
    refreshAll();
    showToast(`Settled ${m.home.name} vs ${m.away.name}`);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4 px-3 py-4 pb-24">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-black">WinPari Admin Console</h1>
        <button
          type="button"
          onClick={() => void loadAdminServerData()}
          className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs font-bold"
        >
          Sync Live Telemetry
        </button>
      </div>

      {/* Overview + Risk Liability Exposure (#41) */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          { k: 'Users', v: String(overview.totalUsers) },
          { k: 'Total Bets', v: `${overview.totalBets} (${overview.pendingBets} pending)` },
          { k: 'Pending WD / KYC', v: `${overview.pendingWithdrawals} / ${overview.pendingKyc}` },
          {
            k: 'Open Liability Exposure',
            v: insights
              ? `TZS ${MoneyFormatter.intComma(insights.totalLiabilityTzs)}`
              : `TZS ${MoneyFormatter.intComma(overview.totalStaked)}`,
          },
        ].map((card) => (
          <div key={card.k} className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3">
            <div className="text-[11px] text-[var(--wp-muted)]">{card.k}</div>
            <div className="mt-1 text-sm font-black">{card.v}</div>
          </div>
        ))}
      </div>

      {insights && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-[#EAB308]/35 bg-[#EAB308]/10 p-3.5 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-black text-[#EAB308]">
              <BarChart3 className="h-4 w-4" />
              Top Single-Match Risk Liability
            </div>
            <div className="font-bold">{insights.maxExposureMatchLabel}</div>
            <div className="text-base font-black">TZS {MoneyFormatter.intComma(insights.maxExposureTzs)}</div>
          </div>

          <div className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-3.5 text-xs space-y-1.5">
            <div className="flex items-center gap-1.5 font-black">
              <AlertTriangle className="h-4 w-4 text-[#F59E0B]" />
              Fraud & Multi-Account Alerts ({insights.fraudAlerts.length})
            </div>
            {insights.fraudAlerts.length === 0 ? (
              <div className="text-[var(--wp-muted)]">Hakuna viashiria vya udanganyifu vilivyopatikana.</div>
            ) : (
              insights.fraudAlerts.slice(0, 3).map((fa, idx) => (
                <div key={`${fa.userId}-${idx}`} className="flex items-center justify-between rounded bg-[var(--wp-bg)] px-2 py-1">
                  <span className="truncate font-bold">{fa.userId}: {fa.reason}</span>
                  <span className={`text-[10px] font-black uppercase ${fa.severity === 'high' ? 'text-[#EF4444]' : 'text-[#F59E0B]'}`}>
                    {fa.severity}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Pending Withdrawals */}
      <div className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-4 space-y-2.5">
        <h2 className="text-sm font-black">Pending Withdrawals ({withdrawals.length})</h2>
        {withdrawals.length === 0 ? (
          <p className="text-xs text-[var(--wp-muted)]">Hakuna maombi yanayosubiri.</p>
        ) : (
          withdrawals.map((w) => (
            <div key={w.id} className="flex items-center justify-between rounded-lg bg-[var(--wp-bg)] p-3 text-xs">
              <div>
                <div className="font-bold">
                  {w.userPhone} · {w.network} ({w.accountNumber})
                </div>
                <div className="font-black text-[var(--wp-gold)]">TZS {MoneyFormatter.tsh(w.amount)}</div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    localEngine.adminResolveWithdrawal(w.id, true);
                    refreshAll();
                    showToast('Withdrawal approved');
                  }}
                  className="rounded bg-[#16A34A] px-2.5 py-1 font-bold text-white"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => {
                    localEngine.adminResolveWithdrawal(w.id, false);
                    refreshAll();
                    showToast('Withdrawal rejected & refunded');
                  }}
                  className="rounded bg-[#EF4444] px-2.5 py-1 font-bold text-white"
                >
                  Reject
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* KYC Queue */}
      <div className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-4 space-y-2.5">
        <h2 className="text-sm font-black">KYC Review Queue ({kycQueue.length})</h2>
        {kycQueue.length === 0 ? (
          <p className="text-xs text-[var(--wp-muted)]">Hakuna KYC zinazosubiri.</p>
        ) : (
          kycQueue.map((k) => (
            <div key={k.userId} className="flex items-center justify-between rounded-lg bg-[var(--wp-bg)] p-3 text-xs">
              <div>
                <div className="font-bold">{k.phone}</div>
                <div className="text-[var(--wp-muted)]">
                  {k.docType} · #{k.docNumber}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    localEngine.adminReviewKyc(k.userId, true);
                    refreshAll();
                    showToast('KYC Approved');
                  }}
                  className="rounded bg-[#16A34A] px-2.5 py-1 font-bold text-white"
                >
                  Verify
                </button>
                <button
                  type="button"
                  onClick={() => {
                    localEngine.adminReviewKyc(k.userId, false, 'Picha haiko wazi');
                    refreshAll();
                    showToast('KYC Rejected');
                  }}
                  className="rounded bg-[#EF4444] px-2.5 py-1 font-bold text-white"
                >
                  Reject
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Sportsbook Risk Controls: Freeze Markets & League Margin (#42) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-4 space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-sm font-black">
            <Sliders className="h-4 w-4 text-[#EAB308]" />
            League Margin & Instant WD Controls
          </h3>
          <div className="flex gap-2">
            <select
              value={marginLeagueId}
              onChange={(e) => setMarginLeagueId(e.target.value)}
              className="flex-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-2.5 py-2 text-xs"
            >
              {leagues.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
            <input
              type="number"
              value={marginValue}
              onChange={(e) => setMarginValue(e.target.value)}
              className="w-20 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-2 py-2 text-xs font-bold"
              title="Margin %"
            />
            <button
              type="button"
              onClick={() =>
                void saveControls(
                  {
                    ...controls,
                    leagueMarginsPct: {
                      ...controls.leagueMarginsPct,
                      [marginLeagueId]: Math.max(0, Math.min(20, Number(marginValue) || 5)),
                    },
                  },
                  'League margin imewekwa'
                )
              }
              className="rounded-lg bg-[#16A34A] px-3 py-2 text-xs font-bold text-white"
            >
              Set %
            </button>
          </div>
          <div className="text-[11px] text-[var(--wp-muted)]">
            Frozen Matches: {controls.frozenMatchIds.length} · Instant WD Base Limit: TZS{' '}
            {MoneyFormatter.intComma(controls.instantWithdrawLimitTzs)}
          </div>
        </div>

        {/* Promo ROI (#45) */}
        <div className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-4 space-y-2">
          <h3 className="text-sm font-black">Promo Code ROI Analytics</h3>
          {!insights || insights.promoRoi.length === 0 ? (
            <p className="text-xs text-[var(--wp-muted)]">Hakuna promo zilizotumika bado.</p>
          ) : (
            <div className="space-y-1.5 text-xs">
              {insights.promoRoi.slice(0, 4).map((p) => (
                <div key={p.code} className="flex items-center justify-between rounded bg-[var(--wp-bg)] px-2.5 py-1.5">
                  <span className="font-black text-[#EAB308]">{p.code}</span>
                  <span>{p.redemptions} users · TZS {MoneyFormatter.intComma(p.stakeVolumeTzs)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick Actions: Add Fixture, Grant Free Bet, Site Announcement & Scheduler (#46) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-4 space-y-2.5">
          <h3 className="text-sm font-black">Ongeza Mechi Mpya</h3>
          <select
            value={leagueId}
            onChange={(e) => setLeagueId(e.target.value)}
            className="w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2 text-xs"
          >
            {leagues.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={homeTeam}
            onChange={(e) => setHomeTeam(e.target.value)}
            placeholder="Timu ya Nyumbani"
            className="w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={awayTeam}
            onChange={(e) => setAwayTeam(e.target.value)}
            placeholder="Timu ya Ugenini"
            className="w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2 text-xs"
          />
          <button
            type="button"
            onClick={() => {
              if (!homeTeam.trim() || !awayTeam.trim()) return;
              localEngine.adminAddFixture(homeTeam.trim(), awayTeam.trim(), leagueId, 1.95, 3.25, 3.6);
              setHomeTeam('');
              setAwayTeam('');
              refreshAll();
              showToast('Mechi imeongezwa!');
            }}
            className="w-full rounded-lg bg-[#16A34A] py-2 text-xs font-black text-white"
          >
            Add Fixture
          </button>
        </div>

        <div className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-4 space-y-2.5">
          <h3 className="text-sm font-black">Grant Free Bet & Announcement</h3>
          <div className="flex gap-2">
            <input
              type="tel"
              value={grantPhone}
              onChange={(e) => setGrantPhone(e.target.value)}
              placeholder="Simu (mf. 0712...)"
              className="flex-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2 text-xs"
            />
            <input
              type="number"
              value={grantAmt}
              onChange={(e) => setGrantAmt(e.target.value)}
              className="w-24 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-2 py-2 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              try {
                localEngine.adminGrantFreeBet(grantPhone, 'Admin VIP Free Bet', Number(grantAmt) || 1000);
                refreshAll();
                showToast('Free Bet imetumwa!');
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Imeshindikana');
              }
            }}
            className="w-full rounded-lg bg-[#EAB308] py-2 text-xs font-black text-[#2D1B06]"
          >
            Grant Free Bet
          </button>

          <input
            type="text"
            value={announcementDraft}
            onChange={(e) => setAnnouncementDraft(e.target.value)}
            className="w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2 text-xs"
          />
          <button
            type="button"
            onClick={() => {
              localEngine.adminUpdateSiteSettings({ announcement: announcementDraft });
              refreshAll();
              showToast('Announcement updated');
            }}
            className="w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface-variant)] py-2 text-xs font-bold"
          >
            Update Local Banner
          </button>
        </div>
      </div>

      {/* Bilingual Announcement Scheduler (#46) */}
      <div className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-4 space-y-2.5">
        <h3 className="flex items-center gap-1.5 text-sm font-black">
          <Megaphone className="h-4 w-4 text-[#EAB308]" />
          Chapisha Tangazo la Moja kwa Moja (Live SSE Banner)
        </h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            value={schedSw}
            onChange={(e) => setSchedSw(e.target.value)}
            placeholder="Swahili announcement…"
            className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={schedEn}
            onChange={(e) => setSchedEn(e.target.value)}
            placeholder="English announcement…"
            className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2 text-xs"
          />
        </div>
        <button
          type="button"
          onClick={() => void handlePublishScheduledAnnouncement()}
          className="rounded-lg bg-[#EAB308] px-4 py-2 text-xs font-black text-[#2D1B06]"
        >
          Broadcast Announcement
        </button>
      </div>

      {/* Live Support Ticket Reply Queue (#48) */}
      <div className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-4 space-y-2.5">
        <h3 className="flex items-center gap-1.5 text-sm font-black">
          <MessageSquare className="h-4 w-4 text-[#22C55E]" />
          Customer Support Queue ({tickets.length})
        </h3>
        {tickets.length === 0 ? (
          <p className="text-xs text-[var(--wp-muted)]">Hakuna tiketi za msaada kwa sasa.</p>
        ) : (
          <div className="space-y-2">
            {tickets.slice(0, 6).map((t) => (
              <div key={t.id} className="rounded-lg bg-[var(--wp-bg)] p-3 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-black">#{t.id} · {t.subject} ({t.userPhone})</span>
                  <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] uppercase">{t.status}</span>
                </div>
                <div className="text-[11px] text-[var(--wp-muted)]">
                  {t.messages[t.messages.length - 1]?.text}
                </div>
                {t.status !== 'closed' && (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={ticketReplies[t.id] || ''}
                      onChange={(e) => setTicketReplies((prev) => ({ ...prev, [t.id]: e.target.value }))}
                      placeholder="Jibu mteja…"
                      className="flex-1 rounded border border-[var(--wp-border)] bg-[var(--wp-surface)] px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleReplySupportTicket(t.id, false)}
                      className="inline-flex items-center gap-1 rounded bg-[#16A34A] px-3 py-1.5 font-bold text-white"
                    >
                      <Send className="h-3 w-3" />
                      Reply
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Quick Force Settle & Freeze Controls (#42, #49) */}
      <div className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-4 space-y-2">
        <h3 className="text-sm font-black">Match Controls (Freeze Odds / Force Settle)</h3>
        <div className="space-y-2">
          {matches
            .filter((m) => m.status !== 'finished')
            .slice(0, 6)
            .map((m) => {
              const frozen = controls.frozenMatchIds.includes(m.id);
              return (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--wp-bg)] p-2.5 text-xs">
                  <span className="font-bold">
                    {m.home.name} {m.homeScore}-{m.awayScore} {m.away.name}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => toggleMatchFreeze(m.id)}
                      className={`rounded px-2.5 py-1 font-bold ${
                        frozen ? 'bg-[#F59E0B] text-black' : 'border border-[var(--wp-border)] bg-[var(--wp-surface)]'
                      }`}
                    >
                      {frozen ? 'Unfreeze' : 'Freeze Odds'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleManualSettle(m)}
                      className="rounded bg-[#16A34A] px-2.5 py-1 font-bold text-white"
                    >
                      Settle Home Win
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      </div>

      {/* Official Settlement Audit Log (#49) */}
      {insights && insights.recentAudit.length > 0 && (
        <div className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-4 space-y-2">
          <h3 className="flex items-center gap-1.5 text-sm font-black">
            <CheckCircle2 className="h-4 w-4 text-[#22C55E]" />
            Official Settlement Audit Log
          </h3>
          <div className="divide-y divide-[var(--wp-border)] text-xs">
            {insights.recentAudit.slice(0, 8).map((a) => (
              <div key={a.id} className="flex items-center justify-between py-2">
                <div>
                  <span className="font-bold">{a.matchLabel}</span>{' '}
                  <span className="text-[var(--wp-gold)] font-black">({a.score})</span>
                </div>
                <span className="text-[11px] text-[var(--wp-muted)]">
                  {a.source.toUpperCase()} · {a.betsSettled} bets · {TimeFormatter.statementDate(a.settledAt)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
