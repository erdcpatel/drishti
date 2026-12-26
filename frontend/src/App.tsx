import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  ExternalLink,
  GitBranch,
  Grid2X2,
  History,
  LayoutDashboard,
  Lightbulb,
  Mail,
  Maximize2,
  Minimize2,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Sparkles,
  Star,
  Sun,
  Target,
  Trash2,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import { BacklinksCard } from './components/BacklinksCard';
import { IdeasScreen, SettingsScreen } from './components/IdeasAndSettings';
import { api, type BacklinkItem, type TagHit } from './lib/api';

const FALLBACK_TODAY = new Date().toISOString().slice(0, 10);
const TODAY = FALLBACK_TODAY;
import type {
  GitCommit,
  Idea,
  IdeaCategory,
  IdeaImpact,
  IdeaStatus,
  Lead,
  Meeting,
  NavId,
  Person,
  Ritual,
  Task,
  TaskStatus,
  TaskType,
  ThemeClasses
} from './types';

function getQuadrant(task: Task): 'Q1' | 'Q2' | 'Q3' | 'Q4' {
  if (task.urgent && task.important) return 'Q1';
  if (!task.urgent && task.important) return 'Q2';
  if (task.urgent && !task.important) return 'Q3';
  return 'Q4';
}

function daysBetween(dateStr1: string, dateStr2: string): number {
  if (!dateStr1 || !dateStr2) return 0;
  const d1 = new Date(dateStr1).getTime();
  const d2 = new Date(dateStr2).getTime();
  return Math.floor((d2 - d1) / (1000 * 60 * 60 * 24));
}

function getAssigneeName(slug: string, people: Person[]): string {
  if (slug === 'me') return 'Me';
  const found = people.find((p) => p.slug === slug);
  return found ? found.name.split(' ')[0] : slug;
}

function getShortcutLabel(): string {
  if (typeof navigator === 'undefined') return 'Ctrl+K';
  return /mac/i.test(navigator.userAgent) ? '⌘K' : 'Ctrl+K';
}

function buildJiraUrl(baseUrl: string, jiraId?: string): string | null {
  const id = (jiraId || '').trim();
  const base = baseUrl.trim();
  if (!id || !base) return null;
  return `${base.endsWith('/') ? base : base + '/'}${encodeURIComponent(id)}`;
}

function formatClock(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function readDraft<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeDraft<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors in mock mode
  }
}

function clearDraft(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export default function App() {
  const [isDark, setIsDark] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeNav, setActiveNav] = useState<NavId>('today');

  // Core App Data State (loaded from local Markdown + Git backend)
  const [today, setToday] = useState(FALLBACK_TODAY);
  const [loading, setLoading] = useState(true);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [rituals, setRituals] = useState<Ritual[]>([]);

  // Settings & Local Git State
  const [dataDir, setDataDir] = useState('~/leadmark-data');
  const [jiraBaseUrl, setJiraBaseUrl] = useState('');
  const [gitCommitIntervalMinutes, setGitCommitIntervalMinutes] = useState(240);
  const [gitPendingChanges, setGitPendingChanges] = useState(0);
  const [archiveBatches, setArchiveBatches] = useState<Array<{ timestamp: string; count: number }>>([]);
  const [gitLog, setGitLog] = useState<GitCommit[]>([]);

  // Selection State
  const [selectedPersonSlug, setSelectedPersonSlug] = useState<string>('');
  const [selectedLeadSlug, setSelectedLeadSlug] = useState<string>('');
  const [selectedMeetingSlug, setSelectedMeetingSlug] = useState<string>('');
  const [matrixFilter, setMatrixFilter] = useState<string>('all');
  const [maximizedQuadrant, setMaximizedQuadrant] = useState<'Q1' | 'Q2' | 'Q3' | 'Q4' | null>(null);

  // Modals & Drawers
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [quickCaptureInput, setQuickCaptureInput] = useState('');
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);
  const [addPersonOpen, setAddPersonOpen] = useState(false);
  const [aiBundlePerson, setAiBundlePerson] = useState<Person | null>(null);

  const [gitStatus, setGitStatus] = useState({ message: 'git clean', time: 'now' });
  const [gitDirty, setGitDirty] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const shortcutLabel = useMemo(() => getShortcutLabel(), []);

  const showToast = (msg: string, ms = 3200) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, ms);
  };

  const refreshAll = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api.bootstrap();
      setToday(data.today);
      setDataDir(data.settings.dataDir);
      setJiraBaseUrl(data.settings.jiraBaseUrl);
      setGitCommitIntervalMinutes(data.settings.gitCommitIntervalMinutes ?? 240);
      const pending = data.settings.gitPendingChanges ?? 0;
      setGitPendingChanges(pending);
      setGitDirty(pending > 0);
      setTasks(data.tasks);
      setIdeas(data.ideas);
      setPeople(data.people);
      setLeads(data.leads);
      setMeetings(data.meetings);
      setRituals(data.rituals);
      setArchiveBatches(data.archiveBatches);
      setGitLog(data.gitLog);
      setParseErrors(data.parseErrors || []);
      setBackendError(null);
      if (data.gitLog.length > 0) {
        setGitStatus({ message: data.gitLog[0].message, time: data.gitLog[0].time });
      }
      setSelectedPersonSlug((prev) =>
        data.people.some((p) => p.slug === prev) ? prev : data.people[0]?.slug || ''
      );
      setSelectedLeadSlug((prev) =>
        data.leads.some((l) => l.slug === prev) ? prev : data.leads[0]?.slug || ''
      );
      setSelectedMeetingSlug((prev) =>
        data.meetings.some((m) => m.slug === prev) ? prev : data.meetings[0]?.slug || ''
      );
    } catch (err) {
      setBackendError(err instanceof Error ? err.message : 'Unable to reach local backend');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    api
      .bootstrap()
      .then((data) => {
        if (!active) return;
        setToday(data.today);
        setDataDir(data.settings.dataDir);
        setJiraBaseUrl(data.settings.jiraBaseUrl);
        setGitCommitIntervalMinutes(data.settings.gitCommitIntervalMinutes ?? 240);
        const pending = data.settings.gitPendingChanges ?? 0;
        setGitPendingChanges(pending);
        setGitDirty(pending > 0);
        setTasks(data.tasks);
        setIdeas(data.ideas);
        setPeople(data.people);
        setLeads(data.leads);
        setMeetings(data.meetings);
        setRituals(data.rituals);
        setArchiveBatches(data.archiveBatches);
        setGitLog(data.gitLog);
        setParseErrors(data.parseErrors || []);
        setBackendError(null);
        if (data.gitLog.length > 0) {
          setGitStatus({ message: data.gitLog[0].message, time: data.gitLog[0].time });
        }
        setSelectedPersonSlug((prev) =>
          data.people.some((p) => p.slug === prev) ? prev : data.people[0]?.slug || ''
        );
        setSelectedLeadSlug((prev) =>
          data.leads.some((l) => l.slug === prev) ? prev : data.leads[0]?.slug || ''
        );
        setSelectedMeetingSlug((prev) =>
          data.meetings.some((m) => m.slug === prev) ? prev : data.meetings[0]?.slug || ''
        );
      })
      .catch((err) => {
        if (active) setBackendError(err instanceof Error ? err.message : 'Unable to reach local backend');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const onFocus = () => void refreshAll(true);
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const recordChange = (toastMsg: string, gitMsg?: string) => {
    if (gitMsg) {
      setGitDirty(true);
      setGitStatus({ message: 'unsaved in git', time: 'pending' });
    }
    showToast(toastMsg);
  };

  const handleGitCommitNow = async () => {
    try {
      const res = await api.gitCommitNow();
      setGitPendingChanges(res.pendingChanges);
      setGitDirty(res.pendingChanges > 0);
      setGitLog(res.gitLog);
      setGitStatus({
        message: res.committed ? 'committed' : 'git clean',
        time: 'just now'
      });
      showToast(res.committed ? 'Git snapshot committed' : 'No pending changes to commit', 3000);
    } catch (err) {
      showToast(`Git commit failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleSaveGitInterval = async (minutes: number) => {
    try {
      await api.saveSettings({ gitCommitIntervalMinutes: minutes });
      setGitCommitIntervalMinutes(minutes);
      showToast(minutes === 0 ? 'Git commits set to manual only' : `Git auto-commit set to every ${minutes}m`, 3000);
    } catch (err) {
      showToast(`Failed to save interval: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickCaptureOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setQuickCaptureOpen(false);
        setCompletingTaskId(null);
        setAddPersonOpen(false);
        setAiBundlePerson(null);
        setMaximizedQuadrant(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Derived Data (exclude done & hidden backlog from Matrix/Today/overdue)
  const activeTasks = useMemo(
    () => tasks.filter((t) => t.status !== 'done' && t.status !== 'backlog'),
    [tasks]
  );
  const myDayTasks = useMemo(() => activeTasks.filter((t) => t.myDay), [activeTasks]);
  const overdueTasks = useMemo(() => activeTasks.filter((t) => t.dueDate && t.dueDate < today), [activeTasks, today]);
  const overduePeople = useMemo(() => people.filter((p) => daysBetween(p.lastMet, today) > 14), [people, today]);
  const activeIdeasCount = useMemo(
    () => ideas.filter((i) => i.status !== 'archived' && i.status !== 'implemented').length,
    [ideas]
  );

  const sampleCount = useMemo(
    () =>
      tasks.filter((t) => t.sample).length +
      ideas.filter((i) => i.sample).length +
      people.filter((p) => p.sample).length +
      leads.filter((l) => l.sample).length +
      meetings.filter((m) => m.sample).length,
    [tasks, ideas, people, leads, meetings]
  );

  const selectedPerson = people.find((p) => p.slug === selectedPersonSlug) || people[0] || null;
  const selectedLead = leads.find((l) => l.slug === selectedLeadSlug) || leads[0] || null;
  const selectedMeeting = meetings.find((m) => m.slug === selectedMeetingSlug) || meetings[0] || null;
  const editingTask = tasks.find((t) => t.id === editingTaskId) || null;
  const completingTask = tasks.find((t) => t.id === completingTaskId) || null;

  const theme: ThemeClasses = {
    bg: isDark ? 'bg-zinc-950 text-zinc-100' : 'bg-zinc-50/80 text-zinc-900',
    sidebar: isDark ? 'bg-zinc-950 border-zinc-800/80' : 'bg-white border-zinc-200',
    topbar: isDark ? 'bg-zinc-950/90 border-zinc-800/80' : 'bg-white/90 border-zinc-200',
    card: isDark ? 'bg-zinc-900/70 border-zinc-800' : 'bg-white border-zinc-200/90 shadow-xs',
    cardHover: isDark ? 'hover:border-zinc-700 hover:bg-zinc-900' : 'hover:border-zinc-300 hover:shadow-sm',
    subtleBg: isDark ? 'bg-zinc-900' : 'bg-zinc-100/80',
    border: isDark ? 'border-zinc-800' : 'border-zinc-200',
    muted: isDark ? 'text-zinc-400' : 'text-zinc-500',
    input: isDark
      ? 'bg-zinc-900 border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600'
      : 'bg-white border-zinc-200 text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400',
    btnPrimary: isDark ? 'bg-zinc-100 text-zinc-950 hover:bg-zinc-200' : 'bg-zinc-900 text-white hover:bg-zinc-800',
    btnGhost: isDark
      ? 'text-zinc-300 hover:bg-zinc-800/80 hover:text-zinc-100'
      : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900',
    btnOutline: isDark
      ? 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
      : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
  };

  // Task Handlers (persisted to Markdown + local Git)
  const handleToggleTaskFlag = async (taskId: string, field: 'urgent' | 'important' | 'myDay') => {
    const current = tasks.find((t) => t.id === taskId);
    if (!current) return;
    try {
      const updated = await api.updateTask(taskId, { [field]: !current[field] });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      recordChange(`Updated ${taskId} (${field})`, `Update ${taskId}: ${field}`);
    } catch (err) {
      recordChange(`Failed to update ${taskId}: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleReorderTasks = async (quadrant: 'Q1' | 'Q2' | 'Q3' | 'Q4', taskIds: string[]) => {
    const prevTasks = tasks;
    const flags: Record<'Q1' | 'Q2' | 'Q3' | 'Q4', { urgent: boolean; important: boolean }> = {
      Q1: { urgent: true, important: true },
      Q2: { urgent: false, important: true },
      Q3: { urgent: true, important: false },
      Q4: { urgent: false, important: false }
    };
    const { urgent, important } = flags[quadrant];
    const rankMap = new Map(taskIds.map((id, idx) => [id, idx + 1]));

    // Optimistic update so cards snap immediately without flicker
    setTasks((prev) =>
      prev.map((t) => {
        const nextRank = rankMap.get(t.id);
        if (!nextRank) return t;
        return { ...t, urgent, important, rank: nextRank };
      })
    );

    try {
      const updatedAll = await api.reorderTasks(quadrant, taskIds);
      setTasks(updatedAll);
      recordChange(`Updated ${quadrant} order`, `Reorder ${quadrant}`);
    } catch (err) {
      setTasks(prevTasks);
      recordChange(`Reorder failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleSaveTaskEdits = async (updatedTask: Task, note?: string) => {
    try {
      const saved = await api.updateTask(updatedTask.id, {
        title: updatedTask.title,
        assignee: updatedTask.assignee,
        status: updatedTask.status,
        urgent: updatedTask.urgent,
        important: updatedTask.important,
        myDay: updatedTask.myDay,
        type: updatedTask.type,
        dueDate: updatedTask.dueDate,
        jiraId: updatedTask.jiraId || '',
        details: updatedTask.details,
        note
      });
      setTasks((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
      setEditingTaskId(null);
      recordChange(`Saved ${saved.id} to disk`, `Edit ${saved.id}`);
    } catch (err) {
      recordChange(`Save failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleAddTaskComment = async (taskId: string, comment: string, newStatus?: TaskStatus) => {
    if (!comment.trim() && !newStatus) return;
    try {
      const updated = await api.addTaskComment(taskId, comment, newStatus);
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      recordChange(
        newStatus ? `Updated ${taskId} -> ${newStatus.replace('_', ' ')}` : `Added comment to ${taskId}`,
        `Comment ${taskId}`
      );
    } catch (err) {
      recordChange(`Comment failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleCompleteTask = async (taskId: string, feedback: string, copyToReview: boolean) => {
    try {
      const done = await api.completeTask(taskId, feedback, copyToReview);
      setTasks((prev) => prev.map((t) => (t.id === taskId ? done : t)));
      if (copyToReview && done.assignee !== 'me' && feedback.trim()) {
        await refreshAll(true);
        recordChange(
          `Completed ${taskId} & copied feedback to ${getAssigneeName(done.assignee, people)}'s Review Summary`,
          `Complete ${taskId} + review summary`
        );
      } else {
        recordChange(`Completed ${taskId} (moved to tasks/done/)`, `Complete ${taskId}`);
      }
      setCompletingTaskId(null);
    } catch (err) {
      recordChange(`Complete failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleCreateTask = async (taskData: {
    title: string;
    assignee: string;
    type: TaskType;
    urgent: boolean;
    important: boolean;
    myDay: boolean;
    dueDate: string;
    jiraId?: string;
    details: string;
    source?: string;
  }) => {
    try {
      const created = await api.createTask(taskData);
      setTasks((prev) => [created, ...prev]);
      setNewTaskOpen(false);
      recordChange(`Created ${created.id} (${getQuadrant(created)})`, `Create ${created.id}`);
      return created.id;
    } catch (err) {
      recordChange(`Create failed: ${err instanceof Error ? err.message : 'error'}`);
      return '';
    }
  };

  // Innovation Idea Handlers
  const handleCreateIdea = async (data: {
    title: string;
    proposedBy: string;
    category: IdeaCategory;
    impact: IdeaImpact;
    problem: string;
    solution: string;
    source?: string;
  }) => {
    try {
      const created = await api.createIdea(data);
      setIdeas((prev) => [created, ...prev]);
      recordChange(`Captured ${created.id}: ${created.title}`, `Create ${created.id}`);
    } catch (err) {
      recordChange(`Idea failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleUpdateIdea = async (
    ideaId: string,
    data: {
      title: string;
      proposedBy: string;
      category: IdeaCategory;
      impact: IdeaImpact;
      problem: string;
      solution: string;
    }
  ) => {
    try {
      const updated = await api.updateIdea(ideaId, data);
      setIdeas((prev) => prev.map((i) => (i.id === ideaId ? updated : i)));
      recordChange(`Updated ${ideaId}`, `Edit ${ideaId}`);
    } catch (err) {
      recordChange(`Idea update failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleUpdateIdeaStatus = async (ideaId: string, status: IdeaStatus) => {
    try {
      const updated = await api.updateIdea(ideaId, { status });
      setIdeas((prev) => prev.map((i) => (i.id === ideaId ? updated : i)));
      recordChange(`${ideaId} marked ${status}`, `Update ${ideaId}: status -> ${status}`);
    } catch (err) {
      recordChange(`Status failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handlePromoteIdeaToTask = async (idea: Idea) => {
    try {
      const { idea: updatedIdea, task } = await api.promoteIdea(idea.id);
      setIdeas((prev) => prev.map((i) => (i.id === idea.id ? updatedIdea : i)));
      setTasks((prev) => [task, ...prev]);
      recordChange(`Promoted ${idea.id} to task ${task.id}`, `Promote ${idea.id} -> ${task.id}`);
    } catch (err) {
      recordChange(`Promote failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleCreditIdeaProposer = async (idea: Idea) => {
    try {
      const updatedIdea = await api.creditIdea(idea.id);
      setIdeas((prev) => prev.map((i) => (i.id === idea.id ? updatedIdea : i)));
      await refreshAll(true);
      recordChange(`Credited ${idea.id} in Review Summary`, `Credit ${idea.id}`);
    } catch (err) {
      recordChange(`Credit failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  // Quick Capture (persisted to Markdown + local Git)
  const handleQuickCapture = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = quickCaptureInput.trim();
    if (!raw) return;

    const lower = raw.toLowerCase();
    const isIdea = lower.includes('#idea');

    let assignee = 'me';
    people.forEach((p) => {
      const first = p.name.split(' ')[0].toLowerCase();
      if (lower.includes(`@${first}`)) assignee = p.slug;
    });

    if (isIdea) {
      const cleanIdeaTitle = raw.replace(/#idea/gi, '').replace(/@\w+/g, '').trim();
      await handleCreateIdea({
        title: cleanIdeaTitle || raw,
        proposedBy: assignee,
        category: 'other',
        impact: 'medium',
        problem: 'Captured via Quick Capture.',
        solution: 'To be refined in the next sync.',
        source: 'quick-capture'
      });
      setQuickCaptureInput('');
      setQuickCaptureOpen(false);
      setActiveNav('ideas');
      return;
    }

    const isQ1 = lower.includes('#q1');
    const isQ3 = lower.includes('#q3');
    const isQ4 = lower.includes('#q4');
    const isEmail = lower.includes('#email');
    const isMyDay = lower.includes('#today') || isQ1;

    const cleanTitle = raw
      .replace(/^todo\s+/i, '')
      .replace(/#(q1|q2|q3|q4|email|today)/gi, '')
      .replace(/@\w+/g, '')
      .trim();

    await handleCreateTask({
      title: cleanTitle || raw,
      assignee,
      urgent: isQ1 || isQ3,
      important: isQ1 || (!isQ3 && !isQ4),
      myDay: isMyDay,
      type: isEmail ? 'email_reply' : assignee === 'me' ? 'management' : 'dev_work',
      dueDate: '',
      source: 'quick-capture',
      details: `Captured via Quick Capture (${shortcutLabel}).`
    });
    setQuickCaptureInput('');
    setQuickCaptureOpen(false);
  };

  // People / 1-on-1 Handlers
  const handleSavePersonLog = async (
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
  ) => {
    try {
      const updated = await api.savePersonLog(slug, index, {
        ...entry,
        actionItems: entry.actionItems
          .split('\n')
          .map((a) => a.trim())
          .filter(Boolean)
      });
      setPeople((prev) => prev.map((p) => (p.slug === slug ? updated : p)));
      recordChange(`Saved 1-on-1 (${entry.date || today})`, `Log 1-on-1: ${slug}`);
    } catch (err) {
      recordChange(`Save failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  // Lead Sync Handlers
  const handleSaveLeadLog = async (
    slug: string,
    index: number | null,
    entry: {
      date: string;
      inputs: string;
      covered: string;
      decisions: string;
      actionItems: string;
    }
  ) => {
    try {
      const updated = await api.saveLeadLog(slug, index, {
        ...entry,
        actionItems: entry.actionItems
          .split('\n')
          .map((a) => a.trim())
          .filter(Boolean)
      });
      setLeads((prev) => prev.map((l) => (l.slug === slug ? updated : l)));
      recordChange(`Saved sync note (${entry.date || today})`, `Log sync: ${slug}`);
    } catch (err) {
      recordChange(`Save failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  // Team Meeting Handlers
  const handleSaveMeetingLog = async (
    slug: string,
    index: number | null,
    entry: {
      date: string;
      updates: string;
      concerns: string;
      decisions: string;
      actionItemsText: string;
    }
  ) => {
    const parsedActions = entry.actionItemsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const match = line.match(/^(T-\d+)\s*:\s*(.+?)(?:\s+@([\w-]+))?$/i);
        if (match) {
          return { taskId: match[1].toUpperCase(), text: match[2].trim(), owner: match[3] || 'me' };
        }
        return { taskId: '', text: line, owner: 'me' };
      });
    try {
      const updated = await api.saveMeetingLog(slug, index, {
        date: entry.date,
        updates: entry.updates,
        concerns: entry.concerns,
        decisions: entry.decisions,
        actionItems: parsedActions
      });
      setMeetings((prev) => prev.map((m) => (m.slug === slug ? updated : m)));
      recordChange(`Saved meeting note (${entry.date || today})`, `Log meeting: ${slug}`);
    } catch (err) {
      recordChange(`Save failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleAddParkingLotItem = async (personSlug: string, text: string) => {
    const target = people.find((p) => p.slug === personSlug);
    if (!target || !text.trim()) return;
    try {
      const updated = await api.updatePersonParkingLot(personSlug, [...target.parkingLot, text.trim()]);
      setPeople((prev) => prev.map((p) => (p.slug === personSlug ? updated : p)));
      recordChange('Added item to Parking Lot', `Update ${personSlug} parking lot`);
    } catch (err) {
      showToast(`Failed to add item: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleRemoveParkingLotItem = async (personSlug: string, index: number) => {
    const target = people.find((p) => p.slug === personSlug);
    if (!target) return;
    try {
      const updated = await api.updatePersonParkingLot(
        personSlug,
        target.parkingLot.filter((_, i) => i !== index)
      );
      setPeople((prev) => prev.map((p) => (p.slug === personSlug ? updated : p)));
      recordChange('Removed Parking Lot item', `Update ${personSlug} parking lot`);
    } catch (err) {
      showToast(`Failed to remove item: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleAddSummaryBullet = async (
    personSlug: string,
    bucket: 'impact' | 'coaching' | 'concerns',
    text: string
  ) => {
    if (!text.trim()) return;
    try {
      const updated = await api.addSummaryBullet(personSlug, bucket, text.trim());
      setPeople((prev) => prev.map((p) => (p.slug === personSlug ? updated : p)));
      recordChange('Updated Review Summary', `Update ${personSlug} review summary`);
    } catch (err) {
      showToast(`Failed to add bullet: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleRemoveSummaryBullet = async (
    personSlug: string,
    bucket: 'impact' | 'coaching' | 'concerns',
    index: number
  ) => {
    try {
      const updated = await api.removeSummaryBullet(personSlug, bucket, index);
      setPeople((prev) => prev.map((p) => (p.slug === personSlug ? updated : p)));
      recordChange('Removed Review Summary bullet', `Update ${personSlug} review summary`);
    } catch (err) {
      showToast(`Failed to remove bullet: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleAddLeadExpectation = async (leadSlug: string, text: string, target: string) => {
    const lead = leads.find((l) => l.slug === leadSlug);
    if (!lead || !text.trim()) return;
    try {
      const next = [...lead.expectations, { id: `E-${Date.now()}`, text: text.trim(), target: target || '', status: 'todo' as const }];
      const updated = await api.updateLeadExpectations(leadSlug, next);
      setLeads((prev) => prev.map((l) => (l.slug === leadSlug ? updated : l)));
      recordChange('Added expectation', `Update ${leadSlug} expectations`);
    } catch (err) {
      showToast(`Failed to add expectation: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleRemoveLeadExpectation = async (leadSlug: string, expId: string) => {
    const lead = leads.find((l) => l.slug === leadSlug);
    if (!lead) return;
    try {
      const updated = await api.updateLeadExpectations(
        leadSlug,
        lead.expectations.filter((e) => e.id !== expId)
      );
      setLeads((prev) => prev.map((l) => (l.slug === leadSlug ? updated : l)));
      recordChange('Removed expectation', `Update ${leadSlug} expectations`);
    } catch (err) {
      showToast(`Failed to remove expectation: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleAddLeadParkingLot = async (leadSlug: string, text: string) => {
    const lead = leads.find((l) => l.slug === leadSlug);
    if (!lead || !text.trim()) return;
    try {
      const updated = await api.updateLeadParkingLot(leadSlug, [...lead.parkingLot, text.trim()]);
      setLeads((prev) => prev.map((l) => (l.slug === leadSlug ? updated : l)));
      recordChange('Added lead Parking Lot item', `Update ${leadSlug} parking lot`);
    } catch (err) {
      showToast(`Failed to add item: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleRemoveLeadParkingLot = async (leadSlug: string, index: number) => {
    const lead = leads.find((l) => l.slug === leadSlug);
    if (!lead) return;
    try {
      const updated = await api.updateLeadParkingLot(
        leadSlug,
        lead.parkingLot.filter((_, i) => i !== index)
      );
      setLeads((prev) => prev.map((l) => (l.slug === leadSlug ? updated : l)));
      recordChange('Removed lead Parking Lot item', `Update ${leadSlug} parking lot`);
    } catch (err) {
      showToast(`Failed to remove item: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleAddMeetingParkingLot = async (meetingSlug: string, text: string) => {
    const meeting = meetings.find((m) => m.slug === meetingSlug);
    if (!meeting || !text.trim()) return;
    try {
      const updated = await api.updateMeetingParkingLot(meetingSlug, [...meeting.parkingLot, text.trim()]);
      setMeetings((prev) => prev.map((m) => (m.slug === meetingSlug ? updated : m)));
      recordChange('Added meeting Parking Lot item', `Update ${meetingSlug} parking lot`);
    } catch (err) {
      showToast(`Failed to add item: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleRemoveMeetingParkingLot = async (meetingSlug: string, index: number) => {
    const meeting = meetings.find((m) => m.slug === meetingSlug);
    if (!meeting) return;
    try {
      const updated = await api.updateMeetingParkingLot(
        meetingSlug,
        meeting.parkingLot.filter((_, i) => i !== index)
      );
      setMeetings((prev) => prev.map((m) => (m.slug === meetingSlug ? updated : m)));
      recordChange('Removed meeting Parking Lot item', `Update ${meetingSlug} parking lot`);
    } catch (err) {
      showToast(`Failed to remove item: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleCreateTaskFromMeetingAction = async (
    meetingSlug: string,
    logIndex: number,
    actionIndex: number
  ) => {
    try {
      const { meeting, task } = await api.createTaskFromMeetingAction(meetingSlug, logIndex, actionIndex);
      setMeetings((prev) => prev.map((m) => (m.slug === meetingSlug ? meeting : m)));
      setTasks((prev) => (prev.some((t) => t.id === task.id) ? prev : [task, ...prev]));
      recordChange(`Created ${task.id} from ${meeting.title}`, `Create ${task.id} from ${meetingSlug}`);
    } catch (err) {
      recordChange(`Create task failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleAddPerson = async (name: string, role: string) => {
    try {
      const created = await api.createPerson(name, role);
      setPeople((prev) => [...prev, created]);
      setSelectedPersonSlug(created.slug);
      setAddPersonOpen(false);
      recordChange(`Created people/${created.slug}.md`, `Add ${created.slug}`);
    } catch (err) {
      showToast(`Failed to add person: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleAddLead = async (name: string, role: string) => {
    try {
      const created = await api.createLead(name, role);
      setLeads((prev) => [...prev, created]);
      setSelectedLeadSlug(created.slug);
      recordChange(`Created leads/${created.slug}.md`, `Add lead: ${created.slug}`);
    } catch (err) {
      showToast(`Failed to add lead: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleAddMeeting = async (title: string, cadence: string) => {
    try {
      const created = await api.createMeeting(title, cadence);
      setMeetings((prev) => [...prev, created]);
      setSelectedMeetingSlug(created.slug);
      recordChange(`Created meetings/${created.slug}.md`, `Add meeting: ${created.slug}`);
    } catch (err) {
      showToast(`Failed to add meeting: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleToggleLeadExpectation = async (leadSlug: string, expId: string) => {
    const lead = leads.find((l) => l.slug === leadSlug);
    if (!lead) return;
    try {
      const next = lead.expectations.map((e) =>
        e.id === expId ? { ...e, status: (e.status === 'done' ? 'todo' : 'done') as 'todo' | 'done' } : e
      );
      const updated = await api.updateLeadExpectations(leadSlug, next);
      setLeads((prev) => prev.map((l) => (l.slug === leadSlug ? updated : l)));
      recordChange('Updated lead commitment status', `Update ${leadSlug}`);
    } catch (err) {
      showToast(`Failed to update expectation: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleToggleRitualStep = async (ritualId: string, stepId: string) => {
    const prevRituals = rituals;
    const next = rituals.map((r) =>
      r.id === ritualId
        ? { ...r, steps: r.steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s)) }
        : r
    );
    setRituals(next);
    try {
      await api.saveRituals(next);
    } catch (err) {
      setRituals(prevRituals);
      showToast(`Failed to save ritual: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleCompleteRitual = async (ritualId: string) => {
    const prevRituals = rituals;
    const next = rituals.map((r) =>
      r.id === ritualId
        ? { ...r, completed: true, steps: r.steps.map((s) => ({ ...s, done: true })) }
        : r
    );
    setRituals(next);
    try {
      await api.saveRituals(next);
      recordChange('Marked ritual complete', `Ritual ${ritualId} done`);
    } catch (err) {
      setRituals(prevRituals);
      showToast(`Failed to complete ritual: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  // Settings: Sample Data Seed & Timestamped Archive Cleanup (Zero Delete)
  const handleCleanupSampleData = async () => {
    try {
      const res = await api.cleanupSample();
      await refreshAll(true);
      recordChange(
        `Moved ${res.moved} sample items to archive/${res.timestamp}/ (nothing deleted)`,
        `Archive sample data -> archive/${res.timestamp}/`
      );
    } catch (err) {
      showToast(`Cleanup failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleSeedSampleData = async () => {
    try {
      const res = await api.seedSample();
      await refreshAll(true);
      recordChange(`Loaded ${res.created} sample files for learning`, 'Seed sample data');
    } catch (err) {
      showToast(`Seed failed: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleSaveDataDir = async (dir: string) => {
    try {
      await api.saveSettings({ dataDir: dir });
      await refreshAll(true);
      recordChange(`Updated leadmark.properties -> data_dir=${dir}`, `Config: set data_dir`);
    } catch (err) {
      showToast(`Failed to save path: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleSaveJiraBaseUrl = async (url: string) => {
    try {
      await api.saveSettings({ jiraBaseUrl: url });
      setJiraBaseUrl(url);
      recordChange(`Updated leadmark.properties -> jira_base_url`, `Config: set jira_base_url`);
    } catch (err) {
      showToast(`Failed to save Jira URL: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const handleSelectBacklink = (item: BacklinkItem) => {
    if (item.kind === 'Task') {
      setEditingTaskId(item.id);
    } else if (item.kind === 'Idea') {
      setActiveNav('ideas');
    } else if (item.kind === 'Person') {
      setSelectedPersonSlug(item.id);
      setActiveNav('people');
    } else if (item.kind === 'Lead') {
      setSelectedLeadSlug(item.id);
      setActiveNav('leads');
    } else if (item.kind === 'Meeting') {
      setSelectedMeetingSlug(item.id);
      setActiveNav('meetings');
    }
  };

  const handleMoveToMatrix = async (taskId: string) => {
    try {
      const updated = await api.updateTask(taskId, { status: 'todo', note: 'Moved from Backlog to Matrix' });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      recordChange(`Moved ${taskId} to Matrix`, `Activate ${taskId}`);
    } catch (err) {
      recordChange(`Failed to move ${taskId}: ${err instanceof Error ? err.message : 'error'}`);
    }
  };

  const navItems: Array<{ id: NavId; label: string; icon: React.ComponentType<{ className?: string }>; count: string | number }> = [
    { id: 'today', label: 'Today', icon: LayoutDashboard, count: myDayTasks.length },
    { id: 'matrix', label: 'Matrix', icon: Grid2X2, count: activeTasks.length },
    { id: 'ideas', label: 'Ideas', icon: Lightbulb, count: activeIdeasCount },
    { id: 'people', label: 'People', icon: Users, count: people.length },
    { id: 'leads', label: 'Leads', icon: Briefcase, count: leads.length },
    { id: 'meetings', label: 'Meetings', icon: Calendar, count: meetings.length },
    {
      id: 'rituals',
      label: 'Rituals',
      icon: CheckCircle2,
      count: `${rituals.filter((r) => r.completed).length}/${rituals.length}`
    },
    { id: 'settings', label: 'Settings', icon: Settings, count: '' }
  ];

  const viewTitles: Record<NavId, string> = {
    today: 'Daily Command Center',
    matrix: 'Eisenhower Matrix',
    ideas: 'Innovation Ideas',
    people: 'Direct Report Hub',
    leads: 'Stakeholder & Lead Hub',
    meetings: 'Team Meetings Hub',
    rituals: 'Habit Rituals',
    settings: 'Settings & Storage'
  };

  return (
    <div className={isDark ? 'dark' : ''}>
      <div className={`flex h-screen w-full overflow-hidden font-sans antialiased transition-colors duration-200 ${theme.bg}`}>
        {/* LEFT SIDEBAR */}
        <aside
          className={`flex flex-col border-r transition-all duration-200 shrink-0 ${theme.sidebar} ${
            sidebarOpen ? 'w-60' : 'w-16'
          }`}
        >
          <div className={`flex h-14 items-center justify-between px-3.5 border-b ${theme.border}`}>
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
                  isDark ? 'bg-zinc-100' : 'bg-zinc-900'
                }`}
                title="Leadmark — Local Work Hub"
              >
                <svg viewBox="0 0 64 64" fill="none" className="w-5 h-5" aria-hidden="true">
                  <path d="M18 11h28v42l-14-9.5L18 53V11z" fill={isDark ? '#18181b' : '#fafafa'} />
                  <path
                    d="M25 28.5l5 5 10-11"
                    stroke="#f59e0b"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              {sidebarOpen && (
                <div className="truncate">
                  <div className="text-sm font-semibold tracking-tight leading-none">Leadmark</div>
                  <div className={`text-[11px] mt-0.5 ${theme.muted}`}>Local Work Hub</div>
                </div>
              )}
            </div>
            <button
              onClick={() => setSidebarOpen((v) => !v)}
              className={`p-1.5 rounded-md transition-colors ${theme.btnGhost}`}
              title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            >
              {sidebarOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
            </button>
          </div>

          <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveNav(item.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-sm font-medium transition-colors ${
                    isActive
                      ? isDark
                        ? 'bg-zinc-800/90 text-zinc-100'
                        : 'bg-zinc-100 text-zinc-900'
                      : theme.btnGhost
                  }`}
                  title={!sidebarOpen ? item.label : undefined}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? '' : theme.muted}`} />
                    {sidebarOpen && <span className="truncate">{item.label}</span>}
                  </div>
                  {sidebarOpen && item.count !== '' && (
                    <span
                      className={`text-[11px] px-1.5 py-0.5 rounded-md font-mono ${
                        isActive
                          ? isDark
                            ? 'bg-zinc-700 text-zinc-100'
                            : 'bg-white text-zinc-700 border border-zinc-200'
                          : theme.muted
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className={`p-2.5 border-t space-y-2 ${theme.border}`}>
            {sidebarOpen && (
              <button
                onClick={() => void handleGitCommitNow()}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[11px] font-mono border text-left transition-colors ${
                  isDark
                    ? 'bg-zinc-900/80 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                    : 'bg-zinc-50 border-zinc-200/80 text-zinc-600 hover:border-zinc-300'
                }`}
                title="Click to create a local Git backup commit now"
              >
                <GitBranch
                  className={`w-3.5 h-3.5 shrink-0 ${
                    gitDirty ? 'text-amber-500' : 'text-emerald-500'
                  }`}
                />
                <span className="truncate">
                  {gitDirty ? 'Pending changes · Commit' : gitStatus.message}
                </span>
                <span className="ml-auto shrink-0 opacity-70">{gitStatus.time}</span>
              </button>
            )}
            <button
              onClick={() => setIsDark((d) => !d)}
              className={`w-full flex items-center justify-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${theme.btnOutline}`}
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {sidebarOpen && <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>}
            </button>
          </div>
        </aside>

        {/* MAIN CONTENT */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <header
            className={`h-14 shrink-0 border-b px-6 flex items-center justify-between gap-4 backdrop-blur-sm ${theme.topbar}`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <h1 className="text-base font-semibold tracking-tight truncate">{viewTitles[activeNav]}</h1>
              <span className={`hidden sm:inline-block text-xs font-mono ${theme.muted}`}>{today}</span>
              <button
                onClick={() => void refreshAll(true)}
                title="Refresh from Markdown files on disk"
                className={`p-1.5 rounded-md border transition-colors ${theme.btnOutline}`}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                onClick={() => setQuickCaptureOpen(true)}
                className={`flex items-center gap-2.5 px-3 py-1.5 rounded-md text-xs border transition-colors w-48 sm:w-64 justify-between ${theme.input}`}
              >
                <span className="flex items-center gap-2 truncate opacity-80">
                  <Search className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Search or Capture...</span>
                </span>
                <kbd
                  className={`px-1.5 py-0.5 text-[10px] font-mono rounded border ${
                    isDark ? 'bg-zinc-800 border-zinc-700 text-zinc-300' : 'bg-zinc-100 border-zinc-200 text-zinc-600'
                  }`}
                >
                  {shortcutLabel}
                </kbd>
              </button>

              <button
                onClick={() => setNewTaskOpen(true)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors shrink-0 ${theme.btnPrimary}`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Task</span>
              </button>
            </div>
          </header>

          <main className="flex-1 overflow-y-auto p-4">
            <div className="w-full space-y-3">
              {backendError && (
                <div className={`px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                  isDark ? 'bg-rose-950/50 border-rose-900 text-rose-300' : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}>
                  <span>Backend offline or unreachable: {backendError}</span>
                  <button onClick={() => void refreshAll()} className="underline font-medium">Retry</button>
                </div>
              )}
              {parseErrors.length > 0 && (
                <div className={`px-4 py-2.5 rounded-lg border text-xs ${
                  isDark ? 'bg-amber-950/40 border-amber-900 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}>
                  <strong>Malformed Markdown file(s):</strong> {parseErrors.join(' · ')}
                </div>
              )}
              {activeNav === 'today' && (
                <TodayScreen
                  theme={theme}
                  isDark={isDark}
                  myDayTasks={myDayTasks}
                  overdueTasks={overdueTasks}
                  overduePeople={overduePeople}
                  activeIdeasCount={activeIdeasCount}
                  jiraBaseUrl={jiraBaseUrl}
                  people={people}
                  rituals={rituals}
                  onOpenTask={setEditingTaskId}
                  onCompleteTask={setCompletingTaskId}
                  onUnpinTask={(id) => handleToggleTaskFlag(id, 'myDay')}
                  onGoToPerson={(slug) => {
                    setSelectedPersonSlug(slug);
                    setActiveNav('people');
                  }}
                  onGoToRituals={() => setActiveNav('rituals')}
                  onGoToMatrix={() => setActiveNav('matrix')}
                  onGoToIdeas={() => setActiveNav('ideas')}
                />
              )}

              {activeNav === 'matrix' && (
                <MatrixScreen
                  theme={theme}
                  isDark={isDark}
                  tasks={activeTasks}
                  allTasks={tasks}
                  people={people}
                  filter={matrixFilter}
                  setFilter={setMatrixFilter}
                  maximizedQuadrant={maximizedQuadrant}
                  setMaximizedQuadrant={setMaximizedQuadrant}
                  jiraBaseUrl={jiraBaseUrl}
                  onToggleFlag={handleToggleTaskFlag}
                  onReorderTasks={handleReorderTasks}
                  onMoveToMatrix={handleMoveToMatrix}
                  onOpenTask={setEditingTaskId}
                  onCompleteTask={setCompletingTaskId}
                />
              )}

              {activeNav === 'ideas' && (
                <IdeasScreen
                  theme={theme}
                  isDark={isDark}
                  ideas={ideas}
                  people={people}
                  onCreateIdea={handleCreateIdea}
                  onUpdateIdea={handleUpdateIdea}
                  onUpdateStatus={handleUpdateIdeaStatus}
                  onPromoteToTask={handlePromoteIdeaToTask}
                  onCreditProposer={handleCreditIdeaProposer}
                  onOpenTask={setEditingTaskId}
                />
              )}

              {activeNav === 'people' && (
                <PeopleScreen
                  key={selectedPerson?.slug || 'none'}
                  theme={theme}
                  isDark={isDark}
                  people={people}
                  tasks={tasks}
                  selectedPerson={selectedPerson}
                  onSelectPerson={setSelectedPersonSlug}
                  onOpenAddPerson={() => setAddPersonOpen(true)}
                  onOpenAiBundle={() => selectedPerson && setAiBundlePerson(selectedPerson)}
                  onOpenTask={setEditingTaskId}
                  onAddParkingLot={handleAddParkingLotItem}
                  onRemoveParkingLot={handleRemoveParkingLotItem}
                  onAddSummaryBullet={handleAddSummaryBullet}
                  onRemoveSummaryBullet={handleRemoveSummaryBullet}
                  onSelectBacklink={handleSelectBacklink}
                  backlinkToken={tasks.length + ideas.length + people.length + leads.length + meetings.length}
                  onSaveLog={handleSavePersonLog}
                />
              )}

              {activeNav === 'leads' && (
                <LeadsScreen
                  key={selectedLead?.slug || 'none'}
                  theme={theme}
                  isDark={isDark}
                  leads={leads}
                  selectedLead={selectedLead}
                  onSelectLead={setSelectedLeadSlug}
                  onAddLead={handleAddLead}
                  onToggleExpectation={handleToggleLeadExpectation}
                  onAddExpectation={handleAddLeadExpectation}
                  onRemoveExpectation={handleRemoveLeadExpectation}
                  onAddParkingLot={handleAddLeadParkingLot}
                  onRemoveParkingLot={handleRemoveLeadParkingLot}
                  onSelectBacklink={handleSelectBacklink}
                  backlinkToken={tasks.length + ideas.length + people.length + leads.length + meetings.length}
                  onSaveLog={handleSaveLeadLog}
                />
              )}

              {activeNav === 'meetings' && (
                <MeetingsScreen
                  key={selectedMeeting?.slug || 'none'}
                  theme={theme}
                  isDark={isDark}
                  meetings={meetings}
                  selectedMeeting={selectedMeeting}
                  onSelectMeeting={setSelectedMeetingSlug}
                  onAddMeeting={handleAddMeeting}
                  onAddParkingLot={handleAddMeetingParkingLot}
                  onRemoveParkingLot={handleRemoveMeetingParkingLot}
                  people={people}
                  onOpenTask={setEditingTaskId}
                  onCreateTaskFromAction={handleCreateTaskFromMeetingAction}
                  onSelectBacklink={handleSelectBacklink}
                  backlinkToken={tasks.length + ideas.length + people.length + leads.length + meetings.length}
                  onSaveLog={handleSaveMeetingLog}
                />
              )}

              {activeNav === 'rituals' && (
                <RitualsScreen
                  theme={theme}
                  isDark={isDark}
                  rituals={rituals}
                  onToggleStep={handleToggleRitualStep}
                  onCompleteRitual={handleCompleteRitual}
                />
              )}

              {activeNav === 'settings' && (
                <SettingsScreen
                  key={`${dataDir}:${jiraBaseUrl}:${gitCommitIntervalMinutes}`}
                  theme={theme}
                  isDark={isDark}
                  dataDir={dataDir}
                  onSaveDataDir={handleSaveDataDir}
                  jiraBaseUrl={jiraBaseUrl}
                  onSaveJiraBaseUrl={handleSaveJiraBaseUrl}
                  gitCommitIntervalMinutes={gitCommitIntervalMinutes}
                  onSaveGitInterval={(mins) => void handleSaveGitInterval(mins)}
                  gitPendingChanges={gitPendingChanges}
                  onGitCommitNow={() => void handleGitCommitNow()}
                  sampleCount={sampleCount}
                  archiveBatches={archiveBatches}
                  gitLog={gitLog}
                  onSeedSample={handleSeedSampleData}
                  onCleanupSample={handleCleanupSampleData}
                />
              )}
            </div>
          </main>
        </div>

        {/* Global Search & Quick Capture Modal */}
        {quickCaptureOpen && (
          <GlobalSearchModal
            theme={theme}
            isDark={isDark}
            query={quickCaptureInput}
            setQuery={setQuickCaptureInput}
            tasks={tasks}
            ideas={ideas}
            people={people}
            leads={leads}
            meetings={meetings}
            onClose={() => setQuickCaptureOpen(false)}
            onCapture={handleQuickCapture}
            onSelectTask={(id) => {
              setQuickCaptureOpen(false);
              setEditingTaskId(id);
            }}
            onSelectIdea={() => {
              setQuickCaptureOpen(false);
              setActiveNav('ideas');
            }}
            onSelectPerson={(slug) => {
              setQuickCaptureOpen(false);
              setSelectedPersonSlug(slug);
              setActiveNav('people');
            }}
            onSelectLead={(slug) => {
              setQuickCaptureOpen(false);
              setSelectedLeadSlug(slug);
              setActiveNav('leads');
            }}
            onSelectMeeting={(slug) => {
              setQuickCaptureOpen(false);
              setSelectedMeetingSlug(slug);
              setActiveNav('meetings');
            }}
          />
        )}

        {newTaskOpen && (
          <NewTaskModal theme={theme} people={people} onClose={() => setNewTaskOpen(false)} onCreate={handleCreateTask} />
        )}

        {editingTask && (
          <TaskEditDrawer
            key={editingTask.id}
            theme={theme}
            isDark={isDark}
            task={editingTask}
            jiraBaseUrl={jiraBaseUrl}
            people={people}
            onClose={() => setEditingTaskId(null)}
            onSave={handleSaveTaskEdits}
            onAddComment={handleAddTaskComment}
            onCopiedForJira={() => recordChange(`Copied ${editingTask.id} description for Jira`)}
            onRequestComplete={() => {
              setEditingTaskId(null);
              setCompletingTaskId(editingTask.id);
            }}
          />
        )}

        {completingTask && (
          <CompleteTaskModal
            theme={theme}
            task={completingTask}
            people={people}
            onClose={() => setCompletingTaskId(null)}
            onConfirm={handleCompleteTask}
          />
        )}

        {addPersonOpen && (
          <AddPersonModal theme={theme} onClose={() => setAddPersonOpen(false)} onAdd={handleAddPerson} />
        )}

        {aiBundlePerson && (
          <AiBundleModal
            theme={theme}
            isDark={isDark}
            person={aiBundlePerson}
            onClose={() => setAiBundlePerson(null)}
            onCopied={() => recordChange(`Copied AI review bundle for ${aiBundlePerson.name}`, 'git clean')}
          />
        )}

        {toast && (
          <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-lg border shadow-lg text-xs font-medium bg-zinc-900 border-zinc-800 text-white">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toast}</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 1: TODAY
// ============================================================================

function TodayScreen({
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

function MatrixScreen({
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
// SCREEN 3: PEOPLE
// ============================================================================

function PeopleScreen({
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
      ? `drishti_draft_person_${selectedPerson.slug}_${editingIndex}`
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
    const key = `drishti_draft_person_${selectedPerson.slug}_new`;
    const saved = readDraft<typeof draft>(key);
    setDraft(
      saved || { date: TODAY, workingOn: '', coaching: '', feedbackRequested: '', concerns: '', actionItems: '' }
    );
    setDraftSavedAt(saved ? 'Restored draft' : null);
    setEditingIndex('new');
  };

  const startEditLog = (idx: number) => {
    const log = selectedPerson.logs[idx];
    const key = `drishti_draft_person_${selectedPerson.slug}_${idx}`;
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

function LeadsScreen({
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
    selectedLead && editingIndex !== null ? `drishti_draft_lead_${selectedLead.slug}_${editingIndex}` : null;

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
    const key = `drishti_draft_lead_${selectedLead.slug}_new`;
    const saved = readDraft<typeof draft>(key);
    setDraft(saved || { date: TODAY, inputs: '', covered: '', decisions: '', actionItems: '' });
    setDraftSavedAt(saved ? 'Restored draft' : null);
    setEditingIndex('new');
  };

  const startEdit = (idx: number) => {
    const log = selectedLead.logs[idx];
    const key = `drishti_draft_lead_${selectedLead.slug}_${idx}`;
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

function MeetingsScreen({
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
      ? `drishti_draft_meeting_${selectedMeeting.slug}_${editingIndex}`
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
    const key = `drishti_draft_meeting_${selectedMeeting.slug}_new`;
    const saved = readDraft<typeof draft>(key);
    setDraft(saved || { date: TODAY, updates: '', concerns: '', decisions: '', actionItemsText: '' });
    setDraftSavedAt(saved ? 'Restored draft' : null);
    setEditingIndex('new');
  };

  const startEdit = (idx: number) => {
    const log = selectedMeeting.logs[idx];
    const key = `drishti_draft_meeting_${selectedMeeting.slug}_${idx}`;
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

function RitualsScreen({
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
// SHARED BADGES, MODALS & DRAWERS
// ============================================================================

function QuadrantBadge({ q, isDark }: { q: 'Q1' | 'Q2' | 'Q3' | 'Q4'; isDark: boolean }) {
  const styles = {
    Q1: isDark ? 'bg-rose-950/60 text-rose-300 border-rose-900' : 'bg-rose-50 text-rose-700 border-rose-200',
    Q2: isDark ? 'bg-blue-950/60 text-blue-300 border-blue-900' : 'bg-blue-50 text-blue-700 border-blue-200',
    Q3: isDark ? 'bg-amber-950/60 text-amber-300 border-amber-900' : 'bg-amber-50 text-amber-700 border-amber-200',
    Q4: isDark ? 'bg-zinc-800 text-zinc-300 border-zinc-700' : 'bg-zinc-100 text-zinc-600 border-zinc-200'
  };
  return <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold border ${styles[q]}`}>{q}</span>;
}

function TaskEditDrawer({
  theme,
  isDark,
  task,
  jiraBaseUrl,
  people,
  onClose,
  onSave,
  onAddComment,
  onCopiedForJira,
  onRequestComplete
}: {
  theme: ThemeClasses;
  isDark: boolean;
  task: Task;
  jiraBaseUrl: string;
  people: Person[];
  onClose: () => void;
  onSave: (task: Task, note?: string) => void;
  onAddComment: (taskId: string, comment: string, newStatus?: TaskStatus) => void;
  onCopiedForJira: () => void;
  onRequestComplete: () => void;
}) {
  const [form, setForm] = useState<Task>(task);
  const [comment, setComment] = useState('');
  const [isFullScreen, setIsFullScreen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isFullScreen) {
        e.stopPropagation();
        setIsFullScreen(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullScreen, onClose]);

  const submitComment = (statusOverride?: TaskStatus) => {
    if (!comment.trim() && !statusOverride) return;
    onAddComment(task.id, comment, statusOverride);
    setComment('');
  };

  const jiraUrl = buildJiraUrl(jiraBaseUrl, form.jiraId);

  const handleCopyForJira = () => {
    const jiraText = [
      `Summary: ${form.title}`,
      '',
      form.details || '(No description)',
      '',
      `Ref: ${form.id}${form.source ? ` | Source: ${form.source}` : ''}${form.dueDate ? ` | Due: ${form.dueDate}` : ''}`
    ].join('\n');
    if (navigator.clipboard) navigator.clipboard.writeText(jiraText);
    onCopiedForJira();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
      <div
        className={`h-full border-l flex flex-col shadow-2xl transition-all duration-150 ${theme.sidebar} ${
          isFullScreen ? 'w-full' : 'w-full max-w-xl'
        }`}
      >
        <div className={`px-5 py-4 border-b flex items-center justify-between ${theme.border}`}>
          <div className="flex items-center gap-2">
            <span className={`text-xs font-mono px-2 py-0.5 rounded ${theme.subtleBg}`}>{form.id}</span>
            <h3 className="text-sm font-semibold">Edit Task</h3>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setIsFullScreen((v) => !v)}
              title={isFullScreen ? 'Restore drawer width' : 'Maximize to full screen'}
              className={`p-1 rounded ${theme.btnGhost}`}
            >
              {isFullScreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button onClick={onClose} aria-label="Close" className={`p-1 rounded ${theme.btnGhost}`}>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          <div>
            <label className={`block font-medium mb-1 ${theme.muted}`}>Title</label>
            <input
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className={`w-full px-3 py-2 rounded-md border outline-none ${theme.input}`}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={`block font-medium mb-1 ${theme.muted}`}>Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as TaskStatus })}
                className={`w-full px-2.5 py-2 rounded-md border outline-none ${theme.input}`}
              >
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="waiting_on">Waiting On</option>
                <option value="on_hold">On Hold (Blocked)</option>
                <option value="backlog">Backlog (Hidden off Matrix)</option>
                <option value="done">Done</option>
              </select>
            </div>
            <div>
              <label className={`block font-medium mb-1 ${theme.muted}`}>Assignee</label>
              <select
                value={form.assignee}
                onChange={(e) => setForm({ ...form, assignee: e.target.value })}
                className={`w-full px-2.5 py-2 rounded-md border outline-none ${theme.input}`}
              >
                <option value="me">Me</option>
                {people.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={`block font-medium mb-1 ${theme.muted}`}>Due Date</label>
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className={`w-full px-2.5 py-2 rounded-md border outline-none ${theme.input}`}
              />
            </div>
            <div>
              <label className={`block font-medium mb-1 ${theme.muted}`}>Type</label>
              <select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as TaskType })}
                className={`w-full px-2.5 py-2 rounded-md border outline-none ${theme.input}`}
              >
                <option value="dev_work">Dev Work</option>
                <option value="email_reply">Email Reply</option>
                <option value="management">Management</option>
                <option value="personal">Personal</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-4 pt-1">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={form.urgent} onChange={(e) => setForm({ ...form, urgent: e.target.checked })} />
              Urgent
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.important}
                onChange={(e) => setForm({ ...form, important: e.target.checked })}
              />
              Important
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={form.myDay} onChange={(e) => setForm({ ...form, myDay: e.target.checked })} />
              My Day
            </label>
          </div>

          <div>
            <label className={`block font-medium mb-1 ${theme.muted}`}>Jira ID (Optional)</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={form.jiraId || ''}
                onChange={(e) => setForm({ ...form, jiraId: e.target.value.toUpperCase() })}
                placeholder="e.g., PLAT-412"
                className={`flex-1 px-3 py-2 rounded-md border outline-none font-mono text-xs ${theme.input}`}
              />
              {jiraUrl && (
                <a
                  href={jiraUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-md border text-xs font-medium shrink-0 ${
                    isDark
                      ? 'bg-indigo-950/50 border-indigo-900 text-indigo-300 hover:bg-indigo-950'
                      : 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100'
                  }`}
                >
                  Open in Jira <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className={`font-medium ${theme.muted}`}>Details & Notes (Markdown)</label>
              <button
                type="button"
                onClick={handleCopyForJira}
                className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium ${theme.btnOutline}`}
              >
                <Copy className="w-3 h-3" /> Copy for Jira
              </button>
            </div>
            <textarea
              rows={6}
              value={form.details}
              onChange={(e) => setForm({ ...form, details: e.target.value })}
              className={`w-full px-3 py-2 rounded-md border outline-none font-mono text-xs resize-y ${theme.input}`}
            />
          </div>

          <div className={`pt-3 border-t space-y-2.5 ${theme.border}`}>
            <div className={`flex items-center gap-1.5 font-semibold ${theme.muted}`}>
              <History className="w-3.5 h-3.5" /> Progress Comments & History
            </div>

            <div className="space-y-2">
              <textarea
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Log progress, dependency, or why it's stuck..."
                className={`w-full px-3 py-2 rounded-md border outline-none text-xs resize-y ${theme.input}`}
              />
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => submitComment()}
                  disabled={!comment.trim()}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium ${
                    !comment.trim() ? 'opacity-40 cursor-not-allowed ' + theme.btnOutline : theme.btnPrimary
                  }`}
                >
                  + Add Comment
                </button>
                <button
                  type="button"
                  onClick={() => submitComment('on_hold')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium border ${
                    isDark
                      ? 'border-orange-900 text-orange-300 hover:bg-orange-950/60'
                      : 'border-orange-200 text-orange-700 hover:bg-orange-50'
                  }`}
                >
                  Put On Hold
                </button>
                <button
                  type="button"
                  onClick={() => submitComment('waiting_on')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium border ${
                    isDark
                      ? 'border-amber-900 text-amber-300 hover:bg-amber-950/60'
                      : 'border-amber-200 text-amber-800 hover:bg-amber-50'
                  }`}
                >
                  Mark Waiting On
                </button>
                <button
                  type="button"
                  onClick={() => submitComment('in_progress')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium border ${theme.btnOutline}`}
                >
                  Resume
                </button>
              </div>
            </div>

            <ul className="space-y-1.5 font-mono text-[11px] pt-1">
              {form.history.map((h, idx) => (
                <li key={idx} className={`px-2.5 py-1.5 rounded-md ${theme.subtleBg} ${theme.muted}`}>
                  {h}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className={`p-4 border-t flex items-center justify-between gap-2 ${theme.border}`}>
          <button
            onClick={onRequestComplete}
            className={`px-3 py-1.5 rounded-md text-xs font-medium border ${
              isDark
                ? 'border-emerald-800 text-emerald-400 hover:bg-emerald-950/60'
                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
            }`}
          >
            Mark Done + Feedback
          </button>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className={`px-3 py-1.5 rounded-md text-xs border ${theme.btnOutline}`}>
              Cancel
            </button>
            <button onClick={() => onSave(form)} className={`px-3 py-1.5 rounded-md text-xs font-medium ${theme.btnPrimary}`}>
              Save Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CompleteTaskModal({
  theme,
  task,
  people,
  onClose,
  onConfirm
}: {
  theme: ThemeClasses;
  task: Task;
  people: Person[];
  onClose: () => void;
  onConfirm: (taskId: string, feedback: string, copyToReview: boolean) => void;
}) {
  const [feedback, setFeedback] = useState('');
  const [copyToReview, setCopyToReview] = useState(task.assignee !== 'me');
  const assigneeName = getAssigneeName(task.assignee, people);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] px-4">
      <div className={`w-full max-w-md rounded-xl border shadow-2xl overflow-hidden ${theme.card}`}>
        <div className={`px-5 py-4 border-b flex items-center justify-between ${theme.border}`}>
          <h3 className="text-sm font-semibold">Complete {task.id}</h3>
          <button onClick={onClose} className={`p-1 rounded ${theme.btnGhost}`}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className={`p-3 rounded-md ${theme.subtleBg}`}>
            <div className="font-medium">{task.title}</div>
            <div className={`mt-0.5 ${theme.muted}`}>Assignee: @{assigneeName}</div>
          </div>

          <div>
            <label className={`block font-medium mb-1.5 ${theme.muted}`}>Completion Feedback / Impact Notes</label>
            <textarea
              autoFocus
              rows={3}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="e.g., Delivered ahead of schedule with clean unit tests and zero regressions."
              className={`w-full px-3 py-2 rounded-md border outline-none ${theme.input}`}
            />
          </div>

          {task.assignee !== 'me' && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={copyToReview} onChange={(e) => setCopyToReview(e.target.checked)} />
              <span>
                Also copy to <strong>{assigneeName}'s</strong> Review Summary (Impact & Wins)
              </span>
            </label>
          )}
        </div>

        <div className={`px-5 py-3.5 border-t flex justify-end gap-2 ${theme.border}`}>
          <button onClick={onClose} className={`px-3 py-1.5 rounded-md text-xs border ${theme.btnOutline}`}>
            Cancel
          </button>
          <button
            onClick={() => onConfirm(task.id, feedback, copyToReview)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium ${theme.btnPrimary}`}
          >
            Complete & Archive
          </button>
        </div>
      </div>
    </div>
  );
}

function NewTaskModal({
  theme,
  people,
  onClose,
  onCreate
}: {
  theme: ThemeClasses;
  people: Person[];
  onClose: () => void;
  onCreate: (data: {
    title: string;
    assignee: string;
    type: TaskType;
    urgent: boolean;
    important: boolean;
    myDay: boolean;
    dueDate: string;
    jiraId?: string;
    details: string;
  }) => void;
}) {
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState('me');
  const [type, setType] = useState<TaskType>('management');
  const [urgent, setUrgent] = useState(true);
  const [important, setImportant] = useState(true);
  const [myDay, setMyDay] = useState(true);
  const [dueDate, setDueDate] = useState('');
  const [jiraId, setJiraId] = useState('');
  const [details, setDetails] = useState('');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] px-4">
      <div className={`w-full max-w-md rounded-xl border shadow-2xl overflow-hidden ${theme.card}`}>
        <div className={`px-5 py-4 border-b flex items-center justify-between ${theme.border}`}>
          <h3 className="text-sm font-semibold">New Task</h3>
          <button onClick={onClose} className={`p-1 rounded ${theme.btnGhost}`}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim()) return;
            onCreate({ title: title.trim(), assignee, type, urgent, important, myDay, dueDate, jiraId: jiraId.trim() || undefined, details });
          }}
          className="p-5 space-y-3.5 text-xs"
        >
          <div>
            <label className="block font-medium mb-1">Task Title</label>
            <input
              autoFocus
              required
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Review Q1 architecture doc"
              className={`w-full px-3 py-2 rounded-md border outline-none ${theme.input}`}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Assignee</label>
              <select
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
                className={`w-full px-2.5 py-2 rounded-md border outline-none ${theme.input}`}
              >
                <option value="me">Me</option>
                {people.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as TaskType)}
                className={`w-full px-2.5 py-2 rounded-md border outline-none ${theme.input}`}
              >
                <option value="management">Management</option>
                <option value="email_reply">Email Reply</option>
                <option value="dev_work">Dev Work</option>
                <option value="personal">Personal</option>
              </select>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />
              Urgent
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={important} onChange={(e) => setImportant(e.target.checked)} />
              Important
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={myDay} onChange={(e) => setMyDay(e.target.checked)} />
              My Day
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Due Date (Optional)</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={`w-full px-2.5 py-2 rounded-md border outline-none ${theme.input}`}
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Jira ID (Optional)</label>
              <input
                type="text"
                value={jiraId}
                onChange={(e) => setJiraId(e.target.value.toUpperCase())}
                placeholder="e.g., PLAT-450"
                className={`w-full px-2.5 py-2 rounded-md border outline-none font-mono ${theme.input}`}
              />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Notes</label>
            <textarea
              rows={2}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              className={`w-full px-3 py-2 rounded-md border outline-none ${theme.input}`}
            />
          </div>
          <div className={`pt-3 border-t flex justify-end gap-2 ${theme.border}`}>
            <button type="button" onClick={onClose} className={`px-3 py-1.5 rounded-md border ${theme.btnOutline}`}>
              Cancel
            </button>
            <button type="submit" className={`px-4 py-1.5 rounded-md font-medium ${theme.btnPrimary}`}>
              Create Task
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AddPersonModal({
  theme,
  onClose,
  onAdd
}: {
  theme: ThemeClasses;
  onClose: () => void;
  onAdd: (name: string, role: string) => void;
}) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] px-4">
      <div className={`w-full max-w-sm rounded-xl border shadow-2xl overflow-hidden ${theme.card}`}>
        <div className={`px-5 py-4 border-b flex items-center justify-between ${theme.border}`}>
          <h3 className="text-sm font-semibold">Add Direct Report</h3>
          <button onClick={onClose} className={`p-1 rounded ${theme.btnGhost}`}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            onAdd(name.trim(), role.trim());
          }}
          className="p-5 space-y-3.5 text-xs"
        >
          <div>
            <label className="block font-medium mb-1">Full Name</label>
            <input
              autoFocus
              required
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Neha Kulkarni"
              className={`w-full px-3 py-2 rounded-md border outline-none ${theme.input}`}
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Role</label>
            <input
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="e.g., Backend Engineer"
              className={`w-full px-3 py-2 rounded-md border outline-none ${theme.input}`}
            />
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={onClose} className={`px-3 py-1.5 rounded-md border ${theme.btnOutline}`}>
              Cancel
            </button>
            <button type="submit" className={`px-4 py-1.5 rounded-md font-medium ${theme.btnPrimary}`}>
              Create Markdown File
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AiBundleModal({
  theme,
  isDark,
  person,
  onClose,
  onCopied
}: {
  theme: ThemeClasses;
  isDark: boolean;
  person: Person;
  onClose: () => void;
  onCopied: () => void;
}) {
  const fallbackBundle = `You are helping me draft an evidence-backed mid-year performance review for ${person.name} (${person.role}).
Group your response into: 1) Key Impact & Deliverables, 2) Strengths & Approach, 3) Coaching & Growth Areas.

--- SOURCE: people/${person.slug}.md ---
## Review & Growth Summary
${[...person.summary.impact, ...person.summary.coaching, ...person.summary.concerns].map((i) => `- ${i}`).join('\n') || '- None logged yet'}`;

  const [bundle, setBundle] = useState(fallbackBundle);

  useEffect(() => {
    let active = true;
    api
      .getAiBundle(person.slug)
      .then((res) => {
        if (active && res.bundle) setBundle(res.bundle);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [person.slug]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] px-4">
      <div className={`w-full max-w-xl rounded-xl border shadow-2xl overflow-hidden ${theme.card}`}>
        <div className={`px-5 py-4 border-b flex items-center justify-between ${theme.border}`}>
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-semibold">AI Review Bundle · {person.name}</h3>
          </div>
          <button onClick={onClose} className={`p-1 rounded ${theme.btnGhost}`}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">
          <pre
            className={`p-4 rounded-lg border text-xs font-mono whitespace-pre-wrap max-h-72 overflow-y-auto ${
              isDark ? 'bg-zinc-950 border-zinc-800 text-zinc-300' : 'bg-zinc-50 border-zinc-200 text-zinc-700'
            }`}
          >
            {bundle}
          </pre>
        </div>
        <div className={`px-5 py-3.5 border-t flex justify-end gap-2 ${theme.border}`}>
          <button onClick={onClose} className={`px-3 py-1.5 rounded-md text-xs border ${theme.btnOutline}`}>
            Close
          </button>
          <button
            onClick={() => {
              if (navigator.clipboard) navigator.clipboard.writeText(bundle);
              onCopied();
              onClose();
            }}
            className={`px-4 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 ${theme.btnPrimary}`}
          >
            <Copy className="w-3.5 h-3.5" /> Copy Prompt to Clipboard
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// GLOBAL SEARCH + QUICK CAPTURE MODAL (Cmd/Ctrl+K)
// ============================================================================

function GlobalSearchModal({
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
