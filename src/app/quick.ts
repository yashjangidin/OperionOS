// One typed line becomes a task: "Logo for Acme tomorrow @meera #website !high".
import type { Member, Project, TaskPriority } from "./types";
import { addDays, isoDay, parseDay, today } from "./utils.ts";

export type Line = { title: string; employeeIds: string[]; projectId: string; priority?: TaskPriority; dueDate: string };

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = `(?:${MONTHS.join("|")})[a-z]*`;
const DATE = `today|tomorrow|${DAYS.join("|")}|in \\d{1,3} days?|\\d{1,2} ${MONTH}|${MONTH} \\d{1,2}`;
// Anywhere after "by" or "due", otherwise only as the last words: "Monday report" keeps its name.
const MARKED = new RegExp(`\\s(?:by|due|due on|due by)\\s(${DATE}|${DAYS.map((day) => day.slice(0, 3)).join("|")})(?=\\s|$)`, "i");
const LAST = new RegExp(`\\s(?:on\\s)?(${DATE})$`, "i");

export function readDate(words: string, from = today()) {
  const text = words.toLowerCase();
  if (text === "today") return from;
  if (text === "tomorrow") return addDays(from, 1);
  const wait = /^in (\d+)/.exec(text);
  if (wait) return addDays(from, Number(wait[1]));
  const weekday = DAYS.findIndex((day) => day === text || day.slice(0, 3) === text);
  if (weekday >= 0) return addDays(from, (weekday - parseDay(from).getDay() + 7) % 7 || 7);
  const day = Number(/\d+/.exec(text)?.[0]);
  const month = MONTHS.findIndex((name) => new RegExp(`\\b${name}`).test(text));
  if (!day || month < 0) return "";
  const year = Number(from.slice(0, 4));
  const find = (at: number) => {
    const date = new Date(at, month, day);
    return date.getMonth() === month ? isoDay(date) : ""; // 31 Feb is no day
  };
  const near = find(year);
  return near && near < from ? find(year + 1) : near;
}

const squeeze = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
// The one item meant by a few letters, or nothing when it could be two.
function only<T extends { name: string }>(items: T[], typed: string) {
  const word = squeeze(typed);
  if (!word) return undefined;
  const exact = items.filter((item) => squeeze(item.name) === word);
  const starts = items.filter((item) => squeeze(item.name).startsWith(word) || item.name.split(/\s+/).some((part) => squeeze(part).startsWith(word)));
  return exact.length === 1 ? exact[0] : starts.length === 1 ? starts[0] : undefined;
}

export function readLine(text: string, { people, projects, userId }: { people: Pick<Member, "id" | "name">[]; projects: Pick<Project, "id" | "name">[]; userId: string }): Line {
  const line: Line = { title: "", employeeIds: [], projectId: "", dueDate: "" };
  const rest = text.trim().split(/\s+/).filter((word) => {
    const name = word.slice(1);
    if (word[0] === "@") {
      const id = name.toLowerCase() === "me" ? userId : only(people, name)?.id;
      if (id && !line.employeeIds.includes(id)) line.employeeIds.push(id);
      return !id;
    }
    if (word[0] === "#") {
      const project = only(projects, name);
      if (project) line.projectId = project.id;
      return !project;
    }
    if (/^!(low|medium|high|urgent)$/i.test(word)) {
      line.priority = name.toLowerCase() as TaskPriority;
      return false;
    }
    return true;
  });
  const words = rest.join(" ");
  const found = MARKED.exec(words) ?? LAST.exec(words);
  line.dueDate = found ? readDate(found[1]) : "";
  line.title = (line.dueDate && found ? words.replace(found[0], "") : words).trim();
  return line;
}
