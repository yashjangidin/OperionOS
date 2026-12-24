// A working day of one person: what they planned, where they are stuck, and how it ended.
import type { Day, Task } from "./types";
import { isoDay, sortByDueDate } from "./utils.ts";

// Own open work, and which of it belongs on today's plan: late, due, or already begun. Otherwise the next three.
export function suggest(tasks: Task[], userId: string, date: string) {
  const open = sortByDueDate(tasks.filter((task) => task.employeeIds.includes(userId) && (task.status === "assigned" || task.status === "ongoing")));
  const picked = open.filter((task) => task.status === "ongoing" || (task.dueDate && task.dueDate <= date));
  return { open, picked: (picked.length ? picked : open.slice(0, 3)).map((task) => task.id) };
}
// Finished for this person: completed, or handed over for approval.
export const isDone = (task: Task) => task.status === "completed" || task.status === "review";

export type DayState = "stuck" | "waiting" | "working" | "free" | "closed";
export function sumDay(day: Day | undefined, tasks: Task[], personId: string, date: string) {
  const own = tasks.filter((task) => task.employeeIds.includes(personId));
  const plan = (day?.plan ?? []).flatMap((id) => own.find((task) => task.id === id) ?? []);
  const stuck = Object.entries(day?.stuck ?? {}).flatMap(([id, item]) => {
    const task = own.find((other) => other.id === id);
    return task && !isDone(task) ? [{ task, text: item.text }] : [];
  });
  const extra = own.filter((task) => !plan.includes(task) && task.status === "completed" && task.completedAt && isoDay(new Date(task.completedAt)) === date);
  const done = day?.endedAt ? (day.finished ?? 0) : plan.filter(isDone).length + extra.length;
  const now = plan.filter((task) => task.status === "ongoing");
  const state: DayState = day?.endedAt ? "closed" : stuck.length ? "stuck" : !day?.startedAt ? "waiting" : plan.some((task) => !isDone(task)) ? "working" : "free";
  return { state, plan, stuck, extra, done, total: Math.max(done, plan.length + extra.length), now: now.length ? now : plan.filter((task) => !isDone(task)).slice(0, 1) };
}
