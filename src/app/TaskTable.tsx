import { ChevronDown, FolderKanban, Trash2 } from "lucide-react";
import { type DragEvent, type ReactNode, useState } from "react";
import { useApp } from "./AppContext";
import type { Task } from "./types";
import { Avatar } from "./ui";
import {
  canChangeStatus,
  canDeleteTask,
  canEditTask,
  filterTasks,
  formatDate,
  isOverdue,
  NO_FILTER,
  nextStatus,
  sortTasks,
  statusLabel,
  type TaskFilter,
  type TaskSort,
} from "./utils";

// The circle changes at once, so the second half of a double click would count as another step.
let clicked = { id: "", at: 0 };
export function StatusCheck({ task }: { task: Task }) {
  const { user, workspace, saveTask } = useApp();
  const next = nextStatus(task, canEditTask(user, task, workspace.employerId));
  const label = `${task.title}: ${statusLabel(task.status)}. Move to ${statusLabel(next)}`;
  return (
    <button
      className={`status-check ${task.status}`}
      type="button"
      title={`${statusLabel(task.status)}. Click for ${statusLabel(next)}`}
      aria-label={label}
      disabled={!canChangeStatus(user, task, workspace.employerId)}
      onClick={() => {
        if (clicked.id === task.id && Date.now() - clicked.at < 600) return;
        clicked = { id: task.id, at: Date.now() };
        saveTask(task, { status: next });
      }}
    >
      {task.status === "completed" ? "✓" : ""}
    </button>
  );
}

export type TaskGroup = {
  id: string;
  name: string;
  tasks: Task[];
  empty?: string;
  onDrop?: (task: Task) => void;
  onDelete?: () => void;
};

export function droppedTask(event: DragEvent, tasks: Task[]) {
  event.preventDefault();
  const taskId = event.dataTransfer.getData("text/plain");
  return tasks.find((task) => task.id === taskId);
}

export function TaskTable({ groups, showProject = false }: { groups: TaskGroup[]; showProject?: boolean }) {
  const { user, workspace, projects, lookup, openTask, askDeleteTask } = useApp();
  const [closed, setClosed] = useState<string[]>([]);
  const all = groups.flatMap((group) => group.tasks);
  return (
    <div className="task-table">
      {groups.map((group) => {
        const isClosed = closed.includes(group.id);
        return (
          <section
            key={group.id}
            onDragOver={group.onDrop && ((event) => event.preventDefault())}
            onDrop={
              group.onDrop &&
              ((event) => {
                const task = droppedTask(event, all);
                if (task) group.onDrop?.(task);
              })
            }
          >
            <div className="task-group-head">
              <button
                type="button"
                aria-expanded={!isClosed}
                onClick={() => setClosed((ids) => (isClosed ? ids.filter((id) => id !== group.id) : [...ids, group.id]))}
              >
                <ChevronDown className={`section-chevron ${isClosed ? "collapsed" : ""}`} size={17} />
                <strong>{group.name}</strong>
                <small>{group.tasks.length}</small>
              </button>
              {group.onDelete && (
                <button className="row-action" type="button" aria-label={`Delete section ${group.name}`} onClick={group.onDelete}>
                  <Trash2 size={14} />
                </button>
              )}
            </div>
            {!isClosed &&
              (group.tasks.length ? (
                group.tasks.map((task) => {
                  const project = showProject ? projects.find((item) => item.id === task.projectId) : undefined;
                  const steps = task.subtasks ?? [];
                  return (
                    <div
                      className="task-row"
                      key={task.id}
                      draggable={Boolean(group.onDrop) && canEditTask(user, task, workspace.employerId)}
                      onDragStart={(event) => event.dataTransfer.setData("text/plain", task.id)}
                    >
                      <StatusCheck task={task} />
                      <button className="task-name" type="button" onClick={() => openTask(task.id)}>
                        <span className={task.status === "completed" ? "done" : ""}>{task.title}</span>
                        {steps.length > 0 && (
                          <small>
                            {steps.filter((step) => step.done).length}/{steps.length}
                          </small>
                        )}
                        {task.isPrivate && <small>Private</small>}
                        {project && (
                          <small>
                            <FolderKanban size={12} /> {project.name}
                          </small>
                        )}
                        {(task.tags ?? []).map((tag) => (
                          <small className="tag" key={tag}>
                            {tag}
                          </small>
                        ))}
                      </button>
                      <span className="task-people">
                        {task.employeeIds.slice(0, 4).map((id) => (
                          <Avatar person={lookup.get(id)} key={id} />
                        ))}
                        {task.employeeIds.length > 4 && <small>+{task.employeeIds.length - 4}</small>}
                      </span>
                      <span className={`chip ${task.priority}`}>{task.priority}</span>
                      <span className={`task-due ${isOverdue(task) ? "overdue" : ""}`}>{formatDate(task.dueDate)}</span>
                      {canDeleteTask(user, task) ? (
                        <button className="row-action" type="button" aria-label={`Delete ${task.title}`} title="Delete task" onClick={() => askDeleteTask(task)}>
                          <Trash2 size={14} />
                        </button>
                      ) : (
                        <span />
                      )}
                    </div>
                  );
                })
              ) : (
                <p className="group-empty">{group.empty ?? "No tasks."}</p>
              ))}
          </section>
        );
      })}
    </div>
  );
}

// Search, filters and sorting for any list of tasks. Returns the tasks to show and the bar to draw.
export function useTaskFilter(tasks: Task[], extra?: ReactNode) {
  const { nameOf, loadOlder } = useApp();
  const [filter, setFilter] = useState<TaskFilter>(NO_FILTER);
  const [sort, setSort] = useState<TaskSort>("due");
  const [hideDone, setHideDone] = useState(false);
  const set = (part: Partial<TaskFilter>) => setFilter((current) => ({ ...current, ...part }));
  const people = [...new Set(tasks.flatMap((task) => task.employeeIds))].map((id) => ({ id, name: nameOf(id) })).sort((a, b) => a.name.localeCompare(b.name));
  const tags = [...new Set(tasks.flatMap((task) => task.tags ?? []))].sort();
  const active = Object.values(filter).some(Boolean);
  const shown = sortTasks(filterTasks(hideDone ? tasks.filter((task) => task.status !== "completed") : tasks, filter), sort);
  const bar = (
    <div className="filter-bar">
      <input type="search" placeholder="Find a task" aria-label="Find a task" value={filter.text} onChange={(event) => set({ text: event.target.value })} />
      {people.length > 1 && (
        <select aria-label="Person" value={filter.person} onChange={(event) => set({ person: event.target.value })}>
          <option value="">Everyone</option>
          {people.map((person) => (
            <option value={person.id} key={person.id}>
              {person.name}
            </option>
          ))}
        </select>
      )}
      <select aria-label="Priority" value={filter.priority} onChange={(event) => set({ priority: event.target.value })}>
        <option value="">Any priority</option>
        <option value="high">High</option>
        <option value="medium">Medium</option>
        <option value="low">Low</option>
      </select>
      <select aria-label="Due" value={filter.due} onChange={(event) => set({ due: event.target.value })}>
        <option value="">Any date</option>
        <option value="overdue">Overdue</option>
        <option value="week">Next 7 days</option>
        <option value="none">No date</option>
      </select>
      {tags.length > 0 && (
        <select aria-label="Tag" value={filter.tag} onChange={(event) => set({ tag: event.target.value })}>
          <option value="">Any tag</option>
          {tags.map((tag) => (
            <option key={tag}>{tag}</option>
          ))}
        </select>
      )}
      <select aria-label="Sort by" value={sort} onChange={(event) => setSort(event.target.value as TaskSort)}>
        <option value="due">Sort: due date</option>
        <option value="priority">Sort: priority</option>
        <option value="name">Sort: name</option>
        <option value="newest">Sort: newest</option>
      </select>
      {extra}
      <label className="check">
        <input type="checkbox" checked={hideDone} onChange={(event) => setHideDone(event.target.checked)} />
        Hide completed
      </label>
      {active && (
        <button className="link-button" type="button" onClick={() => setFilter(NO_FILTER)}>
          Clear filters
        </button>
      )}
      {loadOlder && !hideDone && (
        <button className="link-button" type="button" onClick={loadOlder}>
          Load older completed tasks
        </button>
      )}
    </div>
  );
  return { shown, bar, active };
}
