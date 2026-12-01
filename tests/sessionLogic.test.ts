import { describe, expect, it } from "vitest";
import {
  claudeCodeUrl, cutMessage, matchProject, parseWaitsOn, storageFolder,
} from "../shared/sessionLogic";

describe("storageFolder", () => {
  it("keeps a folder path as it is", () => {
    expect(storageFolder("C:\\My Stuff\\TobesReviews")).toBe("C:\\My Stuff\\TobesReviews");
    expect(storageFolder("C:/My Stuff/Claude Projects/Tradingexp/")).toBe("C:/My Stuff/Claude Projects/Tradingexp");
  });
  it("uses the parent folder for a link to a file", () => {
    expect(storageFolder("C:\\Users\\Tobey\\Vault\\Creative Outputs Map.md")).toBe("C:\\Users\\Tobey\\Vault");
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
    { project_id: 1, url: "C:\\My Stuff\\Claude Projects" },
    { project_id: 23, url: "C:\\My Stuff\\Claude Projects\\Kanryo" },
    { project_id: 4, url: "https://example.com" },
  ];
  it("longest prefix wins, case and slashes ignored", () => {
    expect(matchProject("c:/my stuff/claude projects/kanryo", links)).toBe(23);
  });
  it("worktrees under the project folder match the project", () => {
    expect(matchProject("C:\\My Stuff\\Claude Projects\\Kanryo\\.claude\\worktrees\\x", links)).toBe(23);
  });
  it("a sibling with the same name prefix does not match", () => {
    expect(matchProject("C:\\My Stuff\\Claude Projects\\Kanryo2", links)).toBe(1);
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

describe("claudeCodeUrl", () => {
  it("encodes folder and prompt with name and id filled in", () => {
    const url = claudeCodeUrl("C:\\My Stuff\\Kanryo", "Kanryo", 23);
    expect(url.startsWith("claude://code/new?folder=C%3A%5CMy%20Stuff%5CKanryo&q=")).toBe(true);
    expect(decodeURIComponent(url.split("&q=")[1])).toMatch(/^Kanryo project Kanryo \(#23\): read the last-session record/);
  });
});
