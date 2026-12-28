// Everything that happens when a task changes: history, inbox messages, time per status, the next round of a repeating
// task, tasks that were waiting for it, and automations. Every view saves through here.
import { addComment, changeItem, createTasks, deleteItem, notify, saveItem, updateTask, type Who } from "../services/workspace";
import { DIRECT } from "./chats";
import { nextTime } from "./remind";
import type { Automation, Channel, Member, Project, Reminder, Task, Workspace } from "./types";
import { canEditTask, changeNotices, describeChange, newId, nextRound, today } from "./utils";
import { automationPatch, blocking, matching, openBlockers, pushedDates, stageOf, timeInStages } from "./work";

export type Ctx = { who: Who; user: Member; workspace: Workspace; projects: Project[]; tasks: Task[]; automations: Automation[]; nameOf: (id: string) => string };

// A repeating reminder moves on to its next time, any other one is gone.
export const finishReminder = (who: Who, reminder: Reminder) =>
  reminder.repeat ? changeItem(who, "reminders", reminder.id, { at: nextTime(reminder), base: 0 }) : deleteItem(who, "reminders", reminder.id);

// The chat with one person: the one there is, else a new one. Gives its id.
export async function chatWith({ who, channels }: { who: Who; channels: Channel[] }, personId: string) {
  const old = channels.find((channel) => channel.name === DIRECT && channel.memberIds.includes(personId));
  if (old) return old.id;
  const channel: Channel = { id: newId(), name: DIRECT, open: false, memberIds: [who.id, personId], by: who.id, lastAt: Date.now(), lastBy: who.id, createdAt: Date.now(), count: 0 };
  await saveItem(who, "channels", channel);
  return channel.id;
}

export function newTask(ctx: Ctx, part: Partial<Task> & Pick<Task, "title">): Task {
  return {
    description: "",
    employeeIds: [],
    assignedDate: "",
    dueDate: "",
    status: "assigned",
    priority: "medium",
    projectId: "",
    sectionId: "",
    isPrivate: false,
    createdAt: Date.now(),
    statusAt: Date.now(),
    ...part,
    id: part.id ?? newId(),
    createdBy: ctx.who.id,
  };
}
export async function addTasks(ctx: Ctx, tasks: Task[]) {
  // Batches of 60 stay under the database's limits for one save.
  for (let at = 0; at < tasks.length; at += 60) await createTasks(ctx.who, tasks.slice(at, at + 60));
  for (const task of tasks) await automate(ctx, "created", task);
}

export async function changeTask(ctx: Ctx, task: Task, patch: Partial<Task>, by?: Automation): Promise<string> {
  const { who, user, workspace, projects, nameOf } = ctx;
  const change = { ...patch, ...(by ? { autoId: by.id } : {}) };
  const project = projects.find((item) => item.id === task.projectId);
  const moved = patch.status !== undefined && patch.status !== task.status;
  if (moved || (patch.stageId !== undefined && patch.stageId !== stageOf(task, project).id)) {
    if (moved && patch.stageId === undefined) change.stageId = "";
    change.statusMs = timeInStages(task, project);
    change.statusAt = Date.now();
  }
  if (moved) change.completedAt = patch.status === "completed" ? Date.now() : patch.status === "trashed" ? (task.completedAt ?? 0) : 0;
  const done = moved && patch.status === "completed";
  const after: Task = { ...task, ...change, custom: { ...task.custom, ...patch.custom } };
  const stage = stageOf(after, project);
  let event = describeChange(task, patch, nameOf);
  if (patch.stageId && !moved && stage.id !== stageOf(task, project).id) event = `moved it to ${stage.name}`;
  if (by && event) event = `${event} (automation: ${by.name})`;
  await updateTask(who, task.id, change, {
    event,
    notices: patch.status === "trashed" || task.status === "trashed" ? [] : changeNotices(task, patch, canEditTask(user, task, workspace.employerId)),
    next: done ? nextRound(task) : null,
  });
  if (by || task.isPrivate || patch.status === "trashed") return "";

  let note = "";
  // Work that was waiting for this task can start.
  if (done) {
    const rest = ctx.tasks.filter((other) => other.id !== task.id);
    for (const other of blocking(task, rest)) {
      if (openBlockers(other, rest).length || other.status === "completed") continue;
      await notify(who, other.employeeIds, other.id, `finished ${task.title}, so ${other.title} can start`);
      if (canEditTask(user, other, workspace.employerId)) await automate(ctx, "unblocked", other);
    }
  }
  if (patch.dueDate && patch.dueDate > (task.dueDate || "")) {
    const pushed = pushedDates(after, ctx.tasks).filter((item) => canEditTask(user, item.task, workspace.employerId));
    for (const item of pushed) await updateTask(who, item.task.id, item.patch, { event: `moved the dates because ${task.title} ends later`, notices: changeNotices(item.task, item.patch, true) });
    if (pushed.length) note = `${pushed.length} waiting ${pushed.length === 1 ? "task" : "tasks"} moved too.`;
  }
  if (moved || patch.stageId !== undefined) await automate(ctx, "status", after);
  if (patch.priority && patch.priority !== task.priority) await automate(ctx, "priority", after);
  if (patch.dueDate !== undefined && patch.dueDate !== task.dueDate) await automate(ctx, "due", after);
  if (patch.employeeIds?.some((id) => !task.employeeIds.includes(id))) await automate(ctx, "assigned", after);
  if (patch.subtasks?.length && patch.subtasks.every((item) => item.done) && !(task.subtasks ?? []).every((item) => item.done)) await automate(ctx, "checklist", after);
  return note;
}

// One automation never starts another, so they cannot run in circles.
export async function automate(ctx: Ctx, kind: Automation["when"], start: Task) {
  let task = start;
  // The database lets a worker trigger only what follows from their own work; the rest runs when a manager makes the change.
  if (!canEditTask(ctx.user, start, ctx.workspace.employerId) && !["created", "status", "checklist", "comment"].includes(kind)) return;
  for (const item of matching(ctx.automations, kind, start)) {
    const project = ctx.projects.find((other) => other.id === task.projectId);
    const patch = automationPatch(item, task, project);
    try {
      if (Object.keys(patch).length) {
        await changeTask(ctx, task, patch, item);
        task = { ...task, ...patch };
      }
      if (item.comment) await addComment(ctx.who, task, item.comment);
      if (item.notify.length) await notify(ctx.who, item.notify, task.id, `${item.name}: ${task.title}`);
      if (item.newTask) await createTasks(ctx.who, [newTask(ctx, { title: item.newTask.title, employeeIds: item.newTask.employeeIds, projectId: task.projectId, parentId: task.id, assignedDate: today(), autoId: item.id })]);
    } catch (reason) {
      console.warn(`Automation "${item.name}" did not finish.`, reason);
      throw new Error(`Saved, but the automation "${item.name}" could not finish.`);
    }
  }
}
