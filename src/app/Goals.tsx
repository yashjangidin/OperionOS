import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { changeItem, deleteItem, saveItem, watchItems } from "../services/workspace";
import { type AppValue, useApp } from "./AppContext";
import { People, PeoplePick, QuickInput } from "./pickers";
import { go, routeHash } from "./route";
import type { Goal, Target, Task } from "./types";
import { Loading, Meter, Modal, PageHead, RichText, useSubmit, useWatch } from "./ui";
import { useProgress } from "./useProgress";
import { field, formatDate, newId, plural, today } from "./utils";
import { goalProgress, targetProgress } from "./work";

const KINDS: { value: Target["type"]; label: string }[] = [
  { value: "number", label: "Number" },
  { value: "money", label: "Money, ₹" },
  { value: "done", label: "Done or not done" },
  { value: "tasks", label: "Tasks finished in a project" },
];
const percent = (value: number) => `${Math.round(value * 100)}%`;
const amount = (target: Target, value: number) => `${target.type === "money" ? "₹" : ""}${value.toLocaleString("en-IN")}`;

export function useGoals() {
  const { who } = useApp();
  return useWatch<Goal[]>((onData, onError) => watchItems<Goal>(who.ws, "goals", onData, onError), "goals");
}

export default function Goals({ id }: { id: string }) {
  const { manager, tasks } = useApp();
  const { data, error } = useGoals();
  const [adding, setAdding] = useState(false);
  if (!data) return <Loading error={error} />;
  const goal = data.find((item) => item.id === id);
  if (goal) return <GoalPage goal={goal} folders={data.map((item) => item.folder)} />;
  const folders = [...new Set(data.map((item) => item.folder))].sort();
  return (
    <>
      <PageHead title="Goals" note={id ? "That goal does not exist any more." : "What the team wants to reach, and how far it is."}>
        {manager && (
          <button className="primary-button" type="button" onClick={() => setAdding(true)}>
            <Plus size={16} />
            New goal
          </button>
        )}
      </PageHead>
      {folders.map((folder) => (
        <section key={folder}>
          {folder && <h3>{folder}</h3>}
          <div className="card-grid">
            {data
              .filter((item) => item.folder === folder)
              .map((item) => (
                <a className="item-card" href={routeHash({ page: "goals", id: item.id })} key={item.id}>
                  <strong>{item.name}</strong>
                  <small className={item.dueDate && item.dueDate < today() && goalProgress(item, tasks) < 1 ? "overdue" : ""}>{[percent(goalProgress(item, tasks)), plural(item.targets.length, "target"), item.dueDate && `by ${formatDate(item.dueDate)}`].filter(Boolean).join(" · ")}</small>
                  <Meter value={goalProgress(item, tasks)} label={`${item.name} progress`} />
                  <People ids={item.ownerIds} />
                </a>
              ))}
          </div>
        </section>
      ))}
      {!data.length && <div className="empty-state">No goals yet.</div>}
      {adding && <GoalDialog folders={folders} onClose={() => setAdding(false)} />}
    </>
  );
}

function GoalPage({ goal, folders }: { goal: Goal; folders: string[] }) {
  const { who, user, manager, tasks, projects, confirm, run }: AppValue = useApp();
  const [editing, setEditing] = useState(false);
  const linked = projects.filter((project) => goal.targets.some((target) => target.projectId === project.id));
  const progress = useProgress(linked);
  // Older finished tasks are not loaded, so projects are counted by the database.
  const of = (target: Target, list: Task[]) => {
    if (target.type !== "tasks" || !target.projectId || !linked.length) return targetProgress(target, list);
    const { done, total } = progress(target.projectId);
    return total ? done / total : 0;
  };
  const canUpdate = manager || goal.ownerIds.includes(user.id);
  const save = (targets: Target[]) => run(changeItem(who, "goals", goal.id, { targets }));
  const change = (id: string, part: Partial<Target>) => save(goal.targets.map((target) => (target.id === id ? { ...target, ...part } : target)));
  const value = goal.targets.length ? goal.targets.reduce((sum, target) => sum + of(target, tasks), 0) / goal.targets.length : 0;
  return (
    <>
      <p className="crumb">
        <a href={routeHash({ page: "goals" })}>Goals</a>
        {goal.folder && ` / ${goal.folder}`}
      </p>
      <PageHead title={goal.name} note={[percent(value), goal.dueDate && `by ${formatDate(goal.dueDate)}`].filter(Boolean).join(" · ")}>
        <People ids={goal.ownerIds} />
        {manager && (
          <>
            <button className="secondary-button" type="button" onClick={() => setEditing(true)}>
              <Pencil size={15} />
              Edit
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="Delete goal"
              title="Delete goal"
              onClick={() =>
                confirm("Delete goal", `Delete ${goal.name} with its targets? This cannot be undone.`, () => {
                  go({ page: "goals" });
                  run(deleteItem(who, "goals", goal.id), "Goal deleted.");
                })
              }
            >
              <Trash2 size={16} />
            </button>
          </>
        )}
      </PageHead>
      <Meter value={value} label="Goal progress" />
      {goal.description && (
        <div className="project-about goal-about">
          <RichText text={goal.description} />
        </div>
      )}
      <h3>Targets</h3>
      {goal.targets.map((target) => (
        <section className="card target" key={target.id}>
          <strong>{target.name}</strong>
          <span className="meter-cell">
            <Meter value={of(target, tasks)} label={target.name} />
            {percent(of(target, tasks))}
          </span>
          {target.type === "done" ? (
            <label className="check">
              <input type="checkbox" checked={target.current > 0} disabled={!canUpdate} onChange={(event) => change(target.id, { current: event.target.checked ? 1 : 0 })} />
              Done
            </label>
          ) : target.type === "tasks" ? (
            <a href={routeHash({ page: "project", id: target.projectId })}>{projects.find((project) => project.id === target.projectId)?.name ?? "Deleted project"}</a>
          ) : (
            <span className="target-now">
              <QuickInput label={`${target.name} now`} type="number" step="any" value={target.current} disabled={!canUpdate} onSave={(text) => change(target.id, { current: Number(text) })} />
              <small>{`from ${amount(target, target.start)} to ${amount(target, target.goal)}`}</small>
            </span>
          )}
          {canUpdate && (
            <button className="row-action" type="button" aria-label={`Delete ${target.name}`} onClick={() => confirm("Delete target", `Delete the target ${target.name}?`, () => save(goal.targets.filter((item) => item.id !== target.id)))}>
              <Trash2 size={14} />
            </button>
          )}
        </section>
      ))}
      {canUpdate && goal.targets.length < 30 && <TargetForm onAdd={(target) => changeItem(who, "goals", goal.id, { targets: [...goal.targets, target] })} />}
      {editing && <GoalDialog goal={goal} folders={folders} onClose={() => setEditing(false)} />}
    </>
  );
}

function TargetForm({ onAdd }: { onAdd: (target: Target) => Promise<unknown> }) {
  const { projects } = useApp();
  const [type, setType] = useState<Target["type"]>("number");
  const { busy, error, onSubmit } = useSubmit(async (form, element) => {
    const name = field(form, "name");
    const start = Number(form.get("start") || 0);
    const goal = Number(form.get("goal") || 0);
    const projectId = field(form, "projectId");
    if (!name) throw new Error("Add a name.");
    if ((type === "number" || type === "money") && start === goal) throw new Error("Start and goal must be different.");
    if (type === "tasks" && !projectId) throw new Error("Choose a project.");
    await onAdd({ id: newId(), name, type, start: type === "done" ? 0 : start, goal: type === "done" ? 1 : goal, current: type === "done" ? 0 : start, ...(type === "tasks" ? { projectId } : {}) });
    element.reset();
  }, "Could not add the target.");
  return (
    <form className="card stack" onSubmit={onSubmit}>
      <div className="form-grid">
        <label>
          New target
          <input name="name" placeholder="50 new leads" maxLength={120} required />
        </label>
        <label>
          Measured by
          <select value={type} onChange={(event) => setType(event.target.value as Target["type"])}>
            {KINDS.map((kind) => (
              <option value={kind.value} key={kind.value}>
                {kind.label}
              </option>
            ))}
          </select>
        </label>
        {(type === "number" || type === "money") && (
          <>
            <label>
              Start
              <input name="start" type="number" step="any" defaultValue={0} />
            </label>
            <label>
              Goal
              <input name="goal" type="number" step="any" required />
            </label>
          </>
        )}
        {type === "tasks" && (
          <label>
            Project
            <select name="projectId" defaultValue="">
              <option value="" disabled>
                Choose a project
              </option>
              {projects.map((project) => (
                <option value={project.id} key={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {error}
      <button className="secondary-button" type="submit" disabled={busy}>
        <Plus size={15} />
        Add target
      </button>
    </form>
  );
}

function GoalDialog({ goal, folders, onClose }: { goal?: Goal; folders: string[]; onClose: () => void }) {
  const { who, user } = useApp();
  const [ownerIds, setOwnerIds] = useState(goal?.ownerIds ?? [user.id]);
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "name");
    if (!name) throw new Error("Add a name.");
    const details = { name, description: field(form, "description"), folder: field(form, "folder"), dueDate: field(form, "dueDate"), ownerIds };
    if (goal) await changeItem(who, "goals", goal.id, details);
    else {
      const id = newId();
      await saveItem(who, "goals", { ...details, id, targets: [], createdAt: Date.now() } as Goal);
      go({ page: "goals", id });
    }
    onClose();
  }, "Could not save the goal.");
  return (
    <Modal title={goal ? "Edit goal" : "New goal"} onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <input name="name" placeholder="Goal, such as Grow to 20 clients" aria-label="Goal" defaultValue={goal?.name} maxLength={120} required />
        <textarea name="description" placeholder="Why it matters" aria-label="Description" defaultValue={goal?.description} rows={3} maxLength={5000} />
        <div className="form-grid">
          <label>
            Folder
            <input name="folder" defaultValue={goal?.folder} maxLength={60} list="goal-folders" placeholder="2027, Sales..." />
            <datalist id="goal-folders">
              {[...new Set(folders)].filter(Boolean).map((folder) => (
                <option value={folder} key={folder} />
              ))}
            </datalist>
          </label>
          <label>
            By
            <input name="dueDate" type="date" defaultValue={goal?.dueDate} />
          </label>
        </div>
        <div className="field-block">
          <span>Owners, who keep the numbers up to date</span>
          <div className="field-button">
            <PeoplePick label="Goal owners" ids={ownerIds} onChange={setOwnerIds} />
          </div>
        </div>
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          Save goal
        </button>
      </form>
    </Modal>
  );
}
