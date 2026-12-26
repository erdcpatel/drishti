import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Calendar,
  CheckCircle2,
  Download,
  GitBranch,
  Grid2X2,
  LayoutDashboard,
  Lightbulb,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Users
} from 'lucide-react';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { LeadsScreen, MeetingsScreen, PeopleScreen, RitualsScreen } from './components/HubScreens';
import { IdeasScreen, SettingsScreen } from './components/IdeasAndSettings';
import { AddPersonModal, AiBundleModal, CompleteTaskModal, NewTaskModal, TaskEditDrawer } from './components/TaskModals';
import { MatrixScreen, TodayScreen } from './components/TodayAndMatrix';
import { api, type BacklinkItem } from './lib/api';
import { TODAY, daysBetween, getAssigneeName, getQuadrant, getShortcutLabel } from './lib/helpers';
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


export default function App() {
  const [isDark, setIsDark] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeNav, setActiveNav] = useState<NavId>('today');

  // Core App Data State (loaded from local Markdown + Git backend)
  const [today, setToday] = useState(TODAY);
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
  const [demoMode, setDemoMode] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);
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
  const [installPrompt, setInstallPrompt] = useState<(Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }) | null>(null);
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
      setDemoMode(Boolean(data.demoMode ?? data.settings.demoMode));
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
        setDemoMode(Boolean(data.demoMode ?? data.settings.demoMode));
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

  const handleResetDemo = async () => {
    setResettingDemo(true);
    try {
      const res = await api.resetDemo();
      await refreshAll(true);
      showToast(`Demo reset (${res.created} sample files restored)`, 3000);
    } catch (err) {
      showToast(`Failed to reset demo: ${err instanceof Error ? err.message : 'error'}`);
    } finally {
      setResettingDemo(false);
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

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> });
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      showToast('Leadmark installed as a desktop app', 3200);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    try {
      await installPrompt.userChoice;
    } finally {
      setInstallPrompt(null);
    }
  };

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
            {installPrompt && (
              <button
                onClick={() => void handleInstallApp()}
                className={`w-full flex items-center justify-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  isDark
                    ? 'bg-amber-950/40 border-amber-800/80 text-amber-200 hover:bg-amber-900/40'
                    : 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
                }`}
                title="Install Leadmark as a standalone desktop app window"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                {sidebarOpen && <span>Install App</span>}
              </button>
            )}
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
              {demoMode && (
                <div className={`px-4 py-2 rounded-lg border text-xs flex items-center justify-between gap-3 ${
                  isDark
                    ? 'bg-amber-950/40 border-amber-800/80 text-amber-200'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}>
                  <span>
                    <strong>Demo Mode</strong> — exploring sample data in an isolated sandbox. Changes won&apos;t affect your real workspace.
                  </span>
                  <button
                    onClick={() => void handleResetDemo()}
                    disabled={resettingDemo}
                    className={`px-2.5 py-1 rounded border text-[11px] font-medium shrink-0 transition-colors disabled:opacity-60 ${
                      isDark
                        ? 'border-amber-700 hover:bg-amber-900/50 text-amber-100'
                        : 'border-amber-300 hover:bg-amber-100 text-amber-900'
                    }`}
                  >
                    {resettingDemo ? 'Resetting...' : 'Reset Demo'}
                  </button>
                </div>
              )}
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
