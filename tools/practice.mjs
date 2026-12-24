// Seeds the local emulators with a made-up company and starts the site on them.
//   npm run practice   (add --seed-only to skip the site; tools/emulators.mjs starts the emulators)
// These logins exist only on this PC's emulators.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { connect } from "./firestore-rest.mjs";

const PROJECT = "demo-operionos";
const AUTH = "http://127.0.0.1:9095/identitytoolkit.googleapis.com/v1/accounts:signUp?key=practice";
const db = connect(PROJECT, "http://127.0.0.1:8085", "owner");
const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const people = {
  boss: { name: "Asha Boss", role: "employer", designation: "Employer" },
  admin: { name: "Kabir Admin", role: "admin", designation: "Manager" },
  worker: { name: "Meera Worker", role: "employee", designation: "Designer" },
  second: { name: "Rohan Second", role: "employee", designation: "Writer" },
};
const uid = {};
for (const key of Object.keys(people)) {
  const response = await fetch(AUTH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: `${key}@example.test`, password: `practice-${key}`, returnSecureToken: true }),
  });
  if (!response.ok) throw new Error(`${key}: ${await response.text()}`);
  uid[key] = (await response.json()).localId;
}
const ws = "practice-ws", companyName = "Practice Agency", now = Date.now();
const task = (id, title, by, to, extra = {}) =>
  db.set(`operionWorkspaces/${ws}/tasks/${id}`, {
    title, description: `About: ${title}`, status: "assigned", priority: "medium", employeeIds: to.map((key) => uid[key]), isPrivate: false,
    createdBy: uid[by], projectId: "website", sectionId: "", assignedDate: day(0), dueDate: day(2), createdAt: now, updatedAt: new Date(), ...extra,
  });
const set = (list, id, value) => db.set(`operionWorkspaces/${ws}/${list}/${id}`, value);
await db.commit([
  db.set(`operionWorkspaces/${ws}`, { id: ws, companyName, employerId: uid.boss, ownerEmail: "boss@example.test", ownerName: people.boss.name }),
  ...Object.entries(people).map(([key, person]) =>
    db.set(`operionUserProfiles/${key}@example.test`, { id: uid[key], email: `${key}@example.test`, workspaceId: ws, companyName, active: true, ...person })),
  db.set(`operionWorkspaces/${ws}/projects/website`, { name: "Website redesign", description: "", color: "#dbeafe", clientId: "acme", clientName: "Acme Dental", sections: [{ id: "later", name: "Later" }], createdAt: now }),
  db.set(`operionWorkspaces/${ws}/projects/social`, {
    name: "Social media", description: "", color: "#fef3c7", sections: [], createdAt: now + 1, spaceId: "marketing", folderId: "ads", sprint: { start: day(-5), end: day(8) },
    stages: [
      { id: "idea", name: "Idea", tone: 2, group: "assigned" },
      { id: "writing", name: "Writing", tone: 1, group: "ongoing", limit: 1 },
      { id: "design", name: "Design", tone: 4, group: "ongoing" },
      { id: "check", name: "Client check", tone: 3, group: "review" },
      { id: "posted", name: "Posted", tone: 0, group: "completed" },
    ],
  }),
  set("spaces", "marketing", { name: "Marketing", tone: 1, folders: [{ id: "ads", name: "Campaigns" }], createdAt: now }),
  set("fields", "budget", { name: "Budget", type: "money", projectIds: [], createdAt: now }),
  set("fields", "channel", { name: "Channel", type: "dropdown", projectIds: ["social"], options: [{ id: "ig", name: "Instagram" }, { id: "yt", name: "YouTube" }], createdAt: now + 1 }),
  set("automations", "tell", { name: "Tell the boss", active: true, projectId: "", when: "status", toStatus: "review", ifPriority: "", ifTag: "", ifPerson: "", set: { status: "", priority: "high", sectionId: "" }, addPeople: [], replacePeople: false, addTags: ["check"], dueInDays: null, comment: "", notify: [uid.boss], newTask: null, createdAt: now }),
  set("goals", "grow", { name: "Grow to 20 clients", description: "By spring.", folder: "2027", ownerIds: [uid.boss], dueDate: day(60), targets: [{ id: "a", name: "Clients", type: "number", start: 10, goal: 20, current: 14 }, { id: "b", name: "New site live", type: "tasks", start: 0, goal: 1, current: 0, projectId: "website" }], createdAt: now }),
  set("dashboards", "week", { name: "This week", cards: [["open", "Open tasks"], ["late", "Overdue"], ["done", "Finished in 30 days"], ["review", "Waiting for approval"], ["status", "Tasks by status"], ["people", "Open work by person"], ["weekly", "Finished per week"], ["burndown", "Sprint burndown", "social"], ["time", "Time by person"], ["goals", "Goals"], ["next", "Next due"]].map(([kind, title, projectId = ""]) => ({ id: kind, kind, title, projectId })), createdAt: now }),
  set("forms", "request", { name: "Design request", description: "Ask for a **design** here.", projectId: "social", assigneeIds: [uid.worker], active: true, questions: [{ id: "a", label: "What do you need?", type: "text", required: true, options: [], into: "title" }, { id: "b", label: "Kind", type: "choice", required: true, options: ["Post", "Video"], into: "" }, { id: "c", label: "How long is the video?", type: "number", required: false, options: [], into: "", showIf: { id: "b", value: "Video" } }, { id: "d", label: "By when?", type: "date", required: false, options: [], into: "dueDate" }], createdAt: now }),
  set("channels", "general", { name: "General", open: true, memberIds: Object.values(uid), by: uid.boss, lastAt: now, lastBy: uid.boss, createdAt: now }),
  set("channels/general/messages", "m1", { text: "Welcome, team.", by: uid.boss, createdAt: new Date() }),
  set("days", `${day(0)}_${uid.second}`, { by: uid.second, date: day(0), plan: ["t2", "t10"], stuck: { t2: { text: "Acme has not sent the photos", at: now } }, startedAt: now, updatedAt: new Date() }),
  set("whiteboards", "plan", { name: "Campaign plan", by: uid.boss, items: { a: { kind: "note", x: 40, y: 40, w: 170, h: 130, tone: 1, text: "Idea", z: 1 }, b: { kind: "box", x: 330, y: 60, w: 180, h: 90, tone: 0, text: "Post", z: 2 }, c: { kind: "line", x: 0, y: 0, w: 0, h: 0, tone: 2, from: "a", to: "b", z: 3 } }, createdAt: now }),
  db.set(`operionWorkspaces/${ws}/projects/website/files/brief`, { name: "https://example.test/brief", kind: "link", url: "https://example.test/brief", createdAt: now }),
  db.set(`operionWorkspaces/${ws}/clients/acme`, { name: "Acme Dental", contactName: "Dr Rao", email: "rao@example.test", phone: "+91 98765 43210", website: "example.test", status: "active", notes: "Two clinics. Wants **more bookings**.", links: [{ label: "Instagram", url: "https://example.test/ig" }], access: [{ label: "WordPress", username: "acme-admin", kept: "Bitwarden, Acme folder" }], fields: [{ label: "Budget", value: "50,000 a month" }], createdAt: now }),
  db.set(`operionWorkspaces/${ws}/articles/leave`, { title: "How to ask for leave", category: "HR", body: "# Steps\n1. Tell your manager\n2. Move your tasks", updatedBy: uid.boss, updatedAt: new Date() }),
  task("t1", "Homepage layout", "boss", ["worker"]),
  task("t2", "Write about page", "admin", ["second"], { status: "ongoing", dueDate: day(-1), assignedDate: day(-4) }),
  task("t3", "Approve colours", "boss", ["boss"], { status: "completed", completedAt: now }),
  task("t4", "Logo files", "boss", ["worker", "second"], { sectionId: "later", dueDate: day(5) }),
  task("t8", "Contact form", "boss", ["worker"], { needsApproval: true, status: "ongoing", subtasks: [{ id: "a", title: "Fields", done: true }, { id: "b", title: "Email test", done: false }], tags: ["dev"] }),
  task("t9", "Weekly report", "boss", ["worker"], { repeat: "weekly", dueDate: day(0), assignedDate: day(-1) }),
  task("t5", "Post plan", "admin", ["worker"], { projectId: "social", stageId: "idea", estimate: 480, points: 3, custom: { budget: 12000, channel: "ig" } }),
  task("t10", "Shoot video", "admin", ["second"], { projectId: "social", status: "ongoing", stageId: "design", blockedBy: ["t5"], assignedDate: day(3), dueDate: day(6), estimate: 960, points: 5, priority: "urgent" }),
  task("t11", "Launch day", "admin", ["admin"], { projectId: "social", stageId: "idea", type: "milestone", blockedBy: ["t10"], assignedDate: "", dueDate: day(7) }),
  task("t12", "Hero image", "boss", ["worker"], { parentId: "t1", dueDate: day(1), estimate: 120, createdBy: uid.boss }),
  task("t13", "Hero text", "boss", ["second"], { parentId: "t1", status: "completed", completedAt: now, estimate: 60 }),
  task("t14", "No date yet", "boss", ["worker"], { assignedDate: "", dueDate: "" }),
  task("t6", "Boss private note", "boss", ["boss"], { isPrivate: true, projectId: "" }),
  task("t7", "Worker private note", "worker", ["worker"], { isPrivate: true, projectId: "" }),
]);
console.log("Practice company ready. Logins: boss / admin / worker / second @example.test, password practice-<name>.");
if (process.argv.includes("--seed-only")) process.exit(0);
spawn("npx vite --mode practice --host 127.0.0.1 --port 5180 --strictPort", { shell: true, stdio: "inherit", cwd: fileURLToPath(new URL("..", import.meta.url)) });
