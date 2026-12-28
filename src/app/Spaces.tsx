// Spaces with their folders, and the windows that set up a project: statuses, custom fields, import. Also reminders and the trash.
import { ArrowDown, ArrowUp, FolderKanban, Pencil, Plus, X } from "lucide-react";
import { useState } from "react";
import { changeItem, deleteItem, deleteTask, saveItem, updateProject, watchTrash } from "../services/workspace";
import { addTasks, newTask } from "./actions";
import { turnAlerts } from "./alerts";
import { useApp } from "./AppContext";
import { type DialogProps, RowsField } from "./Dialogs";
import { QuickInput, Star } from "./pickers";
import { go, routeHash } from "./route";
import type { Field, Project, Space, Stage, Task, TaskStatus } from "./types";
import { Loading, Modal, PageHead, useSubmit, useWatch } from "./ui";
import { COLORS, COLUMNS, field, newId, plural, timeAgo } from "./utils";
import { FIELD_TYPES, fieldsFor, importRows, parseCsv, stagesOf, toStage, firstStage } from "./work";
import { TaskViews } from "./views";

export const TONES = ["Green", "Purple", "Charcoal", "Mint", "Lilac"];

export function SpacePage({ id, tab }: { id: string; tab: string }) {
  const { spaces, projects, tasks, manager, open } = useApp();
  const all = id === "all";
  const space = spaces.find((item) => item.id === id);
  if (!all && !space) return <div className="empty-state">This space does not exist any more.</div>;
  const own = projects.filter((project) => !project.archived && (all || project.spaceId === id));
  const ids = new Set(own.map((project) => project.id));
  return (
    <>
      <PageHead title={space?.name ?? "Everything"} note={all ? "All shared work in one place." : plural(own.length, "project")}>
        <Star id={`space/${id}`} name={space?.name ?? "Everything"} />
        {manager && space && (
          <button className="secondary-button" type="button" onClick={() => open({ kind: "space", space })}>
            <Pencil size={15} />
            Edit space
          </button>
        )}
        {manager && (
          <button className="primary-button" type="button" onClick={() => open({ kind: "project", spaceId: space?.id })}>
            <Plus size={16} />
            New project
          </button>
        )}
      </PageHead>
      {space && own.length > 0 && (
        <div className="space-projects">
          {own.map((project) => (
            <a className="chip" href={routeHash({ page: "project", id: project.id })} key={project.id}>
              <FolderKanban size={13} /> {project.name}
            </a>
          ))}
        </div>
      )}
      <TaskViews page="space" id={id} tab={tab} tasks={tasks.filter((task) => !task.isPrivate && ids.has(task.projectId))} projects={own} />
    </>
  );
}

export function SpaceDialog({ space, onClose, onDone }: DialogProps & { space?: Space }) {
  const { who, projects, owner, confirm, run } = useApp();
  const [folders, setFolders] = useState<Record<string, string>[]>(space?.folders ?? []);
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "name");
    if (!name) throw new Error("Add a name.");
    const id = space?.id ?? newId();
    const next = folders.filter((folder) => folder.name.trim()).map((folder) => ({ id: folder.id || newId(), name: folder.name.trim().slice(0, 80) }));
    await saveItem(who, "spaces", { ...space, id, name, tone: Number(form.get("tone")), folders: next, createdAt: space?.createdAt ?? Date.now() } as Space);
    onDone("Space saved.");
    if (!space) go({ page: "space", id });
  }, "Could not save the space.");
  return (
    <Modal title={space ? "Edit space" : "New space"} subtitle="A space holds the projects of one team, client group or kind of work." onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <input name="name" placeholder="Space name" aria-label="Space name" defaultValue={space?.name} maxLength={80} required />
        <label>
          Colour
          <ToneSelect name="tone" defaultValue={space?.tone ?? 0} />
        </label>
        <RowsField title="Folders" columns={[{ key: "name", label: "Folder name" }]} rows={folders} onChange={setFolders} />
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          Save space
        </button>
        {space && owner && (
          <button
            className="link-button danger"
            type="button"
            onClick={() =>
              confirm("Delete space", `Delete the space ${space.name}? Its projects stay and move to the main list.`, () => {
                onClose();
                go({ page: "home" });
                run(
                  Promise.all(projects.filter((project) => project.spaceId === space.id).map((project) => updateProject(who, project.id, { spaceId: "", folderId: "" }))).then(() => deleteItem(who, "spaces", space.id)),
                  "Space deleted.",
                );
              })
            }
          >
            Delete space
          </button>
        )}
      </form>
    </Modal>
  );
}
const ToneSelect = (props: React.ComponentProps<"select">) => (
  <select {...props}>
    {TONES.slice(0, COLORS.length).map((name, tone) => (
      <option value={tone} key={name}>
        {name}
      </option>
    ))}
  </select>
);

// A project's own statuses. Each belongs to one of the four steps the reports and approvals work with.
export function StagesDialog({ project, onClose, onDone }: DialogProps & { project: Project }) {
  const { who, projects } = useApp();
  const [stages, setStages] = useState<Stage[]>(() => stagesOf(project));
  const set = (index: number, part: Partial<Stage>) => setStages((list) => list.map((stage, at) => (at === index ? { ...stage, ...part } : stage)));
  const swap = (index: number, other: number) => setStages((list) => list.map((stage, at) => (at === index ? list[other] : at === other ? list[index] : stage)));
  const others = projects.filter((item) => item.id !== project.id && item.stages?.length);
  const { busy, error, onSubmit } = useSubmit(async () => {
    const next = stages.map((stage) => ({ ...stage, name: stage.name.trim() }));
    if (next.some((stage) => !stage.name)) throw new Error("Every status needs a name.");
    for (const group of ["assigned", "completed"] as TaskStatus[])
      if (!next.some((stage) => stage.group === group)) throw new Error(`Keep at least one status of the kind ${group === "assigned" ? "Not started" : "Done"}.`);
    await updateProject(who, project.id, { stages: next }, `Changed the statuses of "${project.name}"`);
    onDone("Statuses saved.");
  }, "Could not save the statuses.");
  return (
    <Modal title="Statuses" subtitle={`For ${project.name}. A limit warns on the board when a column gets too full.`} className="wide" onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        {others.length > 0 && (
          <label>
            Copy from another project
            <select value="" onChange={(event) => setStages(stagesOf(projects.find((item) => item.id === event.target.value)))}>
              <option value="">Choose a project</option>
              {others.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <ul className="stage-rows">
          {stages.map((stage, index) => (
            <li key={stage.id}>
              <span className={`group-dot tone-${stage.tone}`} />
              <input aria-label={`Status ${index + 1}`} value={stage.name} maxLength={40} onChange={(event) => set(index, { name: event.target.value })} />
              <select aria-label={`Kind of ${stage.name}`} value={stage.group} onChange={(event) => set(index, { group: event.target.value as TaskStatus })}>
                <option value="assigned">Not started</option>
                <option value="ongoing">Active</option>
                <option value="review">Waiting for approval</option>
                <option value="completed">Done</option>
              </select>
              <ToneSelect aria-label={`Colour of ${stage.name}`} value={stage.tone} onChange={(event) => set(index, { tone: Number(event.target.value) })} />
              <input type="number" min={0} max={999} aria-label={`Limit of ${stage.name}`} placeholder="Limit" value={stage.limit || ""} onChange={(event) => set(index, { limit: Number(event.target.value) })} />
              <button className="row-action" type="button" aria-label={`Move ${stage.name} up`} disabled={!index} onClick={() => swap(index, index - 1)}>
                <ArrowUp size={15} />
              </button>
              <button className="row-action" type="button" aria-label={`Move ${stage.name} down`} disabled={index === stages.length - 1} onClick={() => swap(index, index + 1)}>
                <ArrowDown size={15} />
              </button>
              <button className="row-action" type="button" aria-label={`Remove ${stage.name}`} onClick={() => setStages((list) => list.filter((_, at) => at !== index))}>
                <X size={15} />
              </button>
            </li>
          ))}
        </ul>
        {stages.length < 30 && (
          <button className="link-button" type="button" onClick={() => setStages((list) => [...list, { id: newId(), name: "", tone: list.length % TONES.length, group: "ongoing" }])}>
            Add a status
          </button>
        )}
        <p className="muted">Tasks in a removed status go to the first one of the same kind.</p>
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          Save statuses
        </button>
      </form>
    </Modal>
  );
}

const toOptions = (text: string, before: Field["options"] = []) =>
  [...new Set(text.split(",").map((name) => name.trim().slice(0, 60)).filter(Boolean))].slice(0, 50).map((name) => before.find((option) => option.name === name) ?? { id: newId(), name });
export function FieldsDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { who, fields, projects, confirm, run } = useApp();
  const [type, setType] = useState<Field["type"]>("text");
  const project = projects.find((item) => item.id === projectId);
  const own = projectId ? fieldsFor(fields, projectId) : fields;
  const { busy, error, onSubmit } = useSubmit(async (form, element) => {
    const name = field(form, "name");
    if (!name) throw new Error("Add a name.");
    if (fields.some((item) => item.name.toLowerCase() === name.toLowerCase() && (!item.projectIds.length || !projectId || item.projectIds.includes(projectId)))) throw new Error("There is already a field with this name.");
    const options = toOptions(field(form, "options"));
    if ((type === "dropdown" || type === "labels") && !options.length) throw new Error("Add the choices, separated by commas.");
    if (type === "formula" && !field(form, "formula")) throw new Error("Write the formula.");
    await saveItem(who, "fields", { id: newId(), name, type, projectIds: projectId && form.get("everywhere") !== "on" ? [projectId] : [], createdAt: Date.now(), ...(options.length ? { options } : {}), ...(type === "formula" ? { formula: field(form, "formula").slice(0, 500) } : {}) } as Field);
    element.reset();
    setType("text");
  }, "Could not add the field.");
  return (
    <Modal title="Custom fields" subtitle={project ? `For ${project.name}` : "For every project"} className="wide" onClose={onClose}>
      <ul className="subtasks field-rows">
        {own.map((item) => (
          <li key={item.id}>
            <QuickInput label={`Name of ${item.name}`} value={item.name} maxLength={80} onSave={(name) => name && run(changeItem(who, "fields", item.id, { name }), "Field saved.")} />
            {item.options ? (
              <QuickInput label={`Choices of ${item.name}`} value={item.options.map((option) => option.name).join(", ")} maxLength={2000} onSave={(text) => toOptions(text).length && run(changeItem(who, "fields", item.id, { options: toOptions(text, item.options) }), "Choices saved.")} />
            ) : item.type === "formula" ? (
              <QuickInput label={`Formula of ${item.name}`} value={item.formula ?? ""} maxLength={500} onSave={(formula) => run(changeItem(who, "fields", item.id, { formula }), "Formula saved.")} />
            ) : (
              <span />
            )}
            <small>
              {FIELD_TYPES.find((option) => option.value === item.type)?.label}
              {item.projectIds.length ? "" : ", every project"}
            </small>
            <button className="row-action" type="button" aria-label={`Delete ${item.name}`} onClick={() => confirm("Delete field", `Delete the field ${item.name}? What was filled in is no longer shown anywhere.`, () => run(deleteItem(who, "fields", item.id), "Field deleted."))}>
              <X size={15} />
            </button>
          </li>
        ))}
        {!own.length && <li className="muted">No fields yet.</li>}
      </ul>
      <form className="stack" onSubmit={onSubmit}>
        <h3>Add a field</h3>
        <div className="form-grid">
          <label>
            Name
            <input name="name" maxLength={80} required />
          </label>
          <label>
            Kind
            <select value={type} onChange={(event) => setType(event.target.value as Field["type"])}>
              {FIELD_TYPES.map((option) => (
                <option value={option.value} key={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {(type === "dropdown" || type === "labels") && <input name="options" placeholder="Choices, separated by commas" aria-label="Choices, separated by commas" maxLength={2000} />}
        {type === "formula" && (
          <label>
            Formula. Write field names in curly brackets; Estimate (hours) and Points also work
            <input name="formula" placeholder="({Price} - {Cost}) * 2" maxLength={500} />
          </label>
        )}
        {projectId && (
          <label className="check">
            <input name="everywhere" type="checkbox" />
            Use it in every project
          </label>
        )}
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          Add field
        </button>
      </form>
    </Modal>
  );
}

export function ImportDialog({ project, onClose, onDone }: DialogProps & { project: Project }) {
  const app = useApp();
  const { people } = app;
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) throw new Error("Choose a CSV file.");
    if (file.size > 3_000_000) throw new Error("This file is too big. Split it into parts under 3 MB.");
    const rows = importRows(parseCsv(await file.text()));
    if (!rows.length) throw new Error("No tasks found in this file.");
    if (rows.length > 500) throw new Error(`This file has ${rows.length} tasks. Import at most 500 at once.`);
    const unknown = new Set<string>();
    const now = Date.now();
    const tasks = rows.map(({ people: names, status, ...row }, index) => {
      const employeeIds = names.flatMap((name) => {
        const person = people.find((item) => item.active !== false && [item.name, item.email].some((value) => value.toLowerCase() === name.toLowerCase()));
        if (!person) unknown.add(name);
        return person?.id ?? [];
      });
      return newTask(app, { ...row, ...toStage(firstStage(project, status)), employeeIds: [...new Set(employeeIds)], projectId: project.id, createdAt: now + index, ...(status === "completed" ? { completedAt: now } : {}), ...(row.assignedDate && row.dueDate && row.dueDate < row.assignedDate ? { assignedDate: row.dueDate } : {}) });
    });
    await addTasks(app, tasks);
    onDone(`${plural(tasks.length, "task")} imported.${unknown.size ? ` Not in the team, so not assigned: ${[...unknown].slice(0, 5).join(", ")}.` : ""}`);
  }, "Could not import this file.");
  return (
    <Modal title="Import tasks" subtitle={`Into ${project.name}. From ClickUp, Asana, Trello, Excel or Google Sheets, saved as CSV.`} onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <input name="file" type="file" accept=".csv,text/csv" aria-label="CSV file" required />
        <p className="muted">The first line names the columns: Task name, Description, Status, Priority, Assignees, Start date, Due date, Tags. Only Task name is needed. People get an inbox message for each task they receive.</p>
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          {busy ? "Importing..." : "Import"}
        </button>
      </form>
    </Modal>
  );
}

export function ReminderDialog({ taskId = "", text = "", onClose, onDone }: DialogProps & { taskId?: string; text?: string }) {
  const { who } = useApp();
  const [soon] = useState(() => {
    const date = new Date(Date.now() + 3_600_000);
    date.setMinutes(0, 0, 0);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const at = new Date(field(form, "at")).getTime();
    if (!field(form, "text") || Number.isNaN(at)) throw new Error("Write what and when.");
    if ("Notification" in window && Notification.permission === "default") void turnAlerts(true);
    await saveItem(who, "reminders", { id: newId(), text: field(form, "text"), at, taskId, by: who.id, createdAt: Date.now() } as never);
    onDone("Reminder set.");
  }, "Could not set the reminder.");
  return (
    <Modal title="Remind me" subtitle="It shows in your inbox, and on your desktop while OperionOS is open." onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <input name="text" placeholder="What about?" aria-label="What about" defaultValue={text} maxLength={300} required />
        <label>
          When
          <input name="at" type="datetime-local" defaultValue={soon} required />
        </label>
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          Set reminder
        </button>
      </form>
    </Modal>
  );
}

export function Trash() {
  const { who, manager, owner, projects, nameOf, saveTask, openTask, confirm, run } = useApp();
  const { data, error } = useWatch<Task[]>((onData, onError) => watchTrash(who, manager, onData, onError), `trash${manager}`);
  if (!data) return <Loading error={error} />;
  const shared = data.filter((task) => !task.isPrivate);
  const canDelete = (task: Task) => owner || (task.isPrivate && task.createdBy === who.id);
  return (
    <>
      <PageHead title="Trash" note="Deleted tasks wait here until someone restores them or the owner deletes them for good.">
        {owner && shared.length > 0 && (
          <button
            className="danger-button"
            type="button"
            onClick={() =>
              confirm("Empty trash", `Delete ${plural(shared.length, "task")} for good, with comments and files? This cannot be undone.`, () =>
                run(
                  (async () => {
                    for (const task of shared) await deleteTask(who, task);
                  })(),
                  "Trash emptied.",
                ),
              )
            }
          >
            Empty trash
          </button>
        )}
      </PageHead>
      {data.length ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Project</th>
                <th>People</th>
                <th>Was</th>
                <th>Moved here</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.map((task) => (
                <tr key={task.id}>
                  <td>
                    <button className="link-button" type="button" onClick={() => openTask(task.id)}>
                      {task.title}
                    </button>
                  </td>
                  <td data-label="Project">{projects.find((project) => project.id === task.projectId)?.name ?? "–"}</td>
                  <td data-label="People">{task.employeeIds.map(nameOf).join(", ") || "–"}</td>
                  <td data-label="Was">{COLUMNS.find((column) => column.status === task.trashedFrom)?.title ?? "–"}</td>
                  <td data-label="Moved here">{task.updatedAt ? timeAgo(task.updatedAt) : ""}</td>
                  <td className="row-buttons">
                    <button className="secondary-button" type="button" onClick={() => saveTask(task, { status: task.trashedFrom ?? "assigned" }, "Restored.")}>
                      Restore
                    </button>
                    {canDelete(task) && (
                      <button type="button" aria-label={`Delete ${task.title} for good`} title="Delete for good" onClick={() => confirm("Delete for good", `Delete ${task.title}, with its comments and files? This cannot be undone.`, () => run(deleteTask(who, task), "Deleted."))}>
                        <X size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-state">The trash is empty.</div>
      )}
    </>
  );
}
