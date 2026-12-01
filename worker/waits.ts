import { selectIn } from "./sql";
import { parseWaitsOn } from "../shared/sessionLogic";

/** Attach `waits_on: number[]` (the task ids each task waits on) to task rows. */
export async function attachWaits<T extends { id: number }>(db: D1Database, tasks: T[]): Promise<(T & { waits_on: number[] })[]> {
  if (tasks.length === 0) return [];
  const rows = await selectIn<{ task_id: number; waits_on_id: number }>(
    db, (list) => `SELECT task_id, waits_on_id FROM task_waits WHERE task_id IN (${list}) ORDER BY waits_on_id`,
    tasks.map((t) => t.id),
  );
  const by = new Map<number, number[]>();
  for (const r of rows) {
    if (!by.has(r.task_id)) by.set(r.task_id, []);
    by.get(r.task_id)!.push(r.waits_on_id);
  }
  return tasks.map((t) => ({ ...t, waits_on: by.get(t.id) ?? [] }));
}

/** Replace what a task waits on. Every id must be a task in the same project, and the new edges
    must not close a loop (A waits on B waits on A would block both forever). */
export async function setWaits(db: D1Database, taskId: number, raw: unknown): Promise<{ error?: string }> {
  const parsed = parseWaitsOn(raw, taskId);
  if (parsed.error) return { error: parsed.error };
  const ids = parsed.ids!;
  const task = await db.prepare("SELECT project_id FROM tasks WHERE id = ?").bind(taskId).first<{ project_id: number | null }>();
  if (!task) return { error: "not found" };
  if (ids.length > 0) {
    if (task.project_id === null) return { error: "inbox items cannot wait on tasks" };
    const found = await selectIn<{ id: number }>(
      db, (list) => `SELECT id FROM tasks WHERE project_id = ${Number(task.project_id)} AND id IN (${list})`, ids,
    );
    const missing = ids.filter((id) => !found.some((f) => f.id === id));
    if (missing.length) return { error: `waits_on: ${missing.join(", ")} not in this project` };
    const loop = await selectIn<{ id: number }>(
      db, (list) => `WITH RECURSIVE up(id) AS (
          SELECT id FROM tasks WHERE id IN (${list})
          UNION SELECT w.waits_on_id FROM task_waits w JOIN up ON w.task_id = up.id
        ) SELECT id FROM up WHERE id = ${Number(taskId)}`, ids,
    );
    if (loop.length) return { error: "waits_on would make a loop (those tasks already wait on this one)" };
  }
  await db.batch([
    db.prepare("DELETE FROM task_waits WHERE task_id = ?").bind(taskId),
    ...ids.map((id) => db.prepare("INSERT INTO task_waits (task_id, waits_on_id) VALUES (?, ?)").bind(taskId, id)),
  ]);
  return {};
}
