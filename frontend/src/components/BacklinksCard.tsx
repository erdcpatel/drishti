import { useEffect, useState } from 'react';
import { ArrowUpRight, Link2 } from 'lucide-react';
import { api, type BacklinkItem } from '../lib/api';
import type { ThemeClasses } from '../types';

export function BacklinksCard({
  theme,
  isDark,
  kind,
  slug,
  refreshToken,
  onSelect
}: {
  theme: ThemeClasses;
  isDark: boolean;
  kind: 'people' | 'leads' | 'meetings';
  slug: string;
  refreshToken: number;
  onSelect: (item: BacklinkItem) => void;
}) {
  const requestKey = `${kind}:${slug}:${refreshToken}`;
  const [state, setState] = useState<{ key: string; items: BacklinkItem[] }>({ key: '', items: [] });
  const loading = state.key !== requestKey;
  const items = state.key === requestKey ? state.items : [];

  useEffect(() => {
    let active = true;
    api
      .backlinks(kind, slug)
      .then((res) => {
        if (active) setState({ key: requestKey, items: res });
      })
      .catch(() => {
        if (active) setState({ key: requestKey, items: [] });
      });
    return () => {
      active = false;
    };
  }, [kind, slug, requestKey]);

  const badgeStyle: Record<BacklinkItem['kind'], string> = {
    Task: isDark ? 'bg-blue-950/60 text-blue-300 border-blue-900' : 'bg-blue-50 text-blue-700 border-blue-200',
    Idea: isDark ? 'bg-amber-950/60 text-amber-300 border-amber-900' : 'bg-amber-50 text-amber-700 border-amber-200',
    Person: isDark ? 'bg-emerald-950/60 text-emerald-300 border-emerald-900' : 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Lead: isDark ? 'bg-violet-950/60 text-violet-300 border-violet-900' : 'bg-violet-50 text-violet-700 border-violet-200',
    Meeting: isDark ? 'bg-zinc-800 text-zinc-300 border-zinc-700' : 'bg-zinc-100 text-zinc-700 border-zinc-200'
  };

  return (
    <div className={`rounded-xl border p-4 space-y-2.5 ${theme.card}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
          <Link2 className={`w-3.5 h-3.5 ${theme.muted}`} />
          <span>Mentioned In ({items.length})</span>
        </div>
        {loading && <span className={`text-[10px] ${theme.muted}`}>Loading...</span>}
      </div>

      {items.length === 0 ? (
        <p className={`text-xs ${theme.muted}`}>
          {loading ? 'Scanning notes...' : 'No linked references yet. Reference with @slug or create tasks from here.'}
        </p>
      ) : (
        <div className="space-y-1.5">
          {items.map((item) => (
            <button
              key={`${item.kind}-${item.id}`}
              type="button"
              onClick={() => onSelect(item)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-md border text-left transition-colors ${theme.btnOutline}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border shrink-0 ${badgeStyle[item.kind]}`}>
                  {item.kind}
                </span>
                <span className="text-xs font-medium truncate">{item.title}</span>
                <span className={`hidden sm:inline text-[11px] truncate ${theme.muted}`}>· {item.subtitle}</span>
              </div>
              <ArrowUpRight className={`w-3.5 h-3.5 shrink-0 ${theme.muted}`} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
