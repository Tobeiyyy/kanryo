import { describe, expect, it } from "vitest";
import {
  claudeChatUrl, claudeCodeUrl, cutMessage, matchProject, parseWaitsOn, storageFolder,
} from "../shared/sessionLogic";

describe("storageFolder", () => {
  it("keeps a folder path as it is", () => {
    expect(storageFolder("C:\\Projects\\notes-app")).toBe("C:\\Projects\\notes-app");
    expect(storageFolder("C:/Projects/Dev Work/recipe-app/")).toBe("C:/Projects/Dev Work/recipe-app");
  });
  it("uses the parent folder for a link to a file", () => {
    expect(storageFolder("C:\\Users\\me\\Vault\\Reading Map.md")).toBe("C:\\Users\\me\\Vault");
  });
  it("null for anything that isn't a drive path", () => {
    expect(storageFolder("https://github.com/x/y")).toBeNull();
    expect(storageFolder("obsidian://open?vault=x")).toBeNull();
  });
  it("a bare drive root stays a root", () => {
    expect(storageFolder("G:\\")).toBe("G:\\");
  });
});

describe("matchProject", () => {
  const links = [
    { project_id: 1, url: "C:\\Projects\\Dev Work" },
    { project_id: 23, url: "C:\\Projects\\Dev Work\\notes-app" },
    { project_id: 4, url: "https://example.com" },
  ];
  it("longest prefix wins, case and slashes ignored", () => {
    expect(matchProject("c:/projects/dev work/notes-app", links)).toBe(23);
  });
  it("worktrees under the project folder match the project", () => {
    expect(matchProject("C:\\Projects\\Dev Work\\notes-app\\.claude\\worktrees\\x", links)).toBe(23);
  });
  it("a sibling with the same name prefix does not match", () => {
    expect(matchProject("C:\\Projects\\Dev Work\\notes-app2", links)).toBe(1);
  });
  it("no match -> null", () => {
    expect(matchProject("D:\\elsewhere", links)).toBeNull();
  });
});

describe("cutMessage", () => {
  it("short messages stay whole, trimmed", () => {
    expect(cutMessage("  done.  ")).toBe("done.");
  });
  it("long messages are cut to exactly the max with an ellipsis", () => {
    const out = cutMessage("x".repeat(800));
    expect(out).toHaveLength(500);
    expect(out.endsWith("…")).toBe(true);
  });
  it("a message of exactly the max is untouched", () => {
    expect(cutMessage("y".repeat(500))).toBe("y".repeat(500));
  });
});

describe("parseWaitsOn", () => {
  it("accepts ids and de-duplicates", () => {
    expect(parseWaitsOn([3, 3, 5], 9)).toEqual({ ids: [3, 5] });
  });
  it("[] clears", () => {
    expect(parseWaitsOn([], 9)).toEqual({ ids: [] });
  });
  it("rejects self, non-arrays and non-integers", () => {
    expect(parseWaitsOn([9], 9).error).toMatch(/itself/);
    expect(parseWaitsOn("3").error).toBeDefined();
    expect(parseWaitsOn([1.5]).error).toBeDefined();
  });
});

describe("claudeChatUrl", () => {
  it("opens a Desktop chat prefilled with the plan prompt", () => {
    const url = claudeChatUrl("Garden plan", 28);
    expect(url.startsWith("claude://claude.ai/new?q=")).toBe(true);
    const q = decodeURIComponent(url.slice("claude://claude.ai/new?q=".length));
    expect(q).toMatch(/^Kanryo project Garden plan \(#28\): pull the board and make one plan/);
  });
  it("leaves out the Claude Code parts a chat cannot do", () => {
    const q = decodeURIComponent(claudeChatUrl("Reading list", 15).split("?q=")[1]);
    expect(q).not.toMatch(/git status|last-session/);
  });
  it("encodes names with &, # and accents so the link stays one parameter", () => {
    const url = claudeChatUrl("Café & #1", 36);
    expect(url.split("?q=")[1]).not.toMatch(/[&# ]/);
    expect(decodeURIComponent(url.split("?q=")[1])).toContain("Café & #1 (#36)");
  });
});

describe("claudeCodeUrl", () => {
  it("encodes folder and prompt with name and id filled in", () => {
    const url = claudeCodeUrl("C:\\Projects\\Dev Work\\notes-app", "Notes app", 23);
    expect(url.startsWith("claude://code/new?folder=C%3A%5CProjects%5CDev%20Work%5Cnotes-app&q=")).toBe(true);
    expect(decodeURIComponent(url.split("&q=")[1])).toMatch(/^Kanryo project Notes app \(#23\): read the last-session record/);
    expect(decodeURIComponent(url.split("&q=")[1])).toMatch(/unchecked done tasks.*check_tasks/);
    expect(decodeURIComponent(url.split("&q=")[1])).toMatch(/session's transcript.*skip this if the file is gone/);
  });
});
