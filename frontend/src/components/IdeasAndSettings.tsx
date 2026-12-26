import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  Award,
  CheckCircle2,
  FolderOpen,
  GitBranch,
  Lightbulb,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X
} from 'lucide-react';
import type {
  GitCommit,
  Idea,
  IdeaCategory,
  IdeaImpact,
  IdeaStatus,
  Person,
  ThemeClasses
} from '../types';

const STATUS_META: Record<IdeaStatus, { label: string; light: string; dark: string }> = {
  proposed: {
    label: 'Proposed',
    light: 'bg-zinc-100 text-zinc-700 border-zinc-200',
    dark: 'bg-zinc-800 text-zinc-300 border-zinc-700'
  },
  exploring: {
    label: 'Exploring',
    light: 'bg-blue-50 text-blue-700 border-blue-200',
    dark: 'bg-blue-950/60 text-blue-300 border-blue-900'
  },
  accepted: {
    label: 'Accepted',
    light: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dark: 'bg-emerald-950/60 text-emerald-300 border-emerald-900'
  },
  implemented: {
    label: 'Implemented',
    light: 'bg-violet-50 text-violet-700 border-violet-200',
    dark: 'bg-violet-950/60 text-violet-300 border-violet-900'
  },
  parked: {
    label: 'Parked',
    light: 'bg-amber-50 text-amber-800 border-amber-200',
    dark: 'bg-amber-950/60 text-amber-300 border-amber-900'
  },
  archived: {
    label: 'Archived',
    light: 'bg-zinc-100 text-zinc-500 border-zinc-200',
    dark: 'bg-zinc-900 text-zinc-500 border-zinc-800'
  }
};

const IMPACT_STYLE: Record<IdeaImpact, { light: string; dark: string }> = {
  high: { light: 'text-rose-700 bg-rose-50 border-rose-200', dark: 'text-rose-300 bg-rose-950/50 border-rose-900' },
  medium: { light: 'text-amber-700 bg-amber-50 border-amber-200', dark: 'text-amber-300 bg-amber-950/50 border-amber-900' },
  low: { light: 'text-zinc-600 bg-zinc-100 border-zinc-200', dark: 'text-zinc-400 bg-zinc-800 border-zinc-700' }
};

function getProposerLabel(proposedBy: string, people: Person[]): string {
  if (proposedBy === 'me') return 'Me';
  const match = people.find((p) => p.slug === proposedBy);
  return match ? match.name : proposedBy;
}

export function IdeasScreen({
  theme,
  isDark,
  ideas,
  people,
  onCreateIdea,
  onUpdateIdea,
  onUpdateStatus,
  onPromoteToTask,
  onCreditProposer,
  onOpenTask
}: {
  theme: ThemeClasses;
  isDark: boolean;
  ideas: Idea[];
  people: Person[];
  onCreateIdea: (data: {
    title: string;
    proposedBy: string;
    category: IdeaCategory;
    impact: IdeaImpact;
    problem: string;
    solution: string;
  }) => void;
  onUpdateIdea: (
    ideaId: string,
    data: {
      title: string;
      proposedBy: string;
      category: IdeaCategory;
      impact: IdeaImpact;
      problem: string;
      solution: string;
    }
  ) => void;
  onUpdateStatus: (ideaId: string, status: IdeaStatus) => void;
  onPromoteToTask: (idea: Idea) => void;
  onCreditProposer: (idea: Idea) => void;
  onOpenTask: (taskId: string) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<'all' | IdeaStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingIdea, setEditingIdea] = useState<Idea | null>(null);

  const visibleIdeas = useMemo(() => {
    const active = ideas.filter((i) => i.status !== 'archived' || statusFilter === 'archived');
    if (statusFilter === 'all') return active;
    return ideas.filter((i) => i.status === statusFilter);
  }, [ideas, statusFilter]);

  const filterPills: Array<{ id: 'all' | IdeaStatus; label: string }> = [
    { id: 'all', label: 'All Active' },
    { id: 'proposed', label: 'Proposed' },
    { id: 'exploring', label: 'Exploring' },
    { id: 'accepted', label: 'Accepted' },
    { id: 'implemented', label: 'Implemented' },
    { id: 'parked', label: 'Parked' },
    { id: 'archived', label: 'Archived' }
  ];

  return (
    <div className="space-y-4">
      {/* Header Strip */}
      <div className={`px-4 py-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${theme.card}`}>
        <div className="flex items-center gap-3">
          <div
            className={`p-1.5 rounded-lg border shrink-0 ${
              isDark ? 'bg-amber-950/50 border-amber-900/70 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700'
            }`}
          >
            <Lightbulb className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold tracking-tight">Innovation Ideas Hub</h2>
            <p className={`text-[11px] ${theme.muted}`}>
              <code className="font-mono">ideas/IDEA-XXX.md</code> — promote winners to tasks or credit proposers in their Review Summary.
            </p>
          </div>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${theme.btnPrimary}`}
        >
          <Plus className="w-3.5 h-3.5" />
          New Idea
        </button>
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-2 flex-wrap">
        {filterPills.map((pill) => {
          const active = statusFilter === pill.id;
          const count =
            pill.id === 'all'
              ? ideas.filter((i) => i.status !== 'archived').length
              : ideas.filter((i) => i.status === pill.id).length;
          return (
            <button
              key={pill.id}
              onClick={() => setStatusFilter(pill.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                active ? `${theme.btnPrimary} border-transparent` : theme.btnOutline
              }`}
            >
              {pill.label} <span className="opacity-70 font-mono ml-1">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Ideas Grid */}
      {visibleIdeas.length === 0 ? (
        <div className={`rounded-xl border p-12 text-center text-sm ${theme.card} ${theme.muted}`}>
          No ideas in this status yet. Capture one using <strong>+ New Idea</strong> or Quick Capture with <code className="font-mono">#idea</code>.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {visibleIdeas.map((idea) => {
            const st = STATUS_META[idea.status];
            const imp = IMPACT_STYLE[idea.impact];
            const canCredit = idea.proposedBy !== 'me' && people.some((p) => p.slug === idea.proposedBy);

            return (
              <div key={idea.id} className={`rounded-xl border p-3.5 flex flex-col gap-2.5 ${theme.card}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-[11px] font-mono ${theme.muted}`}>{idea.id}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${isDark ? st.dark : st.light}`}>
                        {st.label}
                      </span>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border capitalize ${isDark ? imp.dark : imp.light}`}>
                        {idea.impact} impact
                      </span>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] capitalize ${theme.subtleBg} ${theme.muted}`}>
                        {idea.category}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold leading-snug">{idea.title}</h3>
                  </div>

                  <select
                    value={idea.status}
                    onChange={(e) => onUpdateStatus(idea.id, e.target.value as IdeaStatus)}
                    className={`px-2 py-1 rounded-md text-[11px] border outline-none shrink-0 ${theme.input}`}
                    title="Change idea status"
                  >
                    <option value="proposed">Proposed</option>
                    <option value="exploring">Exploring</option>
                    <option value="accepted">Accepted</option>
                    <option value="implemented">Implemented</option>
                    <option value="parked">Parked</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <span className="font-semibold">Problem / Opportunity: </span>
                    <span className={`whitespace-pre-wrap ${theme.muted}`}>{idea.problem}</span>
                  </div>
                  <div>
                    <span className="font-semibold">Proposed Solution: </span>
                    <span className={`whitespace-pre-wrap ${theme.muted}`}>{idea.solution}</span>
                  </div>
                </div>

                <div className={`text-[11px] flex items-center gap-3 flex-wrap ${theme.muted}`}>
                  <span>
                    Proposed by: <strong>{getProposerLabel(idea.proposedBy, people)}</strong>
                  </span>
                  <span>·</span>
                  <span className="font-mono">{idea.created}</span>
                  {idea.source && (
                    <>
                      <span>·</span>
                      <span className="font-mono truncate">{idea.source}</span>
                    </>
                  )}
                </div>

                {/* Actions */}
                <div className={`pt-3 mt-auto border-t flex items-center justify-between gap-2 flex-wrap ${theme.border}`}>
                  <div className="flex items-center gap-2 flex-wrap">
                    {idea.linkedTaskId ? (
                      <button
                        onClick={() => onOpenTask(idea.linkedTaskId!)}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border ${theme.btnOutline}`}
                      >
                        <span className="font-mono">{idea.linkedTaskId}</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    ) : (
                      <button
                        onClick={() => onPromoteToTask(idea)}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border ${theme.btnOutline}`}
                      >
                        <Sparkles className="w-3 h-3 text-blue-500" />
                        Promote to Task
                      </button>
                    )}

                    {canCredit && (
                      <button
                        onClick={() => onCreditProposer(idea)}
                        disabled={idea.credited}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                          idea.credited
                            ? isDark
                              ? 'bg-emerald-950/50 border-emerald-900 text-emerald-400'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : theme.btnOutline
                        }`}
                      >
                        <Award className="w-3 h-3 text-amber-500" />
                        {idea.credited ? 'Credited in Review' : 'Credit in Review'}
                      </button>
                    )}
                  </div>
                  <button
                    onClick={() => {
                      setEditingIdea(idea);
                      setModalOpen(true);
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium border ${theme.btnOutline}`}
                  >
                    Edit
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <IdeaFormModal
          theme={theme}
          isDark={isDark}
          people={people}
          initial={editingIdea}
          onClose={() => {
            setModalOpen(false);
            setEditingIdea(null);
          }}
          onSave={(data) => {
            if (editingIdea) {
              onUpdateIdea(editingIdea.id, data);
            } else {
              onCreateIdea(data);
            }
            setModalOpen(false);
            setEditingIdea(null);
          }}
        />
      )}
    </div>
  );
}

function IdeaFormModal({
  theme,
  isDark,
  people,
  initial,
  onClose,
  onSave
}: {
  theme: ThemeClasses;
  isDark: boolean;
  people: Person[];
  initial: Idea | null;
  onClose: () => void;
  onSave: (data: {
    title: string;
    proposedBy: string;
    category: IdeaCategory;
    impact: IdeaImpact;
    problem: string;
    solution: string;
  }) => void;
}) {
  const [title, setTitle] = useState(initial?.title || '');
  const [proposedBy, setProposedBy] = useState(initial?.proposedBy || people[0]?.slug || 'me');
  const [category, setCategory] = useState<IdeaCategory>(initial?.category || 'process');
  const [impact, setImpact] = useState<IdeaImpact>(initial?.impact || 'medium');
  const [problem, setProblem] = useState(initial?.problem || '');
  const [solution, setSolution] = useState(initial?.solution || '');
  const [isFull, setIsFull] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isFull) {
        e.stopPropagation();
        setIsFull(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFull, onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave({
      title: title.trim(),
      proposedBy,
      category,
      impact,
      problem: problem.trim() || 'To be detailed.',
      solution: solution.trim() || 'To be explored.'
    });
  };

  return (
    <div
      className={
        isFull
          ? `fixed inset-0 z-[60] flex flex-col ${isDark ? 'bg-zinc-950 text-zinc-100' : 'bg-white text-zinc-900'}`
          : 'fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[1px] px-4'
      }
    >
      <div
        className={
          isFull
            ? 'w-full h-full flex flex-col overflow-hidden'
            : `w-full max-w-xl rounded-xl border shadow-2xl overflow-hidden ${theme.card}`
        }
      >
        <div className={`px-5 py-4 border-b flex items-center justify-between ${theme.border}`}>
          <div className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-semibold">
              {initial ? `Edit ${initial.id}` : 'Capture Innovation Idea'}
            </h3>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setIsFull((v) => !v)}
              title={isFull ? 'Restore modal' : 'Full Screen'}
              className={`p-1 rounded ${theme.btnGhost}`}
            >
              {isFull ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button type="button" onClick={onClose} className={`p-1 rounded ${theme.btnGhost}`}>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 text-xs flex-1 overflow-y-auto">
          <div>
            <label className="block font-medium mb-1">Idea Title</label>
            <input
              autoFocus
              required
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Auto-generate release notes from merged PRs"
              className={`w-full px-3 py-2 rounded-md border outline-none ${theme.input}`}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Proposed By</label>
              <select
                value={proposedBy}
                onChange={(e) => setProposedBy(e.target.value)}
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
              <label className="block font-medium mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as IdeaCategory)}
                className={`w-full px-2.5 py-2 rounded-md border outline-none ${theme.input}`}
              >
                <option value="automation">Automation</option>
                <option value="process">Process</option>
                <option value="product">Product</option>
                <option value="architecture">Architecture</option>
                <option value="tooling">Tooling</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Expected Impact</label>
              <select
                value={impact}
                onChange={(e) => setImpact(e.target.value as IdeaImpact)}
                className={`w-full px-2.5 py-2 rounded-md border outline-none ${theme.input}`}
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Problem / Opportunity (Markdown)</label>
            <textarea
              rows={4}
              value={problem}
              onChange={(e) => setProblem(e.target.value)}
              placeholder="What friction or opportunity does this address?"
              className={`w-full px-3 py-2 rounded-md border outline-none font-mono resize-y ${theme.input}`}
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Proposed Solution (Markdown)</label>
            <textarea
              rows={4}
              value={solution}
              onChange={(e) => setSolution(e.target.value)}
              placeholder="How could we try or build this?"
              className={`w-full px-3 py-2 rounded-md border outline-none font-mono resize-y ${theme.input}`}
            />
          </div>
          <div className={`pt-3 border-t flex justify-end gap-2 ${theme.border}`}>
            <button type="button" onClick={onClose} className={`px-3 py-1.5 rounded-md border ${theme.btnOutline}`}>
              Cancel
            </button>
            <button type="submit" className={`px-4 py-1.5 rounded-md font-medium ${theme.btnPrimary}`}>
              Save Idea
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function SettingsScreen({
  theme,
  isDark,
  dataDir,
  onSaveDataDir,
  jiraBaseUrl,
  onSaveJiraBaseUrl,
  gitCommitIntervalMinutes,
  onSaveGitInterval,
  gitPendingChanges,
  onGitCommitNow,
  sampleCount,
  archiveBatches,
  gitLog,
  onSeedSample,
  onCleanupSample
}: {
  theme: ThemeClasses;
  isDark: boolean;
  dataDir: string;
  onSaveDataDir: (dir: string) => void;
  jiraBaseUrl: string;
  onSaveJiraBaseUrl: (url: string) => void;
  gitCommitIntervalMinutes: number;
  onSaveGitInterval: (minutes: number) => void;
  gitPendingChanges: number;
  onGitCommitNow: () => void;
  sampleCount: number;
  archiveBatches: Array<{ timestamp: string; count: number }>;
  gitLog: GitCommit[];
  onSeedSample: () => void;
  onCleanupSample: () => void;
}) {
  const [draftDir, setDraftDir] = useState(dataDir);
  const [draftJiraUrl, setDraftJiraUrl] = useState(jiraBaseUrl);
  const [draftInterval, setDraftInterval] = useState(gitCommitIntervalMinutes);

  return (
    <div className="space-y-4">
      {/* Storage Location & Jira Base URL (leadmark.properties) */}
      <div className={`rounded-xl border overflow-hidden ${theme.card}`}>
        <div className={`px-5 py-3.5 border-b flex items-center gap-2 ${theme.border}`}>
          <FolderOpen className="w-4 h-4 text-blue-500" />
          <h2 className="text-sm font-semibold">Storage & Jira Link Config (leadmark.properties)</h2>
        </div>
        <div className="p-5 space-y-4 text-xs">
          <div className="space-y-1.5">
            <label className="font-semibold block">Docs Storage Folder</label>
            <p className={theme.muted}>
              All Markdown notes, tasks, ideas, and local Git history live here (works on macOS and Windows).
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={draftDir}
                onChange={(e) => setDraftDir(e.target.value)}
                className={`flex-1 min-w-[260px] px-3 py-2 rounded-md border font-mono outline-none ${theme.input}`}
                placeholder="~/leadmark-data or C:\Users\You\leadmark-data"
              />
              <button
                onClick={() => onSaveDataDir(draftDir.trim() || '~/leadmark-data')}
                className={`px-4 py-2 rounded-md font-medium ${theme.btnPrimary}`}
              >
                Save Path
              </button>
            </div>
          </div>

          <div className={`pt-3 border-t space-y-1.5 ${theme.border}`}>
            <label className="font-semibold block">Jira Browse Base URL (Optional)</label>
            <p className={theme.muted}>
              Appended with each task&apos;s <code className="font-mono">jira_id</code> so you can click directly to Jira (no API tokens or cloud sync).
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={draftJiraUrl}
                onChange={(e) => setDraftJiraUrl(e.target.value)}
                className={`flex-1 min-w-[260px] px-3 py-2 rounded-md border font-mono outline-none ${theme.input}`}
                placeholder="https://your-company.atlassian.net/browse/"
              />
              <button
                onClick={() => onSaveJiraBaseUrl(draftJiraUrl.trim())}
                className={`px-4 py-2 rounded-md font-medium ${theme.btnPrimary}`}
              >
                Save Jira URL
              </button>
            </div>
          </div>

          <pre
            className={`p-3 rounded-lg border font-mono text-[11px] ${
              isDark ? 'bg-zinc-950 border-zinc-800 text-zinc-300' : 'bg-zinc-50 border-zinc-200 text-zinc-700'
            }`}
          >
            {`# ~/.leadmark/leadmark.properties\ndata_dir=${dataDir}\njira_base_url=${jiraBaseUrl}\ngit_commit_interval_minutes=${gitCommitIntervalMinutes}`}
          </pre>
        </div>
      </div>

      {/* Sample Data & Zero-Delete Archive Cleanup */}
      <div className={`rounded-xl border overflow-hidden ${theme.card}`}>
        <div className={`px-5 py-3.5 border-b flex items-center justify-between ${theme.border}`}>
          <div className="flex items-center gap-2">
            <Archive className="w-4 h-4 text-amber-500" />
            <h2 className="text-sm font-semibold">Sample Data & Archive Cleanup</h2>
          </div>
          <span className={`text-[11px] font-mono ${theme.muted}`}>
            {sampleCount} sample items active
          </span>
        </div>
        <div className="p-5 space-y-4 text-xs">
          <p className={theme.muted}>
            Cleanup <strong>never deletes</strong> files. It moves sample/learning files into a timestamped folder inside{' '}
            <code className="font-mono">{dataDir}/archive/&lt;YYYY-MM-DD-HHMMSS&gt;/</code> and records a local Git commit.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <button
              onClick={onCleanupSample}
              disabled={sampleCount === 0}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-md font-medium border transition-colors ${
                sampleCount === 0 ? 'opacity-50 cursor-not-allowed ' + theme.btnOutline : theme.btnPrimary
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              Cleanup Sample Data to Archive
            </button>
            <button
              onClick={onSeedSample}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-md font-medium border ${theme.btnOutline}`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Load Sample Data
            </button>
          </div>

          {archiveBatches.length > 0 && (
            <div className={`pt-3 border-t space-y-2 ${theme.border}`}>
              <div className="font-semibold">Recent Archive Snapshots</div>
              {archiveBatches.map((batch) => (
                <div
                  key={batch.timestamp}
                  className={`flex items-center justify-between px-3 py-2 rounded-md font-mono text-[11px] ${theme.subtleBg}`}
                >
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    archive/{batch.timestamp}/
                  </span>
                  <span className={theme.muted}>{batch.count} items moved</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Local Git History & Batched Backup */}
      <div className={`rounded-xl border overflow-hidden ${theme.card}`}>
        <div className={`px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2 ${theme.border}`}>
          <div className="flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-emerald-500" />
            <h2 className="text-sm font-semibold">Local Git Audit Trail</h2>
            <span className={`text-[11px] font-mono ${theme.muted}`}>
              ({gitPendingChanges} pending)
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={draftInterval}
              onChange={(e) => {
                const mins = Number(e.target.value);
                setDraftInterval(mins);
                onSaveGitInterval(mins);
              }}
              className={`px-2 py-1 rounded-md border text-[11px] outline-none ${theme.input}`}
              title="Git auto-commit interval"
            >
              <option value={0}>Manual commits only</option>
              <option value={60}>Auto-commit every 1 hr</option>
              <option value={240}>Auto-commit every 4 hrs</option>
              <option value={1440}>Auto-commit daily</option>
            </select>
            <button
              onClick={onGitCommitNow}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-medium ${theme.btnPrimary}`}
            >
              <RefreshCw className="w-3 h-3" /> Commit Now
            </button>
          </div>
        </div>
        <div className={`px-5 py-2 text-[11px] border-b ${theme.border} ${theme.muted}`}>
          Files save to disk immediately on every edit. Git commits are batched on the interval above (or manually) so the UI stays fast on Windows and macOS.
        </div>
        <div className={`divide-y ${isDark ? 'divide-zinc-800/80' : 'divide-zinc-100'}`}>
          {gitLog.map((c, idx) => (
            <div key={`${c.hash}-${idx}`} className="px-5 py-2.5 flex items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-3 min-w-0">
                <code className={`text-[11px] font-mono px-1.5 py-0.5 rounded ${theme.subtleBg} ${theme.muted}`}>
                  {c.hash}
                </code>
                <span className="truncate">{c.message}</span>
              </div>
              <span className={`text-[11px] shrink-0 ${theme.muted}`}>{c.time}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
