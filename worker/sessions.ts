import { Hono } from "hono";
import type { Env } from "./index";
import { cutMessage, matchProject } from "../shared/sessionLogic";

type HonoEnv = { Bindings: Env };

export const sessionRoutes = new Hono<HonoEnv>();

export type LastSession = { message: string; stopped_at: string; session_id: string | null; cwd: string | null };

/** Written by the Claude Code Stop hook after every Claude turn: maps the session's folder to the
    project with the matching storage link and overwrites that project's one record. */
sessionRoutes.post("/", async (c) => {
  const body = await c.req.json<{ cwd?: unknown; session_id?: unknown; message?: unknown }>();
  if (typeof body.cwd !== "string" || typeof body.message !== "string" || !body.message.trim()) {
    return c.json({ error: "cwd and message required" }, 400);
  }
  const { results: links } = await c.env.DB.prepare(
    `SELECT l.project_id, l.url FROM project_links l JOIN projects p ON p.id = l.project_id
     WHERE l.kind = 'storage' AND p.completed_at IS NULL`,
  ).all<{ project_id: number; url: string }>();
  const projectId = matchProject(body.cwd, links);
  if (projectId === null) return c.json({ matched: false });
  await c.env.DB.prepare(
    `INSERT INTO project_sessions (project_id, message, stopped_at, session_id, cwd)
     VALUES (?1, ?2, datetime('now'), ?3, ?4)
     ON CONFLICT(project_id) DO UPDATE SET message = ?2, stopped_at = datetime('now'), session_id = ?3, cwd = ?4`,
  ).bind(projectId, body.message.trim(), typeof body.session_id === "string" ? body.session_id : null, body.cwd).run();
  return c.json({ matched: true, project_id: projectId });
});

/** project_id -> its last-session record, for the given projects. The message is stored whole;
    it is cut to SESSION_MESSAGE_MAX unless full (overview and cards stay short, one project's
    list_tasks gets all of it). */
export async function lastSessions(db: D1Database, projectIds: number[], full = false): Promise<Map<number, LastSession>> {
  const out = new Map<number, LastSession>();
  if (projectIds.length === 0) return out;
  const { results } = await db.prepare(
    "SELECT project_id, message, stopped_at, session_id, cwd FROM project_sessions",
  ).all<LastSession & { project_id: number }>();
  const wanted = new Set(projectIds);
  for (const { project_id, ...rest } of results) {
    if (wanted.has(project_id)) out.set(project_id, full ? rest : { ...rest, message: cutMessage(rest.message) });
  }
  return out;
}
