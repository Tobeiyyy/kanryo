import { describe, expect, it, vi } from "vitest";
import { lastSessions, sessionRoutes } from "../worker/sessions";

const LONG = "status ".repeat(200).trim(); // 1399 chars

function fakeDb(rows: any[] = [], links: any[] = []) {
  const binds: unknown[][] = [];
  const stmt: any = {
    bind: vi.fn((...a: unknown[]) => { binds.push(a); return stmt; }),
    all: vi.fn(async () => ({ results: rows.length ? rows : links })),
    run: vi.fn(async () => ({})),
  };
  return { db: { prepare: vi.fn(() => stmt) } as any, binds };
}

describe("lastSessions", () => {
  const row = { project_id: 7, message: LONG, stopped_at: "2026-12-08 18:00:00", session_id: "abc", cwd: "C:\\x" };

  it("cuts the message to 500 chars by default (overview, cards)", async () => {
    const { db } = fakeDb([row]);
    const s = (await lastSessions(db, [7])).get(7)!;
    expect(s.message).toHaveLength(500);
    expect(s.message.endsWith("…")).toBe(true);
  });

  it("returns the whole message when asked for full", async () => {
    const { db } = fakeDb([row]);
    expect((await lastSessions(db, [7], true)).get(7)!.message).toBe(LONG);
  });

  it("a short message is the same either way", async () => {
    const { db } = fakeDb([{ ...row, message: "done." }]);
    expect((await lastSessions(db, [7])).get(7)!.message).toBe("done.");
    expect((await lastSessions(db, [7], true)).get(7)!.message).toBe("done.");
  });
});

describe("POST /api/sessions", () => {
  it("stores the whole message, only trimmed", async () => {
    const { db, binds } = fakeDb([], [{ project_id: 7, url: "C:\\x" }]);
    const res = await sessionRoutes.request("/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cwd: "C:\\x", session_id: "abc", message: `  ${LONG}  ` }),
    }, { DB: db } as any);
    expect(await res.json()).toEqual({ matched: true, project_id: 7 });
    expect(binds.at(-1)![1]).toBe(LONG);
  });
});
