import { Ban, ChevronDown, FolderKanban, Lock, Milestone, Plus, Trash2, X } from "lucide-react";
import { type DragEvent, Fragment, useState } from "react";
import { addTasks, changeTask, newTask } from "./actions";
import { type AppValue, useApp } from "./AppContext";
import { Cell, type Column, COLUMNS_ALL, DEFAULT_COLUMNS, PriorityOptions, StatusPick, useTeam } from "./pickers";
import type { Task, TaskPriority } from "./types";
import { onBlank } from "./ui";
import { canChangeStatus, canEditTask, canSetStatus, errorText, field, hours, isOverdue, newId, plural } from "./utils";
import { columnsFor, DEFAULT_STAGES, fieldNumber, firstStage, type Group, nest, NUMERIC, openBlockers, orderBefore, stageOf, toStage, TYPES } from "./work";

export type TaskGroup = Pick<Group, "id" | "name" | "tasks"> & Partial<Pick<Group, "tone" | "limit" | "patch">> & { empty?: string; onDelete?: () => void };

// What is dragged: the task and the group it came from.
export const dragTask = (event: DragEvent, task: Task, from: string) => event.dataTransfer.setData("text/plain", `${task.id} ${from}`);
export function droppedTask(event: DragEvent, tasks: Task[]) {
  event.preventDefault();
  const [id, from = ""] = event.dataTransfer.getData("text/plain").split(" ");
  return { task: tasks.find((task) => task.id === id), from };
}
// Saves what a drop means, when this person may do it.
export function useMove() {
  const { user, workspace, run, saveTask } = useApp();
  return (task: Task | undefined, patch: Partial<Task> | null | undefined) => {
    if (!task || !patch) return;
    const live = task as unknown as Record<string, unknown>;
    const keys = Object.entries(patch).filter(([key, value]) => key === "custom" || JSON.stringify(live[key] ?? "") !== JSON.stringify(value));
    if (!keys.length) return;
    const only = (...names: string[]) => keys.every(([key]) => names.includes(key));
    const can = only("status", "stageId")
      ? canSetStatus(user, task, workspace.employerId, patch.status ?? task.status)
      : only("custom")
        ? canChangeStatus(user, task, workspace.employerId)
        : canEditTask(user, task, workspace.employerId);
    if (can) saveTask(task, patch);
    else run(Promise.reject(new Error(patch.status === "completed" ? "This work needs approval. Move it to In review." : "Only a manager can change this.")));
  };
}

// Name, people, dates and custom fields per task; subtasks open under their parent.
export function TaskTable({
  groups,
  columns = DEFAULT_COLUMNS,
  showProject = false,
  manual = false,
  onAdd,
}: {
  groups: TaskGroup[];
  columns?: string[];
  showProject?: boolean;
  manual?: boolean; // sorted by hand: a row can be dropped before another
  onAdd?: (title: string, group: TaskGroup) => Promise<unknown>;
}) {
  const { user, workspace, projects, fields, tasks, openTask, askDeleteTask, saveTask } = useApp();
  const move = useMove();
  const [closed, setClosed] = useState<string[]>([]);
  const [opened, setOpened] = useState<string[]>([]); // tasks showing their subtasks
  const [picked, setPicked] = useState<string[]>([]);
  const [over, setOver] = useState("");
  const all = groups.flatMap((group) => group.tasks);
  const { children } = nest(all);
  const childIds = new Set([...children.values()].flat().map((task) => task.id));
  const shown = columns.flatMap((id) => {
    const custom = fields.find((item) => `field:${item.id}` === id);
    return custom ? [{ id, name: custom.name, width: 140, field: custom } as Column] : COLUMNS_ALL.filter((column) => column.id === id);
  });
  const sums = shown.filter((column) => ["estimate", "points"].includes(column.id) || (column.field && NUMERIC.includes(column.field.type) && column.field.type !== "rating"));
  const selected = all.filter((task, index) => picked.includes(task.id) && all.indexOf(task) === index);
  const canDrag = manual || groups.some((group) => group.patch);
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
  const style = { "--cols": shown.map((column) => `${column.width}px`).join(" "), minWidth: 330 + shown.reduce((sum, column) => sum + column.width + 12, 0) } as React.CSSProperties;

  const row = (task: Task, group: TaskGroup, depth = 0): React.ReactNode => {
    const project = showProject ? projects.find((item) => item.id === task.projectId) : undefined;
    const steps = task.subtasks ?? [];
    const subs = children.get(task.id) ?? [];
    const open = opened.includes(task.id);
    const blocked = task.status !== "completed" && openBlockers(task, tasks).length > 0;
    const canEdit = canEditTask(user, task, workspace.employerId);
    return (
      <Fragment key={task.id}>
        <div
          className={`task-row ${picked.includes(task.id) ? "picked" : ""} ${over === task.id ? "drop-line" : ""}`}
          style={{ "--depth": depth } as React.CSSProperties}
          onClick={onBlank(() => openTask(task.id))}
          draggable={canDrag && canChangeStatus(user, task, workspace.employerId)}
          onDragStart={(event) => dragTask(event, task, group.id)}
          onDragOver={manual ? () => setOver(task.id) : undefined}
          onDragLeave={manual ? () => setOver("") : undefined}
          onDrop={
            manual
              ? (event) => {
                  event.stopPropagation();
                  setOver("");
                  const { task: moved, from } = droppedTask(event, all);
                  if (!moved || moved.id === task.id) return;
                  const patch = from === group.id ? {} : group.patch?.(moved, from);
                  if (canEditTask(user, moved, workspace.employerId)) saveTask(moved, { ...patch, order: orderBefore(task, group.tasks) });
                  else move(moved, patch);
                }
              : undefined
          }
        >
          {canEdit ? (
            <input className="row-check" type="checkbox" aria-label={`Select ${task.title}`} checked={picked.includes(task.id)} onChange={() => setPicked((ids) => toggle(ids, task.id))} />
          ) : (
            <span />
          )}
          <StatusPick task={task} />
          <div className="task-name">
            {subs.length > 0 ? (
              <button className="sub-toggle" type="button" aria-expanded={open} aria-label={`Subtasks of ${task.title}`} onClick={() => setOpened((ids) => toggle(ids, task.id))}>
                <ChevronDown className={`section-chevron ${open ? "" : "collapsed"}`} size={14} />
              </button>
            ) : null}
            <button type="button" className={task.status === "completed" ? "done" : ""} onClick={() => openTask(task.id)}>
              {task.type === "milestone" && <Milestone size={14} />}
              {task.title}
            </button>
            {task.type && !["task", "milestone"].includes(task.type) && <small className="tag">{TYPES.find((type) => type.value === task.type)?.label}</small>}
            {blocked && (
              <small className="overdue" title="Waiting for another task">
                <Ban size={12} /> Waiting
              </small>
            )}
            {subs.length > 0 && <small>{`${subs.filter((item) => item.status === "completed").length}/${plural(subs.length, "subtask")}`}</small>}
            {steps.length > 0 && <small>{`☑ ${steps.filter((step) => step.done).length}/${steps.length}`}</small>}
            {task.isPrivate && (
              <small>
                <Lock size={11} /> Private
              </small>
            )}
            {project && !columns.includes("project") && (
              <small>
                <FolderKanban size={12} /> {project.name}
              </small>
            )}
            {!columns.includes("tags") &&
              (task.tags ?? []).map((tag) => (
                <small className="tag" key={tag}>
                  {tag}
                </small>
              ))}
          </div>
          {shown.map((column) => (
            <div className={`cell cell-${column.field ? "field" : column.id}`} key={column.id}>
              <Cell task={task} column={column} />
            </div>
          ))}
          {canEdit ? (
            <button className="row-action" type="button" aria-label={`Delete ${task.title}`} title="Move to trash" onClick={() => askDeleteTask(task)}>
              <Trash2 size={14} />
            </button>
          ) : (
            <span />
          )}
        </div>
        {open && subs.map((item) => row(item, group, depth + 1))}
      </Fragment>
    );
  };

  return (
    <div className="task-scroll">
      <div className="task-table" style={style}>
        {all.length > 0 && (
          <div className="task-row task-head" aria-hidden="true">
            <span />
            <span />
            <span>Name</span>
            {shown.map((column) => (
              <span className={`cell cell-${column.field ? "field" : column.id}`} key={column.id}>
                {column.name}
              </span>
            ))}
            <span />
          </div>
        )}
        {groups.map((group) => {
          const isClosed = closed.includes(group.id);
          const own = group.tasks.filter((task) => !childIds.has(task.id));
          return (
            <section
              key={group.id}
              onDragOver={group.patch ? (event) => event.preventDefault() : undefined}
              onDrop={
                group.patch
                  ? (event) => {
                      const { task, from } = droppedTask(event, all);
                      if (task && from !== group.id) move(task, group.patch?.(task, from));
                    }
                  : undefined
              }
            >
              <div className="task-group-head">
                <button type="button" aria-expanded={!isClosed} onClick={() => setClosed((ids) => toggle(ids, group.id))}>
                  <ChevronDown className={`section-chevron ${isClosed ? "collapsed" : ""}`} size={17} />
                  {group.tone !== undefined && <span className={`group-dot tone-${group.tone}`} />}
                  <strong>{group.name}</strong>
                  <small>{own.length}</small>
                </button>
                {group.onDelete && (
                  <button className="row-action" type="button" aria-label={`Delete section ${group.name}`} onClick={group.onDelete}>
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
              {!isClosed && (
                <>
                  {own.map((task) => row(task, group))}
                  {!own.length && !onAdd && <p className="group-empty">{group.empty ?? "No tasks."}</p>}
                  {onAdd && <QuickAdd group={group} onAdd={onAdd} />}
                  {sums.length > 0 && own.length > 0 && (
                    <div className="task-row task-sum">
                      <span />
                      <span />
                      <span>Total</span>
                      {shown.map((column) => (
                        <span className={`cell cell-${column.field ? "field" : column.id}`} key={column.id}>
                          {sums.includes(column) ? columnTotal(group.tasks, column, fields) : ""}
                        </span>
                      ))}
                      <span />
                    </div>
                  )}
                </>
              )}
            </section>
          );
        })}
      </div>
      {selected.length > 0 && <BulkBar tasks={selected} onClear={() => setPicked([])} />}
    </div>
  );
}

export function columnTotal(tasks: Task[], column: Column, fields: AppValue["fields"]) {
  if (column.id === "estimate") return hours(tasks.reduce((sum, task) => sum + (task.estimate ?? 0), 0));
  if (column.id === "points") return String(tasks.reduce((sum, task) => sum + (task.points ?? 0), 0));
  const custom = column.field;
  if (!custom) return "";
  const values = tasks.flatMap((task) => fieldNumber(task, custom, fields) ?? []);
  const sum = values.reduce((total, value) => total + value, 0);
  if (custom.type === "progress") return values.length ? `⌀ ${Math.round(sum / values.length)}%` : "";
  return `${custom.type === "money" ? "₹" : ""}${(Math.round(sum * 100) / 100).toLocaleString("en-IN")}`;
}

function QuickAdd({ group, onAdd }: { group: TaskGroup; onAdd: (title: string, group: TaskGroup) => Promise<unknown> }) {
  const { run } = useApp();
  return (
    <form
      className="quick-add"
      onSubmit={(event) => {
        event.preventDefault();
        const title = field(new FormData(event.currentTarget), "title");
        if (!title) return;
        event.currentTarget.reset();
        run(onAdd(title, group));
      }}
    >
      <Plus size={15} />
      <input name="title" placeholder="Add a task, then press Enter. Try: Banner friday @name !high" aria-label={`Add a task to ${group.name}`} maxLength={200} />
    </form>
  );
}

// Copies tasks with their subtasks; links to tasks outside the copy are kept only when they still make sense there.
export function copyTasks(app: AppValue, tasks: Task[], part: Partial<Task> = {}, suffix = "") {
  const ids = new Map(tasks.map((task) => [task.id, newId()]));
  return tasks.map(({ updatedAt: _u, completedAt: _c, autoId: _a, formId: _f, statusMs: _m, ...task }, index) =>
    newTask(app, {
      ...task,
      ...toStage(firstStage(app.projects.find((project) => project.id === (part.projectId ?? task.projectId)), "assigned")),
      ...part,
      id: ids.get(task.id),
      title: `${task.title}${ids.has(task.parentId ?? "") ? "" : suffix}`.slice(0, 200),
      parentId: ids.get(task.parentId ?? "") ?? (part.projectId ? "" : (task.parentId ?? "")),
      blockedBy: (task.blockedBy ?? []).flatMap((id) => ids.get(id) ?? []),
      linkIds: [],
      subtasks: (task.subtasks ?? []).map((step) => ({ ...step, done: false })),
      createdAt: Date.now() + index,
      statusAt: Date.now(),
    }),
  );
}

function BulkBar({ tasks, onClear }: { tasks: Task[]; onClear: () => void }) {
  const app = useApp();
  const { user, workspace, projects, run, confirm } = app;
  const team = useTeam();
  const [busy, setBusy] = useState(false);
  // One after the other, so each keeps its own history line, inbox message and automations.
  const each = (patchOf: (task: Task) => Partial<Task> | null, word = "changed") => {
    setBusy(true);
    const work = async () => {
      let done = 0;
      let failed = "";
      for (const task of tasks) {
        const patch = patchOf(task);
        if (!patch) continue;
        try {
          await changeTask(app, task, patch);
          done += 1;
        } catch (reason) {
          failed ||= errorText(reason, "Could not save.");
        }
      }
      setBusy(false);
      if (failed || done < tasks.length) throw new Error(`${plural(done, "task")} ${word}, ${tasks.length - done} not. ${failed || "Some need approval or cannot be moved there."}`);
      onClear();
    };
    run(work(), `${plural(tasks.length, "task")} ${word}.`);
  };
  const same = new Set(tasks.map((task) => task.projectId)).size === 1 ? projects.find((project) => project.id === tasks[0].projectId) : undefined;
  const stages = same ? columnsFor(tasks, same) : DEFAULT_STAGES;
  const shared = tasks.every((task) => !task.isPrivate);
  return (
    <div className="bulk-bar" role="toolbar" aria-label="Change the selected tasks">
      <strong>{tasks.length} selected</strong>
      <select aria-label="Status" value="" disabled={busy} onChange={({ target: { value } }) => {
          const stage = stages.find((item) => item.id === value);
          if (stage) each((task) => (canSetStatus(user, task, workspace.employerId, stage.group) ? toStage(same ? stage : firstStage(projects.find((project) => project.id === task.projectId), stage.group)) : null));
        }}
      >
        <option value="" disabled>Status</option>
        {stages.map((stage) => <option value={stage.id} key={stage.id}>{stage.name}</option>)}
      </select>
      <select aria-label="Priority" value="" disabled={busy} onChange={(event) => each(() => ({ priority: event.target.value as TaskPriority }))}>
        <option value="" disabled>Priority</option>
        <PriorityOptions />
      </select>
      {shared && (
        <select aria-label="People" value="" disabled={busy} onChange={({ target: { value } }) => {
            const [how, id] = value.split(" ");
            each((task) => ({ employeeIds: how === "add" ? [...new Set([...task.employeeIds, id])] : task.employeeIds.filter((other) => other !== id) }));
          }}
        >
          <option value="" disabled>People</option>
          <optgroup label="Add">{team.map((person) => <option value={`add ${person.id}`} key={person.id}>{person.name}</option>)}</optgroup>
          <optgroup label="Remove">{team.filter((person) => tasks.some((task) => task.employeeIds.includes(person.id))).map((person) => <option value={`remove ${person.id}`} key={person.id}>{person.name}</option>)}</optgroup>
        </select>
      )}
      <input type="date" aria-label="Due date" title="Due date" disabled={busy} onChange={({ target: { value } }) => value > "2000" && each((task) => ({ dueDate: value, ...(task.assignedDate > value ? { assignedDate: value } : {}) }))} />
      {shared && (
        <select aria-label="Move to project" value="" disabled={busy} onChange={(event) => each((task) => ({ projectId: event.target.value, sectionId: "", stageId: firstStage(projects.find((project) => project.id === event.target.value), task.status).id, parentId: "" }), "moved")}>
          <option value="" disabled>Move to</option>
          {projects.filter((project) => !project.archived).map((project) => <option value={project.id} key={project.id}>{project.name}</option>)}
        </select>
      )}
      <form className="inline-form" onSubmit={(event) => {
          event.preventDefault();
          const tag = field(new FormData(event.currentTarget), "tag").toLowerCase().slice(0, 30);
          if (tag) each((task) => ({ tags: [...new Set([...(task.tags ?? []), tag])].slice(0, 10) }), "tagged");
        }}
      >
        <input name="tag" placeholder="Add a tag" aria-label="Add a tag" maxLength={30} disabled={busy} />
      </form>
      <button className="secondary-button" type="button" disabled={busy} onClick={() => { run(addTasks(app, copyTasks(app, tasks, {}, " (copy)")), "Copied."); onClear(); }}>Duplicate</button>
      <button className="danger-button" type="button" disabled={busy} onClick={() => confirm("Move to trash", `Move ${plural(tasks.length, "task")} to the trash? You can restore them from there.`, () => each((task) => ({ status: "trashed", trashedFrom: task.status }), "moved to the trash"))}>
        <Trash2 size={15} />
        Trash
      </button>
      <button className="icon-button" type="button" aria-label="Clear the selection" onClick={onClear}>
        <X size={17} />
      </button>
    </div>
  );
}
