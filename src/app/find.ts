import type { Member, Project, Task } from "./types";
import { addDays, statusLabel, today } from "./utils.ts";

export type Found = { id: string; kind: string; name: string; hint: string; words: string; score?: number };

const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export const wordsOf = (text: string) => plain(text).split(/\s+/).filter(Boolean);

// Words people type about a task without knowing its name: "mine overdue", "rohan today", "waiting for approval".
export function taskWords(task: Task, user: Member, nameOf: (id: string) => string, project?: Project) {
  const day = today();
  const open = task.status !== "completed";
  return [
    `#${task.id.slice(0, 8)}`,
    project?.name,
    project?.clientName,
    ...task.employeeIds.map(nameOf),
    ...(task.tags ?? []),
    statusLabel(task.status),
    project?.stages?.find((stage) => stage.id === task.stageId)?.name,
    task.priority,
    task.type,
    open ? "open" : "done finished",
    task.employeeIds.includes(user.id) && "mine my",
    task.isPrivate ? "private" : "team",
    !task.employeeIds.length && "unassigned nobody",
    task.status === "review" && "waiting for approval",
    open && task.dueDate && task.dueDate < day && "overdue late",
    open && task.dueDate === day && "due today",
    open && task.dueDate === addDays(day, 1) && "due tomorrow",
    open && task.dueDate >= day && task.dueDate <= addDays(day, 7) && "this week",
    !task.dueDate && "no date",
  ]
    .filter(Boolean)
    .join(" ");
}

// One letter wrong, missing, extra or swapped.
export function almost(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

// Every typed word must fit somewhere. The start of a word counts more than its middle, a name more than the rest.
export function search(items: Found[], query: string): Found[] {
  const typed = wordsOf(query);
  if (!typed.length) return [];
  const score = (item: Found, loose: boolean) => {
    const name = plain(item.name);
    const rest = plain(item.words);
    const names = name.split(/\s+/);
    const others = rest.split(/\s+/);
    let sum = name === typed.join(" ") ? 5 : 0;
    for (const word of typed) {
      if (names.some((part) => part.startsWith(word))) sum += 4;
      else if (name.includes(word)) sum += 1.5;
      else if (others.some((part) => part.startsWith(word))) sum += 2;
      else if (word.length > 2 && rest.includes(word)) sum += 1;
      else if (loose && word.length > 3 && [...names, ...others].some((part) => almost(word, part) || almost(word, part.slice(0, word.length)))) sum += 0.5;
      else return 0;
    }
    return sum;
  };
  const run = (loose: boolean) => items.map((item) => ({ ...item, score: score(item, loose) })).filter((item) => item.score > 0);
  const exact = run(false);
  return (exact.length ? exact : run(true)).sort((a, b) => b.score - a.score); // equal ones keep their order
}

// The name cut into pieces, with the typed parts marked.
export function marks(name: string, query: string): { text: string; hit: boolean }[] {
  const typed = wordsOf(query).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length);
  if (!typed.length) return [{ text: name, hit: false }];
  return name.split(new RegExp(`(${typed.join("|")})`, "gi")).map((text, index) => ({ text, hit: index % 2 === 1 })).filter((part) => part.text);
}
