export type TaskStatus = "review" | "todo" | "done";
export type LinkKind = "repo" | "live" | "storage" | "claude" | "other";
export type AccentKey =
  | "teal" | "coral" | "violet" | "blue" | "amber" | "rose" | "green" | "slate";

export interface Project {
  id: number;
  name: string;
  description: string | null;
  accent: AccentKey;
  icon: string | null;
  status: "active" | "archived";
  completed_at: string | null;
  created_at: string;
  tags: string[];
}

export interface ProjectSummary extends Project {
  review_count: number;
  todo_count: number;
  done_count: number;
  next_due: string | null;
  last_activity: string;
  unchecked_count: number;
  last_session: LastSession | null;
  /** Local folder from the first storage link that is a drive path, for "Open in Claude Code". */
  folder: string | null;
}

export interface LastSession {
  message: string;
  stopped_at: string;
  session_id: string | null;
  cwd: string | null;
}

export interface ProjectLink {
  id: number;
  project_id: number;
  label: string;
  url: string;
  kind: LinkKind;
  position: number;
}

export interface Task {
  id: number;
  project_id: number | null;
  parent_id: number | null;
  title: string;
  notes: string | null;
  status: TaskStatus;
  priority: number;
  due_date: string | null;
  due_time: string | null;
  position: number;
  gcal_event_id: string | null;
  gcal_dirty: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  labels: string[];
  attachment_count?: number;
  /** 1 = Claude moved it to done over MCP and the user hasn't checked it yet. */
  unchecked: number;
  /** Ids of tasks in the same project this one waits on. */
  waits_on?: number[];
}

export interface Attachment {
  id: number;
  task_id: number;
  filename: string;
  content_type: string;
  size: number;
  created_at: string;
}

export interface ProjectDetail {
  project: Project;
  links: ProjectLink[];
  last_session: LastSession | null;
  tasks: Task[];
}

export interface GcalStatus {
  configured: boolean;
  client_email: string | null;
  calendar_id: string | null;
  timezone: string;
  error: { class: "auth" | "transient"; message: string; at: string } | null;
  dirty_count: number;
  orphan_count: number;
}
