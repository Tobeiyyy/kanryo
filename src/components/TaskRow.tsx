import type { Task } from "../../shared/types";
import { usePatchTask } from "../api";

export default function TaskRow({ task, subtasks, blockers = [], onOpen, draggable = false }: {
  task: Task;
  subtasks: Task[];
  /** Open tasks this one waits on. */
  blockers?: Task[];
  onOpen: (t: Task) => void;
  draggable?: boolean;
}) {
  const patch = usePatchTask();
  const doneSubs = subtasks.filter((s) => s.status === "done").length;
  const today = new Date().toISOString().slice(0, 10);
  const overdue = !!task.due_date && task.status !== "done" && task.due_date < today;
  const unchecked = task.status === "done" && task.unchecked === 1;
  return (
    <div
      className={`task-row ${task.status === "done" ? "done" : ""}`}
      draggable={draggable}
      onDragStart={(e) => e.dataTransfer.setData("text/plain", String(task.id))}
      onClick={() => onOpen(task)}
    >
      <input
        type="checkbox" className="check" checked={task.status === "done"}
        onClick={(e) => e.stopPropagation()}
        onChange={() =>
          patch.mutate({ id: task.id, patch: { status: task.status === "done" ? "todo" : "done" } })
        }
      />
      <div style={{ flex: 1 }}>
        <div className="task-title"><span className="id-chip lead">#{task.id}</span>{task.title}</div>
        {(task.due_date || task.labels.length > 0 || subtasks.length > 0 || (task.attachment_count ?? 0) > 0
          || unchecked || blockers.length > 0) && (
          <div className="task-meta">
            {task.due_date && (
              <span className={`due-chip ${overdue ? "overdue" : ""}`}>
                {task.due_date}{task.due_time ? ` ${task.due_time}` : ""}
              </span>
            )}
            {task.labels.map((l) => <span key={l} className="label-chip">{l}</span>)}
            {(task.attachment_count ?? 0) > 0 && <span title="attachments">📎 {task.attachment_count}</span>}
            {subtasks.length > 0 && <span>{doneSubs}/{subtasks.length}</span>}
            {blockers.length > 0 && (
              <span className="waiting-chip">
                ⏳ waiting on {blockers.map((b) => `#${b.id} ${b.title}`).join(", ")}
              </span>
            )}
            {unchecked && (
              <button type="button" className="unchecked-chip" title="Claude moved this to done. Click once you've checked it."
                onClick={(e) => { e.stopPropagation(); patch.mutate({ id: task.id, patch: { unchecked: 0 } }); }}>
                unchecked ✕
              </button>
            )}
          </div>
        )}
      </div>
      <span className={`prio prio-${task.priority}`} />
    </div>
  );
}
