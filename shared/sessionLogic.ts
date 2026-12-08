/** Pure helpers for the last-session record and the "Open in Claude Code" button.
    Shared so the worker (cwd → project) and the app (button folder) read storage links the same way. */

/** Case- and slash-insensitive form of a Windows path, without a trailing slash. */
export function normalizePath(p: string): string {
  return p.trim().replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

/** The local folder a storage link points at: the path itself, or its parent when it names a
    file (e.g. a .md note). null for anything that isn't a drive path (URLs, obsidian://, ...). */
export function storageFolder(url: string): string | null {
  const u = url.trim();
  if (!/^[a-z]:[\\/]/i.test(u)) return null;
  const sep = u.includes("\\") ? "\\" : "/";
  const parts = u.replace(/[\\/]+$/, "").split(/[\\/]/);
  if (parts.length > 1 && /\.[a-z0-9]{1,8}$/i.test(parts[parts.length - 1])) parts.pop();
  return parts.join(sep) + (parts.length === 1 ? sep : "");
}

/** The project whose storage folder is the longest prefix of cwd (so worktrees under a project
    folder match it), or null. A prefix only counts on a path boundary. */
export function matchProject(cwd: string, links: { project_id: number; url: string }[]): number | null {
  const target = normalizePath(cwd);
  let best: { id: number; len: number } | null = null;
  for (const l of links) {
    const folder = storageFolder(l.url);
    if (!folder) continue;
    const f = normalizePath(folder);
    if (target !== f && !target.startsWith(f + "/")) continue;
    if (!best || f.length > best.len) best = { id: l.project_id, len: f.length };
  }
  return best?.id ?? null;
}

export const SESSION_MESSAGE_MAX = 500;

/** Claude's last message, trimmed and cut to the record size. */
export function cutMessage(msg: string, max = SESSION_MESSAGE_MAX): string {
  const t = msg.trim();
  return t.length <= max ? t : t.slice(0, max - 1).trimEnd() + "…";
}

const PLAN_PROMPT = "make one plan for all open tasks, todo and review, in the order that makes sense and respecting what waits on what. Todo tasks get built. Review tasks get discussed with me one at a time. A discussion can end in one or more todo tasks, a task with subtasks, several smaller review tasks, parked or dropped; update the board to match what I decide. Don't build anything from a review task before I decide. Show the plan, wait for my ok, then start at the top.";

/** The prompt the "Open in Claude Code" button pre-fills. */
export function sessionPrompt(name: string, id: number): string {
  return `Kanryo project ${name} (#${id}): read the last-session record and tell me in 3 lines where the last session stopped, including uncommitted work from git status. If that last message doesn't say where things stand, read the end of that session's transcript (<session_id>.jsonl under ~/.claude/projects; skip this if the file is gone). Then check the project's unchecked done tasks: verify each against the repo or the live app, clear the ones that hold with check_tasks, and name the ones you could not verify. Then pull the board and ${PLAN_PROMPT}`;
}

export function claudeCodeUrl(folder: string, name: string, id: number): string {
  return `claude://code/new?folder=${encodeURIComponent(folder)}&q=${encodeURIComponent(sessionPrompt(name, id))}`;
}

/** Projects without a local folder open a Desktop chat instead (documented claude://claude.ai/new?q=). */
export function claudeChatUrl(name: string, id: number): string {
  return `claude://claude.ai/new?q=${encodeURIComponent(`Kanryo project ${name} (#${id}): pull the board and ${PLAN_PROMPT}`)}`;
}

/** Validates a waits_on argument: an array of task ids, none equal to the task itself. */
export function parseWaitsOn(raw: unknown, taskId?: number): { ids?: number[]; error?: string } {
  if (!Array.isArray(raw) || raw.some((x) => !Number.isInteger(x))) {
    return { error: "waits_on must be an array of task ids ([] clears it)" };
  }
  const ids = [...new Set(raw as number[])];
  if (taskId !== undefined && ids.includes(taskId)) return { error: "a task cannot wait on itself" };
  return { ids };
}
