import { Plus, UserPlus, X } from "lucide-react";
import { useState } from "react";
import { createInvitedUser, resetPassword } from "../services/firebaseAuth";
import { addMember, markInformed, updateMember } from "../services/workspace";
import { addTasks, newTask } from "./actions";
import { useApp } from "./AppContext";
import { AssigneePicker } from "./AssigneePicker";
import { PriorityOptions, readMinutes } from "./pickers";
import type { Member, Repeat, TaskPriority, TaskType } from "./types";
import { Modal, PasswordField, RichEditor, useSubmit } from "./ui";
import { field, gmailLink, loginMail, mailLink, newId, readTags, REPEATS, today, whatsappLink } from "./utils";
import { TYPES } from "./work";

export type DialogProps = { onClose: () => void; onDone: (message: string) => void };

export function InviteDialog({ onClose, onDone }: DialogProps) {
  const { who, owner, workspace, people, open } = useApp();
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "name");
    const designation = field(form, "designation");
    const phone = field(form, "phone");
    const email = field(form, "email").toLowerCase();
    if (!name) throw new Error("Add a name.");
    const known = people.find((person) => person.email === email);
    if (known && known.active !== false) throw new Error(`${known.name} is already in your team.`);
    if (known && !owner) throw new Error(`${known.name} was in the team before. Only the owner can bring them back.`);
    if (known && !known.deleted) {
      // Their login still exists, so give access back instead of making a new one.
      await updateMember(who, email, { name, designation, phone, role: "employee", active: true }, `Added ${name} back to the team`);
      onDone(`${name} is back on the team. Their old password still works.`);
      return;
    }
    const password = String(form.get("password"));
    await createInvitedUser(name, email, password, (id) =>
      known
        ? updateMember(who, email, { id, name, designation, phone, role: "employee", active: true, deleted: false }, `Added ${name} again with a new login`)
        : addMember(who, { id, name, email, phone, role: "employee", designation, workspaceId: workspace.id, companyName: workspace.companyName }),
    ).catch((reason: { code?: string }) => {
      // Never let an existing login of a deleted person back in: nobody can tell from here whose it is by now.
      if (known && reason.code === "auth/email-already-in-use") throw new Error(`The old login of ${known.name} is not erased yet. Ask them to sign in to OperionOS once, then add them again.`);
      throw reason;
    });
    onDone(`${name} has been added.`);
    open({ kind: "login", member: { name, email, phone }, password });
  }, "Could not add this employee.");
  return (
    <Modal title="Add employee" subtitle="Next you get a finished mail with the login, ready to send." onClose={onClose}>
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

export function MemberDialog({ member, onClose, onDone }: DialogProps & { member: Member }) {
  const { who } = useApp();
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "name");
    if (!name) throw new Error("Add a name.");
    await updateMember(who, member.email, { name, designation: field(form, "designation"), phone: field(form, "phone") }, `Changed the details of ${name}`);
    onDone(`${name} saved.`);
  }, "Could not save.");
  return (
    <Modal title={`Edit ${member.name}`} onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <label>
          Name
          <input name="name" defaultValue={member.name} maxLength={100} required />
        </label>
        <label>
          Designation
          <input name="designation" defaultValue={member.designation} maxLength={100} />
        </label>
        <label>
          WhatsApp number, with country code
          <input name="phone" type="tel" defaultValue={member.phone} maxLength={30} />
        </label>
        <p className="muted">The login email {member.email} cannot be changed. For a new address, delete this person and add them again.</p>
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          Save
        </button>
      </form>
    </Modal>
  );
}

// The app itself has no mail server: the owner's own mail opens with everything filled in, or Firebase mails a password link.
export function LoginMailDialog({ member, password, onClose, onDone }: DialogProps & { member: Pick<Member, "name" | "email" | "phone">; password?: string }) {
  const { user, workspace, run } = useApp();
  const mail = loginMail({ ...member, password, company: workspace.companyName, link: window.location.origin, from: user.name });
  const [text, setText] = useState(mail.text);
  const { busy, error, onSubmit } = useSubmit(async () => {
    await resetPassword(member.email);
    onDone(`A link to set the password is on its way to ${member.email}. It can land in Spam.`);
  }, "Could not send the link.");
  const app = !gmailLink("", "", "", "", navigator.userAgent).startsWith("https:"); // a phone: the Gmail app
  return (
    <Modal title={`Send the login to ${member.name}`} subtitle={`To ${member.email}. Check the text, then press send in your mail.`} onClose={onClose} className="wide">
      <div className="stack">
        <textarea aria-label="Mail" rows={12} value={text} onChange={(event) => setText(event.target.value)} />
        <div className="mail-buttons">
          <a className="primary-button" href={gmailLink(user.email, member.email, mail.subject, text, navigator.userAgent)} target={app ? undefined : "_blank"} rel="noreferrer">
            {app ? "Open Gmail app" : "Open Gmail"}
          </a>
          <a className="secondary-button" href={mailLink(member.email, mail.subject, text)}>
            Other mail app
          </a>
          <a className="secondary-button" href={whatsappLink(member.phone ?? "", text)} target="_blank" rel="noreferrer">
            WhatsApp
          </a>
          <button className="secondary-button" type="button" onClick={() => run(navigator.clipboard.writeText(text), "Copied.")}>
            Copy
          </button>
        </div>
        {password && <p className="muted">This is the only time OperionOS can show the first password.</p>}
        <form className="stack mail-auto" onSubmit={onSubmit}>
          <p className="muted">Or let OperionOS send a mail by itself, with a link where {member.name} sets an own password:</p>
          {error}
          <button className="secondary-button" type="submit" disabled={busy}>
            Send password link
          </button>
        </form>
      </div>
    </Modal>
  );
}

export function TaskDialog({ projectId, parentId = "", dueDate: wanted, title: suggested, employeeIds, onClose, onDone }: DialogProps & { projectId: string | null | undefined; parentId?: string; dueDate?: string; title?: string; employeeIds?: string[] }) {
  const app = useApp();
  const { user, projects, tasks } = app;
  const parent = tasks.find((task) => task.id === parentId);
  const [assigneeIds, setAssigneeIds] = useState<string[]>(employeeIds ?? parent?.employeeIds ?? []);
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
export function MessageDialog({ title, phone: known, text: draft, clientId, onClose }: { title: string; phone: string; text: string; clientId?: string; onClose: () => void }) {
  const { who, run } = useApp();
  const sent = () => clientId && run(markInformed(who, clientId)); // written is as much as we can know
  const [phone, setPhone] = useState(known);
  const [text, setText] = useState(draft);
  return (
    <Modal title={title} subtitle="Check the text, then open WhatsApp and press send." onClose={onClose} className="wide">
      <div className="stack">
        <textarea aria-label="Message" rows={12} value={text} onChange={(event) => setText(event.target.value)} />
        <input type="tel" aria-label="WhatsApp number" placeholder="Number with country code. Empty: choose the chat in WhatsApp" value={phone} onChange={(event) => setPhone(event.target.value)} />
        <div className="confirm-actions">
          <button className="secondary-button" type="button" onClick={() => (sent(), run(navigator.clipboard.writeText(text), "Copied."))}>
            Copy
          </button>
          <a className="primary-button" href={whatsappLink(phone, text)} target="_blank" rel="noreferrer" onClick={sent}>
            Open WhatsApp
          </a>
        </div>
      </div>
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
