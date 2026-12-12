import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Download,
  Loader2,
  Printer,
  RefreshCw,
  Shield,
  Smartphone,
  Sparkles,
  Wallet as WalletIcon,
} from 'lucide-react';
import { localEngine } from '../data/localEngine';
import {
  CountryHelper,
  MoneyFormatter,
  PaymentRouting,
  StatementHelper,
  TimeFormatter,
  getCountryByCode,
} from '../domain/businessLogic';
import { Lang } from '../domain/types';
import { useApp } from '../state/AppContext';

export const WalletScreen: React.FC<{ initialTab?: string }> = ({ initialTab = 'deposit' }) => {
  const {
    session,
    wallet,
    statements,
    bonusProgress,
    limits,
    lang,
    navigate,
    refreshAll,
    showToast,
  } = useApp();
  const sw = lang === Lang.SW;

  const [tab, setTab] = useState<'deposit' | 'withdraw' | 'history' | 'limits'>(
    initialTab === 'withdraw'
      ? 'withdraw'
      : initialTab === 'history'
        ? 'history'
        : initialTab === 'limits'
          ? 'limits'
          : 'deposit'
  );
  const [depAmount, setDepAmount] = useState('5000');
  const [depPromo, setDepPromo] = useState('');
  const [depBusy, setDepBusy] = useState(false);

  // STK Push live tracking (#11)
  const [stkIntent, setStkIntent] = useState<{
    txRef: string;
    amount: number;
    currency: string;
    network: string;
    status: 'pending' | 'completed' | 'failed';
    liveGateway: boolean;
  } | null>(null);
  const stkCreditedRef = useRef<Set<string>>(new Set());

  // Manual Reference Claim (#15)
  const [claimRef, setClaimRef] = useState('');
  const [claimAmount, setClaimAmount] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);

  const [wdAmount, setWdAmount] = useState('5000');
  const [wdNetwork, setWdNetwork] = useState('M-Pesa');
  const [wdAccount, setWdAccount] = useState(session ? CountryHelper.formatDisplayPhone(session.phone) : '');
  const [dailyLimit, setDailyLimit] = useState(limits.dailyDepositLimit ? String(limits.dailyDepositLimit) : '');
  const [weeklyLimit, setWeeklyLimit] = useState(limits.weeklyDepositLimit ? String(limits.weeklyDepositLimit) : '');

  useEffect(() => {
    if (session?.phone) {
      setWdAccount(CountryHelper.formatDisplayPhone(session.phone));
    }
  }, [session?.phone]);

  useEffect(() => {
    setDailyLimit(limits.dailyDepositLimit ? String(limits.dailyDepositLimit) : '');
    setWeeklyLimit(limits.weeklyDepositLimit ? String(limits.weeklyDepositLimit) : '');
  }, [limits.dailyDepositLimit, limits.weeklyDepositLimit]);

  // Poll STK Push status when pending
  useEffect(() => {
    if (!stkIntent || stkIntent.status !== 'pending') return;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/payments/status/${encodeURIComponent(stkIntent.txRef)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { intent?: { status: 'pending' | 'completed' | 'failed' } };
        const nextStatus = data.intent?.status;
        if (!cancelled && nextStatus && nextStatus !== 'pending') {
          setStkIntent((prev) => (prev ? { ...prev, status: nextStatus } : null));
          if (nextStatus === 'completed' && !stkCreditedRef.current.has(stkIntent.txRef)) {
            stkCreditedRef.current.add(stkIntent.txRef);
            try {
              const { bonusAwarded } = localEngine.deposit(stkIntent.amount, depPromo);
              refreshAll();
              showToast(
                bonusAwarded > 0
                  ? `Amana ${session?.currency} ${stkIntent.amount.toLocaleString()} + Bonus ${bonusAwarded.toLocaleString()} imewekwa!`
                  : `Amana ${session?.currency} ${stkIntent.amount.toLocaleString()} imethibitishwa!`
              );
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Hitilafu ya kuongeza salio');
            }
          } else if (nextStatus === 'failed') {
            showToast(sw ? 'Muamala wa STK umeshindwa au umeghairiwa.' : 'STK transaction failed or cancelled.');
          }
        }
      } catch {
        // ignore transient polling errors
      }
    }, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [stkIntent, depPromo, refreshAll, showToast, session?.currency, sw]);

  const country = getCountryByCode(session?.country);
  const countryLimits = localEngine.getCountryLimits(session?.country);
  const routing = useMemo(
    () => PaymentRouting.resolveDepositRouting(session?.phone || '', country),
    [session?.phone, country]
  );

  if (!session) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 text-center space-y-4">
        <WalletIcon className="mx-auto h-10 w-10 text-[var(--wp-gold)]" />
        <h1 className="text-xl font-black">Pochi ya WinPari</h1>
        <p className="text-sm text-[var(--wp-muted)]">Ingia kwenye akaunti kuweka na kutoa pesa papo hapo.</p>
        <button
          type="button"
          onClick={() => navigate('auth?mode=login')}
          className="rounded-xl bg-[var(--wp-primary)] px-6 py-3 text-sm font-extrabold text-white"
        >
          INGIA SASA
        </button>
      </div>
    );
  }

  const vipInfo = localEngine.getVipInfo();
  const cashbackQuote = localEngine.getWeeklyCashbackQuote();
  const instantLimitLocal =
    session.currency === 'UGX'
      ? Math.round(vipInfo.instantWithdrawLimitTzs * 1.42)
      : vipInfo.instantWithdrawLimitTzs;

  const handleStkDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(depAmount);
    if (!Number.isFinite(amt) || amt < countryLimits.minDeposit || amt > countryLimits.maxDeposit) {
      showToast(`Kiasi cha kuweka kiwe kati ya ${countryLimits.minDeposit} na ${countryLimits.maxDeposit}`);
      return;
    }
    setDepBusy(true);
    try {
      const res = await fetch('/api/payments/stk-push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: session.userId,
          phone: session.phone,
          amount: amt,
          currency: session.currency,
          gateway: routing.gatewayLabel,
          network: routing.network.wallet,
        }),
      });
      const data = (await res.json()) as {
        intent?: { txRef: string; status: 'pending' | 'completed' | 'failed' };
        liveGateway?: boolean;
        error?: string;
      };
      if (!res.ok || !data.intent) {
        throw new Error(data.error || 'Imeshindikana kuanzisha STK Push');
      }
      setStkIntent({
        txRef: data.intent.txRef,
        amount: amt,
        currency: session.currency,
        network: routing.network.wallet,
        status: data.intent.status,
        liveGateway: Boolean(data.liveGateway),
      });
      showToast(`STK Push imetumwa (${data.intent.txRef}). Thibitisha kwenye simu yako!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Imeshindikana');
    } finally {
      setDepBusy(false);
    }
  };

  const handleSimulateWebhookConfirm = async () => {
    if (!stkIntent) return;
    try {
      const res = await fetch('/api/payments/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ txRef: stkIntent.txRef, status: 'completed' }),
      });
      if (!res.ok) throw new Error('Webhook failed');
      setStkIntent((prev) => (prev ? { ...prev, status: 'completed' } : null));
      if (!stkCreditedRef.current.has(stkIntent.txRef)) {
        stkCreditedRef.current.add(stkIntent.txRef);
        const { bonusAwarded } = localEngine.deposit(stkIntent.amount, depPromo);
        refreshAll();
        showToast(
          bonusAwarded > 0
            ? `Amana ${session.currency} ${stkIntent.amount.toLocaleString()} + Bonus ${bonusAwarded.toLocaleString()} imewekwa!`
            : `Amana ${session.currency} ${stkIntent.amount.toLocaleString()} imethibitishwa!`
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Imeshindikana kuthibitisha');
    }
  };

  const handleClaimReference = async (e: React.FormEvent) => {
    e.preventDefault();
    const ref = claimRef.trim().toUpperCase();
    const amt = Number(claimAmount);
    setClaimBusy(true);
    try {
      const res = await fetch('/api/payments/claim-ref', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: ref, amount: amt, userId: session.userId }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Kumbukumbu haijathibitishwa');
      }
      localEngine.claimDepositReference(ref, amt);
      setClaimRef('');
      setClaimAmount('');
      refreshAll();
      showToast(`Muamala ${ref} (+${session.currency} ${amt.toLocaleString()}) umethibitishwa!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Imeshindikana');
    } finally {
      setClaimBusy(false);
    }
  };

  const handleWithdraw = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const amt = Number(wdAmount);
      localEngine.withdraw(amt, wdNetwork, wdAccount);
      refreshAll();
      showToast(
        amt <= instantLimitLocal
          ? `Pesa ${session.currency} ${amt.toLocaleString()} imetumwa papo hapo (Instant Payout)!`
          : `Ombi la kutoa ${session.currency} ${amt.toLocaleString()} limepokelewa!`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Imeshindikana');
    }
  };

  const handleSwitchCurrency = (target: 'TZS' | 'UGX') => {
    try {
      localEngine.switchUserCurrency(target);
      refreshAll();
      showToast(`Sarafu imebadilishwa kuwa ${target}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Imeshindikana kubadili sarafu');
    }
  };

  const handleClaimCashback = () => {
    try {
      const amt = localEngine.claimWeeklyCashback();
      refreshAll();
      showToast(`Hongera! Cashback ${session.currency} ${amt.toLocaleString()} imewekwa!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cashback haipatikani bado');
    }
  };

  const exportCsv = () => {
    const csv = StatementHelper.toCsv(statements);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `winpari_statement_${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-3 py-4 pb-24">
      {/* Balance Hero + Multi-Currency Switcher */}
      <div className="rounded-2xl border border-[var(--wp-border)] bg-gradient-to-br from-[#16A34A]/20 via-[var(--wp-surface)] to-[var(--wp-surface)] p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs font-bold uppercase text-[var(--wp-muted)]">Salio Halisi</div>
            <div className="mt-1 text-2xl font-black text-[var(--wp-success)]">
              {MoneyFormatter.money(wallet?.balance ?? 0, session.currency)}
            </div>
          </div>

          <div className="no-print flex items-center gap-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] p-1">
            {(['TZS', 'UGX'] as const).map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => handleSwitchCurrency(cur)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-black transition ${
                  session.currency === cur
                    ? 'bg-[var(--wp-primary)] text-white'
                    : 'text-[var(--wp-muted)] hover:text-[var(--wp-text)]'
                }`}
              >
                {cur === 'TZS' ? '🇹🇿 TZS' : '🇺🇬 UGX'}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap gap-4 text-xs">
          <span>
            Bonus:{' '}
            <strong className="text-[var(--wp-gold)]">
              {MoneyFormatter.money(wallet?.bonusBalance ?? 0, session.currency)}
            </strong>
          </span>
          <span>
            Mtandao: <strong>{routing.network.wallet} ({routing.gatewayLabel})</strong>
          </span>
          <span>
            VIP Instant Limit: <strong className="text-[var(--wp-success)]">{vipInfo.tier} · {MoneyFormatter.money(instantLimitLocal, session.currency)}</strong>
          </span>
        </div>

        {/* Weekly Cashback Claim Banner (#25) */}
        <div className="no-print mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#EAB308]/35 bg-[#EAB308]/10 px-3 py-2 text-xs">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-[#EAB308]" />
            <div>
              <div className="font-extrabold">Weekly Cashback ({cashbackQuote.pct}% · {vipInfo.tier})</div>
              <div className="text-[11px] text-[var(--wp-muted)]">
                {cashbackQuote.alreadyClaimed
                  ? sw ? 'Tayari umedai cashback ya wiki hii' : 'Already claimed this week'
                  : cashbackQuote.eligible
                    ? `${sw ? 'Inapatikana:' : 'Available:'} ${MoneyFormatter.money(cashbackQuote.cashbackAmount, session.currency)}`
                    : sw ? 'Cheza mechi zaidi upate marejesho kila wiki' : 'Place settled bets to unlock weekly net-loss cashback'}
              </div>
            </div>
          </div>
          {cashbackQuote.eligible && (
            <button
              type="button"
              onClick={handleClaimCashback}
              className="shrink-0 rounded-lg bg-[#EAB308] px-3 py-1.5 text-[11px] font-black text-[#2D1B06]"
            >
              DAI SASA
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="no-print grid grid-cols-4 gap-1.5">
        {[
          { id: 'deposit' as const, label: 'Weka' },
          { id: 'withdraw' as const, label: 'Toa' },
          { id: 'history' as const, label: 'Taarifa' },
          { id: 'limits' as const, label: 'Vikomo' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-lg py-2 text-xs font-extrabold ${
              tab === t.id
                ? 'bg-[var(--wp-primary)] text-white'
                : 'border border-[var(--wp-border)] bg-[var(--wp-surface)] text-[var(--wp-muted)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'deposit' && (
        <div className="space-y-4">
          <form onSubmit={handleStkDeposit} className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-4 space-y-3">
            <div className="flex items-center justify-between rounded-lg bg-[var(--wp-surface-variant)] p-3 text-xs">
              <span>
                Njia Iliyoonekana: <strong>{routing.network.name} · {routing.network.wallet}</strong> ({routing.gatewayLabel})
              </span>
              <Smartphone className="h-4 w-4 text-[var(--wp-success)]" />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold">
                Kiasi ({session.currency} {MoneyFormatter.intComma(countryLimits.minDeposit)} –{' '}
                {MoneyFormatter.intComma(countryLimits.maxDeposit)})
              </label>
              <input
                type="number"
                value={depAmount}
                onChange={(e) => setDepAmount(e.target.value)}
                className="w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2.5 text-base font-black"
              />
            </div>

            <div className="grid grid-cols-4 gap-2">
              {[1000, 5000, 10000, 50000].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setDepAmount(String(v))}
                  className="rounded-lg bg-[var(--wp-surface-variant)] py-1.5 text-xs font-bold"
                >
                  {MoneyFormatter.intComma(v)}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold">Bonus Code (optional, mf. KARIBU / WIN100)</label>
              <input
                type="text"
                value={depPromo}
                onChange={(e) => setDepPromo(e.target.value.toUpperCase())}
                className="w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={depBusy}
              className="h-12 w-full rounded-xl bg-[var(--wp-primary)] text-sm font-black text-white shadow disabled:opacity-50"
            >
              {depBusy ? 'INATUMA STK PUSH…' : 'TUMA STK PUSH KWENYE SIMU'}
            </button>

            {stkIntent && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold flex items-center gap-1.5">
                    {stkIntent.status === 'pending' ? (
                      <Loader2 className="h-4 w-4 animate-spin text-[#EAB308]" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-[#22C55E]" />
                    )}
                    STK Ref: {stkIntent.txRef}
                  </span>
                  <span className="rounded bg-black/25 px-2 py-0.5 text-[10px] font-bold uppercase">
                    {stkIntent.status}
                  </span>
                </div>
                <p className="text-[var(--wp-muted)]">
                  {stkIntent.status === 'pending'
                    ? `Ingiza PIN ya ${stkIntent.network} kwenye simu yako kulipa ${stkIntent.currency} ${stkIntent.amount.toLocaleString()}.`
                    : `Malipo ya ${stkIntent.currency} ${stkIntent.amount.toLocaleString()} yamekamilika!`}
                </p>
                {stkIntent.status === 'pending' && !stkIntent.liveGateway && (
                  <button
                    type="button"
                    onClick={handleSimulateWebhookConfirm}
                    className="w-full rounded-lg bg-[#EAB308] py-2 text-xs font-black text-[#2D1B06]"
                  >
                    Sandbox Test: Simulate Mobile PIN Confirm
                  </button>
                )}
              </div>
            )}

            {bonusProgress.length > 0 && (
              <div className="space-y-2 border-t border-[var(--wp-border)] pt-3">
                <div className="text-xs font-extrabold">Mzunguko wa Bonus (Rollover):</div>
                {bonusProgress.map((bp) => {
                  const pct = Math.min(100, Math.round((bp.rolloverCompleted / (bp.rolloverRequired || 1)) * 100));
                  return (
                    <div key={bp.id} className="rounded-lg bg-[var(--wp-bg)] p-2.5 text-xs space-y-1">
                      <div className="flex justify-between font-bold">
                        <span>{bp.title}</span>
                        <span>{pct}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[var(--wp-surface-variant)]">
                        <div className="h-full bg-[#EAB308]" style={{ width: `${pct}%` }} />
                      </div>
                      {bp.status === 'active' && bp.rolloverCompleted >= bp.rolloverRequired && (
                        <button
                          type="button"
                          onClick={() => {
                            localEngine.releaseBonusToReal(bp.id);
                            refreshAll();
                            showToast('Bonus imehamishiwa kwenye salio halisi!');
                          }}
                          className="mt-1 rounded bg-[#16A34A] px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          Hamisha kwenda Salio Halisi
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </form>

          {/* Manual Transaction Reference Claimer (#15) */}
          <form onSubmit={handleClaimReference} className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-extrabold">
              <RefreshCw className="h-4 w-4 text-[#EAB308]" />
              <span>Dai Amana kwa M-Pesa / TigoPesa / Airtel Reference Code</span>
            </div>
            <p className="text-[11px] text-[var(--wp-muted)]">
              Iwapo umelipa kwa Lipa Namba / Paybill na salio halijaingia, weka namba ya muamala (mf. BH89K2L90Q) hapa.
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={claimRef}
                onChange={(e) => setClaimRef(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16))}
                placeholder="Ref Code (mf. BH89K2L90Q)"
                className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2 text-xs font-bold"
              />
              <input
                type="number"
                value={claimAmount}
                onChange={(e) => setClaimAmount(e.target.value)}
                placeholder={`Kiasi (${session.currency})`}
                className="rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2 text-xs font-bold"
              />
            </div>
            <button
              type="submit"
              disabled={claimBusy || claimRef.length < 7}
              className="w-full rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface-variant)] py-2.5 text-xs font-black hover:border-[#16A34A] disabled:opacity-50"
            >
              {claimBusy ? 'INAKAGUA…' : 'THIBITISHA KUMBUKUMBU (CLAIM REF)'}
            </button>
          </form>
        </div>
      )}

      {tab === 'withdraw' && (
        <form onSubmit={handleWithdraw} className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-4 space-y-3">
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-extrabold text-[var(--wp-success)]">
              <Coins className="h-4 w-4" />
              <span>Tiered Instant Payout ({vipInfo.tier})</span>
            </div>
            <div className="text-[11px] text-[var(--wp-muted)]">
              Maombi chini ya <strong>{MoneyFormatter.money(instantLimitLocal, session.currency)}</strong> yanatumwa papo hapo bila kusubiri!
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold">Mtandao wa Kupokea</label>
            <select
              value={wdNetwork}
              onChange={(e) => setWdNetwork(e.target.value)}
              className="w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2.5 text-sm font-bold"
            >
              <option value="M-Pesa">Vodacom M-Pesa</option>
              <option value="Mixx by Yas">Tigo Mixx by Yas</option>
              <option value="Airtel Money">Airtel Money</option>
              <option value="HaloPesa">Halotel HaloPesa</option>
              <option value="MTN MoMo">MTN Mobile Money (UG)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">Namba ya Simu</label>
            <input
              type="tel"
              value={wdAccount}
              onChange={(e) => setWdAccount(e.target.value)}
              className="w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2.5 text-sm font-bold"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">Kiasi ({session.currency})</label>
            <input
              type="number"
              value={wdAmount}
              onChange={(e) => setWdAmount(e.target.value)}
              className="w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2.5 text-base font-black"
            />
          </div>
          <button
            type="submit"
            className="h-12 w-full rounded-xl bg-[var(--wp-gold)] text-sm font-black text-[var(--wp-gold-fg)] shadow"
          >
            TOA PESA SASA
          </button>
        </form>
      )}

      {tab === 'history' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[var(--wp-muted)]">Miamala & Kodi ({statements.length})</span>
            {statements.length > 0 && (
              <div className="no-print flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs font-bold"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Chapisha (Print/PDF)
                </button>
                <button
                  type="button"
                  onClick={exportCsv}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface)] px-3 py-1.5 text-xs font-bold"
                >
                  <Download className="h-3.5 w-3.5" />
                  Pakua CSV
                </button>
              </div>
            )}
          </div>

          {statements.length === 0 ? (
            <div className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-6 text-center text-sm text-[var(--wp-muted)]">
              Hakuna miamala bado.
            </div>
          ) : (
            <div className="divide-y divide-[var(--wp-border)] rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)]">
              {statements.map((st) => (
                <div key={st.id} className="flex items-center justify-between p-3 text-xs">
                  <div>
                    <div className="font-bold">{StatementHelper.typeLabel(st.type, lang)}</div>
                    <div className="text-[11px] text-[var(--wp-muted)]">
                      {st.description || st.reference || ''} · {TimeFormatter.statementDate(st.createdAt)}
                    </div>
                  </div>
                  <span className={`font-black ${st.amount >= 0 ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                    {MoneyFormatter.signedAmount(st.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'limits' && (
        <div className="rounded-xl border border-[var(--wp-border)] bg-[var(--wp-surface)] p-4 space-y-3">
          <div className="flex items-center gap-2 font-extrabold text-sm">
            <Shield className="h-4 w-4 text-[var(--wp-success)]" />
            Responsible Gaming Limits
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">Kikomo cha Amana kwa Siku ({session.currency})</label>
            <input
              type="number"
              value={dailyLimit}
              onChange={(e) => setDailyLimit(e.target.value)}
              placeholder="Mf. 100000"
              className="w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold">Kikomo cha Amana kwa Wiki ({session.currency})</label>
            <input
              type="number"
              value={weeklyLimit}
              onChange={(e) => setWeeklyLimit(e.target.value)}
              placeholder="Mf. 500000"
              className="w-full rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              localEngine.saveResponsibleLimits({
                ...limits,
                dailyDepositLimit: dailyLimit ? Number(dailyLimit) : null,
                weeklyDepositLimit: weeklyLimit ? Number(weeklyLimit) : null,
              });
              refreshAll();
              showToast('Vikomo vimehifadhiwa!');
            }}
            className="w-full rounded-xl bg-[var(--wp-primary)] py-2.5 text-xs font-black text-white"
          >
            HIFADHI VIKOMO
          </button>
        </div>
      )}
    </div>
  );
};
