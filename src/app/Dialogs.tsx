import { Plus, UserPlus, X } from "lucide-react";
import { useState } from "react";
import { createInvitedUser } from "../services/firebaseAuth";
import { addMember, createProject, updateMember, updateProject, watchArticles, watchTemplates } from "../services/workspace";
import { addTasks, newTask } from "./actions";
import { useApp } from "./AppContext";
import { AssigneePicker } from "./AssigneePicker";
import { FILE_TYPES, readLink, readUpload } from "./files";
import { PriorityOptions, readMinutes } from "./pickers";
import { go, type Route } from "./route";
import { STARTER_TEMPLATES } from "./starterTemplates";
import type { Article, Project, Repeat, TaskPriority, TaskType, Template } from "./types";
import { Modal, PasswordField, RichEditor, useSubmit, useWatch } from "./ui";
import { COLORS, editedFields, field, newId, plural, readTags, REPEATS, tasksFromTemplate, today, whatsappLink } from "./utils";
import { TYPES } from "./work";

export type DialogProps = { onClose: () => void; onDone: (message: string) => void };

export function InviteDialog({ onClose, onDone }: DialogProps) {
  const { who, workspace, people } = useApp();
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "name");
    const designation = field(form, "designation");
    const phone = field(form, "phone");
    const email = field(form, "email").toLowerCase();
    if (!name) throw new Error("Add a name.");
    const known = people.find((person) => person.email === email);
    if (known && known.active !== false) throw new Error(`${known.name} is already in your team.`);
    if (known) {
      // Their login still exists, so give access back instead of making a new one.
      await updateMember(who, email, { name, designation, phone, role: "employee", active: true }, `Added ${name} back to the team`);
      onDone(`${name} is back on the team. Their old password still works.`);
      return;
    }
    await createInvitedUser(name, email, String(form.get("password")), (id) =>
      addMember(who, { id, name, email, phone, role: "employee", designation, workspaceId: workspace.id, companyName: workspace.companyName }),
    );
    onDone(`${name} has been added. Give them the email and password you set; they can change it in Settings.`);
  }, "Could not add this employee.");
  return (
    <Modal title="Add employee" onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <input name="name" placeholder="Employee name" aria-label="Employee name" maxLength={100} required />
        <input name="designation" placeholder="Designation" aria-label="Designation" maxLength={100} required />
        <input name="phone" type="tel" placeholder="WhatsApp number with country code (optional)" aria-label="WhatsApp number with country code" maxLength={30} />
        <input name="email" type="email" autoComplete="off" placeholder="Employee email" aria-label="Employee email" required />
        <PasswordField name="password" placeholder="First password" autoComplete="new-password" />
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          <UserPlus size={16} />
          Add employee
        </button>
      </form>
    </Modal>
  );
}

export function ProjectDialog({ project, clientId, templateId, spaceId, onClose, onDone }: DialogProps & { project?: Project; clientId?: string; templateId?: string; spaceId?: string }) {
  const { who, user, members, projects, clients, spaces } = useApp();
  const place = `${project?.spaceId ?? spaceId ?? ""}/${project?.folderId ?? ""}`;
  const { data: saved } = useWatch<Template[]>((onData, onError) => watchTemplates(who.ws, onData, onError), "templates");
  const templates = [...STARTER_TEMPLATES, ...(saved ?? [])];
  const [template, setTemplate] = useState(templateId ?? "");
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "name");
    if (!name) throw new Error("Add a project name first.");
    const client = clients.find((item) => item.id === field(form, "clientId"));
    const [inSpace = "", inFolder = ""] = field(form, "place").split("/");
    const start = field(form, "sprintStart");
    const end = field(form, "sprintEnd");
    if (Boolean(start) !== Boolean(end) || start > end) throw new Error("A sprint needs a first day and a later last day.");
    const details = {
      name,
      spaceId: inSpace,
      folderId: inFolder,
      sprint: start ? { start, end } : null,
      description: field(form, "description"),
      dueDate: field(form, "dueDate"),
      clientId: client?.id ?? "",
      clientName: client?.name ?? "",
    };
    if (project) {
      const live = projects.find((item) => item.id === project.id) ?? project;
      await updateProject(who, project.id, editedFields(project, details, live), `Changed the project "${name}"`);
      onDone("Project saved.");
      return;
    }
    const picked = form.getAll("file").filter((item): item is File => item instanceof File && item.size > 0);
    const link = field(form, "link");
    const files = [...(await Promise.all(picked.map(readUpload))), ...(link ? [readLink(link)] : [])];
    const plan = templates.find((item) => item.id === template);
    const { id, failed } = await createProject(who, { ...details, color: COLORS[projects.length % COLORS.length] }, files, (projectId) =>
      plan ? tasksFromTemplate(plan, { projectId, start: field(form, "start"), employeeId: field(form, "employeeId"), createdBy: user.id }) : [],
    );
    onDone(`${name} created${plan ? ` with ${plural(plan.tasks.length, "task")}` : ""}.${failed.length ? ` Not added: ${failed.join(", ")}. Try again under Files.` : ""}`);
    go({ page: "project", id });
  }, "Could not save the project.");
  return (
    <Modal title={project ? "Edit project" : "New project"} onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <input name="name" placeholder="Project name" aria-label="Project name" defaultValue={project?.name} maxLength={120} required />
        <textarea name="description" placeholder="What is this project about?" aria-label="Description" defaultValue={project?.description} rows={3} maxLength={5000} />
        <div className="form-grid">
          <label>
            Client
            <select name="clientId" defaultValue={project?.clientId ?? clientId ?? ""}>
              <option value="">No client</option>
              {clients.map((client) => (
                <option value={client.id} key={client.id}>
                  {client.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Due date
            <input name="dueDate" type="date" defaultValue={project?.dueDate} />
          </label>
          {spaces.length > 0 && (
            <label>
              Space
              <select name="place" defaultValue={place}>
                <option value="/">No space</option>
                {spaces.map((space) => (
                  <optgroup label={space.name} key={space.id}>
                    <option value={`${space.id}/`}>{space.name}</option>
                    {space.folders.map((folder) => (
                      <option value={`${space.id}/${folder.id}`} key={folder.id}>
                        {space.name} / {folder.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          )}
        </div>
        <details open={Boolean(project?.sprint)}>
          <summary>This project is a sprint</summary>
          <div className="form-grid">
            <label>
              First day
              <input name="sprintStart" type="date" defaultValue={project?.sprint?.start} />
            </label>
            <label>
              Last day
              <input name="sprintEnd" type="date" defaultValue={project?.sprint?.end} />
            </label>
          </div>
        </details>
        {!project && (
          <>
            <label>
              Start from a template
              <select value={template} onChange={(event) => setTemplate(event.target.value)}>
                <option value="">Empty project</option>
                {templates.map((item) => (
                  <option value={item.id} key={item.id}>
                    {item.name} ({plural(item.tasks.length, "task")})
                  </option>
                ))}
              </select>
            </label>
            {template && (
              <div className="form-grid">
                <label>
                  Work starts
                  <input name="start" type="date" defaultValue={today()} required />
                </label>
                <label>
                  Give all tasks to
                  <select name="employeeId" defaultValue={user.id}>
                    <option value={user.id}>{user.name}</option>
                    {members
                      .filter((member) => member.id !== user.id)
                      .map((member) => (
                        <option value={member.id} key={member.id}>
                          {member.name}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
            )}
            <div className="form-grid">
              <label>
                Files
                <input name="file" type="file" multiple accept={FILE_TYPES} />
              </label>
              <label>
                Link
                <input name="link" type="url" placeholder="https://" />
              </label>
            </div>
          </>
        )}
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          {project ? "Save project" : "Create project"}
        </button>
      </form>
    </Modal>
  );
}

export function TaskDialog({ projectId, parentId = "", dueDate: wanted, title: suggested, onClose, onDone }: DialogProps & { projectId: string | null | undefined; parentId?: string; dueDate?: string; title?: string }) {
  const app = useApp();
  const { user, projects, tasks } = app;
  const parent = tasks.find((task) => task.id === parentId);
  const [assigneeIds, setAssigneeIds] = useState<string[]>(parent?.employeeIds ?? []);
  const isPrivate = projectId === null;
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const title = field(form, "title");
    const assignedDate = field(form, "assignedDate");
    const dueDate = field(form, "dueDate");
    if (!title) throw new Error("Add a task name.");
    if (assignedDate && dueDate && dueDate < assignedDate) throw new Error("The due date is before the start date.");
    const repeat = field(form, "repeat") as Repeat;
    if (repeat && !dueDate) throw new Error("A repeating task needs a due date.");
    const estimate = readMinutes(field(form, "estimate"));
    if (estimate === null) throw new Error("Write the estimate like 2h 30m.");
    const steps = field(form, "subtasks").split("\n").map((line) => line.trim().slice(0, 200)).filter(Boolean).slice(0, 50);
    await addTasks(app, [
      newTask(app, {
        title,
        description: field(form, "description"),
        assignedDate,
        dueDate,
        employeeIds: isPrivate ? [user.id] : assigneeIds,
        priority: field(form, "priority") as TaskPriority,
        projectId: isPrivate ? "" : field(form, "projectId"),
        sectionId: parent?.sectionId ?? "",
        parentId,
        type: field(form, "type") as TaskType,
        estimate,
        points: Number(form.get("points") || 0),
        isPrivate,
        tags: readTags(field(form, "tags")),
        subtasks: steps.map((step) => ({ id: newId(), title: step, done: false })),
        repeat,
        needsApproval: form.get("needsApproval") === "on",
      }),
    ]);
    onDone(isPrivate ? "Private task added." : "Task added.");
  }, "Could not create the task.");
  const active = projects.filter((item) => !item.archived || item.id === projectId);
  return (
    <Modal title={parent ? "New subtask" : isPrivate ? "New private task" : "New task"} subtitle={parent ? `Under ${parent.title}` : isPrivate ? "Only you will see it." : undefined} onClose={onClose} className="wide">
      <form className="stack" onSubmit={onSubmit}>
        <input name="title" placeholder="Task name" aria-label="Task name" defaultValue={suggested} maxLength={200} required />
        {!isPrivate && !active.length && <div className="banner error">Create a project first, then add tasks to it.</div>}
        <div className="form-grid">
          {!isPrivate && (
            <label>
              Project
              <select name="projectId" defaultValue={projectId ?? ""} required>
                <option value="" disabled>
                  Choose a project
                </option>
                {active.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Priority
            <select name="priority" defaultValue="medium">
              <PriorityOptions />
            </select>
          </label>
          <label>
            Start date
            <input name="assignedDate" type="date" defaultValue={wanted && wanted < today() ? wanted : today()} />
          </label>
          <label>
            Due date
            <input name="dueDate" type="date" defaultValue={wanted} />
          </label>
          <label>
            Type
            <select name="type" defaultValue="task">
              {TYPES.map((type) => (
                <option value={type.value} key={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Estimate
            <input name="estimate" placeholder="2h 30m" maxLength={20} />
          </label>
          <label>
            Points
            <input name="points" type="number" min={0} max={1000} step="any" />
          </label>
          <label>
            Repeat
            <select name="repeat" defaultValue="">
              {REPEATS.map((option) => (
                <option value={option.value} key={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tags
            <input name="tags" placeholder="design, urgent" maxLength={300} />
          </label>
        </div>
        <RichEditor name="description" placeholder="Details" rows={4} maxLength={10000} />
        <textarea name="subtasks" placeholder="Checklist, one step per line" aria-label="Checklist, one step per line" rows={3} maxLength={10000} />
        {!isPrivate && (
          <>
            <AssigneePicker selectedIds={assigneeIds} setSelectedIds={setAssigneeIds} />
            <label className="check">
              <input name="needsApproval" type="checkbox" />
              Needs a manager's approval before it is completed
            </label>
          </>
        )}
        {error}
        <div className="confirm-actions">
          <button className="secondary-button" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-button" type="submit" disabled={busy}>
            <Plus size={16} />
            Create task
          </button>
        </div>
      </form>
    </Modal>
  );
}

// Text for WhatsApp. The person reads it, changes it and presses send there; nothing is sent from here.
export function MessageDialog({ title, phone: known, text: draft, onClose }: { title: string; phone: string; text: string; onClose: () => void }) {
  const { run } = useApp();
  const [phone, setPhone] = useState(known);
  const [text, setText] = useState(draft);
  return (
    <Modal title={title} subtitle="Check the text, then open WhatsApp and press send." onClose={onClose} className="wide">
      <div className="stack">
        <textarea aria-label="Message" rows={12} value={text} onChange={(event) => setText(event.target.value)} />
        <input type="tel" aria-label="WhatsApp number" placeholder="Number with country code. Empty: choose the chat in WhatsApp" value={phone} onChange={(event) => setPhone(event.target.value)} />
        <div className="confirm-actions">
          <button className="secondary-button" type="button" onClick={() => run(navigator.clipboard.writeText(text), "Copied.")}>
            Copy
          </button>
          <a className="primary-button" href={whatsappLink(phone, text)} target="_blank" rel="noreferrer">
            Open WhatsApp
          </a>
        </div>
      </div>
    </Modal>
  );
}

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const { who, tasks, projects, clients, spaces, openTask } = useApp();
  const { data: articles } = useWatch<Article[]>((onData, onError) => watchArticles(who.ws, onData, onError), "articles");
  const [text, setText] = useState("");
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (value: string) => words.every((word) => value.toLowerCase().includes(word));
  const page = (route: Partial<Route>) => () => go(route);
  const results = words.length
    ? [
        ...spaces.filter((item) => matches(item.name)).map((item) => ({ id: item.id, kind: "Space", name: item.name, open: page({ page: "space", id: item.id }) })),
        ...projects.filter((item) => matches(`${item.name} ${item.clientName ?? ""}`)).map((item) => ({ id: item.id, kind: "Project", name: item.name, open: page({ page: "project", id: item.id }) })),
        ...clients
          .filter((item) => matches([item.name, item.contactName, item.email, item.phone, ...item.fields.map((row) => `${row.label} ${row.value}`)].join(" ")))
          .map((item) => ({ id: item.id, kind: "Client", name: item.name, open: page({ page: "client", id: item.id }) })),
        ...tasks.filter((item) => matches(`${item.title} ${(item.tags ?? []).join(" ")} #${item.id.slice(0, 8)}`)).map((item) => ({ id: item.id, kind: "Task", name: item.title, open: () => openTask(item.id) })),
        ...(articles ?? []).filter((item) => matches(`${item.title} ${item.body}`)).map((item) => ({ id: item.id, kind: "Doc", name: item.title, open: page({ page: "article", id: item.id }) })),
      ].slice(0, 30)
    : [];
  const pick = (result?: (typeof results)[number]) => {
    if (!result) return;
    onClose();
    result.open();
  };
  return (
    <Modal title="Search" onClose={onClose} className="wide">
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          pick(results[0]);
        }}
      >
        <input type="search" aria-label="Search everything" placeholder="Tasks, projects, clients, articles" value={text} onChange={(event) => setText(event.target.value)} />
      </form>
      <ul className="search-results">
        {results.map((result) => (
          <li key={`${result.kind}${result.id}`}>
            <button type="button" onClick={() => pick(result)}>
              <span>{result.name}</span>
              <small>{result.kind}</small>
            </button>
          </li>
        ))}
        {words.length > 0 && !results.length && <li className="muted">Nothing found.</li>}
      </ul>
    </Modal>
  );
}

// A growing list of small fields, such as links or access details.
export function RowsField<T extends Record<string, string>>({ title, columns, rows, onChange }: { title: string; columns: { key: keyof T & string; label: string }[]; rows: T[]; onChange: (rows: T[]) => void }) {
  return (
    <fieldset className="rows-field">
      <legend>{title}</legend>
      {rows.map((row, index) => (
        <div key={index}>
          {columns.map((column) => (
            <input
              key={column.key}
              placeholder={column.label}
              aria-label={`${title} ${index + 1}: ${column.label}`}
              value={row[column.key]}
              maxLength={500}
              onChange={(event) => onChange(rows.map((other, at) => (at === index ? { ...other, [column.key]: event.target.value } : other)))}
            />
          ))}
          <button className="row-action" type="button" aria-label={`Remove ${title} ${index + 1}`} onClick={() => onChange(rows.filter((_, at) => at !== index))}>
            <X size={15} />
          </button>
        </div>
      ))}
      {rows.length < 30 && (
        <button className="link-button" type="button" onClick={() => onChange([...rows, Object.fromEntries(columns.map((column) => [column.key, ""])) as T])}>
          Add
        </button>
      )}
    </fieldset>
  );
}
