// Reminders without the screen: reading a time from typed words, the next time of a repeating one, and what is left to do.
import { readLine } from "./quick.ts";
import type { Notice, Reminder, Task } from "./types";
import { addDays, isoDay, nextDay, parseDay, plural, sortByDueDate } from "./utils.ts";
import { daysBetween, descendants } from "./work.ts";

export const atTime = (day: string, hour: number, minute = 0) => parseDay(day).setHours(hour, minute, 0, 0);

const WAIT = /(?:^|\s)in (\d{1,3}) ?(m|mins?|minutes?|h|hrs?|hours?)(?=\s|$)/i;
const CLOCK = /(?:^|\s)(?:at )?(\d{1,2})(?:[:.](\d{2}))? ?([ap]m)(?=\s|$)|(?:^|\s)at (\d{1,2})(?:[:.](\d{2}))?(?=\s|$)|(?:^|\s)(\d{1,2}):(\d{2})(?=\s|$)/i;

// "Call Rao tomorrow 4pm" -> its words and its time; 0 = no time in it.
export function readReminder(typed: string, now = Date.now()): { text: string; at: number } {
  const line = typed.trim();
  const wait = WAIT.exec(line);
  if (wait) return { text: line.replace(wait[0], "").trim(), at: now + Number(wait[1]) * (wait[2][0].toLowerCase() === "h" ? 3_600_000 : 60_000) };
  const clock = CLOCK.exec(line);
  let hour = Number(clock?.[1] ?? clock?.[4] ?? clock?.[6]);
  const minute = Number(clock?.[2] ?? clock?.[5] ?? clock?.[7] ?? 0);
  if (clock?.[3]) hour = (hour % 12) + (clock[3].toLowerCase() === "pm" ? 12 : 0);
  else if (clock?.[4] && hour > 0 && hour < 8) hour += 12; // "at 4" is an afternoon at work
  const timed = Boolean(clock) && hour < 24 && minute < 60;
  const { title, dueDate } = readLine(timed ? line.replace(clock![0], "") : line, { people: [], projects: [], userId: "" });
  if (!timed && !dueDate) return { text: line, at: 0 };
  if (!timed) hour = 9;
  const today = isoDay(new Date(now));
  const at = atTime(dueDate || today, hour, timed ? minute : 0);
  return { text: title, at: at <= now && !dueDate ? atTime(addDays(today, 1), hour, minute) : at };
}

export function quickTimes(due = "", now = Date.now()): { label: string; at: number }[] {
  const today = isoDay(new Date(now));
  const monday = addDays(today, ((8 - new Date(now).getDay()) % 7) || 7);
  return [
    { label: "In 10 minutes", at: now + 600_000 },
    { label: "In 1 hour", at: now + 3_600_000 },
    { label: "This evening", at: atTime(today, 18) },
    { label: "Tomorrow morning", at: atTime(addDays(today, 1), 9) },
    { label: "Next Monday", at: atTime(monday, 9) },
    ...(due ? [{ label: "Day before it is due", at: atTime(addDays(due, -1), 9) }, { label: "On the due date", at: atTime(due, 9) }] : []),
  ].filter((item, index, all) => item.at > now + 60_000 && all.findIndex((other) => other.at === item.at) === index);
}

export function whenText(at: number, now = Date.now()) {
  const date = new Date(at);
  const days = daysBetween(isoDay(new Date(now)), isoDay(date));
  const day = days === 0 ? "Today" : days === 1 ? "Tomorrow" : days === -1 ? "Yesterday" : date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  return `${day}, ${date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
}

// The next time of a repeating reminder, counted from its own time and not from a snoozed one.
export function nextTime({ at, base, repeat = "" }: Pick<Reminder, "at" | "base" | "repeat">, now = Date.now()) {
  const own = new Date(base || at);
  let day = isoDay(own);
  let next = own.getTime();
  while (next <= now) {
    day = nextDay(day, repeat);
    next = atTime(day, own.getHours(), own.getMinutes());
  }
  return next;
}

export function dueWords(due: string, today: string) {
  if (!due) return "No due date";
  const days = daysBetween(today, due);
  return days < 0 ? `${plural(-days, "day")} late` : days === 0 ? "Due today" : days === 1 ? "Due tomorrow" : `${days} days left`;
}

// What is still open in a task: its checklist and its subtasks.
export function leftOf(task: Task, tasks: Task[]) {
  const steps = task.subtasks ?? [];
  const parts = descendants(task.id, tasks).filter((item) => item.status !== "trashed");
  const total = steps.length + parts.length;
  const openSteps = steps.filter((item) => !item.done);
  const openParts = parts.filter((item) => item.status !== "completed");
  return { total, done: total - openSteps.length - openParts.length, steps: openSteps, parts: openParts };
}

// Someone's own open work that is due by today, the oldest first.
export const leftToday = (tasks: Task[], userId: string, today: string) =>
  sortByDueDate(tasks.filter((task) => task.employeeIds.includes(userId) && ["assigned", "ongoing"].includes(task.status) && task.dueDate && task.dueDate <= today));

// Open work with a deadline that someone answers for, the first one first: their own, for a manager the whole team's.
export const watched = (tasks: Task[], userId: string, manager: boolean) =>
  sortByDueDate(tasks.filter((task) => task.dueDate && ["assigned", "ongoing"].includes(task.status) && (task.employeeIds.includes(userId) || (manager && !task.isPrivate))));

// The doomsday clock. Minutes to midnight, 15 = far away.
export function doom(tasks: Task[], userId: string, manager: boolean, now = Date.now()) {
  const [task] = watched(tasks, userId, manager);
  if (!task) return { task, stage: "calm", minutes: 15, words: "All safe" };
  const days = daysBetween(isoDay(new Date(now)), task.dueDate);
  if (days < 0) return { task, stage: "late", minutes: 0, words: `${plural(-days, "day")} late` };
  const left = Math.max(0, Math.floor((atTime(addDays(task.dueDate, 1), 0) - now) / 1000));
  const two = (value: number) => String(value).padStart(2, "0");
  const clock = `${two(Math.floor(left / 3600) % 24)}:${two(Math.floor(left / 60) % 60)}:${two(left % 60)}`;
  return { task, stage: days === 0 ? "today" : days <= 3 ? "near" : "calm", minutes: days ? Math.min(15, 2 + 2 * days) : (left / 86_400) * 3, words: days ? `${plural(days, "day")} ${clock}` : clock };
}

// Messages from the "Remind" buttons; the words are in Helper.tsx and Day.tsx.
export const isAsk = (notice: Notice, now = Date.now()) => !notice.read && notice.createdAt > now - 86_400_000 && /^asks (about |you to plan )/.test(notice.text);
