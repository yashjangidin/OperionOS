import type { Member, Project, Reminder, Task, Timer } from "./types";
import { addDays, canEditTask, firstName, isoDay, plural } from "./utils.ts";
import { daysBetween, openBlockers } from "./work.ts";

// What needs attention now, the most pressing first. 3 = act now, 2 = today, 1 = keep an eye on it.
export type Nudge = { id: string; level: 1 | 2 | 3; title: string; note: string; due: string; taskId?: string; projectId?: string; reminderId?: string };
type Input = { user: Member; employerId: string; tasks: Task[]; projects: Project[]; reminders: Reminder[]; timer: Timer | null; nameOf: (id: string) => string; now?: number };

const EVENING = 16; // from 4 pm, work due today is pressing
const TIMER_LIMIT = 4 * 3_600_000;
const RANK = { urgent: 0, high: 1, medium: 2, low: 3 };

export function nudges({ user, employerId, tasks, projects, reminders, timer, nameOf, now = Date.now() }: Input): Nudge[] {
  const day = isoDay(new Date(now));
  const evening = new Date(now).getHours() >= EVENING;
  const manager = user.role !== "employee";
  const open = tasks.filter((task) => task.status !== "completed" && task.status !== "trashed");
  const found: (Nudge & { rank: number })[] = [];
  const add = (nudge: Nudge, rank = 0) => found.push({ ...nudge, rank });

  for (const item of reminders) if (item.at <= now) add({ id: `reminder/${item.id}`, level: 3, title: item.text, note: "Your reminder", due: "", taskId: item.taskId || undefined, reminderId: item.id });
  if (timer && now - timer.startedAt > TIMER_LIMIT) add({ id: "timer", level: 2, title: timer.taskTitle, note: `Timer running for ${Math.floor((now - timer.startedAt) / 3_600_000)} hours. Still working on it?`, due: "", taskId: timer.taskId });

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
