import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { changeItem, deleteItem, saveItem } from "../services/workspace";
import { useApp } from "./AppContext";
import { PeoplePick, PriorityOptions } from "./pickers";
import type { Automation, Project, TaskPriority, TaskStatus } from "./types";
import { Modal, PageHead, useSubmit } from "./ui";
import { COLUMNS, field, newId, readTags, statusLabel } from "./utils";
import { stagesOf } from "./work";

const WHEN: Record<Automation["when"], string> = {
  status: "the status changes",
  created: "a task is created",
  assigned: "someone is assigned",
  priority: "the priority changes",
  due: "the due date changes",
  checklist: "the checklist is finished",
  comment: "a comment is written",
  unblocked: "nothing blocks it any more",
};
const stageName = (id: string, project?: Project) => project?.stages?.find((stage) => stage.id === id)?.name ?? statusLabel(id as TaskStatus);

function sentence(item: Automation, project: Project | undefined, nameOf: (id: string) => string) {
  const conditions = [item.ifPriority && `priority is ${item.ifPriority}`, item.ifTag && `it has the tag ${item.ifTag}`, item.ifPerson && `${nameOf(item.ifPerson)} has it`].filter(Boolean);
  const actions = [
    item.set.status && `move it to ${statusLabel(item.set.status)}`,
    item.set.priority && `set the priority to ${item.set.priority}`,
    item.set.sectionId && `put it in ${project?.sections.find((section) => section.id === item.set.sectionId)?.name ?? "a deleted section"}`,
    item.addPeople.length && `${item.replacePeople ? "give it to" : "add"} ${item.addPeople.map(nameOf).join(", ")}`,
    item.addTags.length && `add the tag ${item.addTags.join(", ")}`,
    item.dueInDays !== null && `make it due in ${item.dueInDays} days`,
    item.comment && "write a comment",
    item.notify.length && `tell ${item.notify.map(nameOf).join(", ")}`,
    item.newTask && `add the subtask “${item.newTask.title}”`,
  ].filter(Boolean);
  return `When ${WHEN[item.when]}${item.when === "status" && item.toStatus ? ` to ${stageName(item.toStatus, project)}` : ""}${conditions.length ? ` and ${conditions.join(" and ")}` : ""}: ${actions.join(", ")}.`;
}

export default function Automations() {
  const { who, automations, projects, nameOf, confirm, run } = useApp();
  const [editing, setEditing] = useState<Automation | "new" | null>(null);
  return (
    <>
      <PageHead title="Automations" note="Small jobs that happen by themselves when work changes.">
        <button className="primary-button" type="button" onClick={() => setEditing("new")}>
          <Plus size={16} />
          New automation
        </button>
      </PageHead>
      {automations.map((item) => {
        const project = projects.find((other) => other.id === item.projectId);
        return (
          <section className="card automation" key={item.id}>
            <label className="check">
              <input type="checkbox" aria-label={`${item.name} is on`} checked={item.active} onChange={(event) => run(changeItem(who, "automations", item.id, { active: event.target.checked }))} />
            </label>
            <div>
              <strong>{item.name}</strong> <small>{item.projectId ? (project?.name ?? "Deleted project") : "Every project"}</small>
              <p className="muted">{sentence(item, project, nameOf)}</p>
            </div>
            <button className="icon-button" type="button" aria-label={`Edit ${item.name}`} onClick={() => setEditing(item)}>
              <Pencil size={16} />
            </button>
            <button className="icon-button" type="button" aria-label={`Delete ${item.name}`} onClick={() => confirm("Delete automation", `Delete ${item.name}?`, () => run(deleteItem(who, "automations", item.id), "Automation deleted."))}>
              <Trash2 size={16} />
            </button>
          </section>
        );
      })}
      {!automations.length && <div className="empty-state">No automations yet. Example: when a task moves to In review, tell the manager and add the tag “check”.</div>}
      <p className="muted">They run in the app of the person who made the change, right after it is saved. One automation never starts another, and approvals are never skipped.</p>
      {editing && <AutomationDialog item={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function AutomationDialog({ item, onClose }: { item?: Automation; onClose: () => void }) {
  const { who, projects } = useApp();
  const [projectId, setProjectId] = useState(item?.projectId ?? "");
  const [when, setWhen] = useState<Automation["when"]>(item?.when ?? "status");
  const [addPeople, setAddPeople] = useState(item?.addPeople ?? []);
  const [notify, setNotify] = useState(item?.notify ?? []);
  const [ifPerson, setIfPerson] = useState(item?.ifPerson ? [item.ifPerson] : []);
  const [doers, setDoers] = useState(item?.newTask?.employeeIds ?? []);
  const project = projects.find((other) => other.id === projectId);
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const title = field(form, "newTask");
    const due = field(form, "dueInDays");
    const next: Automation = {
      id: item?.id ?? newId(),
      name: field(form, "name"),
      active: item?.active ?? true,
      projectId,
      when,
      toStatus: when === "status" ? field(form, "toStatus") : "",
      ifPriority: field(form, "ifPriority") as TaskPriority | "",
      ifTag: field(form, "ifTag").toLowerCase(),
      ifPerson: ifPerson[0] ?? "",
      set: { status: field(form, "status") as TaskStatus | "", priority: field(form, "priority") as TaskPriority | "", sectionId: field(form, "sectionId") },
      addPeople,
      replacePeople: form.get("replacePeople") === "on",
      addTags: readTags(field(form, "addTags")),
      dueInDays: due === "" ? null : Math.min(365, Math.max(0, Math.round(Number(due)))),
      comment: field(form, "comment"),
      notify,
      newTask: title ? { title, employeeIds: doers } : null,
      createdAt: item?.createdAt ?? Date.now(),
    };
    if (!next.name) throw new Error("Add a name.");
    if (!(next.set.status || next.set.priority || next.set.sectionId || addPeople.length || next.addTags.length || next.dueInDays !== null || next.comment || notify.length || next.newTask)) throw new Error("Choose at least one thing to do.");
    await saveItem(who, "automations", next);
    onClose();
  }, "Could not save the automation.");
  const priorities = (name: string, value?: string) => (
    <select name={name} defaultValue={value ?? ""}>
      <option value="">{name === "priority" ? "Leave it" : "Any"}</option>
      <PriorityOptions />
    </select>
  );
  return (
    <Modal title={item ? "Edit automation" : "New automation"} className="wide" onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <input name="name" placeholder="Name, such as Tell the client manager" aria-label="Name" defaultValue={item?.name} maxLength={80} required />
        <h3>When</h3>
        <div className="form-grid">
          <label>
            Project
            <select value={projectId} onChange={(event) => setProjectId(event.target.value)}>
              <option value="">Every project</option>
              {projects.map((other) => (
                <option value={other.id} key={other.id}>
                  {other.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            This happens
            <select value={when} onChange={(event) => setWhen(event.target.value as Automation["when"])}>
              {Object.entries(WHEN).map(([key, name]) => (
                <option value={key} key={key}>
                  {name[0].toUpperCase() + name.slice(1)}
                </option>
              ))}
            </select>
          </label>
          {when === "status" && (
            <label>
              To
              <select name="toStatus" defaultValue={item?.toStatus ?? ""} key={projectId}>
                <option value="">Any status</option>
                {stagesOf(project).map((stage) => (
                  <option value={stage.id} key={stage.id}>
                    {stage.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Only if the priority is
            {priorities("ifPriority", item?.ifPriority)}
          </label>
          <label>
            Only with the tag
            <input name="ifTag" defaultValue={item?.ifTag} maxLength={30} />
          </label>
          <div className="field-block">
            <span>Only if this person has it</span>
            <div className="field-button">
              <PeoplePick label="Only if this person has it" ids={ifPerson} onChange={(ids) => setIfPerson(ids.slice(-1))} />
            </div>
          </div>
        </div>
        <h3>Then</h3>
        <div className="form-grid">
          <label>
            Move to
            <select name="status" defaultValue={item?.set.status ?? ""}>
              <option value="">Leave it</option>
              {COLUMNS.map((column) => (
                <option value={column.status} key={column.status}>
                  {column.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Set the priority
            {priorities("priority", item?.set.priority)}
          </label>
          {project && project.sections.length > 0 && (
            <label>
              Put in section
              <select name="sectionId" defaultValue={item?.set.sectionId ?? ""} key={projectId}>
                <option value="">Leave it</option>
                {project.sections.map((section) => (
                  <option value={section.id} key={section.id}>
                    {section.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Due in, days
            <input name="dueInDays" type="number" min={0} max={365} step={1} defaultValue={item?.dueInDays ?? ""} />
          </label>
          <label>
            Add tags
            <input name="addTags" defaultValue={item?.addTags.join(", ")} maxLength={300} />
          </label>
          <div className="field-block">
            <span>Assign</span>
            <div className="field-button">
              <PeoplePick label="Assign these people" ids={addPeople} onChange={setAddPeople} />
            </div>
          </div>
          <div className="field-block">
            <span>Send an inbox message to</span>
            <div className="field-button">
              <PeoplePick label="Tell these people" ids={notify} onChange={setNotify} />
            </div>
          </div>
        </div>
        {addPeople.length > 0 && (
          <label className="check">
            <input name="replacePeople" type="checkbox" defaultChecked={item?.replacePeople} />
            Take everyone else off the task
          </label>
        )}
        <textarea name="comment" placeholder="Write this comment" aria-label="Write this comment" defaultValue={item?.comment} rows={2} maxLength={2000} />
        <div className="form-grid">
          <label>
            Add a subtask called
            <input name="newTask" defaultValue={item?.newTask?.title} maxLength={200} />
          </label>
          <div className="field-block">
            <span>For</span>
            <div className="field-button">
              <PeoplePick label="Who does the subtask" ids={doers} onChange={setDoers} />
            </div>
          </div>
        </div>
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          Save automation
        </button>
      </form>
    </Modal>
  );
}
