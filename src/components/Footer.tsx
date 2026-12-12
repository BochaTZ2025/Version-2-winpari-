import React from 'react';
import { ArrowUp, Download, Mail, MessageCircle, Phone, ShieldCheck, Smartphone } from 'lucide-react';
import { useApp } from '../state/AppContext';
import { Lang } from '../domain/types';

export const Footer: React.FC = () => {
  const { siteSettings, lang, setLang, navigate } = useApp();
  const sw = lang === Lang.SW;
  const phone = siteSettings.supportPhone || '0708989251';
  const email = siteSettings.supportEmail || 'Bongowintz@gmail.com';
  const digits = phone.replace(/\D/g, '');
  const wa = digits.startsWith('0') ? `255${digits.slice(1)}` : digits;

  return (
    <footer className="mt-6 border-t border-[var(--wp-border)] bg-[var(--wp-surface)] px-4 py-6 pb-24">
      <div className="mx-auto max-w-5xl space-y-5">
        {/* App Download Row */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Smartphone className="h-7 w-7 text-[var(--wp-gold)]" />
            <div>
              <div className="text-base font-bold">WinPari App</div>
              <div className="text-xs text-[var(--wp-muted)]">Android & Web</div>
            </div>
          </div>
          <a
            href="https://www.appcreator24.com/app4239259-4jpzsx"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--wp-gold)] px-4 py-2 text-xs font-extrabold text-[var(--wp-gold-fg)] shadow"
          >
            <Download className="h-4 w-4" />
            {sw ? 'Pakua app' : 'Download app'}
          </a>
        </div>

        <hr className="border-[var(--wp-border)]" />

        {/* Gaming Board of Tanzania */}
        <div className="flex flex-col items-center gap-2.5">
          <div className="flex w-full items-center gap-2 text-xs text-[var(--wp-muted)]">
            <span className="h-px flex-1 bg-[var(--wp-border)]" />
            <span>Gaming Board of Tanzania</span>
            <span className="h-px flex-1 bg-[var(--wp-border)]" />
          </div>
          <div className="inline-flex items-center gap-2 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-surface-variant)] px-3.5 py-2 text-xs font-bold">
            <ShieldCheck className="h-4 w-4 text-[var(--wp-gold)]" />
            TZ · Regulated Gaming
          </div>
        </div>

        <hr className="border-[var(--wp-border)]" />

        {/* Navigation columns */}
        <div className="grid grid-cols-2 gap-6">
          <div className="space-y-1.5">
            <div className="text-xs font-bold uppercase text-[var(--wp-muted)]">
              {sw ? 'Michezo' : 'Sport'}
            </div>
            {[
              { label: sw ? 'Mpira wa miguu' : 'Football', route: 'upcoming?sport=football' },
              { label: sw ? 'Mpira wa kikapu' : 'Basketball', route: 'upcoming?sport=basketball' },
              { label: 'eFootball', route: 'upcoming?sport=efootball' },
              { label: sw ? 'Tenisi' : 'Tennis', route: 'upcoming?sport=tennis' },
            ].map((l) => (
              <button
                key={l.route}
                type="button"
                onClick={() => navigate(l.route)}
                className="block w-full py-1 text-left text-sm hover:text-[var(--wp-success)]"
              >
                {l.label}
              </button>
            ))}

            <div className="pt-2 text-xs font-bold uppercase text-[var(--wp-muted)]">
              {sw ? 'Kasino' : 'Games'}
            </div>
            {[
              { label: sw ? 'Kasino' : 'Casino', route: 'casino' },
              { label: sw ? 'Michezo pepe' : 'Virtuals', route: 'virtuals' },
              { label: 'Aviator', route: 'aviator' },
            ].map((l) => (
              <button
                key={l.route}
                type="button"
                onClick={() => navigate(l.route)}
                className="block w-full py-1 text-left text-sm hover:text-[var(--wp-success)]"
              >
                {l.label}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-bold uppercase text-[var(--wp-muted)]">
              {sw ? 'Kituo cha msaada' : 'Help Center'}
            </div>
            {[
              { label: sw ? 'Weka pesa' : 'Deposit', route: 'wallet?tab=deposit' },
              { label: sw ? 'Msaada' : 'Help', route: 'help' },
              { label: sw ? 'Kamari zangu' : 'My bets', route: 'my-bets' },
              { label: sw ? 'Ofa na zawadi' : 'Promotions', route: 'promotions' },
              { label: sw ? 'Akaunti' : 'Account', route: 'account' },
            ].map((l) => (
              <button
                key={l.route}
                type="button"
                onClick={() => navigate(l.route)}
                className="block w-full py-1 text-left text-sm hover:text-[var(--wp-success)]"
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        <hr className="border-[var(--wp-border)]" />

        {/* Contact + Payments */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-2 text-xs font-bold text-[var(--wp-muted)]">
              {sw ? 'Wasiliana nasi' : 'Contact us'}
            </div>
            <div className="flex items-center gap-2">
              <a
                href={`https://wa.me/${wa}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg bg-[var(--wp-surface-variant)] p-2.5 hover:text-[var(--wp-success)]"
                aria-label="WhatsApp"
              >
                <MessageCircle className="h-4 w-4" />
              </a>
              <a
                href={`tel:${phone}`}
                className="rounded-lg bg-[var(--wp-surface-variant)] p-2.5 hover:text-[var(--wp-success)]"
                aria-label="Phone"
              >
                <Phone className="h-4 w-4" />
              </a>
              <a
                href={`mailto:${email}`}
                className="rounded-lg bg-[var(--wp-surface-variant)] p-2.5 hover:text-[var(--wp-success)]"
                aria-label="Email"
              >
                <Mail className="h-4 w-4" />
              </a>
            </div>
          </div>
          <div>
            <div className="mb-2 text-xs font-bold text-[var(--wp-muted)]">
              {sw ? 'Njia za malipo' : 'Payment Method'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['M-Pesa', 'Mixx', 'Airtel', 'Halo'].map((net) => (
                <span
                  key={net}
                  className="rounded bg-[var(--wp-surface-variant)] px-2.5 py-1 text-xs font-bold"
                >
                  {net}
                </span>
              ))}
            </div>
          </div>
        </div>

        <hr className="border-[var(--wp-border)]" />

        {/* Language Toggle */}
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[var(--wp-muted)]">
            {sw ? 'Badili lugha' : 'Change Language'}
          </span>
          <div className="flex gap-1 rounded-full bg-[var(--wp-surface-variant)] p-1">
            {[Lang.EN, Lang.SW].map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setLang(item)}
                className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                  lang === item ? 'bg-[var(--wp-surface)] text-[var(--wp-text)] shadow' : 'text-[var(--wp-muted)]'
                }`}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div>
          <h4 className="text-base font-bold">{siteSettings.footerTitle}</h4>
          <p className="mt-1 text-xs text-[var(--wp-muted)]">
            {sw ? siteSettings.footerMessageSw : siteSettings.footerMessageEn}
          </p>
        </div>

        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--wp-success)] hover:underline"
          >
            <ArrowUp className="h-4 w-4" />
            {sw ? siteSettings.footerBackSw : siteSettings.footerBackEn}
          </button>
        </div>

        <hr className="border-[var(--wp-border)]" />

        <div className="flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={() => navigate('scores')}
            className="font-bold text-[var(--wp-success)] hover:underline"
          >
            {sw ? 'Matokeo & Misimamo' : 'Live Scores & Tables'}
          </button>
          <a
            href="https://sportscore.com/"
            target="_blank"
            rel="dofollow noopener noreferrer"
            className="font-semibold text-[var(--wp-success)] hover:underline"
          >
            Powered by SportScore
          </a>
        </div>

        <p className="text-xs text-[var(--wp-muted)]">
          WARNING: “Betting is addictive and can be psychologically harmful.” Over 18s only (No minors allowed). Tanzanian law prohibits betting if you are under 18 years of age.
        </p>
      </div>
    </footer>
  );
};
