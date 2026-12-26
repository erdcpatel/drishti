import type { Person, Task } from '../types';

export const TODAY = new Date().toISOString().slice(0, 10);

export function getQuadrant(task: Task): 'Q1' | 'Q2' | 'Q3' | 'Q4' {
  if (task.urgent && task.important) return 'Q1';
  if (!task.urgent && task.important) return 'Q2';
  if (task.urgent && !task.important) return 'Q3';
  return 'Q4';
}

export function daysBetween(dateStr1: string, dateStr2: string): number {
  if (!dateStr1 || !dateStr2) return 0;
  const d1 = new Date(dateStr1).getTime();
  const d2 = new Date(dateStr2).getTime();
  return Math.floor((d2 - d1) / (1000 * 60 * 60 * 24));
}

export function getAssigneeName(slug: string, people: Person[]): string {
  if (slug === 'me') return 'Me';
  const found = people.find((p) => p.slug === slug);
  return found ? found.name.split(' ')[0] : slug;
}

export function getShortcutLabel(): string {
  if (typeof navigator === 'undefined') return 'Ctrl+K';
  return /mac/i.test(navigator.userAgent) ? '⌘K' : 'Ctrl+K';
}

export function buildJiraUrl(baseUrl: string, jiraId?: string): string | null {
  const id = (jiraId || '').trim();
  const base = baseUrl.trim();
  if (!id || !base) return null;
  return `${base.endsWith('/') ? base : base + '/'}${encodeURIComponent(id)}`;
}

export function formatClock(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function readDraft<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeDraft<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors in mock mode
  }
}

export function clearDraft(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}
