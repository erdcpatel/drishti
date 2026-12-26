import type { GitCommit, Idea, Lead, Meeting, Person, Ritual, Task } from '../types';

export interface BootstrapResponse {
  today: string;
  demoMode?: boolean;
  settings: {
    dataDir: string;
    resolvedDataDir: string;
    jiraBaseUrl: string;
    gitAvailable: boolean;
    gitCommitIntervalMinutes: number;
    gitPendingChanges: number;
    demoMode?: boolean;
  };
  tasks: Task[];
  ideas: Idea[];
  people: Person[];
  leads: Lead[];
  meetings: Meeting[];
  rituals: Ritual[];
  archiveBatches: Array<{ timestamp: string; count: number }>;
  gitLog: GitCommit[];
  parseErrors: string[];
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options
  });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.detail) message = String(data.detail);
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export interface BacklinkItem {
  kind: 'Task' | 'Idea' | 'Person' | 'Lead' | 'Meeting';
  id: string;
  title: string;
  subtitle: string;
}

export interface TagHit {
  tag: 'CONCERN' | 'DECISION' | 'IMPACT' | 'COACHING';
  kind: 'Task' | 'Person' | 'Lead' | 'Meeting';
  id: string;
  title: string;
  date: string;
  line: string;
}

export const api = {
  bootstrap: () => request<BootstrapResponse>('/api/bootstrap'),
  backlinks: (kind: 'people' | 'leads' | 'meetings', slug: string) =>
    request<BacklinkItem[]>(`/api/backlinks/${kind}/${encodeURIComponent(slug)}`),
  tags: (tag?: string) =>
    request<TagHit[]>(`/api/tags${tag ? `?tag=${encodeURIComponent(tag)}` : ''}`),
  gitLog: () => request<GitCommit[]>('/api/git/log'),
  gitCommitNow: (message = 'Manual backup') =>
    request<{ committed: boolean; pendingChanges: number; gitLog: GitCommit[] }>('/api/git/commit', {
      method: 'POST',
      body: JSON.stringify({ message })
    }),
  saveSettings: (body: { dataDir?: string; jiraBaseUrl?: string; gitCommitIntervalMinutes?: number }) =>
    request<{ dataDir: string; resolvedDataDir: string; jiraBaseUrl: string; gitCommitIntervalMinutes: number }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(body)
    }),
  seedSample: () => request<{ created: number; gitLog: GitCommit[] }>('/api/settings/seed', { method: 'POST' }),
  cleanupSample: () =>
    request<{ timestamp: string; moved: number; archiveBatches: Array<{ timestamp: string; count: number }>; gitLog: GitCommit[] }>(
      '/api/settings/cleanup',
      { method: 'POST' }
    ),
  resetDemo: () =>
    request<{ ok: boolean; created: number }>('/api/demo/reset', { method: 'POST' }),

  createTask: (body: Record<string, unknown>) =>
    request<Task>('/api/tasks', { method: 'POST', body: JSON.stringify(body) }),
  reorderTasks: (quadrant: 'Q1' | 'Q2' | 'Q3' | 'Q4', taskIds: string[]) =>
    request<Task[]>('/api/tasks/reorder', {
      method: 'POST',
      body: JSON.stringify({ quadrant, taskIds })
    }),
  updateTask: (id: string, body: Record<string, unknown>) =>
    request<Task>(`/api/tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  addTaskComment: (id: string, comment: string, status?: string) =>
    request<Task>(`/api/tasks/${encodeURIComponent(id)}/comments`, {
      method: 'POST',
      body: JSON.stringify({ comment, status })
    }),
  completeTask: (id: string, feedback: string, copyToReview: boolean) =>
    request<Task>(`/api/tasks/${encodeURIComponent(id)}/complete`, {
      method: 'POST',
      body: JSON.stringify({ feedback, copyToReview })
    }),

  createIdea: (body: Record<string, unknown>) =>
    request<Idea>('/api/ideas', { method: 'POST', body: JSON.stringify(body) }),
  updateIdea: (id: string, body: Record<string, unknown>) =>
    request<Idea>(`/api/ideas/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  promoteIdea: (id: string) =>
    request<{ idea: Idea; task: Task }>(`/api/ideas/${encodeURIComponent(id)}/promote`, { method: 'POST' }),
  creditIdea: (id: string) =>
    request<Idea>(`/api/ideas/${encodeURIComponent(id)}/credit`, { method: 'POST' }),

  createPerson: (name: string, role: string) =>
    request<Person>('/api/people', { method: 'POST', body: JSON.stringify({ name, role }) }),
  savePersonLog: (slug: string, index: number | null, entry: Record<string, unknown>) =>
    request<Person>(`/api/people/${encodeURIComponent(slug)}/logs`, {
      method: 'POST',
      body: JSON.stringify({ index, entry })
    }),
  updatePersonParkingLot: (slug: string, items: string[]) =>
    request<Person>(`/api/people/${encodeURIComponent(slug)}/parking-lot`, {
      method: 'PUT',
      body: JSON.stringify({ items })
    }),
  addSummaryBullet: (slug: string, bucket: 'impact' | 'coaching' | 'concerns', text: string) =>
    request<Person>(`/api/people/${encodeURIComponent(slug)}/summary`, {
      method: 'POST',
      body: JSON.stringify({ bucket, text })
    }),
  removeSummaryBullet: (slug: string, bucket: 'impact' | 'coaching' | 'concerns', index: number) =>
    request<Person>(`/api/people/${encodeURIComponent(slug)}/summary/${bucket}/${index}`, {
      method: 'DELETE'
    }),
  getAiBundle: (slug: string) =>
    request<{ bundle: string }>(`/api/people/${encodeURIComponent(slug)}/ai-bundle`),

  createLead: (name: string, role: string) =>
    request<Lead>('/api/leads', { method: 'POST', body: JSON.stringify({ name, role }) }),
  saveLeadLog: (slug: string, index: number | null, entry: Record<string, unknown>) =>
    request<Lead>(`/api/leads/${encodeURIComponent(slug)}/logs`, {
      method: 'POST',
      body: JSON.stringify({ index, entry })
    }),
  updateLeadExpectations: (slug: string, expectations: Lead['expectations']) =>
    request<Lead>(`/api/leads/${encodeURIComponent(slug)}/expectations`, {
      method: 'PUT',
      body: JSON.stringify({ expectations })
    }),
  updateLeadParkingLot: (slug: string, items: string[]) =>
    request<Lead>(`/api/leads/${encodeURIComponent(slug)}/parking-lot`, {
      method: 'PUT',
      body: JSON.stringify({ items })
    }),

  createMeeting: (title: string, cadence: string) =>
    request<Meeting>('/api/meetings', { method: 'POST', body: JSON.stringify({ title, cadence }) }),
  saveMeetingLog: (slug: string, index: number | null, entry: Record<string, unknown>) =>
    request<Meeting>(`/api/meetings/${encodeURIComponent(slug)}/logs`, {
      method: 'POST',
      body: JSON.stringify({ index, entry })
    }),
  updateMeetingParkingLot: (slug: string, items: string[]) =>
    request<Meeting>(`/api/meetings/${encodeURIComponent(slug)}/parking-lot`, {
      method: 'PUT',
      body: JSON.stringify({ items })
    }),
  createTaskFromMeetingAction: (slug: string, logIndex: number, actionIndex: number) =>
    request<{ meeting: Meeting; task: Task }>(
      `/api/meetings/${encodeURIComponent(slug)}/logs/${logIndex}/actions/${actionIndex}/create-task`,
      { method: 'POST' }
    ),

  saveRituals: (rituals: Ritual[]) =>
    request<Ritual[]>('/api/rituals', { method: 'PUT', body: JSON.stringify({ rituals }) })
};
