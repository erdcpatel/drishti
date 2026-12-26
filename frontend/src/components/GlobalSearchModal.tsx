import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Search, Send, X } from 'lucide-react';
import { api, type TagHit } from '../lib/api';
import { getAssigneeName, getQuadrant } from '../lib/helpers';
import type { Idea, Lead, Meeting, Person, Task, ThemeClasses } from '../types';

// GLOBAL SEARCH + QUICK CAPTURE MODAL (Cmd/Ctrl+K)
// ============================================================================

export function GlobalSearchModal({
  theme,
  isDark,
  query,
  setQuery,
  tasks,
  ideas,
  people,
  leads,
  meetings,
  onClose,
  onCapture,
  onSelectTask,
  onSelectIdea,
  onSelectPerson,
  onSelectLead,
  onSelectMeeting
}: {
  theme: ThemeClasses;
  isDark: boolean;
  query: string;
  setQuery: (q: string) => void;
  tasks: Task[];
  ideas: Idea[];
  people: Person[];
  leads: Lead[];
  meetings: Meeting[];
  onClose: () => void;
  onCapture: (e: React.FormEvent) => void;
  onSelectTask: (id: string) => void;
  onSelectIdea: () => void;
  onSelectPerson: (slug: string) => void;
  onSelectLead: (slug: string) => void;
  onSelectMeeting: (slug: string) => void;
}) {
  const q = query.trim().toLowerCase();
  const isCaptureSyntax = /^(todo\s|#)/i.test(query.trim()) || /#(q1|q2|q3|q4|email|today|idea)\b/i.test(query);
  const [selectedTag, setSelectedTag] = useState<'CONCERN' | 'DECISION' | 'IMPACT' | 'COACHING' | null>(null);
  const [tagState, setTagState] = useState<{ tag: string; hits: TagHit[] }>({ tag: '', hits: [] });
  const tagLoading = selectedTag !== null && tagState.tag !== selectedTag;
  const tagHits = selectedTag !== null && tagState.tag === selectedTag ? tagState.hits : [];

  useEffect(() => {
    if (!selectedTag) return;
    let active = true;
    api
      .tags(selectedTag)
      .then((res) => {
        if (active) setTagState({ tag: selectedTag, hits: res });
      })
      .catch(() => {
        if (active) setTagState({ tag: selectedTag, hits: [] });
      });
    return () => {
      active = false;
    };
  }, [selectedTag]);

  const results = useMemo(() => {
    if (!q || isCaptureSyntax) return [];

    const out: Array<{
      key: string;
      kind: 'Task' | 'Idea' | 'Person' | 'Lead' | 'Meeting';
      title: string;
      subtitle: string;
      onSelect: () => void;
    }> = [];

    tasks.forEach((t) => {
      const hay = `${t.id} ${t.jiraId || ''} ${t.title} ${t.assignee} ${t.details} ${t.status}`.toLowerCase();
      if (hay.includes(q)) {
        out.push({
          key: `task-${t.id}`,
          kind: 'Task',
          title: `${t.id}${t.jiraId ? ` [${t.jiraId}]` : ''} · ${t.title}`,
          subtitle: `${getQuadrant(t)} · @${getAssigneeName(t.assignee, people)} · ${t.status.replace('_', ' ')}`,
          onSelect: () => onSelectTask(t.id)
        });
      }
    });

    ideas.forEach((i) => {
      const hay = `${i.id} ${i.title} ${i.problem} ${i.solution} ${i.proposedBy} ${i.category}`.toLowerCase();
      if (hay.includes(q)) {
        out.push({
          key: `idea-${i.id}`,
          kind: 'Idea',
          title: `${i.id} · ${i.title}`,
          subtitle: `${i.status} · ${i.category} · ${getAssigneeName(i.proposedBy, people)}`,
          onSelect: onSelectIdea
        });
      }
    });

    people.forEach((p) => {
      const hay = [
        p.name,
        p.role,
        ...p.summary.impact,
        ...p.summary.coaching,
        ...p.summary.concerns,
        ...p.parkingLot,
        ...p.logs.map((l) => `${l.workingOn} ${l.coaching} ${l.concerns} ${l.actionItems.join(' ')}`)
      ]
        .join(' ')
        .toLowerCase();
      if (hay.includes(q)) {
        out.push({
          key: `person-${p.slug}`,
          kind: 'Person',
          title: p.name,
          subtitle: `${p.role} · Last 1-on-1: ${p.lastMet}`,
          onSelect: () => onSelectPerson(p.slug)
        });
      }
    });

    leads.forEach((l) => {
      const hay = [
        l.name,
        l.role,
        ...l.expectations.map((e) => e.text),
        ...l.parkingLot,
        ...l.logs.map((x) => `${x.inputs} ${x.covered} ${x.decisions}`)
      ]
        .join(' ')
        .toLowerCase();
      if (hay.includes(q)) {
        out.push({
          key: `lead-${l.slug}`,
          kind: 'Lead',
          title: l.name,
          subtitle: `${l.role} · Last sync: ${l.lastMet}`,
          onSelect: () => onSelectLead(l.slug)
        });
      }
    });

    meetings.forEach((m) => {
      const hay = [
        m.title,
        m.cadence,
        ...m.parkingLot,
        ...m.logs.map((x) => `${x.updates} ${x.concerns} ${x.decisions} ${x.actionItems.map((a) => a.text).join(' ')}`)
      ]
        .join(' ')
        .toLowerCase();
      if (hay.includes(q)) {
        out.push({
          key: `meeting-${m.slug}`,
          kind: 'Meeting',
          title: m.title,
          subtitle: `${m.cadence} · Last: ${m.lastMet}`,
          onSelect: () => onSelectMeeting(m.slug)
        });
      }
    });

    return out.slice(0, 12);
  }, [q, isCaptureSyntax, tasks, ideas, people, leads, meetings, onSelectTask, onSelectIdea, onSelectPerson, onSelectLead, onSelectMeeting]);

  const kindColor = {
    Task: isDark ? 'bg-blue-950/60 text-blue-300 border-blue-900' : 'bg-blue-50 text-blue-700 border-blue-200',
    Idea: isDark ? 'bg-amber-950/60 text-amber-300 border-amber-900' : 'bg-amber-50 text-amber-700 border-amber-200',
    Person: isDark ? 'bg-emerald-950/60 text-emerald-300 border-emerald-900' : 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Lead: isDark ? 'bg-violet-950/60 text-violet-300 border-violet-900' : 'bg-violet-50 text-violet-700 border-violet-200',
    Meeting: isDark ? 'bg-zinc-800 text-zinc-300 border-zinc-700' : 'bg-zinc-100 text-zinc-700 border-zinc-200'
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/50 backdrop-blur-[1px] px-4">
      <div className={`w-full max-w-2xl rounded-xl border shadow-2xl overflow-hidden ${theme.card}`}>
        <form
          onSubmit={(e) => {
            if (selectedTag) {
              e.preventDefault();
              if (tagHits.length > 0) {
                const hit = tagHits[0];
                if (hit.kind === 'Task') onSelectTask(hit.id);
                else if (hit.kind === 'Person') onSelectPerson(hit.id);
                else if (hit.kind === 'Lead') onSelectLead(hit.id);
                else if (hit.kind === 'Meeting') onSelectMeeting(hit.id);
              }
              return;
            }
            if (results.length > 0 && !isCaptureSyntax) {
              e.preventDefault();
              results[0].onSelect();
              return;
            }
            onCapture(e);
          }}
        >
          <div className={`flex items-center px-4 py-3 border-b ${theme.border}`}>
            <Search className={`w-4 h-4 mr-3 shrink-0 ${theme.muted}`} />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tasks, ideas, people, notes...  OR type: TODO fix bug #q1 #email @rahul"
              className="w-full bg-transparent text-sm outline-none"
            />
            <button type="button" onClick={onClose} aria-label="Close search" className={`p-1 rounded ${theme.btnGhost}`}>
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Tag Explorer Pills */}
          <div className={`px-4 py-2 border-b flex items-center gap-1.5 flex-wrap ${theme.border} ${theme.subtleBg}`}>
            <span className={`text-[10px] font-semibold uppercase tracking-wider mr-1 ${theme.muted}`}>
              Tags:
            </span>
            {(['CONCERN', 'DECISION', 'IMPACT', 'COACHING'] as const).map((tag) => {
              const active = selectedTag === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag((prev) => (prev === tag ? null : tag))}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border transition-colors ${
                    active ? `${theme.btnPrimary} border-transparent` : theme.btnOutline
                  }`}
                >
                  [{tag}]
                </button>
              );
            })}
          </div>

          {/* Tag Results */}
          {selectedTag && (
            <div className={`max-h-72 overflow-y-auto divide-y ${isDark ? 'divide-zinc-800/80' : 'divide-zinc-100'}`}>
              {tagLoading ? (
                <div className={`px-4 py-6 text-center text-xs ${theme.muted}`}>Scanning for [{selectedTag}]...</div>
              ) : tagHits.length === 0 ? (
                <div className={`px-4 py-6 text-center text-xs ${theme.muted}`}>
                  No entries tagged <strong>[{selectedTag}]</strong> yet.
                </div>
              ) : (
                tagHits.map((hit, idx) => (
                  <button
                    key={`${hit.kind}-${hit.id}-${idx}`}
                    type="button"
                    onClick={() => {
                      if (hit.kind === 'Task') onSelectTask(hit.id);
                      else if (hit.kind === 'Person') onSelectPerson(hit.id);
                      else if (hit.kind === 'Lead') onSelectLead(hit.id);
                      else if (hit.kind === 'Meeting') onSelectMeeting(hit.id);
                    }}
                    className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                      isDark ? 'hover:bg-zinc-800/60' : 'hover:bg-zinc-50'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border shrink-0 ${kindColor[hit.kind]}`}>
                          {hit.kind}
                        </span>
                        <span className="text-xs font-medium truncate">{hit.title}</span>
                        <span className={`text-[10px] font-mono shrink-0 ${theme.muted}`}>{hit.date}</span>
                      </div>
                      <div className={`text-[11px] truncate ${theme.muted}`}>{hit.line}</div>
                    </div>
                    <ArrowUpRight className={`w-3.5 h-3.5 shrink-0 ${theme.muted}`} />
                  </button>
                ))
              )}
            </div>
          )}

          {/* Search Results */}
          {!selectedTag && q && !isCaptureSyntax && (
            <div className={`max-h-72 overflow-y-auto divide-y ${isDark ? 'divide-zinc-800/80' : 'divide-zinc-100'}`}>
              {results.length === 0 ? (
                <div className={`px-4 py-6 text-center text-xs ${theme.muted}`}>
                  No matches for "<strong>{query}</strong>". Press <strong>Enter</strong> to capture it as a task.
                </div>
              ) : (
                results.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    onClick={r.onSelect}
                    className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                      isDark ? 'hover:bg-zinc-800/60' : 'hover:bg-zinc-50'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border shrink-0 ${kindColor[r.kind]}`}>
                        {r.kind}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{r.title}</div>
                        <div className={`text-[11px] truncate ${theme.muted}`}>{r.subtitle}</div>
                      </div>
                    </div>
                    <ArrowUpRight className={`w-3.5 h-3.5 shrink-0 ${theme.muted}`} />
                  </button>
                ))
              )}
            </div>
          )}

          {/* Footer Hints / Capture Action */}
          <div className={`px-4 py-2.5 border-t flex items-center justify-between gap-2 text-xs ${theme.border} ${theme.subtleBg}`}>
            <div className={`flex flex-wrap gap-2 text-[11px] ${theme.muted}`}>
              <span><code className="font-mono font-semibold">#q1–#q4</code> quadrant</span>
              <span><code className="font-mono font-semibold">#email</code> reply</span>
              <span><code className="font-mono font-semibold">#idea</code> proposal</span>
              <span><code className="font-mono font-semibold">@name</code> assign</span>
            </div>
            <button
              type="submit"
              disabled={!q}
              className={`px-3 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 shrink-0 ${
                !q ? 'opacity-40 cursor-not-allowed ' + theme.btnOutline : theme.btnPrimary
              }`}
            >
              <Send className="w-3 h-3" /> Capture
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
