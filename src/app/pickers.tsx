// Small editors that lie over a value: the same status, date, people and field cells in lists, boards, tables and the task window.
import { CalendarDays, ExternalLink, Flag, Star as StarIcon, UserPlus } from "lucide-react";
import type { ReactNode } from "react";
import { savePrefs } from "../services/workspace";
import { useApp } from "./AppContext";
import type { Field, FieldValue, Stage, Task, TaskPriority, TaskType } from "./types";
import { Avatar } from "./ui";
import { canChangeStatus, canEditTask, canSetStatus, formatDate, hours, isOverdue, safeUrl, timeAgo } from "./utils";
import { columnsFor, fieldText, NUMERIC, PRIORITIES, stageOf, timeInStages, toStage, TYPES } from "./work";

export const StageDot = ({ stage }: { stage: Stage }) => (
  <span className={`stage-dot tone-${stage.tone} ${stage.group}`} aria-hidden="true">
    {stage.group === "completed" ? "✓" : ""}
  </span>
);

export function StatusPick({ task, name = false }: { task: Task; name?: boolean }) {
  const { user, workspace, projects, saveTask } = useApp();
  const project = projects.find((item) => item.id === task.projectId);
  const stage = stageOf(task, project);
  const options = columnsFor([task], project);
  return (
    <label className="pick" title={`${stage.name}. Click to change`}>
      <StageDot stage={stage} />
      {name && <span>{stage.name}</span>}
      <select
        aria-label={`Status of ${task.title}`}
        value={stage.id}
        disabled={!canChangeStatus(user, task, workspace.employerId)}
        onChange={(event) => {
          const next = options.find((item) => item.id === event.target.value);
          if (next) saveTask(task, toStage(next));
        }}
      >
        {options.map((option) => (
          <option value={option.id} key={option.id} disabled={!canSetStatus(user, task, workspace.employerId, option.group)}>
            {option.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export const PriorityOptions = () =>
  PRIORITIES.map((priority) => (
    <option value={priority} key={priority}>
      {priority[0].toUpperCase() + priority.slice(1)}
    </option>
  ));
function PriorityPick({ task, disabled }: { task: Task; disabled: boolean }) {
  const { saveTask } = useApp();
  return (
    <label className="pick">
      <span className={`chip ${task.priority}`}>
        {task.priority === "urgent" && <Flag size={11} />}
        {task.priority}
      </span>
      <select aria-label={`Priority of ${task.title}`} value={task.priority} disabled={disabled} onChange={(event) => saveTask(task, { priority: event.target.value as TaskPriority })}>
        <PriorityOptions />
      </select>
    </label>
  );
}

// Keeps the due date on or after the start, whichever of the two changed.
export function datePatch(task: Task, key: "assignedDate" | "dueDate", value: string): Partial<Task> {
  const patch: Partial<Task> = { [key]: value };
  const { assignedDate, dueDate } = { ...task, ...patch };
  if (assignedDate && dueDate && dueDate < assignedDate) Object.assign(patch, { assignedDate: value, dueDate: value });
  if (task.repeat && !assignedDate && !dueDate) patch.repeat = ""; // nothing left to repeat from
  return patch;
}
function DatePick({ task, name, disabled }: { task: Task; name: "assignedDate" | "dueDate"; disabled: boolean }) {
  const { saveTask } = useApp();
  const value = task[name];
  return (
    <label className={`pick task-due ${name === "dueDate" && isOverdue(task) ? "overdue" : ""}`}>
      {value ? <span>{formatDate(value)}</span> : <CalendarDays size={15} className="muted" />}
      <input
        type="date"
        aria-label={`${name === "dueDate" ? "Due date" : "Start date"} of ${task.title}`}
        value={value}
        disabled={disabled}
        onClick={(event) => event.currentTarget.showPicker?.()}
        onChange={(event) => (!event.target.value || event.target.value > "2000") && saveTask(task, datePatch(task, name, event.target.value))}
      />
    </label>
  );
}

// A list to tick people or labels in, one at a time.
export function TogglePick({ label, chosen, options, disabled, onChange, children }: { label: string; chosen: string[]; options: { id: string; name: string }[]; disabled?: boolean; onChange: (ids: string[]) => void; children: ReactNode }) {
  return (
    <label className="pick">
      {children}
      <select aria-label={label} value="" disabled={disabled} onChange={({ target: { value } }) => onChange(chosen.includes(value) ? chosen.filter((id) => id !== value) : [...chosen, value])}>
        <option value="" disabled>
          {label}
        </option>
        {options.map((option) => (
          <option value={option.id} key={option.id}>
            {`${chosen.includes(option.id) ? "✓ " : "\u2003"}${option.name}`}
          </option>
        ))}
      </select>
    </label>
  );
}
export function useTeam() {
  const { user, workspace, people, members } = useApp();
  const owner = people.find((person) => person.id === workspace.employerId);
  return [...new Map([user, ...(owner ? [owner] : []), ...members].map((person) => [person.id, person])).values()];
}
export function People({ ids, max = 4 }: { ids: string[]; max?: number }) {
  const { lookup } = useApp();
  return (
    <span className="task-people">
      {ids.slice(0, max).map((id) => (
        <Avatar person={lookup.get(id)} key={id} />
      ))}
      {ids.length > max && <small>+{ids.length - max}</small>}
    </span>
  );
}
export function PeoplePick({ label, ids, disabled, onChange }: { label: string; ids: string[]; disabled?: boolean; onChange: (ids: string[]) => void }) {
  const { nameOf } = useApp();
  const team = useTeam();
  const gone = ids.filter((id) => !team.some((person) => person.id === id)).map((id) => ({ id, name: nameOf(id) }));
  return (
    <TogglePick label={label} chosen={ids} options={[...team, ...gone]} disabled={disabled} onChange={onChange}>
      {ids.length ? <People ids={ids} max={3} /> : <UserPlus size={16} className="muted" />}
    </TogglePick>
  );
}

// Text and numbers are saved when the field is left or Enter is pressed.
export function QuickInput({ label, value, type = "text", disabled, onSave, ...rest }: { label: string; value: string | number; type?: string; disabled?: boolean; onSave: (value: string) => void; min?: number; max?: number; step?: number | "any"; placeholder?: string; maxLength?: number }) {
  return (
    <input
      key={String(value)}
      type={type}
      aria-label={label}
      defaultValue={value}
      disabled={disabled}
      onBlur={(event) => event.target.value.trim() !== String(value) && event.target.validity.valid && onSave(event.target.value.trim())}
      onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
      {...rest}
    />
  );
}

export function FieldInput({ field, task, disabled }: { field: Field; task: Task; disabled?: boolean }) {
  const { fields, nameOf, saveTask } = useApp();
  const team = useTeam();
  const value = task.custom?.[field.id];
  const label = `${field.name} of ${task.title}`;
  const save = (next: FieldValue) => saveTask(task, { custom: { [field.id]: next === "" || (Array.isArray(next) && !next.length) ? null : next } });
  if (field.type === "formula") return <span className="field-value">{fieldText(task, field, fields, nameOf) || "–"}</span>;
  if (field.type === "checkbox") return <input type="checkbox" aria-label={label} checked={value === true} disabled={disabled} onChange={(event) => save(event.target.checked || null)} />;
  if (field.type === "dropdown" || field.type === "rating") {
    const options = field.type === "rating" ? [1, 2, 3, 4, 5].map((count) => ({ id: String(count), name: "★".repeat(count) })) : (field.options ?? []);
    return (
      <select aria-label={label} value={String(value ?? "")} disabled={disabled} onChange={(event) => save(field.type === "rating" && event.target.value ? Number(event.target.value) : event.target.value)}>
        <option value="">–</option>
        {options.map((option) => (
          <option value={option.id} key={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    );
  }
  if (field.type === "labels" || field.type === "people") {
    const chosen = Array.isArray(value) ? value : [];
    return (
      <TogglePick label={label} chosen={chosen} options={field.type === "people" ? team : (field.options ?? [])} disabled={disabled} onChange={save}>
        <span className="field-value">{fieldText(task, field, fields, nameOf) || "–"}</span>
      </TogglePick>
    );
  }
  const text = value === undefined || value === null ? "" : String(value);
  const link = !text ? "" : field.type === "url" ? safeUrl(text) : field.type === "email" ? `mailto:${text}` : field.type === "phone" ? `tel:${text}` : "";
  const numeric = NUMERIC.includes(field.type);
  return (
    <span className="field-line">
      <QuickInput
        label={label}
        type={numeric ? "number" : field.type === "date" || field.type === "email" ? field.type : "text"}
        value={text}
        disabled={disabled}
        maxLength={numeric || field.type === "date" ? undefined : 1000}
        step={numeric ? "any" : undefined}
        placeholder={field.type === "money" ? "₹" : field.type === "progress" ? "%" : undefined}
        {...(field.type === "progress" ? { min: 0, max: 100 } : {})}
        onSave={(next) => save(numeric && next ? Number(next) : next)}
      />
      {link && (
        <a href={link} target="_blank" rel="noreferrer" aria-label={`Open ${field.name}`}>
          <ExternalLink size={14} />
        </a>
      )}
    </span>
  );
}

// --- Columns of lists and tables
export type Column = { id: string; name: string; width: number; field?: Field };
export const COLUMNS_ALL: Column[] = [
  { id: "people", name: "People", width: 92 },
  { id: "priority", name: "Priority", width: 92 },
  { id: "due", name: "Due", width: 78 },
  { id: "start", name: "Start", width: 78 },
  { id: "type", name: "Type", width: 96 },
  { id: "estimate", name: "Estimate", width: 82 },
  { id: "points", name: "Points", width: 70 },
  { id: "project", name: "Project", width: 150 },
  { id: "tags", name: "Tags", width: 150 },
  { id: "spent", name: "Time in status", width: 104 },
  { id: "created", name: "Created", width: 92 },
  { id: "updated", name: "Changed", width: 92 },
  { id: "id", name: "Task ID", width: 88 },
];
export const DEFAULT_COLUMNS = ["people", "priority", "due"];
export const fieldColumn = (field: Field): Column => ({ id: `field:${field.id}`, name: field.name, width: 140, field });
export const days = (ms: number) => (ms < 3_600_000 ? `${Math.round(ms / 60_000)}m` : ms < 86_400_000 ? `${Math.round(ms / 3_600_000)}h` : `${Math.round(ms / 86_400_000)}d`);

export function Cell({ task, column }: { task: Task; column: Column }) {
  const { user, workspace, projects, saveTask } = useApp();
  const locked = !canEditTask(user, task, workspace.employerId);
  const project = projects.find((item) => item.id === task.projectId);
  if (column.field) return <FieldInput field={column.field} task={task} disabled={!canChangeStatus(user, task, workspace.employerId)} />;
  switch (column.id) {
    case "people":
      return <PeoplePick label={`People on ${task.title}`} ids={task.employeeIds} disabled={locked || task.isPrivate || user.role === "employee"} onChange={(employeeIds) => saveTask(task, { employeeIds })} />;
    case "priority":
      return <PriorityPick task={task} disabled={locked} />;
    case "due":
      return <DatePick task={task} name="dueDate" disabled={locked} />;
    case "start":
      return <DatePick task={task} name="assignedDate" disabled={locked} />;
    case "type":
      return (
        <select aria-label={`Type of ${task.title}`} value={task.type ?? "task"} disabled={locked} onChange={(event) => saveTask(task, { type: event.target.value as TaskType })}>
          {TYPES.map((type) => (
            <option value={type.value} key={type.value}>
              {type.label}
            </option>
          ))}
        </select>
      );
    case "estimate":
      return <EstimateInput task={task} disabled={locked} />;
    case "points":
      return <QuickInput label={`Points of ${task.title}`} type="number" min={0} max={1000} step="any" placeholder="–" value={task.points || ""} disabled={locked} onSave={(value) => saveTask(task, { points: Number(value) })} />;
    case "project":
      return <span className="field-value">{project?.name ?? "–"}</span>;
    case "tags":
      return <span className="field-value">{(task.tags ?? []).join(", ") || "–"}</span>;
    case "spent":
      return <span className="field-value">{days(timeInStages(task, project)[stageOf(task, project).id] ?? 0)}</span>;
    case "created":
      return <span className="field-value">{timeAgo(task.createdAt)}</span>;
    case "updated":
      return <span className="field-value">{task.updatedAt ? timeAgo(task.updatedAt) : "–"}</span>;
    default:
      return <span className="field-value">{task.id.slice(0, 8)}</span>;
  }
}

// "2h 30m", "1.5h", "90m" and a bare number of hours all work.
export function readMinutes(text: string) {
  const value = text.trim().toLowerCase();
  if (!value) return 0;
  const parts = value.match(/^(?:(\d+(?:\.\d+)?)\s*d)?\s*(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m)?$/);
  const minutes = /^\d+(\.\d+)?$/.test(value) ? Number(value) * 60 : parts ? Number(parts[1] ?? 0) * 480 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0) : NaN;
  return Number.isNaN(minutes) ? null : Math.round(minutes);
}
export function EstimateInput({ task, disabled }: { task: Task; disabled: boolean }) {
  const { saveTask, run } = useApp();
  return (
    <QuickInput
      label={`Estimate of ${task.title}`}
      placeholder="2h 30m"
      value={task.estimate ? hours(task.estimate) : ""}
      disabled={disabled}
      maxLength={20}
      onSave={(value) => {
        const minutes = readMinutes(value);
        if (minutes === null) run(Promise.reject(new Error("Write the estimate like 2h 30m.")));
        else saveTask(task, { estimate: minutes });
      }}
    />
  );
}

// Favourites live in the person's own settings, as addresses such as project/ID.
export function Star({ id, name }: { id: string; name: string }) {
  const { who, prefs, run } = useApp();
  const list = prefs.favorites ?? [];
  const on = list.includes(id);
  const label = on ? `Remove ${name} from favourites` : `Add ${name} to favourites`;
  return (
    <button className={`icon-button star ${on ? "on" : ""}`} type="button" aria-label={label} title={label} aria-pressed={on} onClick={() => run(savePrefs(who, { favorites: on ? list.filter((item) => item !== id) : [...list, id].slice(-50) }))}>
      <StarIcon size={17} />
    </button>
  );
}
