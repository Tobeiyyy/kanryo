import { describe, expect, it } from "vitest";
import { buildTaskPatch, defaultStatus, touchesGcal } from "../worker/taskLogic";

describe("defaultStatus (everything starts in review unless told otherwise)", () => {
  it("defaults to review, with or without a project", () => {
    expect(defaultStatus({ project_id: 3 })).toBe("review");
    expect(defaultStatus({})).toBe("review");
    expect(defaultStatus({ project_id: null })).toBe("review");
  });
  it("explicit status wins", () => {
    expect(defaultStatus({ project_id: 3, status: "todo" })).toBe("todo");
    expect(defaultStatus({ status: "done" })).toBe("done");
  });
  it("invalid explicit status falls back to review", () => {
    expect(defaultStatus({ project_id: 3, status: "bogus" })).toBe("review");
  });
});

describe("buildTaskPatch (spec: presence-based PATCH)", () => {
  it("omitted keys never touch fields", () => {
    const { sets, values } = buildTaskPatch({ title: "x" });
    expect(sets).toEqual(["title = ?"]);
    expect(values).toEqual(["x"]);
  });
  it("present null keys do mutate (clearing due_date)", () => {
    const { sets, values } = buildTaskPatch({ due_date: null });
    expect(sets).toEqual(["due_date = ?"]);
    expect(values).toEqual([null]);
  });
  it("labels [] clears, absent labels preserves", () => {
    expect(buildTaskPatch({ labels: [] }).labels).toEqual([]);
    expect(buildTaskPatch({ title: "x" }).labels).toBeUndefined();
  });
  it("status done sets completed_at; leaving done clears it", () => {
    expect(buildTaskPatch({ status: "done" }).sets).toContain("completed_at = datetime('now')");
    expect(buildTaskPatch({ status: "todo" }).sets).toContain("completed_at = NULL");
  });
  it("any status move clears the unchecked marker unless the caller sets it", () => {
    expect(buildTaskPatch({ status: "done" }).sets).toContain("unchecked = 0");
    expect(buildTaskPatch({ status: "todo" }).sets).toContain("unchecked = 0");
    const mcp = buildTaskPatch({ status: "done", unchecked: 1 });
    expect(mcp.sets.filter((s) => s.startsWith("unchecked"))).toEqual(["unchecked = ?"]);
    expect(mcp.values).toContain(1);
  });
  it("a bare unchecked patch clears the marker and touches nothing else", () => {
    expect(buildTaskPatch({ unchecked: 0 })).toEqual({ sets: ["unchecked = ?"], values: [0], labels: undefined });
    expect(buildTaskPatch({ title: "x" }).sets).not.toContain("unchecked = 0");
  });
  it("promotion is a bare project_id patch", () => {
    const { sets, values } = buildTaskPatch({ project_id: 7 });
    expect(sets).toEqual(["project_id = ?"]);
    expect(values).toEqual([7]);
  });
  it("ignores unknown keys", () => {
    const { sets } = buildTaskPatch({ evil: 1 } as never);
    expect(sets).toEqual([]);
  });
});

describe("touchesGcal", () => {
  it("true for fields that alter desired event state", () => {
    for (const body of [{ title: "x" }, { due_date: "2026-08-01" }, { due_time: null }, { status: "done" }, { project_id: 2 }] as const) {
      expect(touchesGcal(body as never)).toBe(true);
    }
  });
  it("false for cosmetic fields", () => {
    expect(touchesGcal({ notes: "n" })).toBe(false);
    expect(touchesGcal({ priority: 2, position: 4 })).toBe(false);
    expect(touchesGcal({ labels: ["a"] })).toBe(false);
  });
});
