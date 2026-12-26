import { useEffect, useState } from 'react';
import {
  Copy,
  ExternalLink,
  History,
  Maximize2,
  Minimize2,
  Sparkles,
  X
} from 'lucide-react';
import { api } from '../lib/api';
import { buildJiraUrl, getAssigneeName } from '../lib/helpers';
import type { Person, Task, TaskStatus, TaskType, ThemeClasses } from '../types';

export function TaskEditDrawer({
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

export function CompleteTaskModal({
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

export function NewTaskModal({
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

export function AddPersonModal({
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

export function AiBundleModal({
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
