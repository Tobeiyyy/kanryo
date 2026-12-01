// Claude Code Stop hook: posts Claude's last message of this turn to Kanryo as the project's
// last-session record. Kanryo maps cwd to the project whose storage link holds that folder.
// Register in ~/.claude/settings.json under hooks.Stop as: node "<path to this file>"
// Fast and silent: no model call, 3 s cap, every failure is swallowed, never blocks Claude.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

try {
  const input = JSON.parse(readFileSync(0, "utf8"));
  const message = input.last_assistant_message;
  if (typeof message === "string" && message.trim() && typeof input.cwd === "string") {
    const { url, token } = JSON.parse(readFileSync(join(homedir(), ".claude", "skills", "kanryo", "config.json"), "utf8"));
    await fetch(`${url}/api/sessions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ cwd: input.cwd, session_id: input.session_id ?? null, message }),
      signal: AbortSignal.timeout(3000),
    });
  }
} catch {
  // silent on failure by design
}
process.exit(0);
