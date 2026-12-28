// npm test
import assert from "node:assert/strict";
import type { Member, Task } from "./types.ts";
import { parseBlocks, parseInline, plainText } from "./richText.ts";
import { parseRoute, routeHash } from "./route.ts";
import { answered, askText, GENERAL, sectionsFor, SERVICES } from "./questions.ts";
import { STARTER_TEMPLATES } from "./starterTemplates.ts";
import { addDays, addMonth, canChangeStatus, canEditTask, canSetStatus, changeNotices, clientUpdate, csv, deadlineTone, describeChange, editedFields, gmailLink, hours, loginMail, mailLink, nextRound, readTags, safeUrl, tasksFromTemplate, templateFromTasks, timeAgo, whatsappLink, formatDate, isOverdue, isoDay, sortByDueDate, today, weekDays, weekSpan } from "./utils.ts";

// Early morning in India is still yesterday in UTC.
assert.equal(isoDay(new Date(2026, 11, 23, 0, 30)), "2026-12-23");
assert.equal(addDays("2026-12-31", 1), "2027-01-01");
assert.equal(formatDate(""), "No date");
assert.equal(formatDate("2026-12-23"), "Dec 23");
const week = weekDays("2026-12-23"); // Wednesday
assert.deepEqual([week[0].iso, week[3].iso, week[3].label, week[6].iso], ["2026-12-20", "2026-12-23", "WED", "2026-12-26"]);
const span = (assignedDate: string, dueDate: string) => weekSpan({ assignedDate, dueDate }, week);
assert.deepEqual(span("2026-12-23", "2026-12-24"), { first: 3, last: 4 });
assert.deepEqual(span("2026-12-01", "2026-12-21"), { first: 0, last: 1 });
assert.deepEqual(span("2026-12-26", "2027-01-05"), { first: 6, last: 6 });
assert.deepEqual(span("", "2026-12-25"), { first: 5, last: 5 });
assert.deepEqual(span("2026-12-24", "2026-12-23"), { first: 3, last: 4 });
assert.equal(span("2026-12-01", "2026-12-19"), null);
assert.equal(span("2026-12-27", "2026-12-28"), null);
assert.equal(span("", ""), null);
for (const [days, status, tone] of [[-1, "ongoing", "late"], [-1, "completed", "finished"], [1, "assigned", "soon"], [2, "assigned", "track"]] as const)
  assert.equal(deadlineTone({ dueDate: addDays(today(), days), status }), tone);
assert.equal(deadlineTone({ dueDate: "", status: "assigned" }), "track");
assert.equal(isOverdue({ dueDate: addDays(today(), -1), status: "ongoing" }), true);
assert.equal(isOverdue({ dueDate: addDays(today(), -1), status: "completed" }), false);
assert.equal(isOverdue({ dueDate: today(), status: "assigned" }), false);
assert.equal(isOverdue({ dueDate: "", status: "assigned" }), false);

const task = (extra: Partial<Task>): Task => ({ id: "t", title: "T", description: "", employeeIds: ["emp"], createdBy: "boss", assignedDate: "", dueDate: "", status: "assigned", priority: "medium", projectId: "p", sectionId: "", isPrivate: false, createdAt: 1, ...extra });
assert.deepEqual(sortByDueDate([task({ title: "none" }), task({ title: "late", dueDate: "2026-12-30" }), task({ title: "soon", dueDate: "2026-12-24" })]).map((t) => t.title), ["soon", "late", "none"]);
const who = (id: string, role: Member["role"]): Member => ({ id, role, name: id, email: "", designation: "", workspaceId: "w", companyName: "" });
const boss = who("boss", "employer"), admin = who("adm", "admin"), emp = who("emp", "employee"), other = who("emp2", "employee");
const shared = task({}), owners = task({ employeeIds: ["boss"] }), secret = task({ isPrivate: true, createdBy: "emp" });
const can = (user: Member, t: Task) => [canEditTask(user, t, "boss"), canChangeStatus(user, t, "boss")];
assert.deepEqual(can(boss, shared), [true, true]);
assert.deepEqual(can(admin, shared), [true, true]); // into the trash; only the owner empties it
assert.deepEqual(can(admin, owners), [false, false]);
assert.deepEqual(can(admin, { ...owners, createdBy: "adm" }), [true, true]); // a task the admin gave the owner
assert.deepEqual(can(emp, shared), [false, true]);
assert.deepEqual(can(other, shared), [false, false]);
assert.deepEqual(can(emp, secret), [true, true]);
assert.deepEqual(can(boss, secret), [false, false]);

// Approval
const review = task({ needsApproval: true, status: "review" });
assert.equal(canSetStatus(emp, review, "boss", "completed"), false);
assert.equal(canSetStatus(admin, review, "boss", "completed"), true);
assert.equal(canChangeStatus(emp, task({ needsApproval: true, status: "completed" }), "boss"), false);

// Repeat
assert.equal(addMonth("2027-01-31"), "2027-02-28");
assert.equal(addMonth("2026-12-15"), "2027-01-15");
assert.equal(nextRound(task({ repeat: "" })), null);
assert.equal(nextRound(task({ repeat: "daily" })), null); // no date to count from
const round = nextRound(task({ repeat: "weekly", assignedDate: today(), dueDate: addDays(today(), 1), status: "completed", subtasks: [{ id: "a", title: "a", done: true }] }));
assert.deepEqual([round?.assignedDate, round?.dueDate, round?.status, round?.subtasks?.[0].done], [addDays(today(), 7), addDays(today(), 8), "assigned", false]);
assert.equal(nextRound(task({ repeat: "daily", dueDate: addDays(today(), -10) }))?.dueDate, today()); // missed days are skipped

// Templates
for (const template of STARTER_TEMPLATES) {
  assert.ok(template.tasks.length > 0 && template.tasks.length <= 60);
  assert.ok(!template.service || SERVICES.some((service) => service.id === template.service), template.id);
  assert.ok(template.tasks.every((item, at) => !at || item.days >= template.tasks[at - 1].days), `${template.id} is out of order`);
}
assert.equal(new Set(STARTER_TEMPLATES.map((template) => template.id)).size, STARTER_TEMPLATES.length);

// Onboarding
const everything = sectionsFor(SERVICES.map((service) => service.id)).flatMap((section) => section.questions);
const written = [...GENERAL, ...SERVICES.flatMap((service) => service.sections)].flatMap((section) => section.questions).filter((item) => !item.id.startsWith("acc"));
assert.equal(new Set(written.map((item) => item.id)).size, written.length); // two questions with one id would share an answer
assert.ok(everything.length <= 600 && everything.every((item) => /^[a-zA-Z0-9]+$/.test(item.id) && (item.options ?? []).every((option) => item.kind === "pick" || !option.includes(", "))));
assert.equal(new Set(everything.map((item) => item.id)).size, everything.length); // a shared login is asked once
assert.ok(SERVICES.every((service) => STARTER_TEMPLATES.some((template) => template.service === service.id)));
const fresh = answered({ services: ["seo"] });
assert.ok(fresh.done === 0 && fresh.total > 130);
assert.equal(answered({ services: ["seo"], brief: { cms: "WordPress", accGsc: "Asked", accGa: "Received", gone: "x" } }).done, 2);
const seoAccess = sectionsFor(["seo"]).find((section) => section.id === "seo-access")!;
assert.match(askText({ contactName: "Rao", brief: { accGa: "Received" } }, seoAccess, "Us"), /Hello Rao,[^]*Google Search Console[^]*Do not send passwords/);
assert.doesNotMatch(askText({ contactName: "", brief: { accGa: "Received" } }, seoAccess, "Us"), /Analytics/);
const plan = tasksFromTemplate({ tasks: [{ title: "a", description: "", days: 3, subtasks: ["x"] }] }, { projectId: "p", start: "2026-12-30", employeeId: "emp", createdBy: "boss" });
assert.deepEqual([plan[0].dueDate, plan[0].subtasks?.[0].title], ["2027-01-02", "x"]);
assert.deepEqual(templateFromTasks(plan), [{ title: "a", description: "", days: 3, subtasks: ["x"] }]);

// History, inbox, filters
const nameOf = (id: string) => id.toUpperCase();
assert.equal(describeChange(shared, { status: "ongoing", dueDate: "2026-12-24" }, nameOf), "moved it to Ongoing, set the due date to Dec 24");
assert.equal(describeChange(shared, { employeeIds: ["emp2"] }, nameOf), "assigned EMP2, removed EMP");
assert.equal(describeChange(shared, { subtasks: [] }, nameOf), "");
assert.deepEqual(changeNotices(review, { status: "ongoing" }, true)[0].to, ["emp"]);
assert.deepEqual(changeNotices(review, { status: "ongoing" }, false), []); // taking back your own work is not "asked for changes"
assert.match(changeNotices(review, { status: "completed" }, false)[0].text, /^completed/);
assert.deepEqual(changeNotices(shared, { status: "completed" }, false)[0].to, ["boss"]);
// Edit forms: only touched fields are saved, and nobody's newer text is overwritten.
const opened = { name: "A", phone: "1", access: [] as string[] };
const colleague = { name: "A", phone: "1", access: ["new row"] };
assert.deepEqual(editedFields(opened, { name: "A", phone: "2", access: [] }, colleague), { phone: "2" });
assert.throws(() => editedFields(opened, { name: "A", phone: "1", access: ["other"] }, colleague), /Someone else/);
assert.deepEqual(editedFields({ tags: undefined as string[] | undefined }, { tags: [] }, { tags: undefined }), {});
assert.deepEqual(changeNotices(secret, { status: "completed" }, true), []);
const late = task({ title: "Logo", dueDate: addDays(today(), -1), tags: ["design"] });
assert.equal(hours(90), "1 h 30 min");
assert.equal(hours(0), "0 min");
assert.equal(timeAgo(0, 5 * 60_000), "5 min ago");
assert.deepEqual(readTags("SEO, seo , , Web "), ["seo", "web"]);

// Text that leaves the app
assert.equal(csv([["=1+1", 'a "b", c', 5, -3]]), "\ufeff'=1+1,\"a \"\"b\"\", c\",5,-3");
const mail = { name: "Asha Rao", email: "a@x.test", company: "Co", link: "https://o.test", from: "Boss" };
assert.match(loginMail({ ...mail, password: "p&1" }).text, /^Hi Asha,[^]*Email: a@x\.test\nFirst password: p&1\n[^]*Boss$/);
assert.match(loginMail(mail).text, /Forgot password/);
assert.doesNotMatch(loginMail(mail).text, /First password/);
assert.equal(new URL(gmailLink("b@x.test", "a+1@x.test", "S&T", "p&1\nx#")).searchParams.get("body"), "p&1\nx#");
assert.equal(new URL(gmailLink("b@x.test", "a+1@x.test", "S&T", "x")).searchParams.get("to"), "a+1@x.test");
assert.match(gmailLink("b@x.test", "a@x.test", "S;T", "p#1", "Linux; Android 14"), /^intent:a%40x\.test\?subject=S%3BT&body=p%231#Intent;scheme=mailto;[^#]*package=com\.google\.android\.gm;[^#]*;end$/);
assert.equal(gmailLink("b@x.test", "a@x.test", "S&T", "x", "iPhone"), "googlegmail://co?to=a%40x.test&subject=S%26T&body=x");
assert.equal(mailLink("a@x.test", "S&T", "1\n2"), "mailto:a%40x.test?subject=S%26T&body=1%0D%0A2");
assert.equal(whatsappLink("+91 98-7", "a & b"), "https://wa.me/91987?text=a%20%26%20b");
assert.ok(clientUpdate({ name: "Acme", contactName: "" }, [], "Us").includes("No open work"));
assert.equal(safeUrl("javascript:alert(1)"), "");
assert.equal(safeUrl("example.com/a"), "https://example.com/a");
assert.equal(safeUrl("example.com:8080"), "https://example.com:8080/");

// Formatting and addresses
assert.deepEqual(parseInline("a **b** _c_ ++d++"), [{ text: "a " }, { text: "b", style: "bold" }, { text: " " }, { text: "c", style: "italic" }, { text: " " }, { text: "d", style: "underline" }]);
assert.deepEqual(parseInline("see https://x.test/a_b_c."), [{ text: "see " }, { text: "https://x.test/a_b_c", href: "https://x.test/a_b_c" }, { text: "." }]);
assert.equal(plainText("a **b**\n- c"), "a b - c");
assert.ok(parseInline("[x](javascript:1)").every((part) => !part.href));
assert.deepEqual(parseBlocks("# T\n- a\n- b\n\nend").map((block) => [block.type, block.lines.length]), [["h", 1], ["ul", 2], ["p", 1]]);
const route = { page: "project" as const, id: "a-1", tab: "board", task: "t1", find: null };
assert.deepEqual(parseRoute(routeHash(route)), route);
assert.deepEqual(parseRoute("#/project/a%2Fb?task=../x"), { page: "project", id: "", tab: "", task: "", find: null });
assert.deepEqual(parseRoute("#/home?find=a%20%26%20b&task=x1"), { page: "home", id: "", tab: "", task: "x1", find: "a & b" });
assert.equal(parseRoute("#/home?find=").find, "");
assert.equal(parseRoute("#/%E0%A4%A").page, "home");
console.log("ALL PASSED");
