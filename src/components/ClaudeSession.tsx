import type { LastSession } from "../../shared/types";
import { claudeCodeUrl } from "../../shared/sessionLogic";

/** "Open in Claude Code": desktop only (CSS hides it on touch). A <button>, not a link, because
    the dashboard card is itself a link and links can't nest. */
export function ClaudeCodeButton({ name, id, folder }: { name: string; id: number; folder: string | null }) {
  return (
    <button
      type="button"
      className="btn cc-btn"
      disabled={!folder}
      title={folder ? `Open a Claude Code session in ${folder}` : "Add a storage link with the project's local folder (C:\\…) to enable this"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (folder) window.location.href = claudeCodeUrl(folder, name, id);
      }}
    >
      ▶ Claude Code
    </button>
  );
}

/** D1's datetime('now') is UTC without a zone; show local time, with the date when not today. */
function stoppedLabel(stoppedAt: string): string {
  const d = new Date(stoppedAt.replace(" ", "T") + "Z");
  const time = d.toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === new Date().toDateString()) return time;
  return `${d.toLocaleDateString("de-AT", { day: "2-digit", month: "2-digit" })} ${time}`;
}

export function LastSessionLine({ session, clamp = false }: { session: LastSession | null; clamp?: boolean }) {
  if (!session) return null;
  return (
    <div className={`session-line${clamp ? " clamp" : ""}`} title={clamp ? session.message : undefined}>
      <span className="session-when">Claude stopped <span className="num">{stoppedLabel(session.stopped_at)}</span>:</span>{" "}
      {session.message}
    </div>
  );
}
