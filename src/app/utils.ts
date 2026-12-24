import type { Client, Member, Repeat, Task, TaskPriority, TaskStatus, Template } from "./types";

export const COLUMNS: { status: TaskStatus; title: string }[] = [
  { status: "assigned", title: "Assigned" },
  { status: "ongoing", title: "Ongoing" },
  { status: "review", title: "In review" },
  { status: "completed", title: "Completed" },
];
export const COLORS = ["#d8f3dc", "#dbeafe", "#fef3c7", "#fce7f3", "#ede9fe"];

// Dates are plain local-calendar days ("2026-12-23"). Never use toISOString here: it shifts the day in India.
export function isoDay(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function today() {
  return isoDay(new Date());
}
export function parseDay(value: string) {
  return new Date(`${value}T00:00:00`);
}
export function addDays(value: string, days: number) {
  const date = parseDay(value);
  date.setDate(date.getDate() + days);
  return isoDay(date);
}
function show(value: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-US", options).format(parseDay(value));
}
export function formatDate(value: string) {
  return value ? show(value, { month: "short", day: "numeric" }) : "No date";
}
export function formatMonth(value: string) {
  return show(value, { month: "long", year: "numeric" });
}
export function formatToday() {
  return show(today(), { weekday: "long", month: "long", day: "numeric" });
}
// Whole weeks from the Sunday on or before `anchor`.
export function weekDays(anchor: string, count = 7) {
  const sunday = addDays(anchor, -parseDay(anchor).getDay());
  return Array.from({ length: count }, (_, index) => {
    const iso = addDays(sunday, index);
    return { iso, label: show(iso, { weekday: "short" }).toUpperCase(), shortDate: formatDate(iso) };
  });
}
// Same day next month; 31 Jan becomes 28 Feb.
export function addMonth(value: string) {
  const date = parseDay(value);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + 1);
  date.setDate(Math.min(day, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()));
  return isoDay(date);
}
export function timeAgo(at: number, now = Date.now()) {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return formatDate(isoDay(new Date(at)));
}
// First and last day (index) a task covers in a row of days, or null when it is outside them.
export function weekSpan(task: Pick<Task, "assignedDate" | "dueDate">, days: { iso: string }[]) {
  const a = task.assignedDate || task.dueDate;
  const b = task.dueDate || task.assignedDate;
  if (!a) return null;
  const [start, end] = a <= b ? [a, b] : [b, a];
  if (end < days[0].iso || start > days[days.length - 1].iso) return null;
  const first = days.findIndex((day) => day.iso >= start);
  const last = days.filter((day) => day.iso <= end).length - 1;
  return { first, last };
}
export function isOverdue(task: Pick<Task, "dueDate" | "status">) {
  return Boolean(task.dueDate) && task.status !== "completed" && task.dueDate < today();
}
export function sortByDueDate(tasks: Task[]) {
  return [...tasks].sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999") || a.title.localeCompare(b.title));
}
// How a task looks on the calendar: done, late, due by tomorrow, or on track.
export function deadlineTone(task: Pick<Task, "dueDate" | "status">) {
  if (task.status === "completed") return "finished";
  if (isOverdue(task)) return "late";
  return task.dueDate && task.dueDate <= addDays(today(), 1) ? "soon" : "track";
}

// What one click on the status circle does.
export function nextStatus(task: Pick<Task, "status" | "needsApproval">, canApprove: boolean): TaskStatus {
  if (task.status === "assigned") return "ongoing";
  if (task.status === "ongoing") return task.needsApproval ? "review" : "completed";
  if (task.status === "review") return canApprove || !task.needsApproval ? "completed" : "ongoing";
  return "assigned";
}
export function statusLabel(status: TaskStatus) {
  return COLUMNS.find((column) => column.status === status)?.title ?? status;
}
export function priorityLabel(priority: TaskPriority) {
  return `${priority[0].toUpperCase()}${priority.slice(1)} priority`;
}

// Same limits as firestore.rules; keep the two in step.
export function canEditTask(user: Member, task: Task, employerId: string) {
  if (task.isPrivate) return task.createdBy === user.id;
  if (user.role === "employer") return true;
  return user.role === "admin" && !task.employeeIds.includes(employerId);
}
// The person doing the work: status and checklist only. Approved work can only be reopened by a manager.
export function canChangeStatus(user: Member, task: Task, employerId: string) {
  if (canEditTask(user, task, employerId)) return true;
  return !task.isPrivate && task.employeeIds.includes(user.id) && !(task.needsApproval && task.status === "completed");
}
export function canSetStatus(user: Member, task: Task, employerId: string, status: TaskStatus) {
  if (canEditTask(user, task, employerId)) return true;
  return canChangeStatus(user, task, employerId) && !(status === "completed" && task.needsApproval);
}
export function canDeleteTask(user: Member, task: Task) {
  return task.isPrivate ? task.createdBy === user.id : user.role === "employer";
}

export function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 16 ? "Good afternoon" : "Good evening";
}
export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? "";
}
export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
}
export function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}
export function hours(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(" ");
}

export type TaskFilter = { text: string; person: string; priority: string; due: string; tag: string };
export type TaskSort = "due" | "priority" | "name" | "newest";
export const NO_FILTER: TaskFilter = { text: "", person: "", priority: "", due: "", tag: "" };
const RANK: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

export function filterTasks(tasks: Task[], filter: TaskFilter) {
  const text = filter.text.trim().toLowerCase();
  const weekEnd = addDays(today(), 7);
  return tasks.filter(
    (task) =>
      (!text || `${task.title} ${task.description} ${(task.tags ?? []).join(" ")}`.toLowerCase().includes(text)) &&
      (!filter.person || task.employeeIds.includes(filter.person)) &&
      (!filter.priority || task.priority === filter.priority) &&
      (!filter.tag || (task.tags ?? []).includes(filter.tag)) &&
      (filter.due === "" ||
        (filter.due === "overdue" && isOverdue(task)) ||
        (filter.due === "week" && Boolean(task.dueDate) && task.dueDate >= today() && task.dueDate <= weekEnd) ||
        (filter.due === "none" && !task.dueDate)),
  );
}
export function sortTasks(tasks: Task[], sort: TaskSort) {
  const byDue = sortByDueDate(tasks);
  if (sort === "priority") return byDue.sort((a, b) => RANK[a.priority] - RANK[b.priority]);
  if (sort === "name") return byDue.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === "newest") return byDue.sort((a, b) => b.createdAt - a.createdAt);
  return byDue;
}

// The next round of a repeating task, made when this one is completed. Rounds already missed are skipped.
// shortcut: a monthly task on the 31st stays on the 28th after February; store the wanted day if someone minds.
export function nextRound(task: Task): Task | null {
  if (!task.repeat || (!task.dueDate && !task.assignedDate)) return null;
  const move = (day: string) => {
    if (!day) return "";
    return task.repeat === "monthly" ? addMonth(day) : addDays(day, task.repeat === "weekly" ? 7 : 1);
  };
  let { assignedDate, dueDate } = task;
  do {
    assignedDate = move(assignedDate);
    dueDate = move(dueDate);
  } while ((dueDate || assignedDate) < today());
  return {
    ...task,
    id: newId(),
    status: "assigned",
    completedAt: 0,
    assignedDate,
    dueDate,
    subtasks: (task.subtasks ?? []).map((item) => ({ ...item, done: false })),
    createdAt: Date.now(),
  };
}
export const REPEATS: { value: Repeat; label: string }[] = [
  { value: "", label: "Does not repeat" },
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "monthly", label: "Every month" },
];

export function tasksFromTemplate(template: Pick<Template, "tasks">, base: { projectId: string; start: string; employeeId: string; createdBy: string }): Task[] {
  const now = Date.now();
  return template.tasks.map((item, index) => ({
    id: newId(),
    title: item.title,
    description: item.description,
    employeeIds: [base.employeeId],
    createdBy: base.createdBy,
    assignedDate: base.start,
    dueDate: addDays(base.start, item.days),
    status: "assigned",
    priority: "medium",
    projectId: base.projectId,
    sectionId: "",
    isPrivate: false,
    createdAt: now + index,
    subtasks: item.subtasks.map((title) => ({ id: newId(), title, done: false })),
  }));
}

// The other way round: a finished plan becomes a template. Days count from the earliest start.
export function templateFromTasks(tasks: Task[]): Template["tasks"] {
  const starts = tasks.map((task) => task.assignedDate || task.dueDate).filter(Boolean).sort();
  const days = (due: string) => (due && starts[0] ? Math.max(0, Math.round((parseDay(due).getTime() - parseDay(starts[0]).getTime()) / 86_400_000)) : 0);
  return sortByDueDate(tasks)
    .slice(0, 60)
    .map((task) => ({ title: task.title, description: task.description, days: days(task.dueDate), subtasks: (task.subtasks ?? []).map((item) => item.title) }));
}

// What an edit form changed since it was opened, so it never puts back old values of fields it did not touch.
// `live` is the record as it is now: when someone else changed the same field meanwhile, nobody's text is overwritten.
export function editedFields<T extends object>(before: T, next: Partial<T>, live: T): Partial<T> {
  const text = (value: unknown) => (!value || (Array.isArray(value) && !value.length) ? "" : JSON.stringify(value));
  const same = (a: unknown, b: unknown) => text(a) === text(b);
  const keys = (Object.keys(next) as (keyof T)[]).filter((key) => !same(next[key], before[key]));
  if (keys.some((key) => !same(live[key], before[key]) && !same(live[key], next[key])))
    throw new Error("Someone else changed the same field while you were editing. Copy your text, close this and open it again.");
  return Object.fromEntries(keys.map((key) => [key, next[key]])) as Partial<T>;
}

// One line for the task's history, or "" when the change is not worth a line.
export function describeChange(task: Task, patch: Partial<Task>, nameOf: (id: string) => string) {
  const names = (ids: string[]) => ids.map(nameOf).join(", ");
  const parts: string[] = [];
  if (patch.status && patch.status !== task.status) parts.push(`moved it to ${statusLabel(patch.status)}`);
  if (patch.employeeIds) {
    const added = patch.employeeIds.filter((id) => !task.employeeIds.includes(id));
    const removed = task.employeeIds.filter((id) => !patch.employeeIds?.includes(id));
    if (added.length) parts.push(`assigned ${names(added)}`);
    if (removed.length) parts.push(`removed ${names(removed)}`);
  }
  if (patch.dueDate !== undefined && patch.dueDate !== task.dueDate) parts.push(patch.dueDate ? `set the due date to ${formatDate(patch.dueDate)}` : "cleared the due date");
  if (patch.assignedDate !== undefined && patch.assignedDate !== task.assignedDate) parts.push(patch.assignedDate ? `set the start date to ${formatDate(patch.assignedDate)}` : "cleared the start date");
  if (patch.priority && patch.priority !== task.priority) parts.push(`set ${priorityLabel(patch.priority).toLowerCase()}`);
  if (patch.title && patch.title !== task.title) parts.push(`renamed it to "${patch.title}"`);
  if (patch.description !== undefined && patch.description !== task.description) parts.push("changed the description");
  if (patch.projectId !== undefined && patch.projectId !== task.projectId) parts.push("moved it to another project");
  if (patch.needsApproval !== undefined && patch.needsApproval !== Boolean(task.needsApproval)) parts.push(patch.needsApproval ? "asked for approval before completion" : "removed the approval step");
  return parts.join(", ");
}

// Who should hear about a change, and what they read after the sender's name.
export function changeNotices(task: Task, patch: Partial<Task>, canApprove: boolean): { to: string[]; text: string }[] {
  if (task.isPrivate) return [];
  const { title } = task;
  const out: { to: string[]; text: string }[] = [];
  const added = (patch.employeeIds ?? []).filter((id) => !task.employeeIds.includes(id));
  if (added.length) out.push({ to: added, text: `gave you a task: ${title}` });
  if (patch.status && patch.status !== task.status) {
    if (patch.status === "review") out.push({ to: [task.createdBy], text: `asks you to review ${title}` });
    else if (canApprove && task.status === "review" && patch.status === "completed") out.push({ to: [...task.employeeIds, task.createdBy], text: `approved ${title}` });
    else if (canApprove && task.status === "review") out.push({ to: task.employeeIds, text: `asked for changes on ${title}` });
    else if (patch.status === "completed") out.push({ to: [task.createdBy], text: `completed ${title}` });
  }
  if (patch.dueDate && patch.dueDate !== task.dueDate) out.push({ to: task.employeeIds, text: `moved the due date of ${title} to ${formatDate(patch.dueDate)}` });
  return out;
}

// Spreadsheet apps run cells that start with these signs as formulas, so they get a quote in front.
export function csv(rows: (string | number)[][]) {
  const cell = (value: string | number) => {
    const text = typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
    return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return "\ufeff" + rows.map((row) => row.map(cell).join(",")).join("\r\n");
}

export function clientUpdate(client: Pick<Client, "name" | "contactName">, tasks: Task[], companyName: string) {
  const list = (items: Task[], line: (task: Task) => string) => items.map((task) => `• ${line(task)}`).join("\n");
  const weekAgo = Date.now() - 7 * 86_400_000;
  const done = tasks.filter((task) => task.status === "completed" && (task.completedAt ?? 0) >= weekAgo);
  const active = sortByDueDate(tasks.filter((task) => task.status === "ongoing" || task.status === "review"));
  const next = sortByDueDate(tasks.filter((task) => task.status === "assigned")).slice(0, 5);
  return [
    `Hi ${firstName(client.contactName) || client.name}, here is your update.`,
    done.length && `*Done this week*\n${list(done, (task) => task.title)}`,
    active.length && `*In progress*\n${list(active, (task) => task.title)}`,
    next.length && `*Coming next*\n${list(next, (task) => (task.dueDate ? `${task.title} (${formatDate(task.dueDate)})` : task.title))}`,
    !done.length && !active.length && !next.length && "No open work right now.",
    `Team ${companyName}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
export function memberUpdate(member: Member, tasks: Task[]) {
  const open = sortByDueDate(tasks.filter((task) => task.status !== "completed" && task.employeeIds.includes(member.id) && !task.isPrivate));
  return `Hi ${firstName(member.name)}, ${open.length ? "your open tasks:" : "you have no open tasks."}${open.map((task, index) => `\n${index + 1}. ${task.title} (${statusLabel(task.status)}, ${isOverdue(task) ? "overdue, " : ""}${formatDate(task.dueDate)})`).join("")}`;
}
// Opens WhatsApp with the text typed in; nothing is sent until the person presses send there.
export function whatsappLink(phone: string, text: string) {
  return `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}

// Typed web address -> safe link, or "" (never javascript: and friends).
export function safeUrl(value: string) {
  const text = value.trim();
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:(?!\d)/i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".") ? url.href : "";
  } catch {
    return "";
  }
}
export function readTags(text: string) {
  return [...new Set(text.split(",").map((tag) => tag.trim().toLowerCase().slice(0, 30)).filter(Boolean))].slice(0, 10);
}
export function newId() {
  return crypto.randomUUID();
}
export function field(form: FormData, name: string) {
  const item = form.get(name);
  return typeof item === "string" ? item.trim() : "";
}
export function errorText(error: unknown, fallback: string) {
  const code = (error as { code?: string } | null)?.code ?? "";
  const known: Record<string, string> = {
    "auth/email-already-in-use": "This email already has an OperionOS login.",
    "auth/invalid-credential": "The email or password is incorrect.",
    "auth/wrong-password": "The email or password is incorrect.",
    "auth/user-not-found": "The email or password is incorrect.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/weak-password": "Use a password with at least 6 characters.",
    "auth/network-request-failed": "No connection. Check your internet and try again.",
    "auth/too-many-requests": "Too many attempts. Wait a little and try again.",
    "auth/requires-recent-login": "Sign out, sign in again, then try once more.",
    "permission-denied": "You do not have access to do that.",
  };
  return known[code] ?? (code || !(error instanceof Error) ? fallback : error.message);
}
