import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Lightbulb,
  Mail,
  Maximize2,
  Minimize2,
  Star
} from 'lucide-react';
import { TODAY, buildJiraUrl, daysBetween, getAssigneeName, getQuadrant } from '../lib/helpers';
import type { Person, Ritual, Task, ThemeClasses } from '../types';

// SCREEN 1: TODAY
// ============================================================================

export function TodayScreen({
  theme,
  isDark,
  myDayTasks,
  overdueTasks,
  overduePeople,
  activeIdeasCount,
  jiraBaseUrl,
  people,
  rituals,
  onOpenTask,
  onCompleteTask,
  onUnpinTask,
  onGoToPerson,
  onGoToRituals,
  onGoToMatrix,
  onGoToIdeas
}: {
  theme: ThemeClasses;
  isDark: boolean;
  myDayTasks: Task[];
  overdueTasks: Task[];
  overduePeople: Person[];
  activeIdeasCount: number;
  jiraBaseUrl: string;
  people: Person[];
  rituals: Ritual[];
  onOpenTask: (id: string) => void;
  onCompleteTask: (id: string) => void;
  onUnpinTask: (id: string) => void;
  onGoToPerson: (slug: string) => void;
  onGoToRituals: () => void;
  onGoToMatrix: () => void;
  onGoToIdeas: () => void;
}) {
  return (
    <div className="space-y-6">
      {(overdueTasks.length > 0 || overduePeople.length > 0) && (
        <div className="space-y-2">
          <div className={`text-xs font-semibold uppercase tracking-wider ${theme.muted}`}>Needs Attention</div>
          <div className="flex flex-wrap gap-2.5">
            {overdueTasks.map((t) => (
              <button
                key={t.id}
                onClick={() => onOpenTask(t.id)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                  isDark
                    ? 'bg-rose-950/40 border-rose-900/60 text-rose-300 hover:bg-rose-950/70'
                    : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100/80'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Overdue ({t.dueDate}): <strong>{t.id}</strong> — {t.title}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
              </button>
            ))}
            {overduePeople.map((p) => (
              <button
                key={p.slug}
                onClick={() => onGoToPerson(p.slug)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                  isDark
                    ? 'bg-amber-950/40 border-amber-900/60 text-amber-300 hover:bg-amber-950/70'
                    : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100/80'
                }`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  1-on-1 overdue ({daysBetween(p.lastMet, TODAY)}d ago): <strong>{p.name}</strong>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 opacity-70" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* My Day */}
      <div className={`rounded-xl border overflow-hidden ${theme.card}`}>
        <div className={`px-5 py-3.5 border-b flex items-center justify-between ${theme.border}`}>
          <div className="flex items-center gap-2">
            <Star className="w-4 h-4 text-amber-500 fill-amber-500/20" />
            <h2 className="text-sm font-semibold">My Day</h2>
            <span className={`text-xs ${theme.muted}`}>({myDayTasks.length} pinned)</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={onGoToIdeas}
              className={`text-xs font-medium flex items-center gap-1 ${theme.muted} hover:underline`}
            >
              <Lightbulb className="w-3.5 h-3.5 text-amber-500" /> {activeIdeasCount} active ideas
            </button>
            <button
              onClick={onGoToMatrix}
              className={`text-xs font-medium flex items-center gap-1 ${theme.muted} hover:underline`}
            >
              Pick from Matrix <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className={`divide-y ${isDark ? 'divide-zinc-800/80' : 'divide-zinc-100'}`}>
          {myDayTasks.length === 0 ? (
            <div className={`p-8 text-center text-sm ${theme.muted}`}>
              All My Day items are clear. Pull priorities from the Eisenhower Matrix.
            </div>
          ) : (
            myDayTasks.map((task) => (
              <div
                key={task.id}
                className={`px-5 py-3.5 flex items-center justify-between gap-4 transition-colors ${
                  isDark ? 'hover:bg-zinc-800/40' : 'hover:bg-zinc-50/90'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <button
                    onClick={() => onCompleteTask(task.id)}
                    className={`w-4.5 h-4.5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                      isDark
                        ? 'border-zinc-600 hover:border-emerald-400 hover:bg-emerald-500/10'
                        : 'border-zinc-300 hover:border-emerald-600 hover:bg-emerald-50'
                    }`}
                    title="Mark Done & Add Feedback"
                  >
                    <Check className="w-3 h-3 opacity-0 hover:opacity-100 text-emerald-500" />
                  </button>
                  <div onClick={() => onOpenTask(task.id)} className="min-w-0 cursor-pointer">
                    <div className="flex items-center gap-2">
                      <span className={`text-[11px] font-mono ${theme.muted}`}>{task.id}</span>
                      <span className="text-sm font-medium truncate">{task.title}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <QuadrantBadge q={getQuadrant(task)} isDark={isDark} />
                      {task.type === 'email_reply' && (
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                            isDark
                              ? 'bg-sky-950/50 border-sky-900 text-sky-300'
                              : 'bg-sky-50 border-sky-200 text-sky-700'
                          }`}
                        >
                          <Mail className="w-2.5 h-2.5" /> Email Reply
                        </span>
                      )}
                      <span className={`text-[11px] px-1.5 py-0.5 rounded ${theme.subtleBg} ${theme.muted}`}>
                        @{getAssigneeName(task.assignee, people)}
                      </span>
                      {task.jiraId && (() => {
                        const url = buildJiraUrl(jiraBaseUrl, task.jiraId);
                        return url ? (
                          <a
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className={`inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                              isDark
                                ? 'bg-indigo-950/50 border-indigo-900 text-indigo-300 hover:bg-indigo-950'
                                : 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100'
                            }`}
                          >
                            {task.jiraId} <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        ) : (
                          <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${theme.subtleBg} ${theme.muted}`}>
                            {task.jiraId}
                          </span>
                        );
                      })()}
                      {task.dueDate && (
                        <span className={`text-[11px] ${task.dueDate < TODAY ? 'text-rose-500 font-medium' : theme.muted}`}>
                          Due {task.dueDate}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => onUnpinTask(task.id)}
                    title="Unpin from My Day"
                    className={`p-1.5 rounded-md border transition-colors ${theme.btnOutline} text-amber-500`}
                  >
                    <Star className="w-3.5 h-3.5 fill-amber-500/30" />
                  </button>
                  <button
                    onClick={() => onOpenTask(task.id)}
                    className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${theme.btnOutline}`}
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => onCompleteTask(task.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${theme.btnPrimary}`}
                  >
                    Done
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Rituals Strip */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className={`text-xs font-semibold uppercase tracking-wider ${theme.muted}`}>Habit Rituals</div>
          <button onClick={onGoToRituals} className={`text-xs font-medium ${theme.muted} hover:underline`}>
            Open Checklists →
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {rituals.map((r) => {
            const doneSteps = r.steps.filter((s) => s.done).length;
            return (
              <button
                key={r.id}
                onClick={onGoToRituals}
                className={`text-left p-4 rounded-xl border transition-all ${theme.card} ${theme.cardHover}`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-sm font-semibold">{r.title}</span>
                  {r.completed ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Done
                    </span>
                  ) : (
                    <span className={`text-[11px] font-mono ${theme.muted}`}>
                      {doneSteps}/{r.steps.length}
                    </span>
                  )}
                </div>
                <div className={`text-xs ${theme.muted}`}>
                  {r.duration} · {r.cadence}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 2: EISENHOWER MATRIX
// ============================================================================

export function MatrixScreen({
  theme,
  isDark,
  tasks,
  allTasks,
  people,
  filter,
  setFilter,
  maximizedQuadrant,
  setMaximizedQuadrant,
  jiraBaseUrl,
  onToggleFlag,
  onReorderTasks,
  onMoveToMatrix,
  onOpenTask,
  onCompleteTask
}: {
  theme: ThemeClasses;
  isDark: boolean;
  tasks: Task[];
  allTasks: Task[];
  people: Person[];
  filter: string;
  setFilter: (f: string) => void;
  maximizedQuadrant: 'Q1' | 'Q2' | 'Q3' | 'Q4' | null;
  setMaximizedQuadrant: (q: 'Q1' | 'Q2' | 'Q3' | 'Q4' | null) => void;
  jiraBaseUrl: string;
  onToggleFlag: (taskId: string, field: 'urgent' | 'important' | 'myDay') => void;
  onReorderTasks: (quadrant: 'Q1' | 'Q2' | 'Q3' | 'Q4', taskIds: string[]) => void;
  onMoveToMatrix: (taskId: string) => void;
  onOpenTask: (id: string) => void;
  onCompleteTask: (id: string) => void;
}) {
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverQuadrant, setDragOverQuadrant] = useState<'Q1' | 'Q2' | 'Q3' | 'Q4' | null>(null);
  const [dragOverRow, setDragOverRow] = useState<{ id: string; position: 'before' | 'after' } | null>(null);

  const backlogTasks = useMemo(() => allTasks.filter((t) => t.status === 'backlog'), [allTasks]);
  const doneTasks = useMemo(() => allTasks.filter((t) => t.status === 'done'), [allTasks]);

  const sortByRank = (list: Task[]) =>
    [...list].sort((a, b) => {
      const ra = a.rank && a.rank > 0 ? a.rank : Number.MAX_SAFE_INTEGER;
      const rb = b.rank && b.rank > 0 ? b.rank : Number.MAX_SAFE_INTEGER;
      if (ra !== rb) return ra - rb;
      return b.id.localeCompare(a.id);
    });

  const filteredTasks = useMemo(() => {
    if (filter === 'all') return tasks;
    if (filter === 'me') return tasks.filter((t) => t.assignee === 'me');
    if (filter === 'email') return tasks.filter((t) => t.type === 'email_reply');
    if (filter === 'on_hold') return tasks.filter((t) => t.status === 'on_hold');
    if (filter === 'waiting_on') return tasks.filter((t) => t.status === 'waiting_on');
    if (filter === 'done') return doneTasks;
    return tasks.filter((t) => t.assignee === filter);
  }, [tasks, doneTasks, filter]);

  const activeFlags = (qId: 'Q1' | 'Q2' | 'Q3' | 'Q4') => {
    if (qId === 'Q1') return (t: Task) => t.urgent && t.important;
    if (qId === 'Q2') return (t: Task) => !t.urgent && t.important;
    if (qId === 'Q3') return (t: Task) => t.urgent && !t.important;
    return (t: Task) => !t.urgent && !t.important;
  };

  const clearDragState = () => {
    setDraggedTaskId(null);
    setDragOverQuadrant(null);
    setDragOverRow(null);
  };

  const commitDrop = (
    targetQuadrant: 'Q1' | 'Q2' | 'Q3' | 'Q4',
    targetTaskId?: string,
    position: 'before' | 'after' = 'after',
    overrideDraggedId?: string
  ) => {
    const movedId = overrideDraggedId || draggedTaskId;
    clearDragState();
    if (!movedId || movedId === targetTaskId) return;

    // Build full ordered ID list for the target quadrant across ALL active tasks (filter-safe)
    const predicate = activeFlags(targetQuadrant);
    const currentOrder = sortByRank(tasks.filter(predicate))
      .map((t) => t.id)
      .filter((id) => id !== movedId);

    if (targetTaskId) {
      const idx = currentOrder.indexOf(targetTaskId);
      if (idx >= 0) {
        currentOrder.splice(position === 'before' ? idx : idx + 1, 0, movedId);
      } else {
        currentOrder.push(movedId);
      }
    } else {
      currentOrder.push(movedId);
    }

    onReorderTasks(targetQuadrant, currentOrder);
  };

  const quadrants: Array<{
    id: 'Q1' | 'Q2' | 'Q3' | 'Q4';
    title: string;
    subtitle: string;
    accent: string;
    items: Task[];
  }> = [
    {
      id: 'Q1',
      title: 'Q1: Do Now',
      subtitle: 'Urgent & Important',
      accent: isDark ? 'text-rose-400' : 'text-rose-600',
      items: sortByRank(filteredTasks.filter((t) => t.urgent && t.important))
    },
    {
      id: 'Q2',
      title: 'Q2: Schedule',
      subtitle: 'Important, Not Urgent',
      accent: isDark ? 'text-blue-400' : 'text-blue-600',
      items: sortByRank(filteredTasks.filter((t) => !t.urgent && t.important))
    },
    {
      id: 'Q3',
      title: 'Q3: Delegate',
      subtitle: 'Urgent, Not Important',
      accent: isDark ? 'text-amber-400' : 'text-amber-600',
      items: sortByRank(filteredTasks.filter((t) => t.urgent && !t.important))
    },
    {
      id: 'Q4',
      title: 'Q4: Backlog',
      subtitle: 'Neither Urgent nor Important',
      accent: theme.muted,
      items: sortByRank(filteredTasks.filter((t) => !t.urgent && !t.important))
    }
  ];

  const filterPills = [
    { id: 'all', label: 'All' },
    { id: 'me', label: 'Me' },
    { id: 'email', label: 'Email Replies' },
    { id: 'on_hold', label: 'On Hold' },
    { id: 'waiting_on', label: 'Waiting On' },
    ...people.map((p) => ({ id: p.slug, label: p.name.split(' ')[0] })),
    { id: 'backlog', label: `Backlog (${backlogTasks.length})` },
    { id: 'done', label: `Done (${doneTasks.length})` }
  ];

  return (
    <div className="flex flex-col h-[calc(100vh-88px)] gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          {filterPills.map((pill) => {
            const active = filter === pill.id;
            return (
              <button
                key={pill.id}
                onClick={() => setFilter(pill.id)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                  active ? `${theme.btnPrimary} border-transparent` : theme.btnOutline
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
        <span className={`text-[11px] ${theme.muted}`}>
          {filter === 'done'
            ? `${doneTasks.length} completed`
            : filter === 'backlog'
              ? `${backlogTasks.length} parked off Matrix`
              : `${filteredTasks.length} active · drag rows to move or reorder · U Urgent · I Important · ★ My Day`}
        </span>
      </div>

      {filter === 'backlog' ? (
        <div className={`rounded-xl border overflow-y-auto flex-1 ${theme.card}`}>
          {backlogTasks.length === 0 ? (
            <div className={`p-10 text-center text-xs ${theme.muted}`}>
              No tasks in hidden Backlog. Open any task and set status to <strong>Backlog (Hidden)</strong> to park it off the Matrix.
            </div>
          ) : (
            <div className={`divide-y ${isDark ? 'divide-zinc-800/80' : 'divide-zinc-100'}`}>
              {backlogTasks.map((task) => (
                <div
                  key={task.id}
                  className={`px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                    isDark ? 'hover:bg-zinc-800/40' : 'hover:bg-zinc-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onOpenTask(task.id)}
                    className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                  >
                    <span className={`text-[11px] font-mono shrink-0 ${theme.muted}`}>{task.id}</span>
                    <span className="text-xs font-medium truncate">{task.title}</span>
                    <span className={`text-[11px] px-1.5 py-0.5 rounded shrink-0 ${theme.subtleBg} ${theme.muted}`}>
                      @{getAssigneeName(task.assignee, people)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onMoveToMatrix(task.id)}
                    className={`shrink-0 px-2.5 py-1 rounded-md border text-[11px] font-medium ${theme.btnOutline}`}
                  >
                    Move to Matrix
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : filter === 'done' ? (
        <div className={`rounded-xl border overflow-y-auto flex-1 ${theme.card}`}>
          {doneTasks.length === 0 ? (
            <div className={`p-10 text-center text-xs ${theme.muted}`}>No completed tasks yet.</div>
          ) : (
            <div className={`divide-y ${isDark ? 'divide-zinc-800/80' : 'divide-zinc-100'}`}>
              {doneTasks.map((task) => (
                <div
                  key={task.id}
                  onClick={() => onOpenTask(task.id)}
                  className={`px-4 py-3 cursor-pointer transition-colors space-y-1 ${
                    isDark ? 'hover:bg-zinc-800/40' : 'hover:bg-zinc-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span className={`text-[11px] font-mono ${theme.muted}`}>{task.id}</span>
                      <span className="text-xs font-medium truncate">{task.title}</span>
                    </div>
                    <span className={`text-[11px] px-1.5 py-0.5 rounded shrink-0 ${theme.subtleBg} ${theme.muted}`}>
                      @{getAssigneeName(task.assignee, people)}
                    </span>
                  </div>
                  {task.completionFeedback && (
                    <p className={`text-[11px] pl-5 whitespace-pre-wrap ${theme.muted}`}>
                      Feedback: {task.completionFeedback}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
      <div
        className={
          maximizedQuadrant
            ? 'grid grid-cols-1 gap-3 flex-1 min-h-0'
            : 'grid grid-cols-1 lg:grid-cols-2 lg:grid-rows-2 gap-3 flex-1 min-h-0'
        }
      >
        {quadrants
          .filter((q) => !maximizedQuadrant || q.id === maximizedQuadrant)
          .map((q) => {
            const isMax = maximizedQuadrant === q.id;
            const isDropQuadrant = dragOverQuadrant === q.id && draggedTaskId !== null;
            return (
              <div
                key={q.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverQuadrant !== q.id) setDragOverQuadrant(q.id);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setDragOverQuadrant((prev) => (prev === q.id ? null : prev));
                    setDragOverRow(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const movedId = e.dataTransfer.getData('text/plain') || draggedTaskId || undefined;
                  commitDrop(q.id, undefined, 'after', movedId);
                }}
                className={`rounded-xl border flex flex-col min-h-[200px] overflow-hidden transition-shadow ${theme.card} ${
                  isDropQuadrant
                    ? isDark
                      ? 'ring-2 ring-blue-500/60 border-blue-500/60'
                      : 'ring-2 ring-blue-400/70 border-blue-400/70'
                    : ''
                }`}
              >
                <div className={`px-3.5 py-2 border-b flex items-center justify-between shrink-0 ${theme.border}`}>
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className={`text-xs font-semibold ${q.accent}`}>{q.title}</h3>
                    <span className={`text-[11px] truncate ${theme.muted}`}>· {q.subtitle}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`text-[11px] font-mono px-1.5 py-0.5 rounded ${theme.subtleBg} ${theme.muted}`}>
                      {q.items.length}
                    </span>
                    <button
                      onClick={() => setMaximizedQuadrant(isMax ? null : (q.id as 'Q1' | 'Q2' | 'Q3' | 'Q4'))}
                      title={isMax ? 'Restore 2×2 view (Esc)' : `Maximize ${q.id}`}
                      className={`p-1 rounded transition-colors ${theme.btnGhost}`}
                    >
                      {isMax ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

            <div className={`divide-y overflow-y-auto flex-1 ${isDark ? 'divide-zinc-800/70' : 'divide-zinc-100'}`}>
              {q.items.length === 0 ? (
                <div className={`h-full flex items-center justify-center py-6 text-xs ${theme.muted}`}>
                  No tasks in {q.id}
                </div>
              ) : (
                q.items.map((task) => {
                  const isDragging = draggedTaskId === task.id;
                  const dropPos = dragOverRow?.id === task.id ? dragOverRow.position : null;
                  return (
                  <div
                    key={task.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggedTaskId(task.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', task.id);
                    }}
                    onDragEnd={clearDragState}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      e.dataTransfer.dropEffect = 'move';
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos: 'before' | 'after' = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                      if (dragOverQuadrant !== q.id) setDragOverQuadrant(q.id);
                      if (dragOverRow?.id !== task.id || dragOverRow.position !== pos) {
                        setDragOverRow({ id: task.id, position: pos });
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const movedId = e.dataTransfer.getData('text/plain') || draggedTaskId || undefined;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos: 'before' | 'after' = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                      commitDrop(q.id, task.id, pos, movedId);
                    }}
                    className={`px-3 py-1.5 flex items-center justify-between gap-2 transition-colors cursor-grab active:cursor-grabbing ${
                      isDragging ? 'opacity-40' : ''
                    } ${
                      dropPos === 'before' ? 'border-t-2 border-t-blue-500' : ''
                    } ${
                      dropPos === 'after' ? 'border-b-2 border-b-blue-500' : ''
                    } ${
                      isDark ? 'hover:bg-zinc-800/40' : 'hover:bg-zinc-50'
                    }`}
                  >
                    <div
                      onClick={() => onOpenTask(task.id)}
                      className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer"
                    >
                      <span className={`text-[10px] font-mono shrink-0 w-10 ${theme.muted}`}>{task.id}</span>
                      <span className="text-xs font-medium truncate">{task.title}</span>
                      {task.status === 'on_hold' && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border shrink-0 ${
                            isDark
                              ? 'bg-orange-950/60 border-orange-900 text-orange-300'
                              : 'bg-orange-50 border-orange-200 text-orange-700'
                          }`}
                        >
                          On Hold
                        </span>
                      )}
                      {task.status === 'waiting_on' && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-semibold border shrink-0 ${
                            isDark
                              ? 'bg-amber-950/60 border-amber-900 text-amber-300'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
                        >
                          Waiting
                        </span>
                      )}
                      {task.type === 'email_reply' && (
                        <Mail
                          className={`w-3 h-3 shrink-0 ${isDark ? 'text-sky-400' : 'text-sky-600'}`}
                          aria-label="Email Reply"
                        />
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {task.jiraId && (() => {
                        const url = buildJiraUrl(jiraBaseUrl, task.jiraId);
                        return url ? (
                          <a
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            title={`Open ${task.jiraId} in Jira`}
                            className={`hidden md:inline-flex items-center gap-0.5 text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                              isDark
                                ? 'bg-indigo-950/50 border-indigo-900 text-indigo-300 hover:bg-indigo-950'
                                : 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100'
                            }`}
                          >
                            {task.jiraId}
                          </a>
                        ) : (
                          <span className={`hidden md:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded ${theme.subtleBg} ${theme.muted}`}>
                            {task.jiraId}
                          </span>
                        );
                      })()}
                      <span
                        className={`hidden sm:inline-block text-[10px] px-1.5 py-0.5 rounded ${theme.subtleBg} ${theme.muted}`}
                      >
                        @{getAssigneeName(task.assignee, people)}
                      </span>
                      {task.dueDate && (
                        <span
                          className={`hidden xl:inline-block text-[10px] font-mono px-1 ${
                            task.dueDate < TODAY ? 'text-rose-500 font-semibold' : theme.muted
                          }`}
                        >
                          {task.dueDate.slice(5)}
                        </span>
                      )}
                      <button
                        onClick={() => onToggleFlag(task.id, 'urgent')}
                        title="Toggle Urgent"
                        className={`w-5 h-5 rounded text-[10px] font-bold border transition-colors ${
                          task.urgent
                            ? isDark
                              ? 'bg-rose-950/70 border-rose-800 text-rose-300'
                              : 'bg-rose-50 border-rose-200 text-rose-700'
                            : theme.btnOutline + ' opacity-50 hover:opacity-100'
                        }`}
                      >
                        U
                      </button>
                      <button
                        onClick={() => onToggleFlag(task.id, 'important')}
                        title="Toggle Important"
                        className={`w-5 h-5 rounded text-[10px] font-bold border transition-colors ${
                          task.important
                            ? isDark
                              ? 'bg-blue-950/70 border-blue-800 text-blue-300'
                              : 'bg-blue-50 border-blue-200 text-blue-700'
                            : theme.btnOutline + ' opacity-50 hover:opacity-100'
                        }`}
                      >
                        I
                      </button>
                      <button
                        onClick={() => onToggleFlag(task.id, 'myDay')}
                        title="Toggle My Day"
                        className={`w-5 h-5 rounded text-[10px] border flex items-center justify-center transition-colors ${
                          task.myDay
                            ? isDark
                              ? 'bg-amber-950/70 border-amber-800 text-amber-300'
                              : 'bg-amber-50 border-amber-200 text-amber-700'
                            : theme.btnOutline + ' opacity-50 hover:opacity-100'
                        }`}
                      >
                        ★
                      </button>
                      <button
                        onClick={() => onCompleteTask(task.id)}
                        title="Mark Done"
                        className={`w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center transition-colors ${
                          isDark ? 'text-emerald-400 hover:bg-emerald-950/70' : 'text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        ✓
                      </button>
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          </div>
          );
        })}
      </div>
      )}
    </div>
  );
}

// ============================================================================

export function QuadrantBadge({ q, isDark }: { q: 'Q1' | 'Q2' | 'Q3' | 'Q4'; isDark: boolean }) {
  const styles = {
    Q1: isDark ? 'bg-rose-950/60 text-rose-300 border-rose-900' : 'bg-rose-50 text-rose-700 border-rose-200',
    Q2: isDark ? 'bg-blue-950/60 text-blue-300 border-blue-900' : 'bg-blue-50 text-blue-700 border-blue-200',
    Q3: isDark ? 'bg-amber-950/60 text-amber-300 border-amber-900' : 'bg-amber-50 text-amber-700 border-amber-200',
    Q4: isDark ? 'bg-zinc-800 text-zinc-300 border-zinc-700' : 'bg-zinc-100 text-zinc-600 border-zinc-200'
  };
  return <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border ${styles[q]}`}>{q}</span>;
}

