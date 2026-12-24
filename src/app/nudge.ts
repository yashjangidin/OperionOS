import type { Client, Day, Member, Project, Reminder, Task, Timer } from "./types";
import { addDays, canEditTask, firstName, isoDay, plural } from "./utils.ts";
import { daysBetween, openBlockers } from "./work.ts";

// What needs attention now, the most pressing first. 3 = act now, 2 = today, 1 = keep an eye on it.
export type Nudge = { id: string; level: 1 | 2 | 3; title: string; note: string; due: string; taskId?: string; projectId?: string; reminderId?: string; people?: string[]; stuck?: boolean };
type Input = { user: Member; employerId: string; tasks: Task[]; projects: Project[]; reminders: Reminder[]; timer: Timer | null; nameOf: (id: string) => string; now?: number; days?: Day[] | null; members?: Member[]; clients?: Client[] };

const EVENING = 16; // from 4 pm, work due today is pressing
const TIMER_LIMIT = 4 * 3_600_000;
const WEEK = 7 * 86_400_000;
// Running clients with work that heard nothing for a week.
export function uninformed(clients: Client[], projects: Project[], tasks: Task[], now = Date.now()) {
  return clients.filter((client) => {
    if (client.status === "paused" || client.status === "ended" || (client.informedAt ?? 0) > now - WEEK) return false;
    const own = projects.filter((project) => project.clientId === client.id && !project.archived).map((project) => project.id);
    return tasks.some((task) => own.includes(task.projectId) && !task.isPrivate && (task.status !== "completed" || (task.completedAt ?? 0) > now - WEEK));
  });
}
const RANK = { urgent: 0, high: 1, medium: 2, low: 3 };

export function nudges({ user, employerId, tasks, projects, reminders, timer, nameOf, now = Date.now(), days = null, members = [], clients = [] }: Input): Nudge[] {
  const day = isoDay(new Date(now));
  const evening = new Date(now).getHours() >= EVENING;
  const manager = user.role !== "employee";
  const open = tasks.filter((task) => task.status !== "completed" && task.status !== "trashed");
  const hour = new Date(now).getHours();
  const workday = new Date(now).getDay() !== 0;
  const mineToday = days?.find((item) => item.by === user.id);
  const stuck = new Map((days ?? []).flatMap((item) => Object.entries(item.stuck ?? {}).map(([id, block]) => [id, { by: item.by, text: block.text }] as const)));
  const found: (Nudge & { rank: number })[] = [];
  const add = (nudge: Nudge, rank = 0) => found.push({ ...nudge, rank });

  for (const item of reminders) if (item.at <= now) add({ id: `reminder/${item.id}`, level: 3, title: item.text, note: "Your reminder", due: "", taskId: item.taskId || undefined, reminderId: item.id });
  if (timer && now - timer.startedAt > TIMER_LIMIT) add({ id: "timer", level: 2, title: timer.taskTitle, note: `Timer running for ${Math.floor((now - timer.startedAt) / 3_600_000)} hours. Still working on it?`, due: "", taskId: timer.taskId });

  // `days` is null until it is loaded, so nobody is told to plan a day that is planned already.
  if (days && workday && user.role !== "employer") {
    if (!mineToday?.startedAt && hour >= 9 && hour < 18 && open.some((task) => task.employeeIds.includes(user.id) && task.status !== "review")) add({ id: "day/start", level: 2, title: "Plan your day", note: "Pick what you will do today", due: "" });
    if (mineToday?.startedAt && !mineToday.endedAt && hour >= 18) add({ id: "day/end", level: 2, title: "Wrap up your day", note: "Say what is done and what is left", due: "" });
  }
  if (days && workday && manager && hour >= 11 && hour < 18) {
    const quiet = members.filter((person) => person.id !== user.id && !days.some((item) => item.by === person.id && item.startedAt));
    if (quiet.length) add({ id: "day/team", level: 1, title: `${quiet.length === 1 ? "1 person has" : `${quiet.length} people have`} not planned the day`, note: quiet.map((person) => firstName(person.name)).join(", "), due: "", people: quiet.map((person) => person.id) });
  }
  if (manager) {
    const waiting = uninformed(clients, projects, tasks, now);
    if (waiting.length) add({ id: "clients", level: 1, title: `${plural(waiting.length, "client")} without an update this week`, note: `${waiting.slice(0, 3).map((client) => client.name).join(", ")}${waiting.length > 3 ? ` and ${waiting.length - 3} more` : ""}`, due: "" });
  }

  for (const task of open) {
    const mine = task.employeeIds.includes(user.id);
    const left = task.dueDate ? daysBetween(day, task.dueDate) : null;
    const judge = task.status === "review" && !task.isPrivate && canEditTask(user, task, employerId);
    const say = (level: Nudge["level"], note: string) => add({ id: `task/${task.id}`, level, title: task.title, note, due: task.dueDate, taskId: task.id }, RANK[task.priority]);
    if (judge) say(left !== null && left < 0 ? 3 : 2, "Waiting for your approval");
    else if (task.status === "review") continue; // handed over: not this person's move
    else if (mine) {
      const wait = openBlockers(task, tasks)[0];
      const tail = wait ? `. Waits for ${wait.title}` : "";
      if (left !== null && left < 0) say(3, `${plural(-left, "day")} late${tail}`);
      else if (left === 0) say(evening ? 3 : 2, `${evening ? "Due today, and the day is almost over" : "Due today"}${tail}`);
      else if (left === 1) say(1, `Due tomorrow${tail}`);
      else if (task.priority === "urgent" && task.status === "assigned") say(2, "Urgent and not started");
      else if (left !== null && left <= 3 && task.status === "assigned") say(1, `Due in ${left} days, not started${tail}`);
    } else if (manager && !task.isPrivate && stuck.has(task.id)) {
      const block = stuck.get(task.id)!;
      add({ id: `stuck/${task.id}`, level: 3, title: task.title, note: `${firstName(nameOf(block.by))} is stuck: ${block.text}`, due: task.dueDate, taskId: task.id, stuck: true }, RANK[task.priority]);
    } else if (manager && !task.isPrivate && left !== null) {
      const names = task.employeeIds.map((id) => firstName(nameOf(id))).join(", ");
      if (!names && left <= 2) say(left < 0 ? 3 : 2, `Nobody has this. ${left < 0 ? `${plural(-left, "day")} late` : left === 0 ? "Due today" : left === 1 ? "Due tomorrow" : "Due in 2 days"}`);
      else if (left < 0) say(2, `${names}: ${plural(-left, "day")} late`);
      else if (left === 0) say(evening ? 2 : 1, `${names}: due today${task.status === "assigned" ? ", not started" : ""}`);
    }
  }
  if (manager)
    for (const project of projects) {
      if (project.archived || !project.dueDate || project.dueDate > addDays(day, 3)) continue;
      const count = open.filter((task) => task.projectId === project.id && !task.isPrivate).length;
      const left = daysBetween(day, project.dueDate);
      if (count) add({ id: `project/${project.id}`, level: left < 0 ? 3 : 2, title: project.name, note: `Project ${left < 0 ? `${plural(-left, "day")} late` : left === 0 ? "due today" : `due in ${plural(left, "day")}`}, ${plural(count, "task")} open`, due: project.dueDate, projectId: project.id });
    }
  return found.sort((a, b) => b.level - a.level || (a.due || "0").localeCompare(b.due || "0") || a.rank - b.rank || a.title.localeCompare(b.title)).map(({ rank: _rank, ...nudge }) => nudge);
}

// One line for the whole list, for the mascot and for the desktop.
export function sumUp(list: Nudge[]) {
  const now = list.filter((item) => item.level === 3).length;
  const today = list.filter((item) => item.level === 2).length;
  const soon = list.length - now - today;
  return [now && `${now} to do now`, today && `${today} for today`, soon && `${soon} to watch`].filter(Boolean).join(", ");
}
export function doneToday(tasks: Task[], userId: string, now = Date.now()) {
  const day = isoDay(new Date(now));
  return tasks.filter((task) => task.status === "completed" && task.employeeIds.includes(userId) && task.completedAt && isoDay(new Date(task.completedAt)) === day).length;
}
// What was not told today at this level. Deadlines keep to working hours; reminders come at the time that was chosen.
export function fresh(list: Nudge[], told: Record<string, string>, now = Date.now()) {
  const day = isoDay(new Date(now));
  const hour = new Date(now).getHours();
  return list.filter((item) => told[`${item.id}/${item.level}`] !== day && (item.reminderId || (hour >= 8 && hour < 21)));
}
