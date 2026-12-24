import { Check, Link2, Pencil, Trash2, X } from "lucide-react";
import { useState } from "react";
import { addComment, addTime, deleteComment, editComment, watchFeed } from "../services/workspace";
import { useApp } from "./AppContext";
import { AssigneePicker } from "./AssigneePicker";
import { DatePicker } from "./DatePicker";
import { Files } from "./files";
import type { FeedItem, Repeat, Task, TaskPriority, TaskStatus } from "./types";
import { Avatar, Loading, RichEditor, RichText, useDialog, useSubmit, useWatch } from "./ui";
import { canChangeStatus, canDeleteTask, canEditTask, canSetStatus, COLUMNS, editedFields, field, formatDate, hours, newId, readTags, REPEATS, timeAgo, today } from "./utils";

export function TaskDetail({ task, onClose }: { task: Task; onClose: () => void }) {
  const { user, workspace, projects, owner, lookup, nameOf, run, saveTask, askDeleteTask } = useApp();
  const [dateOpen, setDateOpen] = useState(false);
  const [assigneesOpen, setAssigneesOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const { card, close, backdrop, ask } = useDialog(onClose);
  const canEdit = canEditTask(user, task, workspace.employerId);
  const canWork = canChangeStatus(user, task, workspace.employerId);
  const project = projects.find((item) => item.id === task.projectId);
  const assigned = task.employeeIds.includes(user.id);
  return (
    <div className="task-detail-backdrop" {...backdrop}>
      <section className="task-detail-modal" role="dialog" aria-modal="true" aria-label={task.title} ref={card} tabIndex={-1}>
        <div className="task-detail-toolbar">
          <div className="page-actions">
            {task.status === "review" && canEdit ? (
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
          </div>
          <div className="page-actions">
            <button className="icon-button" type="button" title="Copy link" aria-label="Copy link" onClick={() => run(navigator.clipboard.writeText(window.location.href), "Link copied.")}>
              <Link2 size={17} />
            </button>
            {canDeleteTask(user, task) && (
              <button className="icon-button" type="button" title="Delete task" aria-label="Delete task" onClick={() => askDeleteTask(task)}>
                <Trash2 size={17} />
              </button>
            )}
            <button className="icon-button" type="button" onClick={close} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>
        {task.isPrivate && <div className="private-strip">Only you can see this task.</div>}
        <div className="task-detail-content">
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
              {task.description ? <RichText text={task.description} /> : <p>No description.</p>}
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
            <label>
              Status
              <select value={task.status} disabled={!canWork} onChange={(event) => saveTask(task, { status: event.target.value as TaskStatus })}>
                {COLUMNS.map((column) => (
                  <option value={column.status} key={column.status} disabled={!canSetStatus(user, task, workspace.employerId, column.status)}>
                    {column.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Priority
              <select value={task.priority} disabled={!canEdit} onChange={(event) => saveTask(task, { priority: event.target.value as TaskPriority })}>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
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
            {!task.isPrivate && (
              <>
                <label>
                  Project
                  <select value={project ? task.projectId : ""} disabled={!canEdit} onChange={(event) => saveTask(task, { projectId: event.target.value, sectionId: "" })}>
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
                {canEdit && (
                  <button className="link-button" type="button" aria-expanded={assigneesOpen} onClick={() => setAssigneesOpen((value) => !value)}>
                    {assigneesOpen ? "Done" : "Change people"}
                  </button>
                )}
              </div>
              {assigneesOpen && (
                <AssigneePicker selectedIds={task.employeeIds} setSelectedIds={(employeeIds) => employeeIds.length && saveTask(task, { employeeIds })} />
              )}
            </>
          )}
          <Subtasks task={task} canEdit={canWork} />
          <h3>Files</h3>
          <Files owner="tasks" id={task.id} canAdd={canEdit || assigned} canDeleteAny={owner || task.isPrivate} />
          {assigned && !task.isPrivate && <LogTime task={task} />}
          <Feed task={task} />
        </div>
        {ask}
      </section>
    </div>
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

// shortcut: the whole list is saved at once, so two people ticking in the same second can undo each other's tick.
function Subtasks({ task, canEdit }: { task: Task; canEdit: boolean }) {
  const { saveTask } = useApp();
  const items = task.subtasks ?? [];
  const save = (subtasks: Task["subtasks"]) => saveTask(task, { subtasks });
  return (
    <>
      <h3>
        Subtasks {items.length > 0 && <small>{`${items.filter((item) => item.done).length}/${items.length}`}</small>}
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
          <input name="subtask" placeholder="Add a subtask" aria-label="Add a subtask" maxLength={200} />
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
    await addTime(who, { taskId: task.id, taskTitle: task.title, projectId: task.projectId, minutes, date: field(form, "date"), note: field(form, "note") });
    setSaved(`${hours(minutes)} saved. See Time.`);
    element.reset();
  }, "Could not save the time.");
  return (
    <>
      <h3>Log time</h3>
      <form className="inline-form" onSubmit={onSubmit}>
        <input name="hours" type="number" min={0} max={24} step={1} placeholder="Hours" aria-label="Hours" />
        <input name="minutes" type="number" min={0} max={59} step={1} placeholder="Minutes" aria-label="Minutes" />
        <input name="date" type="date" defaultValue={today()} max={today()} aria-label="Day" required />
        <input name="note" placeholder="Note" aria-label="Note" maxLength={500} />
        <button className="secondary-button" type="submit" disabled={busy}>
          Save time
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
  const { user, who, owner, lookup, nameOf, run, confirm } = useApp();
  const { data: items, error: loadError } = useWatch<FeedItem[]>((onData, onError) => watchFeed(who.ws, task.id, onData, onError), task.id);
  const [all, setAll] = useState(true);
  const [editingId, setEditingId] = useState("");
  const { busy, error, onSubmit } = useSubmit(async (form, element) => {
    const text = field(form, "comment");
    if (!text) return;
    await addComment(who, task, text);
    element.reset();
  }, "Could not save the comment.");
  const shown = (items ?? []).filter((item) => all || item.kind === "comment");
  return (
    <>
      <div className="feed-head">
        <h3>Comments and history</h3>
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
                  <strong>{nameOf(item.by)}</strong> <small>{`${timeAgo(item.createdAt)}${item.edited ? ", edited" : ""}`}</small>
                  {editingId === item.id ? (
                    <CommentForm item={item} taskId={task.id} onDone={() => setEditingId("")} />
                  ) : (
                    <RichText text={item.text} />
                  )}
                  {editingId !== item.id && (
                    <span className="page-actions">
                      {item.by === user.id && (
                        <button className="link-button" type="button" onClick={() => setEditingId(item.id)}>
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
                </div>
              </li>
            ),
          )}
        </ul>
      ) : (
        <Loading error={loadError} />
      )}
      <form className="stack" onSubmit={onSubmit}>
        <RichEditor name="comment" placeholder="Write a comment" rows={3} maxLength={5000} />
        {error}
        <div className="confirm-actions">
          <button className="primary-button" type="submit" disabled={busy}>
            Comment
          </button>
        </div>
      </form>
    </>
  );
}
