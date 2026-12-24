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
await db.commit([
  db.set(`operionWorkspaces/${ws}`, { id: ws, companyName, employerId: uid.boss, ownerEmail: "boss@example.test", ownerName: people.boss.name }),
  ...Object.entries(people).map(([key, person]) =>
    db.set(`operionUserProfiles/${key}@example.test`, { id: uid[key], email: `${key}@example.test`, workspaceId: ws, companyName, active: true, ...person })),
  db.set(`operionWorkspaces/${ws}/projects/website`, { name: "Website redesign", description: "", color: "#dbeafe", clientId: "acme", clientName: "Acme Dental", sections: [{ id: "later", name: "Later" }], createdAt: now }),
  db.set(`operionWorkspaces/${ws}/projects/social`, { name: "Social media", description: "", color: "#fef3c7", sections: [], createdAt: now + 1 }),
  db.set(`operionWorkspaces/${ws}/projects/website/files/brief`, { name: "https://example.test/brief", kind: "link", url: "https://example.test/brief", createdAt: now }),
  db.set(`operionWorkspaces/${ws}/clients/acme`, { name: "Acme Dental", contactName: "Dr Rao", email: "rao@example.test", phone: "+91 98765 43210", website: "example.test", status: "active", notes: "Two clinics. Wants **more bookings**.", links: [{ label: "Instagram", url: "https://example.test/ig" }], access: [{ label: "WordPress", username: "acme-admin", kept: "Bitwarden, Acme folder" }], fields: [{ label: "Budget", value: "50,000 a month" }], createdAt: now }),
  db.set(`operionWorkspaces/${ws}/articles/leave`, { title: "How to ask for leave", category: "HR", body: "# Steps\n1. Tell your manager\n2. Move your tasks", updatedBy: uid.boss, updatedAt: new Date() }),
  task("t1", "Homepage layout", "boss", ["worker"]),
  task("t2", "Write about page", "admin", ["second"], { status: "ongoing", dueDate: day(-1), assignedDate: day(-4) }),
  task("t3", "Approve colours", "boss", ["boss"], { status: "completed", completedAt: now }),
  task("t4", "Logo files", "boss", ["worker", "second"], { sectionId: "later", dueDate: day(5) }),
  task("t8", "Contact form", "boss", ["worker"], { needsApproval: true, status: "ongoing", subtasks: [{ id: "a", title: "Fields", done: true }, { id: "b", title: "Email test", done: false }], tags: ["dev"] }),
  task("t9", "Weekly report", "boss", ["worker"], { repeat: "weekly", dueDate: day(0), assignedDate: day(-1) }),
  task("t5", "Post plan", "admin", ["worker"], { projectId: "social" }),
  task("t6", "Boss private note", "boss", ["boss"], { isPrivate: true, projectId: "" }),
  task("t7", "Worker private note", "worker", ["worker"], { isPrivate: true, projectId: "" }),
]);
console.log("Practice company ready. Logins: boss / admin / worker / second @example.test, password practice-<name>.");
if (process.argv.includes("--seed-only")) process.exit(0);
spawn("npx vite --mode practice --host 127.0.0.1 --port 5180 --strictPort", { shell: true, stdio: "inherit", cwd: fileURLToPath(new URL("..", import.meta.url)) });
