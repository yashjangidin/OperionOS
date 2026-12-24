// The task logic behind every view: statuses, groups, filters, dependencies, custom fields, automations, goals.
// Pure functions only, tested in utils.test.ts.
import type { Automation, Field, Goal, Member, Project, Stage, Target, Task, TaskPriority, TaskStatus, TaskType } from "./types";
import { addDays, COLUMNS, formatDate, isOverdue, parseDay, priorityLabel, sortByDueDate, today } from "./utils.ts";

export const DEFAULT_STAGES: Stage[] = COLUMNS.map(({ status, title }, index) => ({ id: status, name: title, tone: [3, 1, 4, 0][index], group: status }));
export const PRIORITIES: TaskPriority[] = ["urgent", "high", "medium", "low"];
export const TYPES: { value: TaskType; label: string }[] = [
  { value: "task", label: "Task" },
  { value: "milestone", label: "Milestone" },
  { value: "bug", label: "Bug" },
  { value: "idea", label: "Idea" },
  { value: "request", label: "Request" },
  { value: "meeting", label: "Meeting" },
];

// --- Statuses. `status` is the fixed group every rule and report works with; a project can name its own stages inside each group.
export const stagesOf = (project?: Project) => (project?.stages?.length ? project.stages : DEFAULT_STAGES);
export function stageOf(task: Pick<Task, "status" | "stageId">, project?: Project): Stage {
  const stages = stagesOf(project);
  const group = stages.filter((stage) => stage.group === task.status);
  return group.find((stage) => stage.id === task.stageId) ?? group[0] ?? DEFAULT_STAGES.find((stage) => stage.group === task.status) ?? DEFAULT_STAGES[0];
}
// The project's stages, plus the plain one of any group that still holds tasks but has no stage of its own.
export function columnsFor(tasks: Task[], project?: Project) {
  const stages = stagesOf(project);
  const used = new Set(tasks.map((task) => stageOf(task, project).id));
  return [...stages, ...DEFAULT_STAGES.filter((stage) => used.has(stage.id) && !stages.some((own) => own.id === stage.id))];
}
export const toStage = (stage: Stage): Partial<Task> => ({ status: stage.group, stageId: stage.id });
export function firstStage(project: Project | undefined, group: TaskStatus) {
  return stageOf({ status: group }, project);
}
// Milliseconds per stage, brought up to date at the moment a task leaves its stage.
export function timeInStages(task: Task, project: Project | undefined, now = Date.now()) {
  const stage = stageOf(task, project).id;
  const spent = task.statusMs ?? {};
  return { ...spent, [stage]: (spent[stage] ?? 0) + Math.max(0, now - (task.statusAt ?? task.createdAt)) };
}

// --- Subtasks: tasks with a parent. A child whose parent is not in the list stands on its own.
export function nest(tasks: Task[]) {
  const ids = new Set(tasks.map((task) => task.id));
  const children = new Map<string, Task[]>();
  const top: Task[] = [];
  for (const task of tasks) {
    if (task.parentId && ids.has(task.parentId) && task.parentId !== task.id) children.set(task.parentId, [...(children.get(task.parentId) ?? []), task]);
    else top.push(task);
  }
  return { top, children };
}
export function descendants(id: string, tasks: Task[]): Task[] {
  const found = new Map<string, Task>();
  let edge = [id];
  while (edge.length) {
    const next = tasks.filter((task) => task.parentId && edge.includes(task.parentId) && !found.has(task.id) && task.id !== id);
    next.forEach((task) => found.set(task.id, task));
    edge = next.map((task) => task.id);
  }
  return [...found.values()];
}

// --- Dependencies
export const openBlockers = (task: Task, tasks: Task[]) => tasks.filter((other) => (task.blockedBy ?? []).includes(other.id) && other.status !== "completed");
export const blocking = (task: Task, tasks: Task[]) => tasks.filter((other) => (other.blockedBy ?? []).includes(task.id));
// A waits on B waits on A would never start, so such a link is refused.
export function makesLoop(taskId: string, blockerId: string, tasks: Task[]) {
  const seen = new Set<string>();
  const waits = (id: string): boolean => {
    if (id === taskId) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return (tasks.find((task) => task.id === id)?.blockedBy ?? []).some(waits);
  };
  return waits(blockerId);
}
export const daysBetween = (from: string, to: string) => Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86_400_000);
// When a task ends later, the tasks waiting for it that would now start too early move along, and so on down the chain.
export function pushedDates(task: Task, tasks: Task[]): { task: Task; patch: Partial<Task> }[] {
  const moved = new Map<string, Task>([[task.id, task]]);
  const out: { task: Task; patch: Partial<Task> }[] = [];
  const queue = [task];
  while (queue.length) {
    const blocker = queue.shift() as Task;
    if (!blocker.dueDate) continue;
    for (const next of blocking(blocker, tasks)) {
      const start = next.assignedDate || next.dueDate;
      if (moved.has(next.id) || next.status === "completed" || !start || start > blocker.dueDate) continue;
      const by = daysBetween(start, blocker.dueDate) + 1;
      const patch = { assignedDate: next.assignedDate && addDays(next.assignedDate, by), dueDate: next.dueDate && addDays(next.dueDate, by) };
      const later = { ...next, ...patch };
      moved.set(next.id, later);
      out.push({ task: next, patch });
      queue.push(later);
    }
  }
  return out;
}
// The longest chain of dependent work: a day lost here is a day lost for the whole project.
export function criticalPath(tasks: Task[]) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const length = (task: Task) => (task.assignedDate && task.dueDate ? Math.max(1, daysBetween(task.assignedDate, task.dueDate) + 1) : 1);
  const best = new Map<string, { days: number; path: string[] }>();
  const walk = (task: Task, trail: string[]): { days: number; path: string[] } => {
    const known = best.get(task.id);
    if (known) return known;
    const before = (task.blockedBy ?? []).flatMap((id) => {
      const other = byId.get(id);
      return other && !trail.includes(id) ? [walk(other, [...trail, task.id])] : [];
    });
    const longest = before.sort((a, b) => b.days - a.days)[0];
    const result = { days: (longest?.days ?? 0) + length(task), path: [...(longest?.path ?? []), task.id] };
    best.set(task.id, result);
    return result;
  };
  const paths = tasks.map((task) => walk(task, [])).filter((item) => item.path.length > 1);
  return new Set(paths.sort((a, b) => b.days - a.days)[0]?.path ?? []);
}

// --- Custom fields
export const FIELD_TYPES: { value: Field["type"]; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "money", label: "Money" },
  { value: "date", label: "Date" },
  { value: "checkbox", label: "Checkbox" },
  { value: "dropdown", label: "Dropdown" },
  { value: "labels", label: "Labels, several at once" },
  { value: "people", label: "People" },
  { value: "rating", label: "Rating, 1 to 5" },
  { value: "progress", label: "Progress, 0 to 100%" },
  { value: "url", label: "Website" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "formula", label: "Formula" },
];
export const NUMERIC: Field["type"][] = ["number", "money", "rating", "progress", "formula"];
export const fieldsFor = (fields: Field[], projectId: string) => fields.filter((field) => !field.projectIds.length || field.projectIds.includes(projectId));

// Numbers in {curly brackets} are field names: ({Price} - {Cost}) * 2. Reads + - * / and brackets, nothing else.
export function formula(source: string, valueOf: (name: string) => number | null): number | null {
  const tokens = source.match(/\{[^}]*\}|\d+(?:\.\d+)?|[-+*/()]|\S/g) ?? [];
  let at = 0;
  const bad = () => new Error("bad formula");
  const atom = (): number => {
    const token = tokens[at++];
    if (token === "(") {
      const value = sum();
      if (tokens[at++] !== ")") throw bad();
      return value;
    }
    if (token === "-") return -atom();
    if (token?.startsWith("{") && token.length > 2) {
      const value = valueOf(token.slice(1, -1).trim());
      if (value === null) throw bad();
      return value;
    }
    if (!token || !/^\d/.test(token)) throw bad();
    return Number(token);
  };
  const product = (): number => {
    let value = atom();
    while (tokens[at] === "*" || tokens[at] === "/") value = tokens[at++] === "*" ? value * atom() : value / atom();
    return value;
  };
  function sum(): number {
    let value = product();
    while (tokens[at] === "+" || tokens[at] === "-") value = tokens[at++] === "+" ? value + product() : value - product();
    return value;
  }
  try {
    const value = sum();
    return at === tokens.length && Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
  } catch {
    return null;
  }
}
export function fieldNumber(task: Task, field: Field, fields: Field[], depth = 0): number | null {
  if (field.type !== "formula") {
    const value = task.custom?.[field.id];
    return typeof value === "number" ? value : null;
  }
  if (depth > 5) return null; // a formula that uses itself
  return formula(field.formula ?? "", (name) => {
    const lower = name.toLowerCase();
    if (lower === "estimate") return (task.estimate ?? 0) / 60; // hours
    if (lower === "points") return task.points ?? 0;
    const other = fields.find((item) => item.name.trim().toLowerCase() === lower);
    return other ? (fieldNumber(task, other, fields, depth + 1) ?? 0) : null;
  });
}
export function fieldText(task: Task, field: Field, fields: Field[], nameOf: (id: string) => string): string {
  if (NUMERIC.includes(field.type)) {
    const value = fieldNumber(task, field, fields);
    if (value === null) return "";
    return field.type === "money" ? `₹${value.toLocaleString("en-IN")}` : field.type === "progress" ? `${value}%` : value.toLocaleString("en-IN");
  }
  const value = task.custom?.[field.id];
  if (value === undefined || value === null || value === "") return "";
  if (field.type === "checkbox") return value ? "Yes" : "";
  if (field.type === "date") return formatDate(String(value));
  const option = (id: string) => field.options?.find((item) => item.id === id)?.name ?? "";
  if (field.type === "dropdown") return option(String(value));
  if (Array.isArray(value)) return value.map((id) => (field.type === "people" ? nameOf(id) : option(id))).filter(Boolean).join(", ");
  return String(value);
}

// --- Filters, sorting and groups, the same for every view
export type TaskFilter = { text: string; person: string; status: string; priority: string; due: string; tag: string; type: string; field: string; value: string };
export type TaskSort = "manual" | "due" | "start" | "priority" | "name" | "newest" | "updated";
export const NO_FILTER: TaskFilter = { text: "", person: "", status: "", priority: "", due: "", tag: "", type: "", field: "", value: "" };
export function filterTasks(tasks: Task[], filter: TaskFilter) {
  const text = filter.text.trim().toLowerCase();
  const weekEnd = addDays(today(), 7);
  return tasks.filter((task) => {
    const value = filter.field ? task.custom?.[filter.field] : undefined;
    return (
      (!text || `${task.title} ${task.description} ${(task.tags ?? []).join(" ")} ${task.id.slice(0, 8)}`.toLowerCase().includes(text)) &&
      (!filter.person || (filter.person === "none" ? !task.employeeIds.length : task.employeeIds.includes(filter.person))) &&
      (!filter.status || task.status === filter.status || task.stageId === filter.status) &&
      (!filter.priority || task.priority === filter.priority) &&
      (!filter.tag || (task.tags ?? []).includes(filter.tag)) &&
      (!filter.type || (task.type ?? "task") === filter.type) &&
      (!filter.field || !filter.value || (Array.isArray(value) ? value.includes(filter.value) : String(value ?? "").toLowerCase().includes(filter.value.toLowerCase()))) &&
      (filter.due === "" ||
        (filter.due === "overdue" && isOverdue(task)) ||
        (filter.due === "today" && task.dueDate === today()) ||
        (filter.due === "week" && Boolean(task.dueDate) && task.dueDate >= today() && task.dueDate <= weekEnd) ||
        (filter.due === "none" && !task.dueDate))
    );
  });
}
export const orderOf = (task: Task) => task.order ?? task.createdAt;
export function sortTasks(tasks: Task[], sort: TaskSort) {
  const list = sortByDueDate(tasks);
  if (sort === "manual") return list.sort((a, b) => orderOf(a) - orderOf(b));
  if (sort === "start") return list.sort((a, b) => (a.assignedDate || "9999").localeCompare(b.assignedDate || "9999"));
  if (sort === "priority") return list.sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority));
  if (sort === "name") return list.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === "newest") return list.sort((a, b) => b.createdAt - a.createdAt);
  if (sort === "updated") return list.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  return list;
}
// Dropping a task before another one: halfway between it and the task above it.
export function orderBefore(target: Task, tasks: Task[]) {
  const sorted = sortTasks(tasks, "manual");
  const above = sorted[sorted.findIndex((task) => task.id === target.id) - 1];
  return above ? (orderOf(above) + orderOf(target)) / 2 : orderOf(target) - 1000;
}

export type GroupBy = "none" | "status" | "section" | "person" | "priority" | "tag" | "type" | "due" | "project" | `field:${string}`;
// `patch` is what a task needs to belong here: used when one is dropped in, and for a new one added here. Null = cannot be dropped here.
export type Group = { id: string; name: string; tone?: number; limit?: number; tasks: Task[]; patch: ((task?: Task, from?: string) => Partial<Task>) | null }; // `from` = the group it was dragged out of
export function groupTasks(tasks: Task[], by: GroupBy, ctx: { project?: Project; projects: Project[]; fields: Field[]; people: Member[]; nameOf: (id: string) => string }): Group[] {
  const pick = (test: (task: Task) => boolean) => tasks.filter(test);
  if (by === "status")
    return columnsFor(tasks, ctx.project).map((stage) => ({
      id: stage.id,
      name: stage.name,
      tone: stage.tone,
      limit: stage.limit,
      tasks: pick((task) => (ctx.project ? stageOf(task, ctx.project).id === stage.id : task.status === stage.group)),
      patch: (task) => toStage(ctx.project || !task ? stage : firstStage(ctx.projects.find((project) => project.id === task.projectId), stage.group)),
    }));
  if (by === "section") {
    const sections = [{ id: "", name: "Tasks" }, ...(ctx.project?.sections ?? [])];
    const of = (task: Task) => (sections.some((section) => section.id === task.sectionId) ? task.sectionId : ""); // tasks of a deleted section fall back to the first
    return sections.map((section) => ({ ...section, tasks: pick((task) => of(task) === section.id), patch: () => ({ sectionId: section.id }) }));
  }
  if (by === "person") {
    const ids = new Set([...ctx.people.map((person) => person.id), ...tasks.flatMap((task) => task.employeeIds)]);
    const groups: Group[] = [...ids].map((id) => ({ id, name: ctx.nameOf(id), tasks: pick((task) => task.employeeIds.includes(id)), patch: (task, from) => ({ employeeIds: [...new Set([...(task?.employeeIds ?? []).filter((other) => other !== from), id])] }) }));
    return [...groups.sort((a, b) => a.name.localeCompare(b.name)), { id: "none", name: "Unassigned", tasks: pick((task) => !task.employeeIds.length), patch: () => ({ employeeIds: [] }) }];
  }
  if (by === "priority") return PRIORITIES.map((priority) => ({ id: priority, name: priorityLabel(priority).replace(" priority", ""), tasks: pick((task) => task.priority === priority), patch: () => ({ priority }) }));
  if (by === "type") return TYPES.map(({ value, label }) => ({ id: value, name: label, tasks: pick((task) => (task.type ?? "task") === value), patch: () => ({ type: value }) }));
  if (by === "project") return ctx.projects.map((project) => ({ id: project.id, name: project.name, tasks: pick((task) => task.projectId === project.id), patch: () => ({ projectId: project.id, sectionId: "", stageId: "" }) }));
  if (by === "tag") {
    const tags = [...new Set(tasks.flatMap((task) => task.tags ?? []))].sort();
    return [
      ...tags.map((tag) => ({ id: tag, name: tag, tasks: pick((task) => (task.tags ?? []).includes(tag)), patch: (task?: Task) => ({ tags: [...new Set([...(task?.tags ?? []), tag])] }) })),
      { id: "none", name: "No tag", tasks: pick((task) => !task.tags?.length), patch: () => ({ tags: [] }) },
    ];
  }
  if (by === "due") {
    const now = today();
    const week = addDays(now, 7);
    return [
      { id: "late", name: "Overdue", tasks: pick(isOverdue), patch: null },
      { id: "today", name: "Today", tasks: pick((task) => task.dueDate === now), patch: () => ({ dueDate: now }) },
      { id: "week", name: "Next 7 days", tasks: pick((task) => task.dueDate > now && task.dueDate <= week), patch: () => ({ dueDate: week }) },
      { id: "later", name: "Later", tasks: pick((task) => task.dueDate > week), patch: null },
      { id: "past", name: "Done earlier", tasks: pick((task) => task.status === "completed" && Boolean(task.dueDate) && task.dueDate < now), patch: null },
      { id: "none", name: "No date", tasks: pick((task) => !task.dueDate), patch: () => ({ dueDate: "" }) },
    ];
  }
  const field = by.startsWith("field:") ? ctx.fields.find((item) => item.id === by.slice(6)) : undefined;
  if (field) {
    const groups: Group[] = (field.options ?? []).map((option) => ({ id: option.id, name: option.name, tasks: pick((task) => task.custom?.[field.id] === option.id), patch: () => ({ custom: { [field.id]: option.id } }) }));
    return [...groups, { id: "none", name: `No ${field.name}`, tasks: pick((task) => !groups.some((group) => group.id === task.custom?.[field.id])), patch: () => ({ custom: { [field.id]: null } }) }];
  }
  return [{ id: "all", name: "Tasks", tasks, patch: () => ({}) }];
}

// Names written as @Name in a comment or message.
export const mentioned = (text: string, people: Pick<Member, "id" | "name">[]) => people.filter((person) => text.toLowerCase().includes(`@${person.name.toLowerCase()}`)).map((person) => person.id);

// --- Automations: when something happens to a task, change it, tell people, or make a new task. They run in the app of
// the person whose change started them; firestore.rules check that a worker's app does only what the automation says.
export type Event = { kind: Automation["when"] };
export function matching(automations: Automation[], kind: Automation["when"], task: Task) {
  return automations.filter(
    (item) =>
      item.active &&
      item.when === kind &&
      !task.isPrivate &&
      (!item.projectId || item.projectId === task.projectId) &&
      (kind !== "status" || !item.toStatus || item.toStatus === task.status || item.toStatus === task.stageId) &&
      (!item.ifPriority || item.ifPriority === task.priority) &&
      (!item.ifTag || (task.tags ?? []).includes(item.ifTag)) &&
      (!item.ifPerson || task.employeeIds.includes(item.ifPerson)),
  );
}
export function automationPatch(item: Automation, task: Task, project?: Project): Partial<Task> {
  const patch: Partial<Task> = {};
  const { status, priority, sectionId } = item.set;
  if (status && status !== task.status && !(status === "completed" && task.needsApproval)) Object.assign(patch, toStage(firstStage(project, status)));
  if (priority && priority !== task.priority) patch.priority = priority;
  if (sectionId && sectionId !== task.sectionId && project?.sections.some((section) => section.id === sectionId)) patch.sectionId = sectionId;
  const people = [...new Set([...(item.replacePeople ? [] : task.employeeIds), ...item.addPeople])];
  if (item.addPeople.length && people.join() !== task.employeeIds.join()) patch.employeeIds = people;
  const tags = [...new Set([...(task.tags ?? []), ...item.addTags])].slice(0, 10);
  if (tags.length !== (task.tags ?? []).length) patch.tags = tags;
  if (item.dueInDays !== null) patch.dueDate = addDays(today(), item.dueInDays);
  return patch;
}

// --- Goals
export function targetProgress(target: Target, tasks: Task[]) {
  if (target.type === "done") return target.current ? 1 : 0;
  if (target.type === "tasks") {
    const own = tasks.filter((task) => !task.isPrivate && task.projectId === target.projectId);
    return own.length ? own.filter((task) => task.status === "completed").length / own.length : 0;
  }
  const range = target.goal - target.start;
  return range ? Math.min(1, Math.max(0, (target.current - target.start) / range)) : target.current >= target.goal ? 1 : 0;
}
export const goalProgress = (goal: Goal, tasks: Task[]) => (goal.targets.length ? goal.targets.reduce((sum, target) => sum + targetProgress(target, tasks), 0) / goal.targets.length : 0);

// --- CSV import
export function parseCsv(text: string) {
  const rows: string[][] = [[""]];
  let quoted = false;
  const source = text.replace(/^\ufeff/, "");
  for (let at = 0; at < source.length; at += 1) {
    const char = source[at];
    const row = rows[rows.length - 1];
    if (quoted) {
      if (char !== '"') row[row.length - 1] += char;
      else if (source[at + 1] === '"') row[row.length - 1] += source[at++];
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") row.push("");
    else if (char === "\n") rows.push([""]);
    else if (char !== "\r") row[row.length - 1] += char;
  }
  return rows.filter((row) => row.some((cell) => cell.trim()));
}
// Day-first unless the first number cannot be a day; ClickUp exports (1735000000000) and written dates also work.
export function readDay(value: string) {
  const text = value.trim();
  const pad = (part: string | number) => String(part).padStart(2, "0");
  const valid = (day: string) => (/^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(parseDay(day).getTime()) && Number(day.slice(-2)) === parseDay(day).getDate() ? day : "");
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return valid(text.slice(0, 10));
  const parts = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (parts) return valid(Number(parts[2]) > 12 ? `${parts[3]}-${pad(parts[1])}-${pad(parts[2])}` : `${parts[3]}-${pad(parts[2])}-${pad(parts[1])}`);
  const date = /^\d{12,13}$/.test(text) ? new Date(Number(text)) : /[a-z]{3}/i.test(text) ? new Date(text) : null;
  return date && !Number.isNaN(date.getTime()) ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` : "";
}
const HEADS: Record<string, string[]> = {
  title: ["task name", "task", "title", "name"],
  description: ["description", "task content", "details", "notes"],
  status: ["status"],
  priority: ["priority"],
  people: ["assignees", "assignee", "people", "assigned to"],
  start: ["start date", "start", "start date text"],
  due: ["due date", "due", "due date text"],
  tags: ["tags", "tag"],
};
export type ImportedRow = Pick<Task, "title" | "description" | "status" | "priority" | "assignedDate" | "dueDate" | "tags"> & { people: string[] };
export function importRows(rows: string[][]): ImportedRow[] {
  const head = rows[0]?.map((cell) => cell.trim().toLowerCase()) ?? [];
  const column = (key: string) => HEADS[key].map((name) => head.indexOf(name)).find((index) => index >= 0) ?? -1;
  if (column("title") < 0) throw new Error("The first line needs a column called Task name.");
  const status = (value: string): TaskStatus => {
    if (/done|complete|closed/i.test(value)) return "completed";
    if (/review|approv/i.test(value)) return "review";
    return /progress|ongoing|doing|active/i.test(value) ? "ongoing" : "assigned";
  };
  const priority = (value: string): TaskPriority => PRIORITIES.find((item) => item === value.toLowerCase()) ?? ({ "1": "urgent", "2": "high", "4": "low" } as Record<string, TaskPriority>)[value] ?? "medium";
  const split = (value: string) => value.replace(/^\[|\]$/g, "").split(/[;,]/).map((part) => part.trim()).filter(Boolean);
  return rows.slice(1).flatMap((row) => {
    const get = (key: string) => (row[column(key)] ?? "").trim();
    const title = get("title").slice(0, 200);
    if (!title) return [];
    return [{ title, description: get("description").slice(0, 10000), status: status(get("status")), priority: priority(get("priority")), assignedDate: readDay(get("start")), dueDate: readDay(get("due")), tags: split(get("tags")).map((tag) => tag.toLowerCase().slice(0, 30)).slice(0, 10), people: split(get("people")) }];
  });
}
