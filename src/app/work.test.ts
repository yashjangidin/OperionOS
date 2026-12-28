// npm test
import assert from "node:assert/strict";
import { dayName, lastRead, length, preview, readersOf, unreadIn } from "./chats.ts";
import { marks, search, taskWords } from "./find.ts";
import { suggest, sumDay } from "./plan.ts";
import { doneToday, fresh, nudges, reason, sumUp, uninformed } from "./nudge.ts";
import { readDate, readLine } from "./quick.ts";
import { doom, leftOf, nextTime, quickTimes, readReminder, whenText } from "./remind.ts";
import type { Automation, Channel, Client, Day, Field, Member, Project, Task } from "./types.ts";
import { addDays, addMonth, canEditTask, firstName, nextDay, nextRound, today } from "./utils.ts";
import { automationPatch, columnsFor, criticalPath, descendants, fieldNumber, fieldText, filterTasks, formula, goalProgress, groupTasks, importRows, makesLoop, matching, nest, NO_FILTER, openBlockers, orderBefore, parseCsv, pushedDates, readDay, sortTasks, stageOf, timeInStages } from "./work.ts";

const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, title: id, description: "", employeeIds: ["emp"], createdBy: "boss", assignedDate: "", dueDate: "", status: "assigned", priority: "medium", projectId: "p", sectionId: "", isPrivate: false, createdAt: 1000, ...extra });
const project: Project = { id: "p", name: "P", description: "", color: "", sections: [{ id: "s", name: "S" }], createdAt: 1, stages: [{ id: "todo", name: "To do", tone: 0, group: "assigned" }, { id: "doing", name: "Doing", tone: 1, group: "ongoing" }, { id: "qa", name: "QA", tone: 2, group: "ongoing" }, { id: "done", name: "Shipped", tone: 3, group: "completed" }] };

// Stages
assert.equal(stageOf(task("a", { status: "ongoing", stageId: "qa" }), project).name, "QA");
assert.equal(stageOf(task("a", { status: "completed", stageId: "qa" }), project).name, "Shipped"); // an old stage of another group is ignored
assert.equal(stageOf(task("a", { status: "review" }), project).name, "In review"); // the project has none for this group
assert.equal(stageOf(task("a"), undefined).name, "Assigned");
assert.deepEqual(columnsFor([task("a", { status: "review" })], project).map((stage) => stage.name), ["To do", "Doing", "QA", "Shipped", "In review"]);
assert.deepEqual(timeInStages(task("a", { status: "ongoing", stageId: "qa", statusAt: 5000, statusMs: { qa: 100, todo: 7 } }), project, 6000), { qa: 1100, todo: 7 });

// Subtasks
const tree = [task("a"), task("b", { parentId: "a" }), task("c", { parentId: "b" }), task("d", { parentId: "gone" })];
assert.deepEqual(nest(tree).top.map((item) => item.id), ["a", "d"]);
assert.deepEqual(descendants("a", tree).map((item) => item.id), ["b", "c"]);
assert.deepEqual(descendants("x", [task("x", { parentId: "y" }), task("y", { parentId: "x" })]).map((item) => item.id), ["y"]); // no endless loop

// Dependencies
const chain = [task("a", { assignedDate: "2026-12-01", dueDate: "2026-12-05" }), task("b", { blockedBy: ["a"], assignedDate: "2026-12-06", dueDate: "2026-12-08" }), task("c", { blockedBy: ["b"], assignedDate: "2026-12-09", dueDate: "2026-12-09" }), task("free", { assignedDate: "2026-12-01", dueDate: "2026-12-30" })];
assert.deepEqual(openBlockers(chain[1], chain).map((item) => item.id), ["a"]);
assert.equal(openBlockers(chain[1], [{ ...chain[0], status: "completed" }]).length, 0);
assert.equal(makesLoop("a", "c", chain), true);
assert.equal(makesLoop("a", "free", chain), false);
assert.equal(makesLoop("a", "a", chain), true);
assert.deepEqual(pushedDates({ ...chain[0], dueDate: "2026-12-07" }, chain).map((item) => [item.task.id, item.patch.assignedDate, item.patch.dueDate]), [["b", "2026-12-08", "2026-12-10"], ["c", "2026-12-11", "2026-12-11"]]);
assert.deepEqual(pushedDates({ ...chain[0], dueDate: "2026-12-04" }, chain), []);
assert.deepEqual([...criticalPath(chain)], ["a", "b", "c"]);
assert.equal(criticalPath([task("a", { blockedBy: ["b"] }), task("b", { blockedBy: ["a"] })]).size, 2); // no endless loop

// Fields
const values: Record<string, number> = { Price: 100, Cost: 40 };
const at = (source: string) => formula(source, (name) => values[name] ?? null);
assert.equal(at("({Price} - {Cost}) * 2"), 120);
assert.equal(at("2 + 3 * 4 - -1"), 15);
assert.equal(at("{Price} / 0"), null);
for (const bad of ["{Nope} + 1", "2 +", "(1", "1 2", "alert(1)", "", "{}"]) assert.equal(at(bad), null, bad);
const field = (id: string, type: Field["type"], extra: Partial<Field> = {}): Field => ({ id, name: id, type, projectIds: [], createdAt: 1, ...extra });
const fields = [field("price", "money"), field("total", "formula", { formula: "{price} * {points}" }), field("size", "dropdown", { options: [{ id: "o1", name: "Big" }] }), field("loop", "formula", { formula: "{loop} + 1" }), field("who", "people")];
const priced = task("a", { points: 3, custom: { price: 1500, size: "o1", who: ["emp"] } });
assert.equal(fieldNumber(priced, fields[1], fields), 4500);
assert.equal(typeof fieldNumber(priced, fields[3], fields), "number"); // stops by itself
const show = (index: number) => fieldText(priced, fields[index], fields, (id) => `name of ${id}`);
assert.deepEqual([show(0), show(2), show(4)], ["₹1,500", "Big", "name of emp"]);

// Filters and groups
const late = task("late", { dueDate: addDays(today(), -1), tags: ["design"], description: "x" });
const mine = task("mine", { priority: "urgent", type: "bug", employeeIds: [], custom: { size: "o1" } });
const pick = (part: object) => filterTasks([late, mine], { ...NO_FILTER, ...part }).map((item) => item.id);
assert.deepEqual(pick({ due: "overdue" }), ["late"]);
assert.deepEqual(pick({ text: "DESIGN" }), ["late"]);
assert.deepEqual(pick({ person: "none" }), ["mine"]);
assert.deepEqual(pick({ type: "bug" }), ["mine"]);
assert.deepEqual(pick({ field: "size", value: "o1" }), ["mine"]);
assert.deepEqual(sortTasks([late, mine], "priority").map((item) => item.id), ["mine", "late"]);
assert.equal(orderBefore(task("b", { order: 20 }), [task("a", { order: 10 }), task("b", { order: 20 })]), 15);
const ctx = { project, projects: [project], fields, people: [{ id: "emp", name: "Emp" } as Member], nameOf: (id: string) => id };
const group = (by: Parameters<typeof groupTasks>[1]) => groupTasks([late, mine, ...tree], by, ctx);
assert.deepEqual(group("person").map((item) => [item.id, item.tasks.length]), [["emp", 5], ["none", 1]]);
assert.deepEqual(group("status")[1].patch?.(), { status: "ongoing", stageId: "doing" });
assert.deepEqual(group("field:size").map((item) => item.tasks.length), [1, 5]);
assert.deepEqual(group("tag")[0].patch?.(task("x", { tags: ["a"] })), { tags: ["a", "design"] });
for (const by of ["status", "section", "priority", "type", "due", "project", "none"] as const) assert.equal(group(by).reduce((sum, item) => sum + item.tasks.length, 0), 6, by);

// Automations
const auto: Automation = { id: "x", name: "X", active: true, projectId: "p", when: "status", toStatus: "review", ifPriority: "", ifTag: "", ifPerson: "", set: { priority: "low", status: "completed", sectionId: "s" }, addPeople: ["qa"], replacePeople: false, addTags: ["qa"], dueInDays: 2, comment: "", notify: [], newTask: null, createdAt: 1 };
assert.equal(matching([auto], "status", task("a", { status: "review" })).length, 1);
for (const other of [{ status: "ongoing" }, { status: "review", projectId: "z" }, { status: "review", isPrivate: true }] as Partial<Task>[]) assert.equal(matching([auto], "status", task("a", other)).length, 0);
assert.equal(matching([{ ...auto, active: false }], "status", task("a", { status: "review" })).length, 0);
assert.equal(matching([{ ...auto, ifTag: "seo" }], "status", task("a", { status: "review" })).length, 0);
assert.deepEqual(automationPatch(auto, task("a"), project), { status: "completed", stageId: "done", priority: "low", sectionId: "s", employeeIds: ["emp", "qa"], tags: ["qa"], dueDate: addDays(today(), 2) });
assert.equal(automationPatch(auto, task("a", { needsApproval: true }), project).status, undefined); // approval is never skipped
assert.deepEqual(automationPatch({ ...auto, replacePeople: true }, task("a"), project).employeeIds, ["qa"]);

// Goals
const target = { id: "t", name: "T", start: 0, goal: 10, current: 5 };
assert.equal(goalProgress({ id: "g", name: "G", description: "", folder: "", ownerIds: [], dueDate: "", createdAt: 1, targets: [{ ...target, type: "number" }, { ...target, type: "done", current: 1 }, { ...target, type: "tasks", projectId: "p" }] }, [task("a", { status: "completed" }), task("b")]), 2 / 3);

// Repeats
assert.equal(nextDay("2026-12-25", "weekdays"), "2026-12-28"); // Friday -> Monday
assert.equal(addMonth("2026-11-30", 3), "2027-02-28");
assert.equal(nextDay("2026-12-25", "yearly"), "2027-12-25");
assert.equal(nextRound(task("a", { repeat: "biweekly", dueDate: addDays(today(), 1), stageId: "qa" }))?.stageId, "");

// An employee's own subtask is theirs to edit, nothing else is.
const emp = { id: "emp", role: "employee" } as Member;
assert.equal(canEditTask(emp, task("a", { createdBy: "emp" }), "boss"), true);
assert.equal(canEditTask(emp, task("a", { createdBy: "emp", employeeIds: ["emp", "x"] }), "boss"), false);
assert.equal(canEditTask(emp, task("a"), "boss"), false);

// Import
assert.deepEqual(parseCsv('\ufeffa,"b, ""c"""\r\n\r\n1,"two\nlines"'), [["a", 'b, "c"'], ["1", "two\nlines"]]);
assert.deepEqual(["2026-12-24", "24/12/2026", "12/24/2026", "31/02/2026", "Dec 24, 2026", "soon", ""].map(readDay), ["2026-12-24", "2026-12-24", "2026-12-24", "", "2026-12-24", "", ""]);
const rows = importRows(parseCsv("Task Name,Status,Assignees,Due Date,Priority,tags\nLogo,in progress,\"[Asha, Ravi]\",25/12/2026,1,\"[SEO]\"\n,x,,,,\nSite,Closed,,,,"));
assert.deepEqual(rows.map((row) => [row.title, row.status, row.people, row.dueDate, row.priority, row.tags]), [["Logo", "ongoing", ["Asha", "Ravi"], "2026-12-25", "urgent", ["seo"]], ["Site", "completed", [], "", "medium", []]]);
assert.throws(() => importRows([["x"]]), /Task name/);

// What needs attention
{
  const noon = new Date(`${today()}T12:00:00`).getTime();
  const boss = { id: "boss", name: "Boss", role: "employer" } as Member;
  const emp = { id: "emp", name: "Asha Rao", role: "employee" } as Member;
  const list = [
    task("late", { dueDate: addDays(today(), -2) }),
    task("now", { dueDate: today(), status: "ongoing" }),
    task("next", { dueDate: addDays(today(), 1) }),
    task("far", { dueDate: addDays(today(), 9) }),
    task("rush", { priority: "urgent" }),
    task("check", { status: "review", dueDate: addDays(today(), -1) }),
    task("nobody", { employeeIds: [], dueDate: addDays(today(), 1) }),
    task("done", { status: "completed", dueDate: addDays(today(), -5), completedAt: noon }),
    task("secret", { isPrivate: true, createdBy: "emp", dueDate: addDays(today(), -9) }),
  ];
  const see = (user: Member, now = noon, extra = {}) => nudges({ user, employerId: "boss", tasks: list, projects: [], reminders: [], timer: null, nameOf: () => "Asha Rao", now, ...extra });
  assert.deepEqual(see(emp).map((item) => [item.id, item.level]), [["task/secret", 3], ["task/late", 3], ["task/rush", 2], ["task/now", 2], ["task/next", 1]]);
  assert.equal(see(emp, new Date(`${today()}T17:00:00`).getTime()).find((item) => item.id === "task/now")?.level, 3); // the evening before the deadline
  const team = see(boss);
  assert.deepEqual(team.filter((item) => item.level === 3).map((item) => item.id), ["task/check"]);
  assert.ok(team.some((item) => item.id === "task/late" && item.kind === "late" && reason(item) === "2 days late. Asha"));
  assert.ok(team.some((item) => item.id === "task/nobody" && reason(item) === "Due tomorrow. Nobody has this"));
  assert.ok(!team.some((item) => item.id === "task/secret")); // private stays private
  assert.equal(see(emp, noon, { reminders: [{ id: "r", text: "Call", at: noon - 1, taskId: "", by: "emp", createdAt: 1 }] })[0].id, "reminder/r");
  assert.ok(see(emp, noon, { timer: { taskId: "now", taskTitle: "now", projectId: "", startedAt: noon - 5 * 3_600_000 } }).some((item) => item.id === "timer"));
  assert.equal(sumUp(see(emp)), "2 late, 2 for today, 1 to watch");
  assert.equal(doneToday(list, "emp", noon), 1);
  assert.equal(fresh(see(emp), { "task/late/3": today() }, noon).length, 4); // told once a day
  assert.equal(fresh(see(emp), {}, new Date(`${today()}T23:30:00`).getTime()).length, 0); // not at night
}

// The day, clients and stuck work
{
  const at = (hour: number) => new Date(2026, 11, 24, hour).getTime(); // a Thursday
  const boss = { id: "boss", name: "Boss", role: "employer" } as Member;
  const emp = { id: "emp", name: "Asha Rao", role: "employee" } as Member;
  const list = [task("a", { status: "ongoing" }), task("b", { dueDate: "2026-12-24" }), task("c", { dueDate: "2026-12-30" }), task("r", { status: "review" })];
  const day: Day = { id: "d", by: "emp", date: "2026-12-24", plan: ["a", "b"], startedAt: 1 };
  const see = (user: Member, hour: number, days: Day[] | null, extra = {}) =>
    nudges({ user, employerId: "boss", tasks: list, projects: [], reminders: [], timer: null, nameOf: () => "Asha Rao", now: at(hour), days, members: [emp], ...extra }).map((item) => item.id).filter((id) => !id.startsWith("task/"));
  assert.deepEqual(see(emp, 10, null), []); // not loaded yet: quiet
  assert.deepEqual(see(emp, 8, []), []);
  assert.deepEqual(see(emp, 10, []), ["day/start"]);
  assert.deepEqual(see(emp, 10, [day]), []);
  assert.deepEqual(see(emp, 19, [day]), ["day/end"]);
  assert.deepEqual(see(emp, 19, [{ ...day, endedAt: 2 }]), []);
  assert.deepEqual(see(boss, 12, []), ["day/team"]);
  assert.deepEqual(see(boss, 12, [day]), []);
  assert.deepEqual(see(boss, 12, [{ ...day, stuck: { a: { text: "No files", at: 1 } } }]), ["stuck/a"]);
  assert.deepEqual(see(emp, 12, [{ ...day, stuck: { a: { text: "No files", at: 1 } } }]), []);
  const blocked = nudges({ user: boss, employerId: "boss", tasks: [task("z", { dueDate: "2026-12-01", employeeIds: [] }), task("a", { dueDate: "2026-12-23" })], projects: [], reminders: [], timer: null, nameOf: () => "Asha Rao", now: at(12), days: [{ ...day, stuck: { a: { text: "No files", at: 1 } } }], members: [emp] });
  assert.deepEqual([blocked[0].id, reason(blocked[0])], ["stuck/a", "Stuck, 1 day late. Asha: No files"]); // someone who cannot go on comes before old late work
  const client = { id: "c1", name: "Acme", status: "active" } as Client;
  const site = { id: "p", name: "Site", clientId: "c1" } as Project;
  const work = [task("x", { projectId: "p" })];
  assert.equal(uninformed([client], [site], work).length, 1);
  assert.equal(uninformed([{ ...client, informedAt: Date.now() }], [site], work).length, 0);
  assert.equal(uninformed([{ ...client, status: "paused" }], [site], work).length, 0);
  assert.equal(uninformed([client], [site], []).length, 0);

  assert.deepEqual(suggest(list, "emp", "2026-12-24").picked.sort(), ["a", "b"]);
  assert.deepEqual(suggest([list[2]], "emp", "2026-12-24").picked, ["c"]); // nothing pressing: the next ones
  const sum = (part: Partial<Day> | null, tasks = list) => {
    const { state, done, total } = sumDay(part ? { ...day, ...part } : undefined, tasks, "emp", "2026-12-24");
    return [state, done, total];
  };
  assert.deepEqual(sum(null), ["waiting", 0, 0]);
  assert.deepEqual(sum({}), ["working", 0, 2]);
  assert.deepEqual(sum({ stuck: { a: { text: "?", at: 1 } } }), ["stuck", 0, 2]);
  assert.deepEqual(sum({ stuck: { r: { text: "?", at: 1 } }, plan: ["r"] }), ["free", 1, 1]); // handed in: not stuck any more
  assert.deepEqual(sum({ endedAt: 2, finished: 5 }), ["closed", 5, 5]);
  assert.deepEqual(sum({ plan: ["a"] }, [...list, task("x", { status: "completed", completedAt: at(9) })]), ["working", 1, 2]);
}

assert.equal(firstName("Dr Rao"), "Dr Rao");
assert.equal(firstName("Asha Rao"), "Asha");

// One typed line
{
  const people = [{ id: "m", name: "Meera Shah" }, { id: "r1", name: "Rahul Jain" }, { id: "r2", name: "Rahul Sen" }];
  const projects = [{ id: "web", name: "Website redesign" }, { id: "soc", name: "Social media" }];
  const read = (text: string) => readLine(text, { people, projects, userId: "me" });
  assert.deepEqual(read("Logo for Acme tomorrow @meera #website !high"), { title: "Logo for Acme", employeeIds: ["m"], projectId: "web", priority: "high", dueDate: addDays(today(), 1) });
  assert.deepEqual(read("@rahul call back"), { title: "@rahul call back", employeeIds: [], projectId: "", dueDate: "" }); // two Rahuls
  assert.deepEqual(read("Call @rahuljain @me").employeeIds, ["r1", "me"]);
  assert.equal(read("Monday report").title, "Monday report");
  assert.equal(read("today").title, "today"); // a date alone stays the name
  assert.equal(read("Send logo by friday to client").title, "Send logo to client");
  assert.equal(readDate("friday", "2026-12-24"), "2026-12-25");
  assert.equal(readDate("thursday", "2026-12-24"), "2026-12-31");
  assert.equal(readDate("5 jan", "2026-12-24"), "2027-01-05");
  assert.equal(readDate("dec 31", "2026-12-24"), "2026-12-31");
  assert.equal(readDate("31 feb", "2026-12-24"), "");
  assert.equal(readDate("in 3 days", "2026-12-30"), "2027-01-02");
}

// Search
{
  const asha = { id: "emp", name: "Asha Rao", role: "employee" } as Member;
  const make = (item: Task) => ({ id: item.id, kind: "Tasks", name: item.title, hint: "", words: taskWords(item, asha, () => "Asha Rao", project) });
  const items = [make(task("1", { title: "Banner for Diwali", dueDate: today() })), make(task("2", { title: "Write blog", dueDate: addDays(today(), -1) })), make(task("3", { title: "Diwali budget", status: "completed" }))];
  const ids = (text: string) => search(items, text).map((item) => item.id);
  assert.deepEqual(ids("diwali"), ["1", "3"]);
  assert.deepEqual(ids("overdue"), ["2"]);
  assert.deepEqual(ids("asha today"), ["1"]);
  assert.deepEqual(ids("blog write"), ["2"]);
  assert.deepEqual(ids("diwlai"), ["1", "3"]); // two letters swapped
  assert.deepEqual(ids("zzz"), []);
  assert.deepEqual(marks("Diwali budget", "bud"), [{ text: "Diwali ", hit: false }, { text: "bud", hit: true }, { text: "get", hit: false }]);
}
// Chat: what is unread and who has read it
const chat = (extra: Partial<Channel> = {}): Channel => ({ id: "c", name: "G", open: false, memberIds: ["me", "you", "she"], by: "me", lastAt: 100, lastBy: "you", createdAt: 1, ...extra });
assert.equal(unreadIn(chat(), "me", 50), 1); // from before chats were counted
assert.equal(unreadIn(chat(), "me", 100), 0);
assert.equal(unreadIn(chat({ count: 3 }), "me", 50), 3);
assert.equal(unreadIn(chat({ count: 0 }), "me"), 0); // nobody wrote yet
assert.equal(unreadIn(chat({ count: 7, read: { me: { at: 90, n: 5 } } }), "me"), 2);
assert.equal(unreadIn(chat({ count: 4, read: { me: { at: 90, n: 5 } } }), "me"), 0);
assert.deepEqual(readersOf(chat({ read: { you: { at: 100, n: 1 }, she: { at: 99, n: 1 } } }), { id: "m", text: "x", by: "me", createdAt: 100 }, ["me", "you", "she"]), ["you"]);
assert.equal(lastRead(chat({ count: 2, read: { you: { at: 1, n: 2 } } }), ["you"]), true);
assert.equal(lastRead(chat({ count: 2, read: { you: { at: 1, n: 2 } } }), ["you", "she"]), false);
assert.equal(lastRead(chat({ count: 2 }), []), false);
assert.equal(preview({ text: "**Logo** is\nready" }), "Logo is ready");
assert.equal(preview({ text: "", media: { id: "f", kind: "image" } }), "📷 Photo");
assert.equal(preview({ text: "", media: { id: "f", kind: "audio" } }), "🎤 Voice message");
const noon = new Date(2026, 11, 24, 12).getTime();
assert.equal(dayName(noon - 3_600_000, noon), "Today");
assert.equal(dayName(noon - 86_400_000, noon), "Yesterday");
assert.equal(length(65), "1:05");

{
  const now = new Date(2026, 11, 28, 15, 30).getTime(); // a Monday
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
  assert.deepEqual(readReminder("Send report at 4", now), { text: "Send report", at: at(28, 16) });
  assert.deepEqual(readReminder("Call Rao 9:15am", now), { text: "Call Rao", at: at(29, 9, 15) }); // passed today
  assert.deepEqual(readReminder("Call Rao in 20 min", now), { text: "Call Rao", at: now + 1_200_000 });
  assert.deepEqual(readReminder("Buy 12 chairs", now), { text: "Buy 12 chairs", at: 0 });
  assert.deepEqual(readReminder("Check 30:99", now), { text: "Check 30:99", at: 0 });
  assert.equal(new Date(readReminder("Call Rao tomorrow 4pm").at).getHours(), 16);
  assert.equal(readReminder("Call Rao tomorrow 4pm").text, "Call Rao");
  assert.equal(whenText(at(29, 9), now), "Tomorrow, 9:00 AM");
  assert.ok(quickTimes("", at(28, 19)).every((item) => item.label !== "This evening"));
  assert.equal(quickTimes("", now).find((item) => item.label === "Next Monday")?.at, new Date(2027, 0, 4, 9).getTime());
  // Snoozed by an hour, it still comes back at its own time.
  assert.equal(nextTime({ at: at(28, 10), base: at(28, 9), repeat: "daily" }, now), at(29, 9));
  assert.equal(nextTime({ at: at(1, 9), repeat: "weekdays" }, now), at(29, 9));
  const day = (due: string, extra = {}) => task(due, { dueDate: due, employeeIds: ["me"], ...extra });
  assert.deepEqual([doom([], "me", true, now).stage, doom([day("2026-12-28", { status: "completed" })], "me", true, now).stage], ["calm", "calm"]);
  assert.equal(doom([day("2026-12-30"), day("2026-12-28")], "me", false, now).words, "08:30:00");
  assert.equal(doom([day("2026-12-30")], "me", false, now).words, "2 days 08:30:00");
  assert.equal(doom([day("2026-12-26")], "me", false, now).words, "2 days late");
  assert.equal(doom([day("2026-12-26")], "you", false, now).task, undefined); // someone else's
  assert.equal(doom([day("2026-12-26")], "you", true, now).stage, "late");
  assert.equal(doom([day("2026-12-26", { isPrivate: true }), day("2026-12-30", { employeeIds: ["you"] })], "you", true, now).stage, "near");
  const main = task("a", { subtasks: [{ id: "1", title: "x", done: true }, { id: "2", title: "y", done: false }] });
  const left = leftOf(main, [main, task("b", { parentId: "a" }), task("c", { parentId: "a", status: "completed" })]);
  assert.deepEqual([left.total, left.done, left.steps.length, left.parts.length], [4, 2, 1, 1]);
}

console.log("ALL PASSED");
