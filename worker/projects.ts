import { Hono } from "hono";
import type { Env } from "./index";
import { queueOrphanFlush } from "./gcal";
import { purgeProjectFiles, purgeTaskFiles } from "./attachments";
import { toBriefTask } from "./tasks";
import { selectIn } from "./sql";
import { attachWaits } from "./waits";
import { lastSessions } from "./sessions";
import { storageFolder } from "../shared/sessionLogic";

type HonoEnv = { Bindings: Env };

export const projectRoutes = new Hono<HonoEnv>();
export const linkRoutes = new Hono<HonoEnv>();

export const ACCENTS = ["teal", "coral", "violet", "blue", "amber", "rose", "green", "slate"];
export const KINDS = ["repo", "live", "storage", "claude", "other"];

/** Fetch labels for a set of task rows and attach them as `labels: string[]`. */
export async function attachLabels(db: D1Database, tasks: any[]): Promise<any[]> {
  if (tasks.length === 0) return tasks;
  const results = await selectIn<{ task_id: number; label: string }>(
    db, (list) => `SELECT task_id, label FROM task_labels WHERE task_id IN (${list}) ORDER BY label`,
    tasks.map((t) => t.id),
  );
  const byTask = new Map<number, string[]>();
  for (const r of results) {
    if (!byTask.has(r.task_id)) byTask.set(r.task_id, []);
    byTask.get(r.task_id)!.push(r.label);
  }
  return tasks.map((t) => ({ ...t, labels: byTask.get(t.id) ?? [] }));
}

/** Attach `tags: string[]` to project rows, mirroring attachLabels for tasks. */
export async function attachTags(db: D1Database, projects: any[]): Promise<any[]> {
  if (projects.length === 0) return projects;
  const results = await selectIn<{ project_id: number; tag: string }>(
    db, (list) => `SELECT project_id, tag FROM project_tags WHERE project_id IN (${list}) ORDER BY tag`,
    projects.map((p) => p.id),
  );
  const byProject = new Map<number, string[]>();
  for (const r of results) {
    if (!byProject.has(r.project_id)) byProject.set(r.project_id, []);
    byProject.get(r.project_id)!.push(r.tag);
  }
  return projects.map((p) => ({ ...p, tags: byProject.get(p.id) ?? [] }));
}

/** Replace a project's tags wholesale (presence-based patch semantics). */
export async function setProjectTags(db: D1Database, projectId: number, tags: unknown): Promise<void> {
  const clean = Array.isArray(tags)
    ? [...new Set(tags.filter((t): t is string => typeof t === "string").map((t) => t.trim()).filter(Boolean))]
    : [];
  await db.batch([
    db.prepare("DELETE FROM project_tags WHERE project_id = ?").bind(projectId),
    ...clean.map((t) => db.prepare("INSERT INTO project_tags (project_id, tag) VALUES (?, ?)").bind(projectId, t)),
  ]);
}

projectRoutes.get("/", async (c) => {
  // Completion replaced archiving: active = not yet completed, completed = finished.
  const completed = c.req.query("completed") === "1";
  const { results } = await c.env.DB.prepare(
    `SELECT p.id, p.name, p.description, p.accent, p.icon, p.status, p.completed_at, p.created_at,
       COUNT(CASE WHEN t.status = 'review' AND t.parent_id IS NULL THEN 1 END) AS review_count,
       COUNT(CASE WHEN t.status = 'todo' AND t.parent_id IS NULL THEN 1 END) AS todo_count,
       COUNT(CASE WHEN t.status = 'done' AND t.parent_id IS NULL THEN 1 END) AS done_count,
       COUNT(CASE WHEN t.status = 'done' AND t.unchecked = 1 THEN 1 END) AS unchecked_count,
       MIN(CASE WHEN t.status != 'done' THEN t.due_date END) AS next_due,
       COALESCE(MAX(t.updated_at), p.created_at) AS last_activity
     FROM projects p LEFT JOIN tasks t ON t.project_id = p.id
     WHERE p.completed_at IS ${completed ? "NOT NULL" : "NULL"}
     GROUP BY p.id
     ORDER BY ${completed ? "p.completed_at DESC" : "last_activity DESC"}`,
  ).all<any>();
  const ids = results.map((p) => p.id);
  const sessions = await lastSessions(c.env.DB, ids);
  // First storage link that is a local path -> the folder the "Open in Claude Code" button opens.
  const { results: links } = await c.env.DB.prepare(
    "SELECT project_id, url FROM project_links WHERE kind = 'storage' ORDER BY position, id",
  ).all<{ project_id: number; url: string }>();
  const folders = new Map<number, string>();
  for (const l of links) {
    const f = storageFolder(l.url);
    if (f && !folders.has(l.project_id)) folders.set(l.project_id, f);
  }
  const withExtras = results.map((p) => ({
    ...p, last_session: sessions.get(p.id) ?? null, folder: folders.get(p.id) ?? null,
  }));
  return c.json(await attachTags(c.env.DB, withExtras));
});

projectRoutes.post("/", async (c) => {
  const body = await c.req.json<{ name?: string; description?: string; accent?: string; icon?: string; tags?: string[] }>();
  const name = body.name?.trim();
  if (!name) return c.json({ error: "name required" }, 400);
  const accent = ACCENTS.includes(body.accent ?? "") ? body.accent : "teal";
  const row = await c.env.DB.prepare(
    "INSERT INTO projects (name, description, accent, icon) VALUES (?, ?, ?, ?) RETURNING *",
  ).bind(name, body.description ?? null, accent, body.icon ?? null).first<any>();
  if (Array.isArray(body.tags) && body.tags.length > 0) {
    await setProjectTags(c.env.DB, row.id, body.tags);
  }
  const [withTags] = await attachTags(c.env.DB, [row]);
  return c.json(withTags, 201);
});

projectRoutes.get("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const projectRow = await c.env.DB.prepare("SELECT * FROM projects WHERE id = ?").bind(id).first();
  if (!projectRow) return c.json({ error: "not found" }, 404);
  const [project] = await attachTags(c.env.DB, [projectRow]);
  const links = (await c.env.DB.prepare(
    "SELECT * FROM project_links WHERE project_id = ? ORDER BY position, id",
  ).bind(id).all()).results;
  const tasks = (await c.env.DB.prepare(
    `SELECT t.*, (SELECT COUNT(*) FROM task_attachments a WHERE a.task_id = t.id) AS attachment_count
     FROM tasks t WHERE t.project_id = ? ORDER BY t.status, t.position, t.id`,
  ).bind(id).all()).results;
  const withLabels = await attachWaits(c.env.DB, await attachLabels(c.env.DB, tasks));
  const lastSession = (await lastSessions(c.env.DB, [id])).get(id) ?? null;
  // ?brief=1 swaps full notes for their first line — enough to orient, cheap enough to read
  // several projects. Default is unchanged so existing callers keep working.
  const brief = c.req.query("brief") === "1" || c.req.query("brief") === "true";
  return c.json({ project, links, last_session: lastSession, tasks: brief ? withLabels.map(toBriefTask) : withLabels });
});

const PROJECT_FIELDS = ["name", "description", "accent", "icon", "status"] as const;

projectRoutes.patch("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await c.req.json<Record<string, unknown>>();
  if ("accent" in body && !ACCENTS.includes(body.accent as string)) return c.json({ error: "bad accent" }, 400);
  if ("status" in body && !["active", "archived"].includes(body.status as string)) return c.json({ error: "bad status" }, 400);
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const f of PROJECT_FIELDS) {
    if (f in body) { sets.push(`${f} = ?`); values.push(body[f]); }
  }
  // {"completed": true} stamps the finish time; false reopens the project.
  if ("completed" in body) {
    sets.push(`completed_at = ${body.completed ? "datetime('now')" : "NULL"}`);
  }
  // Tags are replaced wholesale when present, left alone when absent.
  if ("tags" in body) await setProjectTags(c.env.DB, id, body.tags);
  if (sets.length === 0) {
    if (!("tags" in body)) return c.json({ error: "empty patch" }, 400);
    const current = await c.env.DB.prepare("SELECT * FROM projects WHERE id = ?").bind(id).first();
    if (!current) return c.json({ error: "not found" }, 404);
    const [withTags] = await attachTags(c.env.DB, [current]);
    return c.json(withTags);
  }
  const row = await c.env.DB.prepare(
    `UPDATE projects SET ${sets.join(", ")} WHERE id = ? RETURNING *`,
  ).bind(...values, id).first();
  if (!row) return c.json({ error: "not found" }, 404);
  const [withTags] = await attachTags(c.env.DB, [row]);
  return c.json(withTags);
});

projectRoutes.delete("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  // Same reason as task deletion: cascading rows away would strand the R2 objects.
  const { results: projectTasks } = await c.env.DB.prepare(
    "SELECT id FROM tasks WHERE project_id = ?",
  ).bind(id).all<{ id: number }>();
  await purgeTaskFiles(c, projectTasks.map((t) => t.id));
  await purgeProjectFiles(c, id);
  // Same-batch tombstones (spec: failure state written first): capture every event id this
  // cascade will destroy, then delete. flushOrphans reconciles the calendar afterwards.
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT OR IGNORE INTO gcal_orphans (gcal_event_id)
       SELECT gcal_event_id FROM tasks WHERE project_id = ? AND gcal_event_id IS NOT NULL`,
    ).bind(id),
    c.env.DB.prepare("DELETE FROM projects WHERE id = ?").bind(id),
  ]);
  queueOrphanFlush(c);
  return c.json({ ok: true });
});

projectRoutes.post("/:id/links", async (c) => {
  const projectId = Number(c.req.param("id"));
  const body = await c.req.json<{ label?: string; url?: string; kind?: string }>();
  if (!body.label?.trim() || !body.url?.trim()) return c.json({ error: "label and url required" }, 400);
  const kind = KINDS.includes(body.kind ?? "") ? body.kind : "other";
  const row = await c.env.DB.prepare(
    `INSERT INTO project_links (project_id, label, url, kind, position)
     VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(position) + 1, 0) FROM project_links WHERE project_id = ?))
     RETURNING *`,
  ).bind(projectId, body.label.trim(), body.url.trim(), kind, projectId).first();
  return c.json(row, 201);
});

const LINK_FIELDS = ["label", "url", "kind", "position"] as const;

linkRoutes.patch("/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const body = await c.req.json<Record<string, unknown>>();
  if ("kind" in body && !KINDS.includes(body.kind as string)) return c.json({ error: "bad kind" }, 400);
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const f of LINK_FIELDS) {
    if (f in body) { sets.push(`${f} = ?`); values.push(body[f]); }
  }
  if (sets.length === 0) return c.json({ error: "empty patch" }, 400);
  const row = await c.env.DB.prepare(
    `UPDATE project_links SET ${sets.join(", ")} WHERE id = ? RETURNING *`,
  ).bind(...values, id).first();
  if (!row) return c.json({ error: "not found" }, 404);
  return c.json(row);
});

linkRoutes.delete("/:id", async (c) => {
  await c.env.DB.prepare("DELETE FROM project_links WHERE id = ?").bind(Number(c.req.param("id"))).run();
  return c.json({ ok: true });
});
