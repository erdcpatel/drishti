export type NavId =
  | 'today'
  | 'matrix'
  | 'ideas'
  | 'people'
  | 'leads'
  | 'meetings'
  | 'rituals'
  | 'settings';

export type TaskStatus = 'todo' | 'in_progress' | 'waiting_on' | 'on_hold' | 'backlog' | 'done';
export type TaskType = 'dev_work' | 'email_reply' | 'management' | 'personal';

export interface Task {
  id: string;
  title: string;
  assignee: string;
  status: TaskStatus;
  urgent: boolean;
  important: boolean;
  myDay: boolean;
  rank?: number;
  type: TaskType;
  dueDate: string;
  jiraId?: string;
  source: string;
  details: string;
  completionFeedback: string;
  history: string[];
  sample?: boolean;
}

export type IdeaStatus = 'proposed' | 'exploring' | 'accepted' | 'parked' | 'implemented' | 'archived';
export type IdeaCategory = 'automation' | 'product' | 'process' | 'architecture' | 'tooling' | 'other';
export type IdeaImpact = 'low' | 'medium' | 'high';

export interface Idea {
  id: string;
  title: string;
  proposedBy: string; // person slug, "me", or free text
  status: IdeaStatus;
  category: IdeaCategory;
  impact: IdeaImpact;
  problem: string;
  solution: string;
  source: string;
  created: string;
  updated: string;
  credited?: boolean;
  linkedTaskId?: string;
  sample?: boolean;
}

export interface PersonLog {
  date: string;
  workingOn: string;
  coaching: string;
  feedbackRequested: string;
  concerns: string;
  actionItems: string[];
}

export interface Person {
  slug: string;
  name: string;
  initials: string;
  role: string;
  lastMet: string;
  summary: {
    impact: string[];
    coaching: string[];
    concerns: string[];
  };
  parkingLot: string[];
  logs: PersonLog[];
  sample?: boolean;
}

export interface LeadExpectation {
  id: string;
  text: string;
  target: string;
  status: 'todo' | 'in_progress' | 'done';
}

export interface LeadLog {
  date: string;
  inputs: string;
  covered: string;
  decisions: string;
  actionItems: string[];
}

export interface Lead {
  slug: string;
  name: string;
  initials: string;
  role: string;
  lastMet: string;
  expectations: LeadExpectation[];
  parkingLot: string[];
  logs: LeadLog[];
  sample?: boolean;
}

export interface MeetingActionItem {
  text: string;
  owner: string;
  taskId: string;
}

export interface MeetingLog {
  date: string;
  updates: string;
  concerns: string;
  decisions: string;
  actionItems: MeetingActionItem[];
}

export interface Meeting {
  slug: string;
  title: string;
  cadence: string;
  lastMet: string;
  parkingLot: string[];
  logs: MeetingLog[];
  sample?: boolean;
}

export interface RitualStep {
  id: string;
  text: string;
  done: boolean;
}

export interface Ritual {
  id: string;
  title: string;
  duration: string;
  cadence: string;
  completed: boolean;
  steps: RitualStep[];
}

export interface GitCommit {
  hash: string;
  message: string;
  time: string;
}

export interface ThemeClasses {
  bg: string;
  sidebar: string;
  topbar: string;
  card: string;
  cardHover: string;
  subtleBg: string;
  border: string;
  muted: string;
  input: string;
  btnPrimary: string;
  btnGhost: string;
  btnOutline: string;
}
