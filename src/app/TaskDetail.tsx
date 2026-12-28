import { Bell, Check, Link2, Pencil, Play, Square, X } from "lucide-react";
import { useState } from "react";
import { addComment, addTime, changeComment, deleteComment, deleteTask, editComment, switchTimer, watchFeed, watchTaskTime } from "../services/workspace";
import { addTasks, automate, changeTask, newTask } from "./actions";
import { useApp } from "./AppContext";
import { AssigneePicker } from "./AssigneePicker";
import { DatePicker } from "./DatePicker";
import { Files } from "./files";
import { days, EstimateInput, FieldInput, People, PeoplePick, PriorityOptions, QuickInput, Star, StatusPick, useTeam } from "./pickers";
import { routeHash } from "./route";
import { copyTasks } from "./TaskTable";
import type { FeedItem, Project, Repeat, Task, TaskPriority, TaskType, TimeEntry } from "./types";
import { Avatar, Loading, Menu, Modal, Reactions, RichEditor, RichText, useDialog, useSubmit, useWatch } from "./ui";
import { canChangeStatus, canEditTask, canSetStatus, editedFields, field, formatDate, hours, isOverdue, newId, plural, readTags, REPEATS, timeAgo, today } from "./utils";
import { blocking, columnsFor, descendants, fieldsFor, firstStage, makesLoop, mentioned, sortTasks, timeInStages, TYPES } from "./work";

export function TaskDetail({ task, onClose }: { task: Task; onClose: () => void }) {
  const app = useApp();
  const { who, user, workspace, projects, spaces, tasks, fields, manager, owner, lookup, nameOf, timer, open, openTask, run, confirm, saveTask, askDeleteTask } = app;
  const [dateOpen, setDateOpen] = useState(false);
  const [assigneesOpen, setAssigneesOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [finding, setFinding] = useState<"parent" | "merge" | null>(null);
  const { card, close, backdrop, ask } = useDialog(onClose);
  const canEdit = canEditTask(user, task, workspace.employerId);
  const canWork = canChangeStatus(user, task, workspace.employerId);
  const project = projects.find((item) => item.id === task.projectId);
  const space = spaces.find((item) => item.id === project?.spaceId);
  const parent = tasks.find((item) => item.id === task.parentId);
  const assigned = task.employeeIds.includes(user.id);
  const own = task.isPrivate ? [] : fieldsFor(fields, task.projectId);
  const watchers = task.watcherIds ?? [];
  const running = timer?.taskId === task.id;
  const canTrack = (assigned || manager) && !task.isPrivate;
  const shortId = task.id.slice(0, 8);
  const family = descendants(task.id, tasks);
  return (
    <div className="task-detail-backdrop" {...backdrop}>
      <section className="task-detail-modal" role="dialog" aria-modal="true" aria-label={task.title} ref={card} tabIndex={-1}>
        <div className="task-detail-toolbar">
          <div className="page-actions">
            {task.status === "trashed" ? (
              canEdit && (
                <button className="detail-action good" type="button" onClick={() => saveTask(task, { status: task.trashedFrom ?? "assigned" }, "Restored.")}>
                  Restore from trash
                </button>
              )
            ) : task.status === "review" && canEdit && canSetStatus(user, task, workspace.employerId, "completed") ? (
              <>
                <button className="detail-action good" type="button" onClick={() => saveTask(task, { status: "completed" }, "Approved.")}>
                  <Check size={16} />
                  Approve
                </button>
                <button className="detail-action" type="button" onClick={() => saveTask(task, { status: "ongoing" }, "Sent back. Add a comment to say what to change.")}>
                  Ask for changes
                </button>
              </>
            ) : task.status !== "completed" && canWork ? (
              <button
                className="detail-action good"
                type="button"
                disabled={task.status === "review"}
                onClick={() => saveTask(task, { status: canSetStatus(user, task, workspace.employerId, "completed") ? "completed" : "review" })}
              >
                <Check size={16} />
                {task.status === "review" ? "Waiting for approval" : canSetStatus(user, task, workspace.employerId, "completed") ? "Mark complete" : "Send for approval"}
              </button>
            ) : (
              <span className={task.status === "completed" ? "chip good" : "muted"}>{task.status === "completed" ? "Completed" : ""}</span>
            )}
            {canTrack && task.status !== "trashed" && (
              <button className="detail-action" type="button" onClick={() => run(switchTimer(who, timer, running ? null : { taskId: task.id, taskTitle: task.title, projectId: task.projectId, startedAt: Date.now() }), running ? "Time saved." : "Timer started.")}>
                {running ? <Square size={14} /> : <Play size={14} />}
                {running ? "Stop timer" : "Start timer"}
              </button>
            )}
          </div>
          <div className="page-actions">
            <button className="link-button" type="button" title="Copy the task ID" onClick={() => run(navigator.clipboard.writeText(shortId), "Task ID copied.")}>
              #{shortId}
            </button>
            <Star id={`task/${task.id}`} name={task.title} />
            <button className="icon-button" type="button" title="Copy link" aria-label="Copy link" onClick={() => run(navigator.clipboard.writeText(window.location.href), "Link copied.")}>
              <Link2 size={17} />
            </button>
            <button className="icon-button" type="button" title="Remind me" aria-label="Remind me" onClick={() => open({ kind: "reminder", taskId: task.id, text: task.title })}>
              <Bell size={17} />
            </button>
            <Menu label="Task actions">
              {canEdit && (
                <>
                  <button type="button" onClick={() => run(addTasks(app, copyTasks(app, [task, ...family], {}, " (copy)")), "Copied.")}>
                    Duplicate
                  </button>
                  <button type="button" onClick={() => setFinding("parent")}>
                    Make it a subtask of…
                  </button>
                  {task.parentId && (
                    <button type="button" onClick={() => saveTask(task, { parentId: "" }, "It is a task of its own now.")}>
                      Take out of the parent task
                    </button>
                  )}
                  {!task.isPrivate && (
                    <button type="button" onClick={() => setFinding("merge")}>
                      Merge into…
                    </button>
                  )}
                </>
              )}
              {canEdit && task.status !== "trashed" && (
                <button className="delete-project-button" type="button" onClick={() => askDeleteTask(task)}>
                  Move to trash
                </button>
              )}
              {task.status === "trashed" && (owner || task.isPrivate) && (
                <button
                  className="delete-project-button"
                  type="button"
                  onClick={() =>
                    confirm("Delete for good", `Delete ${task.title}, with its comments and files? This cannot be undone.`, () => {
                      onClose();
                      run(deleteTask(who, task), "Deleted.");
                    })
                  }
                >
                  Delete for good
                </button>
              )}
            </Menu>
            <button className="icon-button" type="button" onClick={close} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>
        {task.isPrivate && <div className="private-strip">Only you can see this task.</div>}
        {task.status === "trashed" && <div className="private-strip">This task is in the trash.</div>}
        <div className="task-detail-content">
          <p className="crumb">
            {[space && <a href={routeHash({ page: "space", id: space.id })}>{space.name}</a>, project && <a href={routeHash({ page: "project", id: project.id })}>{project.name}</a>, parent && <button className="link-button" type="button" onClick={() => openTask(parent.id)}>{parent.title}</button>]
              .filter(Boolean)
              .map((part, index) => (
                <span key={index}>
                  {index > 0 && " / "}
                  {part}
                </span>
              ))}
          </p>
          {editing ? (
            <EditForm task={task} onDone={() => setEditing(false)} />
          ) : (
            <>
              <div className="detail-title">
                <h2>{task.title}</h2>
                {canEdit && (
                  <button className="icon-button" type="button" title="Edit" aria-label="Edit title and description" onClick={() => setEditing(true)}>
                    <Pencil size={16} />
                  </button>
                )}
              </div>
              {task.description ? <RichText text={task.description} /> : <p className="muted">No description.</p>}
              {(task.tags ?? []).length > 0 && (
                <div className="tag-row">
                  {task.tags?.map((tag) => (
                    <small className="tag" key={tag}>
                      {tag}
                    </small>
                  ))}
                </div>
              )}
            </>
          )}
          <div className="detail-grid">
            <div>
              Status
              <div className="field-button">
                <StatusPick task={task} name />
              </div>
            </div>
            <label>
              Priority
              <select value={task.priority} disabled={!canEdit} onChange={(event) => saveTask(task, { priority: event.target.value as TaskPriority })}>
                <PriorityOptions />
              </select>
            </label>
            <div className="detail-date-picker-wrap">
              Dates
              <button className="field-button" type="button" disabled={!canEdit} aria-expanded={dateOpen} onClick={() => setDateOpen((value) => !value)}>
                {task.assignedDate ? `${formatDate(task.assignedDate)} to ` : ""}
                {formatDate(task.dueDate)}
              </button>
              {dateOpen && <DatePicker task={task} onClose={() => setDateOpen(false)} />}
            </div>
            <label>
              Repeat
              <select value={task.repeat ?? ""} disabled={!canEdit || !(task.dueDate || task.assignedDate)} title={task.dueDate || task.assignedDate ? undefined : "Set a date first"} onChange={(event) => saveTask(task, { repeat: event.target.value as Repeat })}>
                {REPEATS.map((option) => (
                  <option value={option.value} key={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Type
              <select value={task.type ?? "task"} disabled={!canEdit} onChange={(event) => saveTask(task, { type: event.target.value as TaskType })}>
                {TYPES.map((type) => (
                  <option value={type.value} key={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Estimate
              <EstimateInput task={task} disabled={!canEdit} />
            </label>
            <label>
              Points
              <QuickInput label="Points" type="number" min={0} max={1000} step="any" placeholder="–" value={task.points || ""} disabled={!canEdit} onSave={(value) => saveTask(task, { points: Number(value) })} />
            </label>
            {!task.isPrivate && (
              <>
                <label>
                  Project
                  <select
                    value={project ? task.projectId : ""}
                    disabled={!canEdit}
                    onChange={(event) => saveTask(task, { projectId: event.target.value, sectionId: "", parentId: "", stageId: firstStage(projects.find((item) => item.id === event.target.value), task.status).id })}
                  >
                    {!project && <option value="">No project</option>}
                    {projects
                      .filter((item) => !item.archived || item.id === task.projectId)
                      .map((item) => (
                        <option value={item.id} key={item.id}>
                          {item.name}
                        </option>
                      ))}
                  </select>
                </label>
                {project && project.sections.length > 0 && (
                  <label>
                    Section
                    <select
                      value={project.sections.some((section) => section.id === task.sectionId) ? task.sectionId : ""}
                      disabled={!canEdit}
                      onChange={(event) => saveTask(task, { sectionId: event.target.value })}
                    >
                      <option value="">Tasks</option>
                      {project.sections.map((section) => (
                        <option value={section.id} key={section.id}>
                          {section.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div>
                  Watchers
                  <div className="field-button">
                    <PeoplePick label="People who follow this task" ids={watchers} disabled={!canEdit} onChange={(watcherIds) => saveTask(task, { watcherIds })} />
                  </div>
                </div>
              </>
            )}
          </div>
          {!task.isPrivate && (
            <>
              <label className="check">
                <input type="checkbox" checked={Boolean(task.needsApproval)} disabled={!canEdit} onChange={(event) => saveTask(task, { needsApproval: event.target.checked })} />
                Needs a manager's approval before it is completed
              </label>
              <div className="people-line">
                {task.employeeIds.map((id) => (
                  <span key={id}>
                    <Avatar person={lookup.get(id)} />
                    {nameOf(id)}
                  </span>
                ))}
                {!task.employeeIds.length && <span className="muted">Nobody has this task yet.</span>}
                {canEdit && manager && (
                  <button className="link-button" type="button" aria-expanded={assigneesOpen} onClick={() => setAssigneesOpen((value) => !value)}>
                    {assigneesOpen ? "Done" : "Change people"}
                  </button>
                )}
              </div>
              {assigneesOpen && <AssigneePicker selectedIds={task.employeeIds} setSelectedIds={(employeeIds) => saveTask(task, { employeeIds })} />}
            </>
          )}
          {own.length > 0 && (
            <>
              <h3>Fields</h3>
              <div className="detail-grid">
                {own.map((item) => (
                  <div key={item.id}>
                    {item.name}
                    <div className={["labels", "people", "formula", "checkbox"].includes(item.type) ? "field-button" : ""}>
                      <FieldInput field={item} task={task} disabled={!canWork} />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          <Subtasks task={task} canAdd={canWork} />
          <Checklist task={task} canEdit={canWork} />
          <Links task={task} canEdit={canEdit} />
          <h3>Files</h3>
          <Files owner="tasks" id={task.id} canAdd={canEdit || assigned} canDeleteAny={owner || task.isPrivate} />
          {canTrack && <TaskTime task={task} />}
          <StageTimes task={task} project={project} />
          <Feed task={task} />
        </div>
        {ask}
        {finding && (
          <FindTask
            title={finding === "parent" ? "Make it a subtask of" : "Merge into"}
            note={finding === "merge" ? "Its description, checklist, tags and people move to the task you choose. This one goes to the trash; its comments stay with it." : undefined}
            skip={[task.id, ...family.map((item) => item.id)]}
            only={(item) => canEditTask(user, item, workspace.employerId) && item.isPrivate === task.isPrivate}
            onClose={() => setFinding(null)}
            onPick={(other) => {
              setFinding(null);
              if (finding === "parent") saveTask(task, { parentId: other.id, projectId: other.projectId, sectionId: other.sectionId, ...(other.projectId === task.projectId ? {} : { stageId: "" }) }, `Now under ${other.title}.`);
              else
                run(
                  changeTask(app, other, {
                    description: [other.description, `${task.title}\n${task.description}`].filter(Boolean).join("\n\n").slice(0, 10000),
                    subtasks: [...(other.subtasks ?? []), ...(task.subtasks ?? [])].slice(0, 50),
                    tags: [...new Set([...(other.tags ?? []), ...(task.tags ?? [])])].slice(0, 10),
                    employeeIds: [...new Set([...other.employeeIds, ...task.employeeIds])],
                  }).then(async () => {
                    for (const child of tasks.filter((item) => item.parentId === task.id)) await changeTask(app, child, { parentId: other.id });
                    await changeTask(app, task, { status: "trashed", trashedFrom: task.status });
                    openTask(other.id);
                  }),
                  `Merged into ${other.title}.`,
                );
            }}
          />
        )}
      </section>
    </div>
  );
}

// Finds one task by name or ID.
export function FindTask({ title, note, skip = [], only = () => true, onPick, onClose }: { title: string; note?: string; skip?: string[]; only?: (task: Task) => boolean; onPick: (task: Task) => void; onClose: () => void }) {
  const { tasks, projects } = useApp();
  const [text, setText] = useState("");
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const found = tasks.filter((task) => !skip.includes(task.id) && only(task) && words.every((word) => `${task.title} ${task.id.slice(0, 8)}`.toLowerCase().includes(word.replace(/^#/, "")))).slice(0, 20);
  return (
    <Modal title={title} subtitle={note} onClose={onClose}>
      <input type="search" aria-label="Find a task" placeholder="Task name or ID" value={text} onChange={(event) => setText(event.target.value)} />
      <ul className="search-results">
        {found.map((task) => (
          <li key={task.id}>
            <button type="button" onClick={() => onPick(task)}>
              <span>{task.title}</span>
              <small>{projects.find((project) => project.id === task.projectId)?.name}</small>
            </button>
          </li>
        ))}
        {!found.length && <li className="muted">Nothing found.</li>}
      </ul>
    </Modal>
  );
}

function EditForm({ task, onDone }: { task: Task; onDone: () => void }) {
  const { writeTask } = useApp();
  const [before] = useState(task); // as it was when editing began
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const title = field(form, "title");
    if (!title) throw new Error("Add a task name.");
    const change = editedFields(before, { title, description: field(form, "description"), tags: readTags(field(form, "tags")) }, task);
    if (Object.keys(change).length) await writeTask(task, change);
    onDone();
  }, "Could not save the task.");
  return (
    <form className="stack" onSubmit={onSubmit}>
      <input name="title" aria-label="Task name" defaultValue={task.title} maxLength={200} required />
      <RichEditor name="description" defaultValue={task.description} placeholder="Description" maxLength={10000} rows={7} />
      <input name="tags" aria-label="Tags, separated by commas" placeholder="Tags, separated by commas" defaultValue={(task.tags ?? []).join(", ")} maxLength={300} />
      {error}
      <div className="confirm-actions">
        <button className="secondary-button" type="button" onClick={onDone}>
          Cancel
        </button>
        <button className="primary-button" type="submit" disabled={busy}>
          Save
        </button>
      </div>
    </form>
  );
}

function TaskLine({ task, children }: { task: Task; children?: React.ReactNode }) {
  const { openTask } = useApp();
  return (
    <li>
      <span className="task-line">
        <StatusPick task={task} />
        <button className={task.status === "completed" ? "done" : ""} type="button" onClick={() => openTask(task.id)}>
          {task.title}
        </button>
      </span>
      <span className="task-line">
        {task.dueDate && <small className={isOverdue(task) ? "overdue" : ""}>{formatDate(task.dueDate)}</small>}
        <People ids={task.employeeIds} max={3} />
        {children}
      </span>
    </li>
  );
}

// Real tasks of their own, with people, dates and their own subtasks.
function Subtasks({ task, canAdd }: { task: Task; canAdd: boolean }) {
  const app = useApp();
  const { user, workspace, tasks, run } = app;
  const items = sortTasks(tasks.filter((item) => item.parentId === task.id), "manual");
  const all = [task, ...descendants(task.id, tasks)];
  const sum = (key: "estimate" | "points") => all.reduce((total, item) => total + (item[key] ?? 0), 0);
  const totals = items.length ? [sum("estimate") && `${hours(sum("estimate"))} in all`, sum("points") && plural(sum("points"), "point")].filter(Boolean).join(", ") : "";
  return (
    <>
      <h3>
        Subtasks {items.length > 0 && <small>{`${items.filter((item) => item.status === "completed").length}/${items.length}${totals ? ` · ${totals}` : ""}`}</small>}
      </h3>
      <ul className="subtasks">
        {items.map((item) => (
          <TaskLine task={item} key={item.id} />
        ))}
      </ul>
      {canAdd && task.status !== "trashed" && (
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            const title = field(new FormData(event.currentTarget), "title");
            if (!title) return;
            event.currentTarget.reset();
            const { projectId, sectionId, isPrivate } = task;
            // An employee may only add work for themselves.
            const employeeIds = canEditTask(user, task, workspace.employerId) && task.employeeIds.length ? task.employeeIds : [user.id];
            run(addTasks(app, [newTask(app, { title, projectId, sectionId, isPrivate, employeeIds, parentId: task.id })]));
          }}
        >
          <input name="title" placeholder="Add a subtask" aria-label="Add a subtask" maxLength={200} required />
          <button className="secondary-button" type="submit">
            Add
          </button>
        </form>
      )}
    </>
  );
}

// Which tasks must be finished first, which wait for this one, and which simply belong together.
function Links({ task, canEdit }: { task: Task; canEdit: boolean }) {
  const { user, workspace, tasks, run, saveTask } = useApp();
  const [adding, setAdding] = useState<"waits" | "blocks" | "link" | null>(null);
  if (task.isPrivate) return null;
  const waits = tasks.filter((item) => (task.blockedBy ?? []).includes(item.id));
  const blocks = blocking(task, tasks);
  const linked = tasks.filter((item) => (task.linkIds ?? []).includes(item.id) || (item.linkIds ?? []).includes(task.id));
  const wait = (waiting: Task, blocker: Task) => {
    if (makesLoop(waiting.id, blocker.id, tasks)) run(Promise.reject(new Error("These tasks would wait for each other.")));
    else saveTask(waiting, { blockedBy: [...(waiting.blockedBy ?? []), blocker.id] });
  };
  const remove = (label: string, action: () => void) =>
    canEdit && (
      <button className="row-action" type="button" aria-label={label} title="Remove" onClick={action}>
        <X size={14} />
      </button>
    );
  const group = (name: string, items: Task[], line: (item: Task) => React.ReactNode) =>
    items.length > 0 && (
      <>
        <h4>{name}</h4>
        <ul className="subtasks">
          {items.map((item) => (
            <TaskLine task={item} key={item.id}>
              {line(item)}
            </TaskLine>
          ))}
        </ul>
      </>
    );
  if (!canEdit && !waits.length && !blocks.length && !linked.length) return null;
  return (
    <>
      <h3>Relationships</h3>
      {group("Waiting on", waits, (item) => remove(`Stop waiting for ${item.title}`, () => saveTask(task, { blockedBy: (task.blockedBy ?? []).filter((id) => id !== item.id) })))}
      {group("Blocking", blocks, (item) => canEditTask(user, item, workspace.employerId) && remove(`${item.title} no longer waits`, () => saveTask(item, { blockedBy: (item.blockedBy ?? []).filter((id) => id !== task.id) })))}
      {group("Linked", linked, (item) =>
        remove(`Unlink ${item.title}`, () => {
          if ((task.linkIds ?? []).includes(item.id)) saveTask(task, { linkIds: (task.linkIds ?? []).filter((id) => id !== item.id) });
          else saveTask(item, { linkIds: (item.linkIds ?? []).filter((id) => id !== task.id) });
        }),
      )}
      {canEdit && (
        <div className="page-actions">
          <button className="secondary-button" type="button" onClick={() => setAdding("waits")}>
            Waiting on
          </button>
          <button className="secondary-button" type="button" onClick={() => setAdding("blocks")}>
            Blocking
          </button>
          <button className="secondary-button" type="button" onClick={() => setAdding("link")}>
            Link a task
          </button>
        </div>
      )}
      {adding && (
        <FindTask
          title={{ waits: "This task waits for", blocks: "This task blocks", link: "Link a task" }[adding]}
          skip={[task.id, ...(adding === "waits" ? waits : adding === "blocks" ? blocks : linked).map((item) => item.id)]}
          only={(item) => !item.isPrivate && (adding !== "blocks" || canEditTask(user, item, workspace.employerId))}
          onClose={() => setAdding(null)}
          onPick={(other) => {
            setAdding(null);
            if (adding === "waits") wait(task, other);
            else if (adding === "blocks") wait(other, task);
            else saveTask(task, { linkIds: [...(task.linkIds ?? []), other.id] });
          }}
        />
      )}
    </>
  );
}

function StageTimes({ task, project }: { task: Task; project?: Project }) {
  const spent = timeInStages(task, project);
  const rows = columnsFor([task], project).filter((stage) => (spent[stage.id] ?? 0) >= 60_000);
  if (!rows.length) return null;
  return (
    <details className="stage-times">
      <summary>Time in status</summary>
      <dl className="facts">
        {rows.map((stage) => (
          <div className="fact-row" key={stage.id}>
            <dt>{stage.name}</dt>
            <dd>{days(spent[stage.id])}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function TaskTime({ task }: { task: Task }) {
  const { who, manager, nameOf } = useApp();
  const { data } = useWatch<TimeEntry[]>((onData, onError) => watchTaskTime(who, manager, task.id, onData, onError), task.id);
  const total = (data ?? []).reduce((sum, entry) => sum + entry.minutes, 0);
  return (
    <>
      <h3>
        Time {(total > 0 || Boolean(task.estimate)) && <small className={task.estimate && total > task.estimate ? "overdue" : ""}>{`${hours(total)} logged${task.estimate ? ` of ${hours(task.estimate)}` : ""}`}</small>}
      </h3>
      {data && data.length > 0 && (
        <ul className="subtasks">
          {[...data].sort((a, b) => b.createdAt - a.createdAt).slice(0, 8).map((entry) => (
            <li key={entry.id}>
              <span>
                {nameOf(entry.by)} <small>{[formatDate(entry.date), entry.note, entry.billable && "billable"].filter(Boolean).join(" · ")}</small>
              </span>
              <span>{hours(entry.minutes)}</span>
            </li>
          ))}
        </ul>
      )}
      <LogTime task={task} />
    </>
  );
}

// shortcut: the whole list is saved at once, so two people ticking in the same second can undo each other's tick.
function Checklist({ task, canEdit }: { task: Task; canEdit: boolean }) {
  const { saveTask } = useApp();
  const items = task.subtasks ?? [];
  const save = (subtasks: Task["subtasks"]) => saveTask(task, { subtasks });
  return (
    <>
      <h3>
        Checklist {items.length > 0 && <small>{`${items.filter((item) => item.done).length}/${items.length}`}</small>}
      </h3>
      <ul className="subtasks">
        {items.map((item) => (
          <li key={item.id}>
            <label className="check">
              <input
                type="checkbox"
                checked={item.done}
                disabled={!canEdit}
                onChange={(event) => save(items.map((other) => (other.id === item.id ? { ...other, done: event.target.checked } : other)))}
              />
              <span className={item.done ? "done" : ""}>{item.title}</span>
            </label>
            {canEdit && (
              <button className="row-action" type="button" aria-label={`Remove ${item.title}`} onClick={() => save(items.filter((other) => other.id !== item.id))}>
                <X size={14} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && items.length < 50 && (
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            const title = field(new FormData(event.currentTarget), "subtask");
            if (!title) return;
            save([...items, { id: newId(), title, done: false }]);
            event.currentTarget.reset();
          }}
        >
          <input name="subtask" placeholder="Add a step" aria-label="Add a step" maxLength={200} required />
          <button className="secondary-button" type="submit">
            Add
          </button>
        </form>
      )}
    </>
  );
}

function LogTime({ task }: { task: Task }) {
  const { who } = useApp();
  const [saved, setSaved] = useState("");
  const { busy, error, onSubmit } = useSubmit(async (form, element) => {
    const minutes = Math.round(Number(form.get("hours") || 0) * 60 + Number(form.get("minutes") || 0));
    if (!(minutes > 0 && minutes <= 1440)) throw new Error("Enter the time, up to 24 hours.");
    await addTime(who, { taskId: task.id, taskTitle: task.title, projectId: task.projectId, minutes, date: field(form, "date"), note: field(form, "note"), billable: form.get("billable") === "on" });
    setSaved(`${hours(minutes)} saved. See Time.`);
    element.reset();
  }, "Could not save the time.");
  return (
    <>
      <form className="inline-form" onSubmit={onSubmit}>
        <input name="hours" type="number" min={0} max={24} step={1} placeholder="Hours" aria-label="Hours" />
        <input name="minutes" type="number" min={0} max={59} step={1} placeholder="Minutes" aria-label="Minutes" />
        <input name="date" type="date" defaultValue={today()} max={today()} aria-label="Day" required />
        <input name="note" placeholder="Note" aria-label="Note" maxLength={500} />
        <label className="check">
          <input name="billable" type="checkbox" />
          Billable
        </label>
        <button className="secondary-button" type="submit" disabled={busy}>
          Log time
        </button>
      </form>
      {error}
      {saved && <p role="status">{saved}</p>}
    </>
  );
}

function CommentForm({ item, taskId, onDone }: { item: FeedItem; taskId: string; onDone: () => void }) {
  const { who } = useApp();
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const text = field(form, "text");
    if (!text) throw new Error("Write something, or delete the comment.");
    await editComment(who, taskId, item.id, text);
    onDone();
  }, "Could not save the comment.");
  return (
    <form className="stack" onSubmit={onSubmit}>
      <textarea name="text" aria-label="Edit comment" defaultValue={item.text} rows={3} maxLength={5000} required />
      {error}
      <div className="page-actions">
        <button className="secondary-button" type="submit" disabled={busy}>
          Save
        </button>
        <button className="link-button" type="button" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Feed({ task }: { task: Task }) {
  const app = useApp();
  const { user, who, lookup, nameOf, run } = app;
  const team = useTeam();
  const { data: items, error: loadError } = useWatch<FeedItem[]>((onData, onError) => watchFeed(who.ws, task.id, onData, onError), task.id);
  const [all, setAll] = useState(true);
  const [replyTo, setReplyTo] = useState<FeedItem | null>(null);
  const { busy, error, onSubmit } = useSubmit(async (form, element) => {
    const text = field(form, "comment");
    if (!text) return;
    await addComment(who, task, text, { replyTo: replyTo?.id, assignedTo: field(form, "assignedTo"), mentioned: mentioned(text, team) });
    element.reset();
    setReplyTo(null);
    run(automate(app, "comment", task));
  }, "Could not save the comment.");
  const list = items ?? [];
  const known = new Set(list.map((item) => item.id));
  const shown = list.filter((item) => (all || item.kind === "comment") && !(item.replyTo && known.has(item.replyTo)));
  const openItems = list.filter((item) => item.assignedTo && !item.resolved).length;
  return (
    <>
      <div className="feed-head">
        <h3>Comments and history {openItems > 0 && <small className="overdue">{openItems} to act on</small>}</h3>
        <label className="check">
          <input type="checkbox" checked={all} onChange={(event) => setAll(event.target.checked)} />
          Show history
        </label>
      </div>
      {items ? (
        <ul className="feed">
          {!items.length && <li className="muted">Created by {nameOf(task.createdBy)}.</li>}
          {shown.map((item) =>
            item.kind === "event" ? (
              <li className="event" key={item.id}>
                {nameOf(item.by)} {item.text} <small>{timeAgo(item.createdAt)}</small>
              </li>
            ) : (
              <li key={item.id}>
                <Avatar person={lookup.get(item.by)} />
                <div>
                  <Comment item={item} task={task} onReply={() => setReplyTo(item)} />
                  {list
                    .filter((reply) => reply.replyTo === item.id)
                    .map((reply) => (
                      <div className="reply" key={reply.id}>
                        <Avatar person={lookup.get(reply.by)} />
                        <div>
                          <Comment item={reply} task={task} />
                        </div>
                      </div>
                    ))}
                </div>
              </li>
            ),
          )}
        </ul>
      ) : (
        <Loading error={loadError} />
      )}
      <form className="stack" onSubmit={onSubmit}>
        {replyTo && (
          <p className="muted">
            Replying to {nameOf(replyTo.by)}.{" "}
            <button className="link-button" type="button" onClick={() => setReplyTo(null)}>
              Cancel
            </button>
          </p>
        )}
        <RichEditor name="comment" placeholder="Write a comment. Type @ to mention someone" rows={3} maxLength={5000} required people={team.filter((person) => person.id !== user.id)} />
        {error}
        <div className="confirm-actions">
          {!task.isPrivate && (
            <select name="assignedTo" aria-label="Give this comment to someone" defaultValue="">
              <option value="">Nobody has to act</option>
              {team.map((person) => (
                <option value={person.id} key={person.id}>
                  {person.name} has to act
                </option>
              ))}
            </select>
          )}
          <button className="primary-button" type="submit" disabled={busy}>
            {replyTo ? "Reply" : "Comment"}
          </button>
        </div>
      </form>
    </>
  );
}

function Comment({ item, task, onReply }: { item: FeedItem; task: Task; onReply?: () => void }) {
  const { user, who, owner, nameOf, run, confirm } = useApp();
  const [editing, setEditing] = useState(false);
  return (
    <>
      <strong>{nameOf(item.by)}</strong> <small>{`${timeAgo(item.createdAt)}${item.edited ? ", edited" : ""}`}</small>
      {editing ? <CommentForm item={item} taskId={task.id} onDone={() => setEditing(false)} /> : <RichText text={item.text} />}
      {item.assignedTo && (
        <label className={`check assigned-comment ${item.resolved ? "done" : ""}`}>
          <input type="checkbox" checked={Boolean(item.resolved)} onChange={(event) => run(changeComment(who, task.id, item.id, { resolved: event.target.checked }))} />
          {item.resolved ? "Resolved" : `For ${nameOf(item.assignedTo)} to act on`}
        </label>
      )}
      {!editing && (
        <span className="page-actions comment-actions">
          <Reactions reactions={item.reactions} me={user.id} nameOf={nameOf} onChange={(reactions) => run(changeComment(who, task.id, item.id, { reactions }))} />
          {onReply && (
            <button className="link-button" type="button" onClick={onReply}>
              Reply
            </button>
          )}
          {item.by === user.id && (
            <button className="link-button" type="button" onClick={() => setEditing(true)}>
              Edit
            </button>
          )}
          {(item.by === user.id || owner) && (
            <button className="link-button" type="button" onClick={() => confirm("Delete comment", "Delete this comment?", () => run(deleteComment(who, task.id, item.id)))}>
              Delete
            </button>
          )}
        </span>
      )}
    </>
  );
}
