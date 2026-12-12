import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronUp, Globe, Search, X } from 'lucide-react';
import { type League } from '../domain/types';
import { useApp } from '../state/AppContext';

const SPORT_ITEMS = [
  { slug: 'football', label: 'Football', icon: '⚽' },
  { slug: 'basketball', label: 'Basketball', icon: '🏀' },
  { slug: 'efootball', label: 'eFootball', icon: '🎮' },
  { slug: 'tennis', label: 'Tennis', icon: '🎾' },
];

export const LeagueBrowserModal: React.FC = () => {
  const {
    leagueBrowserOpen,
    setLeagueBrowserOpen,
    leagues,
    matches,
    setSelectedLeagueFilter,
    navigate,
  } = useApp();

  const [sport, setSport] = useState('football');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const term = search.trim().toLowerCase();

  const groups = useMemo(() => {
    const map = new Map<string, Array<{ league: League; count: number }>>();
    for (const league of leagues) {
      if (league.sport.slug !== sport) continue;
      const leagueMatches = matches.filter((m) => m.league.id === league.id);
      const ok =
        !term ||
        (league.country || '').toLowerCase().includes(term) ||
        league.name.toLowerCase().includes(term) ||
        leagueMatches.some(
          (m) => m.home.name.toLowerCase().includes(term) || m.away.name.toLowerCase().includes(term)
        );
      if (!ok) continue;
      const country = league.country || 'Kimataifa';
      const arr = map.get(country) ?? [];
      arr.push({ league, count: leagueMatches.length });
      map.set(country, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [leagues, matches, sport, term]);

  if (!leagueBrowserOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3">
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--wp-border)] bg-[var(--wp-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--wp-border)] px-4 py-3">
          <h3 className="text-lg font-extrabold">WinPari · Ligi</h3>
          <button
            type="button"
            onClick={() => setLeagueBrowserOpen(false)}
            className="rounded-full p-1 hover:bg-[var(--wp-surface-variant)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="no-scrollbar flex gap-2 overflow-x-auto px-3 py-2.5">
          {SPORT_ITEMS.map((item) => {
            const active = sport === item.slug;
            return (
              <button
                key={item.slug}
                type="button"
                onClick={() => setSport(item.slug)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold ${
                  active
                    ? 'bg-[var(--wp-primary)] text-white'
                    : 'bg-[var(--wp-surface-variant)] text-[var(--wp-text)]'
                }`}
              >
                {item.icon} {item.label}
              </button>
            );
          })}
        </div>

        <div className="px-3 pb-2.5">
          <div className="flex items-center gap-2 rounded-lg border border-[var(--wp-border)] bg-[var(--wp-bg)] px-3 py-2">
            <Search className="h-4 w-4 text-[var(--wp-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tafuta nchi, ligi au timu"
              className="w-full bg-transparent text-sm focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 divide-y divide-[var(--wp-border)] overflow-y-auto border-t border-[var(--wp-border)]">
          {groups.length === 0 ? (
            <p className="p-6 text-center text-sm text-[var(--wp-muted)]">Hakuna ligi zinazopatikana.</p>
          ) : (
            groups.map(([country, items]) => {
              const isOpen = term.length > 0 || Boolean(expanded[country]);
              return (
                <div key={country}>
                  <button
                    type="button"
                    onClick={() => setExpanded((p) => ({ ...p, [country]: !isOpen }))}
                    className="flex w-full items-center justify-between px-4 py-3 hover:bg-[var(--wp-surface-variant)]/50"
                  >
                    <div className="flex items-center gap-2 text-sm font-bold">
                      <Globe className="h-4 w-4 text-[var(--wp-success)]" />
                      <span>{country}</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-[var(--wp-muted)]">
                      <span>{items.length}</span>
                      {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </div>
                  </button>
                  {isOpen && (
                    <div className="bg-[var(--wp-surface-variant)]/50">
                      {items.map(({ league, count }) => (
                        <button
                          key={league.id}
                          type="button"
                          onClick={() => {
                            setSelectedLeagueFilter(league);
                            setLeagueBrowserOpen(false);
                            navigate(`upcoming?sport=${league.sport.slug}`);
                          }}
                          className="flex w-full items-center justify-between py-2.5 pl-10 pr-4 text-left text-sm hover:bg-[var(--wp-surface-variant)]"
                        >
                          <span>{league.name}</span>
                          <span className="flex items-center gap-1 text-xs text-[var(--wp-muted)]">
                            {count}
                            <ChevronRight className="h-4 w-4" />
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
