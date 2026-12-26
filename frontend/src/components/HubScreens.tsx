import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Maximize2,
  Minimize2,
  Plus,
  Sparkles,
  Target,
  Trash2,
  UserPlus
} from 'lucide-react';
import { BacklinksCard } from './BacklinksCard';
import type { BacklinkItem } from '../lib/api';
import { TODAY, clearDraft, daysBetween, formatClock, getAssigneeName, readDraft, writeDraft } from '../lib/helpers';
import type { Lead, Meeting, Person, Ritual, Task, ThemeClasses } from '../types';

// SCREEN 3: PEOPLE
// ============================================================================

export function PeopleScreen({
  theme,
  isDark,
  people,
  tasks,
  selectedPerson,
  onSelectPerson,
  onOpenAddPerson,
  onOpenAiBundle,
  onOpenTask,
  onAddParkingLot,
  onRemoveParkingLot,
  onAddSummaryBullet,
  onRemoveSummaryBullet,
  onSelectBacklink,
  backlinkToken,
  onSaveLog
}: {
  theme: ThemeClasses;
  isDark: boolean;
  people: Person[];
  tasks: Task[];
  selectedPerson: Person | null;
  onSelectPerson: (slug: string) => void;
  onOpenAddPerson: () => void;
  onOpenAiBundle: () => void;
  onOpenTask: (taskId: string) => void;
  onAddParkingLot: (slug: string, text: string) => void;
  onRemoveParkingLot: (slug: string, index: number) => void;
  onAddSummaryBullet: (slug: string, bucket: 'impact' | 'coaching' | 'concerns', text: string) => void;
  onRemoveSummaryBullet: (slug: string, bucket: 'impact' | 'coaching' | 'concerns', index: number) => void;
  onSelectBacklink: (item: BacklinkItem) => void;
  backlinkToken: number;
  onSaveLog: (
    slug: string,
    index: number | null,
    entry: {
      date: string;
      workingOn: string;
      coaching: string;
      feedbackRequested: string;
      concerns: string;
      actionItems: string;
    }
  ) => void;
}) {
  const [parkingInput, setParkingInput] = useState('');
  const [summaryBucket, setSummaryBucket] = useState<'impact' | 'coaching' | 'concerns'>('impact');
  const [summaryInput, setSummaryInput] = useState('');
  const [focused, setFocused] = useState(false);
  const [expandedLogs, setExpandedLogs] = useState<Set<number>>(() => new Set());
  const [editingIndex, setEditingIndex] = useState<number | 'new' | null>(null);
  const [editorFull, setEditorFull] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    date: TODAY,
    workingOn: '',
    coaching: '',
    feedbackRequested: '',
    concerns: '',
    actionItems: ''
  });

  const draftKey =
    selectedPerson && editingIndex !== null
      ? `leadmark_draft_person_${selectedPerson.slug}_${editingIndex}`
      : null;

  useEffect(() => {
    if (!draftKey || editingIndex === null) return;
    const t = window.setTimeout(() => {
      writeDraft(draftKey, draft);
      setDraftSavedAt(formatClock());
    }, 600);
    return () => window.clearTimeout(t);
  }, [draft, draftKey, editingIndex]);

  useEffect(() => {
    if (!editorFull) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditorFull(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editorFull]);

  if (!selectedPerson) {
    return (
      <div className={`rounded-xl border p-12 text-center space-y-3 ${theme.card}`}>
        <p className={`text-sm ${theme.muted}`}>No direct reports added yet.</p>
        <button onClick={onOpenAddPerson} className={`px-4 py-2 rounded-md text-xs font-medium ${theme.btnPrimary}`}>
          + Add Direct Report
        </button>
      </div>
    );
  }

  const startNewLog = () => {
    const key = `leadmark_draft_person_${selectedPerson.slug}_new`;
    const saved = readDraft<typeof draft>(key);
    setDraft(
      saved || { date: TODAY, workingOn: '', coaching: '', feedbackRequested: '', concerns: '', actionItems: '' }
    );
    setDraftSavedAt(saved ? 'Restored draft' : null);
    setEditingIndex('new');
  };

  const startEditLog = (idx: number) => {
    const log = selectedPerson.logs[idx];
    const key = `leadmark_draft_person_${selectedPerson.slug}_${idx}`;
    const saved = readDraft<typeof draft>(key);
    setDraft(
      saved || {
        date: log.date,
        workingOn: log.workingOn,
        coaching: log.coaching,
        feedbackRequested: log.feedbackRequested,
        concerns: log.concerns,
        actionItems: log.actionItems.join('\n')
      }
    );
    setDraftSavedAt(saved ? 'Restored draft' : null);
    setEditingIndex(idx);
  };

  const cancelDraft = () => {
    if (draftKey) clearDraft(draftKey);
    setEditingIndex(null);
    setEditorFull(false);
    setDraftSavedAt(null);
  };

  const saveDraft = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveLog(selectedPerson.slug, editingIndex === 'new' ? null : editingIndex, draft);
    if (draftKey) clearDraft(draftKey);
    setEditingIndex(null);
    setEditorFull(false);
    setDraftSavedAt(null);
  };

  const submitParking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parkingInput.trim()) return;
    onAddParkingLot(selectedPerson.slug, parkingInput);
    setParkingInput('');
  };

  const renderInlineEditor = (label: string) => (
    <form
      onSubmit={saveDraft}
      className={
        editorFull
          ? `fixed inset-0 m-0 w-screen h-screen z-[60] flex flex-col p-6 gap-4 text-xs overflow-y-auto ${
              isDark ? 'bg-zinc-950 text-zinc-100' : 'bg-white text-zinc-900'
            }`
          : `rounded-xl border p-4 space-y-3 text-xs ${theme.card} ${
              isDark ? 'ring-1 ring-zinc-700' : 'ring-1 ring-zinc-300'
            }`
      }
    >
      <div className={`flex flex-wrap items-center justify-between gap-3 pb-2 border-b ${theme.border}`}>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-sm">{label} · {selectedPerson.name}</span>
          <input
            type="date"
            value={draft.date}
            onChange={(e) => setDraft({ ...draft, date: e.target.value })}
            className={`px-2 py-1 rounded border font-mono text-[11px] outline-none ${theme.input}`}
          />
          {draftSavedAt && (
            <span className={`text-[11px] font-mono ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
              ● Auto-saved {draftSavedAt}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className={`text-[11px] hidden lg:inline ${theme.muted}`}>
            [IMPACT] / [COACHING] / [CONCERN] auto-promote
          </span>
          <button
            type="button"
            onClick={() => setEditorFull((v) => !v)}
            title={editorFull ? 'Exit Full Screen (Esc)' : 'Full Screen Notes'}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-medium ${theme.btnOutline}`}
          >
            {editorFull ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{editorFull ? 'Exit Full Screen' : 'Full Screen'}</span>
          </button>
        </div>
      </div>
      <div className="space-y-3">
        <div>
          <label className="block font-medium mb-1">Working On & Approach</label>
          <textarea
            rows={4}
            value={draft.workingOn}
            onChange={(e) => setDraft({ ...draft, workingOn: e.target.value })}
            placeholder="Prep talking points or take full Markdown notes during the 1-on-1..."
            className={`w-full px-3 py-2 rounded-md border outline-none font-mono text-xs resize-y ${theme.input}`}
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Inputs / Coaching Given</label>
          <textarea
            rows={4}
            value={draft.coaching}
            onChange={(e) => setDraft({ ...draft, coaching: e.target.value })}
            placeholder="- [IMPACT] ...&#10;- [COACHING] ..."
            className={`w-full px-3 py-2 rounded-md border outline-none font-mono text-xs resize-y ${theme.input}`}
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Feedback Requested</label>
          <textarea
            rows={3}
            value={draft.feedbackRequested}
            onChange={(e) => setDraft({ ...draft, feedbackRequested: e.target.value })}
            placeholder="Feedback they asked for or career growth questions..."
            className={`w-full px-3 py-2 rounded-md border outline-none font-mono text-xs resize-y ${theme.input}`}
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Concerns Raised</label>
          <textarea
            rows={3}
            value={draft.concerns}
            onChange={(e) => setDraft({ ...draft, concerns: e.target.value })}
            placeholder="- [CONCERN] ..."
            className={`w-full px-3 py-2 rounded-md border outline-none font-mono text-xs resize-y ${theme.input}`}
          />
        </div>
      </div>
      <div>
        <label className="block font-medium mb-1">Action Items (1 per line)</label>
        <textarea
          rows={3}
          value={draft.actionItems}
          onChange={(e) => setDraft({ ...draft, actionItems: e.target.value })}
          placeholder="Follow up with QA lead on staging stability"
          className={`w-full px-3 py-2 rounded-md border outline-none font-mono text-xs resize-y ${theme.input}`}
        />
      </div>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={cancelDraft}
          className={`px-3 py-1.5 rounded-md border ${theme.btnOutline}`}
        >
          Cancel
        </button>
        <button type="submit" className={`px-3.5 py-1.5 rounded-md font-medium ${theme.btnPrimary}`}>
          Save Notes
        </button>
      </div>
    </form>
  );

  return (
    <div className={focused ? 'space-y-4' : 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start'}>
      {!focused && (
        <div className={`lg:col-span-3 rounded-xl border p-2.5 space-y-1 ${theme.card}`}>
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className={`text-xs font-semibold uppercase tracking-wider ${theme.muted}`}>Direct Reports</span>
          <button onClick={onOpenAddPerson} className={`p-1 rounded-md transition-colors ${theme.btnGhost}`} title="Add Person">
            <UserPlus className="w-3.5 h-3.5" />
          </button>
        </div>

        {people.map((p) => {
          const active = p.slug === selectedPerson.slug;
          const isOverdue = daysBetween(p.lastMet, TODAY) > 14;
          return (
            <button
              key={p.slug}
              onClick={() => onSelectPerson(p.slug)}
              className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center gap-3 transition-colors ${
                active ? (isDark ? 'bg-zinc-800 text-zinc-100' : 'bg-zinc-100 text-zinc-900') : theme.btnGhost
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${
                  isDark ? 'bg-zinc-700 text-zinc-200' : 'bg-zinc-200 text-zinc-700'
                }`}
              >
                {p.initials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium truncate">{p.name}</div>
                <div className={`text-[11px] ${isOverdue ? 'text-amber-500 font-medium' : theme.muted}`}>
                  Last: {p.lastMet}
                </div>
              </div>
            </button>
          );
        })}
      </div>
      )}

      <div className={focused ? 'space-y-4' : 'lg:col-span-9 space-y-4'}>
        <div className={`px-4 py-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${theme.card}`}>
          <div>
            <h2 className="text-base font-semibold tracking-tight">{selectedPerson.name}</h2>
            <p className={`text-xs mt-0.5 ${theme.muted}`}>
              {selectedPerson.role} · Last 1-on-1: <span className="font-mono">{selectedPerson.lastMet}</span> ·{' '}
              <span className="font-mono">people/{selectedPerson.slug}.md</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setFocused((v) => !v)}
              title={focused ? 'Show Direct Reports list' : 'Expand to full screen'}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${theme.btnOutline}`}
            >
              {focused ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{focused ? 'Exit Focus' : 'Focus'}</span>
            </button>
            <button
              onClick={onOpenAiBundle}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${theme.btnOutline}`}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              Copy for AI
            </button>
            <button
              onClick={startNewLog}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${theme.btnPrimary}`}
            >
              <Plus className="w-3.5 h-3.5" />
              New 1-on-1
            </button>
          </div>
        </div>

        <div className={`rounded-xl border overflow-hidden ${theme.card}`}>
          <div className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 flex-wrap ${theme.border}`}>
            <span className="text-xs font-semibold uppercase tracking-wider">Review & Growth Summary</span>
            <span className={`text-[11px] ${theme.muted}`}>Auto-promoted from 1-on-1s, Tasks & Ideas — or add manually</span>
          </div>
          <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {(
              [
                { key: 'impact', title: 'Impact & Wins', color: 'text-emerald-600 dark:text-emerald-400' },
                { key: 'coaching', title: 'Coaching & Growth', color: 'text-blue-600 dark:text-blue-400' },
                { key: 'concerns', title: 'Concerns Raised', color: 'text-amber-600 dark:text-amber-400' }
              ] as const
            ).map((b) => (
              <div key={b.key}>
                <div className={`font-semibold mb-1.5 ${b.color}`}>
                  {b.title} ({selectedPerson.summary[b.key].length})
                </div>
                <ul className="space-y-1.5">
                  {selectedPerson.summary[b.key].map((item, idx) => (
                    <li key={idx} className={`flex items-start justify-between gap-1.5 leading-relaxed ${theme.muted}`}>
                      <span>• {item}</span>
                      <button
                        onClick={() => onRemoveSummaryBullet(selectedPerson.slug, b.key, idx)}
                        className={`p-0.5 rounded opacity-50 hover:opacity-100 shrink-0 ${theme.btnGhost}`}
                        title="Remove bullet"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!summaryInput.trim()) return;
              onAddSummaryBullet(selectedPerson.slug, summaryBucket, summaryInput);
              setSummaryInput('');
            }}
            className={`px-4 py-2.5 border-t flex items-center gap-2 flex-wrap text-xs ${theme.border} ${theme.subtleBg}`}
          >
            <select
              value={summaryBucket}
              onChange={(e) => setSummaryBucket(e.target.value as 'impact' | 'coaching' | 'concerns')}
              className={`px-2 py-1 rounded border outline-none ${theme.input}`}
            >
              <option value="impact">[IMPACT]</option>
              <option value="coaching">[COACHING]</option>
              <option value="concerns">[CONCERN]</option>
            </select>
            <input
              type="text"
              value={summaryInput}
              onChange={(e) => setSummaryInput(e.target.value)}
              placeholder="Manually add a review bullet..."
              className={`flex-1 min-w-[200px] px-2.5 py-1 rounded border outline-none ${theme.input}`}
            />
            <button type="submit" className={`px-3 py-1 rounded font-medium border ${theme.btnOutline}`}>
              + Add
            </button>
          </form>
        </div>

        {/* Open Tasks for this person */}
        {(() => {
          const personTasks = tasks.filter((t) => t.assignee === selectedPerson.slug && t.status !== 'done');
          if (personTasks.length === 0) return null;
          return (
            <div className={`rounded-xl border p-4 space-y-2 ${theme.card}`}>
              <div className="text-xs font-semibold uppercase tracking-wider">
                Open Tasks ({personTasks.length})
              </div>
              <div className="space-y-1">
                {personTasks.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => onOpenTask(t.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-md border text-xs text-left ${theme.btnOutline}`}
                  >
                    <span className="truncate">
                      <span className="font-mono font-semibold mr-2">{t.id}</span>
                      {t.title}
                    </span>
                    <span className={`text-[10px] shrink-0 capitalize ${theme.muted}`}>
                      {t.status.replace('_', ' ')}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

        <div className={`rounded-xl border p-4 space-y-2.5 ${theme.card}`}>
          <div className="text-xs font-semibold uppercase tracking-wider">Parking Lot (Next 1-on-1)</div>
          <div className="space-y-1.5">
            {selectedPerson.parkingLot.map((item, idx) => (
              <div key={idx} className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-md text-xs ${theme.subtleBg}`}>
                <span>• {item}</span>
                <button
                  onClick={() => onRemoveParkingLot(selectedPerson.slug, idx)}
                  className={`p-1 rounded opacity-60 hover:opacity-100 ${theme.btnGhost}`}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
          <form onSubmit={submitParking} className="flex gap-2">
            <input
              type="text"
              value={parkingInput}
              onChange={(e) => setParkingInput(e.target.value)}
              placeholder="Add topic for next 1-on-1..."
              className={`flex-1 px-3 py-1.5 rounded-md text-xs border outline-none ${theme.input}`}
            />
            <button type="submit" className={`px-3 py-1.5 rounded-md text-xs font-medium border ${theme.btnOutline}`}>
              Add
            </button>
          </form>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className={`text-xs font-semibold uppercase tracking-wider ${theme.muted}`}>
              Rolling 1-on-1 Log (Newest First)
            </div>
            <div className="flex items-center gap-3">
              {selectedPerson.logs.length > 2 && (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedLogs((prev) =>
                      prev.size > 0 ? new Set() : new Set(selectedPerson.logs.map((_, idx) => idx))
                    )
                  }
                  className={`text-xs font-medium ${theme.muted} hover:underline`}
                >
                  {expandedLogs.size > 0 ? 'Collapse Old' : `Expand All (${selectedPerson.logs.length})`}
                </button>
              )}
              {editingIndex !== 'new' && (
                <button onClick={startNewLog} className={`text-xs font-medium ${theme.muted} hover:underline`}>
                  + Prepare / Log New 1-on-1
                </button>
              )}
            </div>
          </div>

          {editingIndex === 'new' && renderInlineEditor('New 1-on-1 (Prep / Live Notes)')}

          {selectedPerson.logs.map((log, i) => {
            if (editingIndex === i) return <div key={i}>{renderInlineEditor(`Edit 1-on-1`)}</div>;
            const isCollapsed = i >= 2 && !expandedLogs.has(i);
            if (isCollapsed) {
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setExpandedLogs((prev) => new Set(prev).add(i))}
                  className={`w-full rounded-xl border px-4 py-2.5 flex items-center justify-between gap-3 text-left text-xs transition-colors ${theme.card} ${theme.cardHover}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-semibold font-mono shrink-0">{log.date}</span>
                    <span className={`truncate ${theme.muted}`}>{log.workingOn || log.coaching || '1-on-1 entry'}</span>
                  </div>
                  <span className={`text-[11px] shrink-0 ${theme.muted}`}>Expand</span>
                </button>
              );
            }
            return (
              <div key={i} className={`rounded-xl border p-4 space-y-3 ${theme.card}`}>
                <div className={`flex items-center justify-between pb-2 border-b ${theme.border}`}>
                  <span className="text-sm font-semibold font-mono">{log.date}</span>
                  <div className="flex items-center gap-2">
                    {i >= 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedLogs((prev) => {
                            const next = new Set(prev);
                            next.delete(i);
                            return next;
                          })
                        }
                        className={`px-2 py-1 rounded-md text-[11px] border ${theme.btnOutline}`}
                      >
                        Collapse
                      </button>
                    )}
                    <button
                      onClick={() => startEditLog(i)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium border ${theme.btnOutline}`}
                    >
                      Edit Notes
                    </button>
                  </div>
                </div>
                <div className="space-y-3 text-xs">
                  <div>
                    <span className="font-semibold block mb-0.5">Working On & Approach</span>
                    <p className={`whitespace-pre-wrap leading-relaxed ${theme.muted}`}>{log.workingOn || '—'}</p>
                  </div>
                  <div>
                    <span className="font-semibold block mb-0.5">Inputs / Coaching Given</span>
                    <p className={`whitespace-pre-wrap leading-relaxed ${theme.muted}`}>{log.coaching || '—'}</p>
                  </div>
                  <div>
                    <span className="font-semibold block mb-0.5">Feedback Requested</span>
                    <p className={`whitespace-pre-wrap leading-relaxed ${theme.muted}`}>{log.feedbackRequested || '—'}</p>
                  </div>
                  <div>
                    <span className="font-semibold block mb-0.5">Concerns Raised</span>
                    <p className={`whitespace-pre-wrap leading-relaxed ${theme.muted}`}>{log.concerns || 'None raised.'}</p>
                  </div>
                </div>
                {log.actionItems.length > 0 && (
                  <div className={`pt-2 border-t text-xs ${theme.border}`}>
                    <span className="font-semibold block mb-1">Action Items</span>
                    <ul className="space-y-1">
                      {log.actionItems.map((act, idx) => (
                        <li key={idx} className={theme.muted}>☐ {act}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <BacklinksCard
          theme={theme}
          isDark={isDark}
          kind="people"
          slug={selectedPerson.slug}
          refreshToken={backlinkToken}
          onSelect={onSelectBacklink}
        />
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 4: LEADS
// ============================================================================

export function LeadsScreen({
  theme,
  isDark,
  leads,
  selectedLead,
  onSelectLead,
  onAddLead,
  onToggleExpectation,
  onAddExpectation,
  onRemoveExpectation,
  onAddParkingLot,
  onRemoveParkingLot,
  onSelectBacklink,
  backlinkToken,
  onSaveLog
}: {
  theme: ThemeClasses;
  isDark: boolean;
  leads: Lead[];
  selectedLead: Lead | null;
  onSelectLead: (slug: string) => void;
  onAddLead: (name: string, role: string) => void;
  onToggleExpectation: (leadSlug: string, expId: string) => void;
  onAddExpectation: (leadSlug: string, text: string, target: string) => void;
  onRemoveExpectation: (leadSlug: string, expId: string) => void;
  onAddParkingLot: (leadSlug: string, text: string) => void;
  onRemoveParkingLot: (leadSlug: string, index: number) => void;
  onSelectBacklink: (item: BacklinkItem) => void;
  backlinkToken: number;
  onSaveLog: (
    slug: string,
    index: number | null,
    entry: { date: string; inputs: string; covered: string; decisions: string; actionItems: string }
  ) => void;
}) {
  const [editingIndex, setEditingIndex] = useState<number | 'new' | null>(null);
  const [focused, setFocused] = useState(false);
  const [expandedLogs, setExpandedLogs] = useState<Set<number>>(() => new Set());
  const [editorFull, setEditorFull] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [addingLead, setAddingLead] = useState(false);
  const [newLeadName, setNewLeadName] = useState('');
  const [newLeadRole, setNewLeadRole] = useState('');
  const [expText, setExpText] = useState('');
  const [expTarget, setExpTarget] = useState('');
  const [parkingInput, setParkingInput] = useState('');
  const [draft, setDraft] = useState({ date: TODAY, inputs: '', covered: '', decisions: '', actionItems: '' });

  const draftKey =
    selectedLead && editingIndex !== null ? `leadmark_draft_lead_${selectedLead.slug}_${editingIndex}` : null;

  useEffect(() => {
    if (!draftKey || editingIndex === null) return;
    const t = window.setTimeout(() => {
      writeDraft(draftKey, draft);
      setDraftSavedAt(formatClock());
    }, 600);
    return () => window.clearTimeout(t);
  }, [draft, draftKey, editingIndex]);

  useEffect(() => {
    if (!editorFull) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditorFull(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editorFull]);

  const submitNewLead = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLeadName.trim()) return;
    onAddLead(newLeadName.trim(), newLeadRole.trim());
    setNewLeadName('');
    setNewLeadRole('');
    setAddingLead(false);
  };

  if (!selectedLead) {
    return (
      <div className={`rounded-xl border p-8 text-center space-y-3 ${theme.card}`}>
        <p className={`text-sm ${theme.muted}`}>No stakeholders/leads added yet.</p>
        <form onSubmit={submitNewLead} className="max-w-sm mx-auto flex flex-col gap-2 text-xs">
          <input
            type="text"
            required
            value={newLeadName}
            onChange={(e) => setNewLeadName(e.target.value)}
            placeholder="Full name (e.g., Vikram Mehta)"
            className={`px-3 py-2 rounded-md border outline-none ${theme.input}`}
          />
          <input
            type="text"
            value={newLeadRole}
            onChange={(e) => setNewLeadRole(e.target.value)}
            placeholder="Role (e.g., Director of Engineering)"
            className={`px-3 py-2 rounded-md border outline-none ${theme.input}`}
          />
          <button type="submit" className={`px-4 py-2 rounded-md font-medium ${theme.btnPrimary}`}>
            + Add Lead
          </button>
        </form>
      </div>
    );
  }

  const startNew = () => {
    const key = `leadmark_draft_lead_${selectedLead.slug}_new`;
    const saved = readDraft<typeof draft>(key);
    setDraft(saved || { date: TODAY, inputs: '', covered: '', decisions: '', actionItems: '' });
    setDraftSavedAt(saved ? 'Restored draft' : null);
    setEditingIndex('new');
  };

  const startEdit = (idx: number) => {
    const log = selectedLead.logs[idx];
    const key = `leadmark_draft_lead_${selectedLead.slug}_${idx}`;
    const saved = readDraft<typeof draft>(key);
    setDraft(
      saved || {
        date: log.date,
        inputs: log.inputs,
        covered: log.covered,
        decisions: log.decisions,
        actionItems: log.actionItems.join('\n')
      }
    );
    setDraftSavedAt(saved ? 'Restored draft' : null);
    setEditingIndex(idx);
  };

  const cancelDraft = () => {
    if (draftKey) clearDraft(draftKey);
    setEditingIndex(null);
    setEditorFull(false);
    setDraftSavedAt(null);
  };

  const saveDraft = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveLog(selectedLead.slug, editingIndex === 'new' ? null : editingIndex, draft);
    if (draftKey) clearDraft(draftKey);
    setEditingIndex(null);
    setEditorFull(false);
    setDraftSavedAt(null);
  };

  const renderInlineEditor = (label: string) => (
    <form
      onSubmit={saveDraft}
      className={
        editorFull
          ? `fixed inset-0 m-0 w-screen h-screen z-[60] flex flex-col p-6 gap-4 text-xs overflow-y-auto ${
              isDark ? 'bg-zinc-950 text-zinc-100' : 'bg-white text-zinc-900'
            }`
          : `rounded-xl border p-4 space-y-3 text-xs ${theme.card} ${
              isDark ? 'ring-1 ring-zinc-700' : 'ring-1 ring-zinc-300'
            }`
      }
    >
      <div className={`flex flex-wrap items-center justify-between gap-2 pb-2 border-b ${theme.border}`}>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-sm">{label} · {selectedLead.name}</span>
          <input
            type="date"
            value={draft.date}
            onChange={(e) => setDraft({ ...draft, date: e.target.value })}
            className={`px-2 py-1 rounded border font-mono text-[11px] outline-none ${theme.input}`}
          />
          {draftSavedAt && (
            <span className={`text-[11px] font-mono ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
              ● Auto-saved {draftSavedAt}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setEditorFull((v) => !v)}
          title={editorFull ? 'Exit Full Screen (Esc)' : 'Full Screen Notes'}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-medium ${theme.btnOutline}`}
        >
          {editorFull ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          <span>{editorFull ? 'Exit Full Screen' : 'Full Screen'}</span>
        </button>
      </div>
      <div className="space-y-3">
        <div>
          <label className="block font-medium mb-1">Expectations / Inputs Received</label>
          <textarea
            rows={4}
            value={draft.inputs}
            onChange={(e) => setDraft({ ...draft, inputs: e.target.value })}
            placeholder="Priorities, feedback, or expectations shared..."
            className={`w-full px-3 py-2 rounded-md border outline-none font-mono text-xs resize-y ${theme.input}`}
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Content Covered / Talking Points</label>
          <textarea
            rows={4}
            value={draft.covered}
            onChange={(e) => setDraft({ ...draft, covered: e.target.value })}
            placeholder="Prep talking points or detailed discussion notes..."
            className={`w-full px-3 py-2 rounded-md border outline-none font-mono text-xs resize-y ${theme.input}`}
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Decisions Made</label>
          <textarea
            rows={3}
            value={draft.decisions}
            onChange={(e) => setDraft({ ...draft, decisions: e.target.value })}
            placeholder="- [DECISION] ..."
            className={`w-full px-3 py-2 rounded-md border outline-none font-mono text-xs resize-y ${theme.input}`}
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Action Items (1 per line)</label>
          <textarea
            rows={3}
            value={draft.actionItems}
            onChange={(e) => setDraft({ ...draft, actionItems: e.target.value })}
            placeholder="Send updated timeline email by Friday"
            className={`w-full px-3 py-2 rounded-md border outline-none font-mono text-xs resize-y ${theme.input}`}
          />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={cancelDraft} className={`px-3 py-1.5 rounded-md border ${theme.btnOutline}`}>
          Cancel
        </button>
        <button type="submit" className={`px-3.5 py-1.5 rounded-md font-medium ${theme.btnPrimary}`}>
          Save Notes
        </button>
      </div>
    </form>
  );

  return (
    <div className={focused ? 'space-y-4' : 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start'}>
      {!focused && (
        <div className={`lg:col-span-3 rounded-xl border p-2.5 space-y-1 ${theme.card}`}>
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className={`text-xs font-semibold uppercase tracking-wider ${theme.muted}`}>
              Stakeholders & Leads
            </span>
          <button
            onClick={() => setAddingLead((v) => !v)}
            className={`p-1 rounded-md transition-colors ${theme.btnGhost}`}
            title="Add Stakeholder / Lead"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {addingLead && (
          <form onSubmit={submitNewLead} className={`p-2 rounded-lg border space-y-1.5 text-xs mb-1 ${theme.border} ${theme.subtleBg}`}>
            <input
              autoFocus
              required
              type="text"
              value={newLeadName}
              onChange={(e) => setNewLeadName(e.target.value)}
              placeholder="Name..."
              className={`w-full px-2 py-1 rounded border outline-none ${theme.input}`}
            />
            <input
              type="text"
              value={newLeadRole}
              onChange={(e) => setNewLeadRole(e.target.value)}
              placeholder="Role..."
              className={`w-full px-2 py-1 rounded border outline-none ${theme.input}`}
            />
            <div className="flex justify-end gap-1">
              <button type="button" onClick={() => setAddingLead(false)} className={`px-2 py-1 rounded text-[11px] border ${theme.btnOutline}`}>
                Cancel
              </button>
              <button type="submit" className={`px-2 py-1 rounded text-[11px] font-medium ${theme.btnPrimary}`}>
                Add
              </button>
            </div>
          </form>
        )}

        {leads.map((l) => {
          const active = l.slug === selectedLead.slug;
          return (
            <button
              key={l.slug}
              onClick={() => onSelectLead(l.slug)}
              className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center gap-3 transition-colors ${
                active ? (isDark ? 'bg-zinc-800 text-zinc-100' : 'bg-zinc-100 text-zinc-900') : theme.btnGhost
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${
                  isDark ? 'bg-zinc-700 text-zinc-200' : 'bg-zinc-200 text-zinc-700'
                }`}
              >
                {l.initials}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">{l.name}</div>
                <div className={`text-[11px] truncate ${theme.muted}`}>{l.role}</div>
              </div>
            </button>
          );
        })}
      </div>
      )}

      <div className={focused ? 'space-y-4' : 'lg:col-span-9 space-y-4'}>
        <div className={`px-4 py-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${theme.card}`}>
          <div>
            <h2 className="text-base font-semibold tracking-tight">{selectedLead.name}</h2>
            <p className={`text-xs mt-0.5 ${theme.muted}`}>
              {selectedLead.role} · Last Sync: <span className="font-mono">{selectedLead.lastMet}</span> ·{' '}
              <span className="font-mono">leads/{selectedLead.slug}.md</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setFocused((v) => !v)}
              title={focused ? 'Show Leads list' : 'Expand to full screen'}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${theme.btnOutline}`}
            >
              {focused ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{focused ? 'Exit Focus' : 'Focus'}</span>
            </button>
            <button
              onClick={startNew}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${theme.btnPrimary}`}
            >
              <Plus className="w-3.5 h-3.5" /> New Sync Note
            </button>
          </div>
        </div>

        <div className={`rounded-xl border overflow-hidden ${theme.card}`}>
          <div className={`px-4 py-2.5 border-b flex items-center gap-2 ${theme.border}`}>
            <Target className="w-4 h-4 text-blue-500" />
            <span className="text-xs font-semibold uppercase tracking-wider">Active Expectations & Commitments</span>
          </div>
          <div className={`divide-y ${isDark ? 'divide-zinc-800' : 'divide-zinc-100'}`}>
            {selectedLead.expectations.map((exp) => (
              <div key={exp.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <button onClick={() => onToggleExpectation(selectedLead.slug, exp.id)} className="flex items-center gap-3 text-left min-w-0">
                  {exp.status === 'done' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : (
                    <Circle className={`w-4 h-4 shrink-0 ${theme.muted}`} />
                  )}
                  <span className={`text-xs truncate ${exp.status === 'done' ? 'line-through opacity-50' : 'font-medium'}`}>
                    {exp.text}
                  </span>
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  {exp.target && <span className={`text-[11px] font-mono ${theme.muted}`}>Target: {exp.target}</span>}
                  <button
                    onClick={() => onRemoveExpectation(selectedLead.slug, exp.id)}
                    className={`p-1 rounded opacity-50 hover:opacity-100 ${theme.btnGhost}`}
                    title="Remove expectation"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!expText.trim()) return;
              onAddExpectation(selectedLead.slug, expText, expTarget);
              setExpText('');
              setExpTarget('');
            }}
            className={`px-4 py-2.5 border-t flex items-center gap-2 flex-wrap text-xs ${theme.border} ${theme.subtleBg}`}
          >
            <input
              type="text"
              value={expText}
              onChange={(e) => setExpText(e.target.value)}
              placeholder="Add expectation or commitment..."
              className={`flex-1 min-w-[200px] px-2.5 py-1 rounded border outline-none ${theme.input}`}
            />
            <input
              type="date"
              value={expTarget}
              onChange={(e) => setExpTarget(e.target.value)}
              className={`px-2 py-1 rounded border outline-none font-mono text-[11px] ${theme.input}`}
            />
            <button type="submit" className={`px-3 py-1 rounded font-medium border ${theme.btnOutline}`}>
              + Add
            </button>
          </form>
        </div>

        <div className={`rounded-xl border p-4 space-y-2.5 ${theme.card}`}>
          <div className="text-xs font-semibold uppercase tracking-wider">Parking Lot (Next Sync)</div>
          <div className="space-y-1.5">
            {selectedLead.parkingLot.map((item, idx) => (
              <div key={idx} className={`flex items-center justify-between gap-2 text-xs px-3 py-1.5 rounded-md ${theme.subtleBg}`}>
                <span>• {item}</span>
                <button
                  onClick={() => onRemoveParkingLot(selectedLead.slug, idx)}
                  className={`p-1 rounded opacity-60 hover:opacity-100 ${theme.btnGhost}`}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!parkingInput.trim()) return;
              onAddParkingLot(selectedLead.slug, parkingInput);
              setParkingInput('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={parkingInput}
              onChange={(e) => setParkingInput(e.target.value)}
              placeholder="Add topic for next sync..."
              className={`flex-1 px-3 py-1.5 rounded-md text-xs border outline-none ${theme.input}`}
            />
            <button type="submit" className={`px-3 py-1.5 rounded-md text-xs font-medium border ${theme.btnOutline}`}>
              Add
            </button>
          </form>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className={`text-xs font-semibold uppercase tracking-wider ${theme.muted}`}>Rolling Sync Log</div>
            {selectedLead.logs.length > 2 && (
              <button
                type="button"
                onClick={() =>
                  setExpandedLogs((prev) =>
                    prev.size > 0 ? new Set() : new Set(selectedLead.logs.map((_, idx) => idx))
                  )
                }
                className={`text-xs font-medium ${theme.muted} hover:underline`}
              >
                {expandedLogs.size > 0 ? 'Collapse Old' : `Expand All (${selectedLead.logs.length})`}
              </button>
            )}
          </div>
          {editingIndex === 'new' && renderInlineEditor('New Sync Note (Prep / Live Notes)')}
          {selectedLead.logs.map((log, i) => {
            if (editingIndex === i) return <div key={i}>{renderInlineEditor('Edit Sync Note')}</div>;
            const isCollapsed = i >= 2 && !expandedLogs.has(i);
            if (isCollapsed) {
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setExpandedLogs((prev) => new Set(prev).add(i))}
                  className={`w-full rounded-xl border px-4 py-2.5 flex items-center justify-between gap-3 text-left text-xs transition-colors ${theme.card} ${theme.cardHover}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-semibold font-mono shrink-0">{log.date}</span>
                    <span className={`truncate ${theme.muted}`}>{log.covered || log.inputs || 'Sync entry'}</span>
                  </div>
                  <span className={`text-[11px] shrink-0 ${theme.muted}`}>Expand</span>
                </button>
              );
            }
            return (
              <div key={i} className={`rounded-xl border p-4 space-y-2.5 text-xs ${theme.card}`}>
                <div className={`flex items-center justify-between pb-2 border-b ${theme.border}`}>
                  <span className="text-sm font-semibold font-mono">{log.date}</span>
                  <div className="flex items-center gap-2">
                    {i >= 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedLogs((prev) => {
                            const next = new Set(prev);
                            next.delete(i);
                            return next;
                          })
                        }
                        className={`px-2 py-1 rounded-md text-[11px] border ${theme.btnOutline}`}
                      >
                        Collapse
                      </button>
                    )}
                    <button
                      onClick={() => startEdit(i)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium border ${theme.btnOutline}`}
                    >
                      Edit Notes
                    </button>
                  </div>
                </div>
                <div>
                  <span className="font-semibold">Expectations / Inputs Received: </span>
                  <span className={theme.muted}>{log.inputs || '—'}</span>
                </div>
                <div>
                  <span className="font-semibold">Content Covered: </span>
                  <span className={theme.muted}>{log.covered || '—'}</span>
                </div>
                <div>
                  <span className="font-semibold">Decisions Made: </span>
                  <span className={theme.muted}>{log.decisions || '—'}</span>
                </div>
                {log.actionItems.length > 0 && (
                  <div className={`pt-2 border-t ${theme.border}`}>
                    <span className="font-semibold block mb-1">Action Items</span>
                    <ul className="space-y-1">
                      {log.actionItems.map((a, idx) => (
                        <li key={idx} className={theme.muted}>☐ {a}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <BacklinksCard
          theme={theme}
          isDark={isDark}
          kind="leads"
          slug={selectedLead.slug}
          refreshToken={backlinkToken}
          onSelect={onSelectBacklink}
        />
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 5: MEETINGS
// ============================================================================

export function MeetingsScreen({
  theme,
  isDark,
  meetings,
  selectedMeeting,
  onSelectMeeting,
  onAddMeeting,
  onAddParkingLot,
  onRemoveParkingLot,
  people,
  onOpenTask,
  onCreateTaskFromAction,
  onSelectBacklink,
  backlinkToken,
  onSaveLog
}: {
  theme: ThemeClasses;
  isDark: boolean;
  meetings: Meeting[];
  selectedMeeting: Meeting | null;
  onSelectMeeting: (slug: string) => void;
  onAddMeeting: (title: string, cadence: string) => void;
  onAddParkingLot: (meetingSlug: string, text: string) => void;
  onRemoveParkingLot: (meetingSlug: string, index: number) => void;
  people: Person[];
  onOpenTask: (taskId: string) => void;
  onCreateTaskFromAction: (meetingSlug: string, logIndex: number, actionIndex: number) => Promise<void>;
  onSelectBacklink: (item: BacklinkItem) => void;
  backlinkToken: number;
  onSaveLog: (
    slug: string,
    index: number | null,
    entry: { date: string; updates: string; concerns: string; decisions: string; actionItemsText: string }
  ) => void;
}) {
  const [editingIndex, setEditingIndex] = useState<number | 'new' | null>(null);
  const [creatingKey, setCreatingKey] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [expandedLogs, setExpandedLogs] = useState<Set<number>>(() => new Set());
  const [editorFull, setEditorFull] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [addingMeeting, setAddingMeeting] = useState(false);
  const [newMeetingTitle, setNewMeetingTitle] = useState('');
  const [newMeetingCadence, setNewMeetingCadence] = useState('');
  const [parkingInput, setParkingInput] = useState('');
  const [draft, setDraft] = useState({ date: TODAY, updates: '', concerns: '', decisions: '', actionItemsText: '' });

  const draftKey =
    selectedMeeting && editingIndex !== null
      ? `leadmark_draft_meeting_${selectedMeeting.slug}_${editingIndex}`
      : null;

  useEffect(() => {
    if (!draftKey || editingIndex === null) return;
    const t = window.setTimeout(() => {
      writeDraft(draftKey, draft);
      setDraftSavedAt(formatClock());
    }, 600);
    return () => window.clearTimeout(t);
  }, [draft, draftKey, editingIndex]);

  useEffect(() => {
    if (!editorFull) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditorFull(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editorFull]);

  const submitNewMeeting = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMeetingTitle.trim()) return;
    onAddMeeting(newMeetingTitle.trim(), newMeetingCadence.trim());
    setNewMeetingTitle('');
    setNewMeetingCadence('');
    setAddingMeeting(false);
  };

  if (!selectedMeeting) {
    return (
      <div className={`rounded-xl border p-8 text-center space-y-3 ${theme.card}`}>
        <p className={`text-sm ${theme.muted}`}>No recurring team meetings added yet.</p>
        <form onSubmit={submitNewMeeting} className="max-w-sm mx-auto flex flex-col gap-2 text-xs">
          <input
            type="text"
            required
            value={newMeetingTitle}
            onChange={(e) => setNewMeetingTitle(e.target.value)}
            placeholder="Meeting title (e.g., Weekly Team Sync)"
            className={`px-3 py-2 rounded-md border outline-none ${theme.input}`}
          />
          <input
            type="text"
            value={newMeetingCadence}
            onChange={(e) => setNewMeetingCadence(e.target.value)}
            placeholder="Cadence (e.g., Every Tuesday · 11:00 AM)"
            className={`px-3 py-2 rounded-md border outline-none ${theme.input}`}
          />
          <button type="submit" className={`px-4 py-2 rounded-md font-medium ${theme.btnPrimary}`}>
            + Add Meeting Series
          </button>
        </form>
      </div>
    );
  }

  const startNew = () => {
    const key = `leadmark_draft_meeting_${selectedMeeting.slug}_new`;
    const saved = readDraft<typeof draft>(key);
    setDraft(saved || { date: TODAY, updates: '', concerns: '', decisions: '', actionItemsText: '' });
    setDraftSavedAt(saved ? 'Restored draft' : null);
    setEditingIndex('new');
  };

  const startEdit = (idx: number) => {
    const log = selectedMeeting.logs[idx];
    const key = `leadmark_draft_meeting_${selectedMeeting.slug}_${idx}`;
    const saved = readDraft<typeof draft>(key);
    setDraft(
      saved || {
        date: log.date,
        updates: log.updates,
        concerns: log.concerns,
        decisions: log.decisions,
        actionItemsText: log.actionItems
          .map((a) => (a.taskId ? `${a.taskId}: ${a.text} @${a.owner}` : a.text))
          .join('\n')
      }
    );
    setDraftSavedAt(saved ? 'Restored draft' : null);
    setEditingIndex(idx);
  };

  const cancelDraft = () => {
    if (draftKey) clearDraft(draftKey);
    setEditingIndex(null);
    setEditorFull(false);
    setDraftSavedAt(null);
  };

  const saveDraft = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveLog(selectedMeeting.slug, editingIndex === 'new' ? null : editingIndex, draft);
    if (draftKey) clearDraft(draftKey);
    setEditingIndex(null);
    setEditorFull(false);
    setDraftSavedAt(null);
  };

  const renderInlineEditor = (label: string) => (
    <form
      onSubmit={saveDraft}
      className={
        editorFull
          ? `fixed inset-0 m-0 w-screen h-screen z-[60] flex flex-col p-6 gap-4 text-xs overflow-y-auto ${
              isDark ? 'bg-zinc-950 text-zinc-100' : 'bg-white text-zinc-900'
            }`
          : `rounded-xl border p-4 space-y-3 text-xs ${theme.card} ${
              isDark ? 'ring-1 ring-zinc-700' : 'ring-1 ring-zinc-300'
            }`
      }
    >
      <div className={`flex flex-wrap items-center justify-between gap-2 pb-2 border-b ${theme.border}`}>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-semibold text-sm">{label} · {selectedMeeting.title}</span>
          <input
            type="date"
            value={draft.date}
            onChange={(e) => setDraft({ ...draft, date: e.target.value })}
            className={`px-2 py-1 rounded border font-mono text-[11px] outline-none ${theme.input}`}
          />
          {draftSavedAt && (
            <span className={`text-[11px] font-mono ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
              ● Auto-saved {draftSavedAt}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setEditorFull((v) => !v)}
          title={editorFull ? 'Exit Full Screen (Esc)' : 'Full Screen Notes'}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-medium ${theme.btnOutline}`}
        >
          {editorFull ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          <span>{editorFull ? 'Exit Full Screen' : 'Full Screen'}</span>
        </button>
      </div>
      <div className="space-y-3">
        <div>
          <label className="block font-medium mb-1">Key Updates / Agenda</label>
          <textarea
            rows={5}
            value={draft.updates}
            onChange={(e) => setDraft({ ...draft, updates: e.target.value })}
            placeholder="Prepare agenda items or capture detailed live notes (Markdown supported)..."
            className={`w-full px-3 py-2 rounded-md border outline-none font-mono text-xs resize-y ${theme.input}`}
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Blockers / Concerns</label>
          <textarea
            rows={3}
            value={draft.concerns}
            onChange={(e) => setDraft({ ...draft, concerns: e.target.value })}
            placeholder="- [CONCERN] ..."
            className={`w-full px-3 py-2 rounded-md border outline-none font-mono text-xs resize-y ${theme.input}`}
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Decisions</label>
          <textarea
            rows={3}
            value={draft.decisions}
            onChange={(e) => setDraft({ ...draft, decisions: e.target.value })}
            placeholder="- [DECISION] ..."
            className={`w-full px-3 py-2 rounded-md border outline-none font-mono text-xs resize-y ${theme.input}`}
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Action Items (1 per line)</label>
          <textarea
            rows={3}
            value={draft.actionItemsText}
            onChange={(e) => setDraft({ ...draft, actionItemsText: e.target.value })}
            placeholder="T-014: Follow up on batch retry @rahul-sharma"
            className={`w-full px-3 py-2 rounded-md border outline-none font-mono text-xs resize-y ${theme.input}`}
          />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={cancelDraft} className={`px-3 py-1.5 rounded-md border ${theme.btnOutline}`}>
          Cancel
        </button>
        <button type="submit" className={`px-3.5 py-1.5 rounded-md font-medium ${theme.btnPrimary}`}>
          Save Notes
        </button>
      </div>
    </form>
  );

  return (
    <div className={focused ? 'space-y-4' : 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start'}>
      {!focused && (
        <div className={`lg:col-span-3 rounded-xl border p-2.5 space-y-1 ${theme.card}`}>
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className={`text-xs font-semibold uppercase tracking-wider ${theme.muted}`}>
              Recurring Meetings
            </span>
          <button
            onClick={() => setAddingMeeting((v) => !v)}
            className={`p-1 rounded-md transition-colors ${theme.btnGhost}`}
            title="Add Recurring Meeting"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {addingMeeting && (
          <form onSubmit={submitNewMeeting} className={`p-2 rounded-lg border space-y-1.5 text-xs mb-1 ${theme.border} ${theme.subtleBg}`}>
            <input
              autoFocus
              required
              type="text"
              value={newMeetingTitle}
              onChange={(e) => setNewMeetingTitle(e.target.value)}
              placeholder="Meeting title..."
              className={`w-full px-2 py-1 rounded border outline-none ${theme.input}`}
            />
            <input
              type="text"
              value={newMeetingCadence}
              onChange={(e) => setNewMeetingCadence(e.target.value)}
              placeholder="Cadence (e.g., Weekly)..."
              className={`w-full px-2 py-1 rounded border outline-none ${theme.input}`}
            />
            <div className="flex justify-end gap-1">
              <button type="button" onClick={() => setAddingMeeting(false)} className={`px-2 py-1 rounded text-[11px] border ${theme.btnOutline}`}>
                Cancel
              </button>
              <button type="submit" className={`px-2 py-1 rounded text-[11px] font-medium ${theme.btnPrimary}`}>
                Add
              </button>
            </div>
          </form>
        )}

        {meetings.map((m) => {
          const active = m.slug === selectedMeeting.slug;
          return (
            <button
              key={m.slug}
              onClick={() => onSelectMeeting(m.slug)}
              className={`w-full text-left px-3 py-2 rounded-lg transition-colors ${
                active ? (isDark ? 'bg-zinc-800 text-zinc-100' : 'bg-zinc-100 text-zinc-900') : theme.btnGhost
              }`}
            >
              <div className="text-sm font-medium truncate">{m.title}</div>
              <div className={`text-[11px] truncate ${theme.muted}`}>{m.cadence}</div>
            </button>
          );
        })}
      </div>
      )}

      <div className={focused ? 'space-y-4' : 'lg:col-span-9 space-y-4'}>
        <div className={`px-4 py-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${theme.card}`}>
          <div>
            <h2 className="text-base font-semibold tracking-tight">{selectedMeeting.title}</h2>
            <p className={`text-xs mt-0.5 ${theme.muted}`}>
              {selectedMeeting.cadence} · <span className="font-mono">meetings/{selectedMeeting.slug}.md</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setFocused((v) => !v)}
              title={focused ? 'Show Meetings list' : 'Expand to full screen'}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${theme.btnOutline}`}
            >
              {focused ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{focused ? 'Exit Focus' : 'Focus'}</span>
            </button>
            <button
              onClick={startNew}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${theme.btnPrimary}`}
            >
              <Plus className="w-3.5 h-3.5" /> New Meeting Note
            </button>
          </div>
        </div>

        <div className={`rounded-xl border p-4 space-y-2.5 ${theme.card}`}>
          <div className="text-xs font-semibold uppercase tracking-wider">Parking Lot (Next Meeting)</div>
          <div className="space-y-1.5">
            {selectedMeeting.parkingLot.map((item, idx) => (
              <div key={idx} className={`flex items-center justify-between gap-2 text-xs px-3 py-1.5 rounded-md ${theme.subtleBg}`}>
                <span>• {item}</span>
                <button
                  onClick={() => onRemoveParkingLot(selectedMeeting.slug, idx)}
                  className={`p-1 rounded opacity-60 hover:opacity-100 ${theme.btnGhost}`}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!parkingInput.trim()) return;
              onAddParkingLot(selectedMeeting.slug, parkingInput);
              setParkingInput('');
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={parkingInput}
              onChange={(e) => setParkingInput(e.target.value)}
              placeholder="Add topic for next meeting..."
              className={`flex-1 px-3 py-1.5 rounded-md text-xs border outline-none ${theme.input}`}
            />
            <button type="submit" className={`px-3 py-1.5 rounded-md text-xs font-medium border ${theme.btnOutline}`}>
              Add
            </button>
          </form>
        </div>

        <div className="space-y-3">
          {selectedMeeting.logs.length > 2 && (
            <div className="flex items-center justify-between">
              <span className={`text-xs font-semibold uppercase tracking-wider ${theme.muted}`}>
                Meeting Log (Newest First)
              </span>
              <button
                type="button"
                onClick={() =>
                  setExpandedLogs((prev) =>
                    prev.size > 0 ? new Set() : new Set(selectedMeeting.logs.map((_, idx) => idx))
                  )
                }
                className={`text-xs font-medium ${theme.muted} hover:underline`}
              >
                {expandedLogs.size > 0 ? 'Collapse Old' : `Expand All (${selectedMeeting.logs.length})`}
              </button>
            </div>
          )}
          {editingIndex === 'new' && renderInlineEditor('New Meeting Note (Prep / Live Notes)')}
          {selectedMeeting.logs.map((log, i) => {
            if (editingIndex === i) return <div key={i}>{renderInlineEditor('Edit Meeting Note')}</div>;
            const isCollapsed = i >= 2 && !expandedLogs.has(i);
            if (isCollapsed) {
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setExpandedLogs((prev) => new Set(prev).add(i))}
                  className={`w-full rounded-xl border px-4 py-2.5 flex items-center justify-between gap-3 text-left text-xs transition-colors ${theme.card} ${theme.cardHover}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-semibold font-mono shrink-0">{log.date}</span>
                    <span className={`truncate ${theme.muted}`}>{log.updates || log.decisions || 'Meeting entry'}</span>
                  </div>
                  <span className={`text-[11px] shrink-0 ${theme.muted}`}>Expand</span>
                </button>
              );
            }
            return (
              <div key={i} className={`rounded-xl border p-4 space-y-2.5 text-xs ${theme.card}`}>
                <div className={`flex items-center justify-between pb-2 border-b ${theme.border}`}>
                  <span className="text-sm font-semibold font-mono">{log.date}</span>
                  <div className="flex items-center gap-2">
                    {i >= 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedLogs((prev) => {
                            const next = new Set(prev);
                            next.delete(i);
                            return next;
                          })
                        }
                        className={`px-2 py-1 rounded-md text-[11px] border ${theme.btnOutline}`}
                      >
                        Collapse
                      </button>
                    )}
                    <button
                      onClick={() => startEdit(i)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium border ${theme.btnOutline}`}
                    >
                      Edit Notes
                    </button>
                  </div>
                </div>
                <div>
                  <span className="font-semibold">Key Updates: </span>
                  <span className={theme.muted}>{log.updates || '—'}</span>
                </div>
                <div>
                  <span className="font-semibold">Blockers / Concerns: </span>
                  <span className={theme.muted}>{log.concerns || '—'}</span>
                </div>
                <div>
                  <span className="font-semibold">Decisions: </span>
                  <span className={theme.muted}>{log.decisions || '—'}</span>
                </div>
                {log.actionItems.length > 0 && (
                  <div className={`pt-2 border-t ${theme.border}`}>
                    <span className="font-semibold block mb-1.5">Linked Action Items</span>
                    <div className="space-y-1.5">
                      {log.actionItems.map((act, idx) =>
                        act.taskId ? (
                          <button
                            key={idx}
                            onClick={() => onOpenTask(act.taskId)}
                            className={`w-full flex items-center justify-between px-3 py-1.5 rounded-md border text-left transition-colors ${theme.btnOutline}`}
                          >
                            <span>
                              <span className="font-mono font-semibold mr-2">{act.taskId}</span>
                              {act.text}
                            </span>
                            <span className={`text-[11px] ${theme.muted}`}>@{getAssigneeName(act.owner, people)}</span>
                          </button>
                        ) : (
                          <div
                            key={idx}
                            className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-md ${theme.subtleBg} ${theme.muted}`}
                          >
                            <span className="min-w-0 truncate">☐ {act.text}</span>
                            <button
                              type="button"
                              disabled={creatingKey === `${i}-${idx}`}
                              onClick={async () => {
                                const key = `${i}-${idx}`;
                                setCreatingKey(key);
                                try {
                                  await onCreateTaskFromAction(selectedMeeting.slug, i, idx);
                                } finally {
                                  setCreatingKey((prev) => (prev === key ? null : prev));
                                }
                              }}
                              className={`shrink-0 px-2 py-0.5 rounded border text-[11px] font-medium transition-colors ${theme.btnOutline} ${
                                creatingKey === `${i}-${idx}` ? 'opacity-50 cursor-wait' : ''
                              }`}
                            >
                              {creatingKey === `${i}-${idx}` ? 'Creating...' : '+ Create Task'}
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <BacklinksCard
          theme={theme}
          isDark={isDark}
          kind="meetings"
          slug={selectedMeeting.slug}
          refreshToken={backlinkToken}
          onSelect={onSelectBacklink}
        />
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 6: RITUALS
// ============================================================================

export function RitualsScreen({
  theme,
  isDark,
  rituals,
  onToggleStep,
  onCompleteRitual
}: {
  theme: ThemeClasses;
  isDark: boolean;
  rituals: Ritual[];
  onToggleStep: (ritualId: string, stepId: string) => void;
  onCompleteRitual: (ritualId: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
      {rituals.map((r) => (
        <div key={r.id} className={`rounded-xl border flex flex-col ${theme.card}`}>
          <div className={`p-5 border-b ${theme.border}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">{r.title}</h3>
              <span className={`text-xs font-mono px-2 py-0.5 rounded ${theme.subtleBg} ${theme.muted}`}>
                {r.duration}
              </span>
            </div>
            <p className={`text-xs mt-1 ${theme.muted}`}>{r.cadence}</p>
          </div>
          <div className="p-5 space-y-3 flex-1">
            {r.steps.map((step) => (
              <label key={step.id} className="flex items-start gap-3 cursor-pointer text-xs leading-relaxed">
                <input
                  type="checkbox"
                  checked={step.done}
                  onChange={() => onToggleStep(r.id, step.id)}
                  className="mt-0.5 rounded border-zinc-300 accent-zinc-900"
                />
                <span className={step.done ? 'line-through opacity-50' : ''}>{step.text}</span>
              </label>
            ))}
          </div>
          <div className={`p-4 border-t ${theme.border}`}>
            <button
              onClick={() => onCompleteRitual(r.id)}
              disabled={r.completed}
              className={`w-full py-2 rounded-md text-xs font-medium transition-colors flex items-center justify-center gap-1.5 ${
                r.completed
                  ? isDark
                    ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-900'
                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : theme.btnPrimary
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {r.completed ? 'Ritual Completed' : 'Mark Ritual Complete'}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ============================================================================
