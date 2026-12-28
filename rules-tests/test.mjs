// Runs firestore.rules on the local emulator with the app's real operations and query shapes.
//   npm run test:rules
import { deleteApp, initializeApp } from "firebase/app";
import {
  collection, connectFirestoreEmulator, deleteDoc, getCountFromServer, doc, getDoc, getDocs, getFirestore, increment, limit, orderBy, query, serverTimestamp, setDoc, setLogLevel, updateDoc, where, writeBatch,
} from "firebase/firestore";

setLogLevel("silent");
const apps = [];
const as = (name, email) => {
  const app = initializeApp({ projectId: "demo-operionos", apiKey: "x" }, `${name}-${apps.length}`);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "127.0.0.1", 8085, email ? { mockUserToken: { sub: name, email } } : {});
  return db;
};
let failed = 0;
const check = async (want, name, action) => {
  let got = "allow", code = "";
  try { await action(); } catch (error) { got = "deny"; code = error.code; }
  const ok = got === want && (want === "allow" || code === "permission-denied");
  if (!ok) { failed += 1; console.log(`FAILED: ${name} (wanted ${want}, got ${got} ${code})`); }
};
const allow = (name, action) => check("allow", name, action);
const deny = (name, action) => check("deny", name, action);

const run = Date.now().toString(36); // fresh ids each run
const ws = `ws-${run}`, mail = (n) => `${n}-${run}@example.test`;
const boss = as("boss", mail("boss")), admin = as("admin", mail("admin")), emp = as("emp", mail("emp")), emp2 = as("emp2", mail("emp2"));
const rival = as("rival", mail("rival")), nobody = as("nobody");
const P = (db, n) => doc(db, "operionUserProfiles", mail(n));
const W = (db, id = ws) => doc(db, "operionWorkspaces", id);
const T = (db, id) => doc(db, "operionWorkspaces", ws, "tasks", id);
const J = (db, id) => doc(db, "operionWorkspaces", ws, "projects", id);
const F = (db, id) => doc(db, "operionWorkspaces", ws, "projects", "p1", "files", id);
const tasks = (db, ...filters) => getDocs(query(collection(db, "operionWorkspaces", ws, "tasks"), ...filters));
const workspace = (n, id) => ({ id, companyName: "Co", employerId: n, ownerEmail: mail(n), ownerName: n });
const profile = (n, role, id = ws) => ({ id: n, name: n, email: mail(n), role, designation: "x", workspaceId: id, companyName: "Co", active: true });
const task = (by, to, extra = {}) => ({
  title: "T", description: "d", status: "assigned", priority: "medium", employeeIds: to, isPrivate: false, createdBy: by,
  projectId: "p1", sectionId: "", assignedDate: "2026-12-23", dueDate: "2026-12-24", createdAt: 1, updatedAt: serverTimestamp(), ...extra,
});
const edit = (ref, patch) => updateDoc(ref, { ...patch, updatedAt: serverTimestamp() });
const file = (by, extra = {}) => ({ name: "L", kind: "link", url: "https://x.test", by, createdAt: serverTimestamp(), ...extra });
const project = { name: "P", description: "", color: "#fff", sections: [], createdAt: 1 };

// Sign up and team
await allow("owner creates workspace", () => setDoc(W(boss), workspace("boss", ws)));
await deny("workspace for someone else", () => setDoc(W(rival, `x-${run}`), workspace("boss", `x-${run}`)));
await deny("stranger signs up into this workspace", () => setDoc(P(rival, "rival"), profile("rival", "employer")));
await allow("owner creates own profile", () => setDoc(P(boss, "boss"), profile("boss", "employer")));
await allow("owner adds admin", () => setDoc(P(boss, "admin"), profile("admin", "admin")));
await allow("owner adds employee", () => setDoc(P(boss, "emp"), profile("emp", "employee")));
await allow("owner adds employee 2", () => setDoc(P(boss, "emp2"), profile("emp2", "employee")));
await deny("owner adds a second employer", () => setDoc(P(boss, "zed"), profile("zed", "employer")));
await allow("admin adds an employee", () => setDoc(P(admin, "zed"), profile("zed", "employee")));
await deny("admin adds an admin", () => setDoc(P(admin, "zed2"), profile("zed2", "admin")));
await deny("admin adds an owner", () => setDoc(P(admin, "zed2"), profile("zed2", "employer")));
await deny("admin adds someone to another company", () => setDoc(P(admin, "zed2"), profile("zed2", "employee", "other")));
await deny("employee adds people", () => setDoc(P(emp, "zed2"), profile("zed2", "employee")));
await deny("admin pauses someone", () => updateDoc(P(admin, "zed"), { active: false }));
await allow("rival has own workspace", async () => {
  await setDoc(W(rival, `r-${run}`), workspace("rival", `r-${run}`));
  await setDoc(P(rival, "rival"), profile("rival", "employer", `r-${run}`));
});
await deny("rival moves into this workspace", () => updateDoc(P(rival, "rival"), { workspaceId: ws }));
await deny("employee makes self admin", () => updateDoc(P(emp, "emp"), { role: "admin" }));
await deny("employee makes self employer", () => updateDoc(P(emp, "emp"), { role: "employer" }));
await deny("admin promotes employee", () => updateDoc(P(admin, "emp"), { role: "admin" }));
await deny("rival edits our employee", () => updateDoc(P(rival, "emp"), { role: "admin" }));
await allow("employee renames self", () => updateDoc(P(emp, "emp"), { name: "Emp" }));
await deny("owner changes own role", () => updateDoc(P(boss, "boss"), { role: "employee" }));
await allow("members list", () => getDocs(query(collection(emp, "operionUserProfiles"), where("workspaceId", "==", ws))));
await deny("rival lists our members", () => getDocs(query(collection(rival, "operionUserProfiles"), where("workspaceId", "==", ws))));
await deny("rival reads workspace", () => getDoc(W(rival)));
await deny("signed-out reads workspace", () => getDoc(W(nobody)));
await allow("own missing profile is readable", () => getDoc(doc(as("new", mail("new")), "operionUserProfiles", mail("new"))));
await deny("employee renames company", () => updateDoc(W(emp), { companyName: "x" }));
await allow("owner renames company", () => updateDoc(W(boss), { companyName: "Co2" }));
await deny("owner hands workspace over", () => updateDoc(W(boss), { ownerEmail: mail("emp") }));
await deny("old app version writes task arrays", () => updateDoc(W(boss), { tasks: [] }));

// Projects and files
await allow("owner creates project", () => setDoc(J(boss, "p1"), project));
await allow("admin edits project", () => updateDoc(J(admin, "p1"), { sections: [{ id: "s", name: "S" }] }));
await deny("employee creates project", () => setDoc(J(emp, "p2"), project));
await allow("employee lists projects", () => getDocs(collection(emp, "operionWorkspaces", ws, "projects")));
await deny("rival lists projects", () => getDocs(collection(rival, "operionWorkspaces", ws, "projects")));
await deny("admin deletes project", () => deleteDoc(J(admin, "p1")));
await allow("owner adds link", () => setDoc(F(boss, "a"), file("boss", { kind: "link", url: "https://x.test" })));
await allow("owner adds file", () => setDoc(F(boss, "b"), file("boss", { kind: "image/png", url: "data:image/png;base64,AA" })));
await deny("script link", () => setDoc(F(boss, "c"), file("boss", { kind: "link", url: "javascript:alert(1)" })));
await deny("employee adds file", () => setDoc(F(emp, "d"), file("emp", { kind: "link", url: "https://x.test" })));

// Tasks
await allow("owner assigns task", () => setDoc(T(boss, "t1"), task("boss", ["emp"])));
await allow("admin assigns task", () => setDoc(T(admin, "t2"), task("admin", ["emp2"])));
await allow("owner's own task", () => setDoc(T(boss, "t3"), task("boss", ["boss"])));
await deny("employee assigns shared task", () => setDoc(T(emp, "x1"), task("emp", ["emp"])));
await deny("task in someone else's name", () => setDoc(T(admin, "x2"), task("boss", ["emp"])));
await allow("employee private task", () => setDoc(T(emp, "pe"), task("emp", ["emp"], { isPrivate: true, projectId: "" })));
await allow("owner private task", () => setDoc(T(boss, "pb"), task("boss", ["boss"], { isPrivate: true, projectId: "" })));
await deny("private task for another person", () => setDoc(T(boss, "x3"), task("boss", ["emp"], { isPrivate: true })));
await deny("bad status", () => setDoc(T(boss, "x4"), task("boss", ["emp"], { status: "zzz" })));
await deny("bad date", () => setDoc(T(boss, "x5"), task("boss", ["emp"], { dueDate: "soon" })));
await allow("task without a person", () => setDoc(T(boss, "x6"), task("boss", [])));
await deny("private task without a person", () => setDoc(T(emp, "x9"), task("emp", [], { isPrivate: true })));

await allow("employee task query", () => tasks(emp, where("employeeIds", "array-contains", "emp")));
await deny("employee reads all tasks", () => tasks(emp));
await deny("employee reads all shared tasks", () => tasks(emp, where("isPrivate", "==", false)));
await allow("manager shared query", () => tasks(admin, where("isPrivate", "==", false)));
await allow("manager private query", () => tasks(boss, where("isPrivate", "==", true), where("createdBy", "==", "boss")));
await allow("owner delete-project query", () => tasks(boss, where("projectId", "==", "p1"), where("isPrivate", "==", false)));
await deny("owner reads employee's private task", () => getDoc(T(boss, "pe")));
await deny("employee reads owner's private task", () => getDoc(T(emp, "pb")));
await deny("employee reads other's task", () => getDoc(T(emp, "t2")));
await deny("rival reads task", () => getDoc(T(rival, "t1")));

await allow("assignee changes status", () => edit(T(emp, "t1"), { status: "ongoing" }));
await deny("assignee changes due date", () => edit(T(emp, "t1"), { dueDate: "2027-01-01" }));
await deny("employee changes other's status", () => edit(T(emp, "t2"), { status: "completed" }));
await allow("employee edits own private task", () => edit(T(emp, "pe"), { dueDate: "" }));
await deny("private task made shared", () => edit(T(emp, "pe"), { isPrivate: false }));
await deny("private task given away", () => edit(T(emp, "pe"), { employeeIds: ["emp2"] }));
await allow("admin edits employee task", () => edit(T(admin, "t1"), { dueDate: "2027-01-01" }));
await allow("admin gives the owner a task", () => setDoc(T(admin, "forboss"), task("admin", ["boss"])));
await allow("admin corrects the task they gave the owner", () => edit(T(admin, "forboss"), { dueDate: "2027-02-01" }));
await deny("admin deletes it for good", () => deleteDoc(T(admin, "forboss")));
await allow("owner finishes it", () => edit(T(boss, "forboss"), { status: "completed", completedAt: 5 }));
await deny("employee gives the owner a task", () => setDoc(T(emp, "x9"), task("emp", ["boss"])));
await deny("employee edits the owner's task", () => edit(T(emp, "forboss"), { title: "x" }));
await deny("admin edits owner's task", () => edit(T(admin, "t3"), { status: "completed" }));
await allow("owner reassigns", () => edit(T(boss, "t1"), { employeeIds: ["emp2"] }));
await deny("old assignee edits after reassign", () => edit(T(emp, "t1"), { status: "completed" }));
await deny("creator rewritten", () => edit(T(boss, "t1"), { createdBy: "emp" }));
await deny("employee deletes shared task", () => deleteDoc(T(emp2, "t1")));
await deny("admin deletes task", () => deleteDoc(T(admin, "t2")));
await deny("owner deletes employee's private task", () => deleteDoc(T(boss, "pe")));
await allow("employee deletes own private task", () => deleteDoc(T(emp, "pe")));
await allow("owner deletes task", () => deleteDoc(T(boss, "t2")));

// The app's real task lists
const open = where("status", "in", ["assigned", "ongoing", "review"]), done = where("status", "==", "completed"), newest = orderBy("updatedAt", "desc");
await allow("manager open list", () => tasks(admin, where("isPrivate", "==", false), open, newest));
await allow("manager completed list", () => tasks(admin, where("isPrivate", "==", false), done, newest, limit(200)));
await allow("employee open list", () => tasks(emp, where("employeeIds", "array-contains", "emp"), open, newest));
await allow("employee completed list", () => tasks(emp, where("employeeIds", "array-contains", "emp"), done, newest, limit(200)));

const inProject = [where("projectId", "==", "p1"), done];
const count = (db, ...filters) => getCountFromServer(query(collection(db, "operionWorkspaces", ws, "tasks"), ...filters, ...inProject));
await allow("manager counts completed work", () => count(admin, where("isPrivate", "==", false)));
await allow("employee counts own completed work", () => count(emp, where("employeeIds", "array-contains", "emp")));
await deny("employee counts everyone's work", () => count(emp, where("isPrivate", "==", false)));

// Approval, checklist, repeat
const sub = (db, ...path) => doc(db, "operionWorkspaces", ws, ...path);
const save = (db, ...writes) => { const batch = writeBatch(db); writes.forEach((write) => write(batch)); return batch.commit(); };
await deny("task with an unknown field", () => setDoc(T(boss, "x7"), task("boss", ["emp"], { hacked: true })));
await deny("task with a made-up time", () => setDoc(T(boss, "x8"), task("boss", ["emp"], { updatedAt: 5 })));
await allow("task that needs approval", () => setDoc(T(boss, "ap"), task("boss", ["emp"], { needsApproval: true, subtasks: [{ id: "1", title: "a", done: false }], tags: ["seo"] })));
await allow("worker ticks checklist", () => edit(T(emp, "ap"), { subtasks: [{ id: "1", title: "a", done: true }] }));
await deny("worker completes work that needs approval", () => edit(T(emp, "ap"), { status: "completed" }));
await allow("worker sends for review", () => edit(T(emp, "ap"), { status: "review" }));
await deny("worker removes the approval step", () => edit(T(emp, "ap"), { needsApproval: false }));
await allow("admin approves", () => edit(T(admin, "ap"), { status: "completed", completedAt: 5 }));
await deny("worker reopens approved work", () => edit(T(emp, "ap"), { status: "ongoing" }));
await allow("owner gives owner + admin one task", () => setDoc(T(boss, "shared"), task("boss", ["boss", "admin"])));
await allow("admin changes status of a task shared with the owner", () => edit(T(admin, "shared"), { status: "ongoing" }));
await deny("admin renames a task shared with the owner", () => edit(T(admin, "shared"), { title: "x" }));
await allow("repeating task", () => setDoc(T(boss, "rep"), task("boss", ["emp"], { repeat: "weekly" })));
const round = (extra = {}) => task("boss", ["emp"], { repeat: "weekly", repeatOf: "rep", dueDate: "2026-12-31", createdAt: 2, ...extra });
const finish = (batch) => batch.update(T(emp, "rep"), { status: "completed", repeat: "", updatedAt: serverTimestamp() });
await deny("next round without completing", () => setDoc(T(emp, "rep2"), round()));
await deny("next round for someone else", () => save(emp, finish, (b) => b.set(T(emp, "rep2"), round({ employeeIds: ["emp2"] }))));
await deny("next round with a new title", () => save(emp, finish, (b) => b.set(T(emp, "rep2"), round({ title: "x" }))));
await allow("worker completes a repeating task", () => save(emp, finish, (b) => b.set(T(emp, "rep2"), round())));
await deny("second next round from the same task", () => save(emp, finish, (b) => b.set(T(emp, "rep3"), round())));
await allow("plain task for time stamps", () => setDoc(T(boss, "stamp"), task("boss", ["emp"], { repeat: "weekly" })));
await deny("worker changes the completion time by itself", () => edit(T(emp, "stamp"), { completedAt: 5 }));
await deny("worker switches a repeat off without completing", () => edit(T(emp, "stamp"), { repeat: "" }));
await allow("worker moves the status", () => edit(T(emp, "stamp"), { status: "ongoing", completedAt: 0 }));
await deny("worker makes own task repeat", () => edit(T(emp, "rep"), { repeat: "daily" }));

// Comments, history, task files
const line = (by, extra = {}) => ({ kind: "comment", text: "hi", by, createdAt: serverTimestamp(), ...extra });
const feed = (db, t) => getDocs(query(collection(db, "operionWorkspaces", ws, "tasks", t, "feed"), orderBy("createdAt")));
await allow("worker comments", () => setDoc(sub(emp, "tasks", "ap", "feed", "c1"), line("emp")));
await allow("admin comments", () => setDoc(sub(admin, "tasks", "ap", "feed", "c2"), line("admin")));
await allow("worker reads comments", () => feed(emp, "ap"));
await deny("other worker comments", () => setDoc(sub(emp2, "tasks", "ap", "feed", "c3"), line("emp2")));
await deny("other worker reads comments", () => feed(emp2, "ap"));
await deny("comment in someone else's name", () => setDoc(sub(emp, "tasks", "ap", "feed", "c4"), line("boss")));
await deny("back-dated comment", () => setDoc(sub(emp, "tasks", "ap", "feed", "c5"), line("emp", { createdAt: new Date(0) })));
await allow("edit own comment", () => updateDoc(sub(emp, "tasks", "ap", "feed", "c1"), { text: "new", edited: true }));
await deny("edit without the edited mark", () => updateDoc(sub(emp, "tasks", "ap", "feed", "c2"), { text: "new" }));
await deny("edit someone else's comment", () => updateDoc(sub(boss, "tasks", "ap", "feed", "c1"), { text: "new", edited: true }));
await allow("history line", () => setDoc(sub(emp, "tasks", "ap", "feed", "e1"), line("emp", { kind: "event" })));
await deny("delete own history line", () => deleteDoc(sub(emp, "tasks", "ap", "feed", "e1")));
await allow("delete own comment", () => deleteDoc(sub(emp, "tasks", "ap", "feed", "c1")));
await allow("worker adds task file", () => setDoc(sub(emp, "tasks", "ap", "files", "f1"), file("emp")));
await deny("other worker reads task files", () => getDocs(collection(emp2, "operionWorkspaces", ws, "tasks", "ap", "files")));
await deny("admin deletes worker's file", () => deleteDoc(sub(admin, "tasks", "ap", "files", "f1")));
await allow("worker deletes own file", () => deleteDoc(sub(emp, "tasks", "ap", "files", "f1")));
await deny("script file link", () => setDoc(sub(emp, "tasks", "ap", "files", "f2"), file("emp", { url: "javascript:1" })));
await allow("private task with history", () => save(emp, (b) => b.set(T(emp, "pe2"), task("emp", ["emp"], { isPrivate: true })), (b) => b.set(sub(emp, "tasks", "pe2", "feed", "e"), line("emp", { kind: "event" }))));
await deny("owner reads comments of a private task", () => feed(boss, "pe2"));
await deny("owner comments on a private task", () => setDoc(sub(boss, "tasks", "pe2", "feed", "c"), line("boss")));
await allow("clear history of own private task", () => deleteDoc(sub(emp, "tasks", "pe2", "feed", "e")));

// Notifications
const notice = (from, to, extra = {}) => ({ to, from, text: "x", taskId: "ap", read: false, createdAt: serverTimestamp(), ...extra });
await allow("notify a colleague", () => setDoc(sub(boss, "notifications", "n1"), notice("boss", "emp")));
await deny("notify in someone else's name", () => setDoc(sub(emp2, "notifications", "n2"), notice("boss", "emp")));
await allow("own inbox", () => getDocs(query(collection(emp, "operionWorkspaces", ws, "notifications"), where("to", "==", "emp"), orderBy("createdAt", "desc"), limit(50))));
await deny("someone else's inbox", () => getDocs(query(collection(boss, "operionWorkspaces", ws, "notifications"), where("to", "==", "emp"))));
await deny("stranger writes to an inbox", () => setDoc(sub(rival, "notifications", "n3"), notice("rival", "emp")));
await allow("mark read", () => updateDoc(sub(emp, "notifications", "n1"), { read: true }));
await deny("change a notice", () => updateDoc(sub(emp, "notifications", "n1"), { text: "y" }));
await allow("clear own notice", () => deleteDoc(sub(emp, "notifications", "n1")));

// Clients, templates, articles
const client = { name: "C", contactName: "", email: "", phone: "", website: "", status: "active", notes: "", links: [], access: [], fields: [], createdAt: 1 };
await allow("admin adds client", () => setDoc(sub(admin, "clients", "c1"), client));
await deny("worker reads clients", () => getDocs(collection(emp, "operionWorkspaces", ws, "clients")));
await deny("worker adds client", () => setDoc(sub(emp, "clients", "c2"), client));
await allow("admin sets a client's services", () => updateDoc(sub(admin, "clients", "c1"), { services: ["seo"] }));
await allow("admin saves one answer", () => updateDoc(sub(admin, "clients", "c1"), { "brief.cms": "WordPress" }));
await deny("worker saves an answer", () => updateDoc(sub(emp, "clients", "c1"), { "brief.cms": "Wix" }));
await deny("answers that are not a map", () => updateDoc(sub(admin, "clients", "c1"), { brief: "x" }));
await deny("client with a password field", () => setDoc(sub(admin, "clients", "c3"), { ...client, password: "x" }));
await deny("admin deletes client", () => deleteDoc(sub(admin, "clients", "c1")));
await allow("owner deletes client", () => deleteDoc(sub(boss, "clients", "c1")));
await allow("project linked to a client", () => updateDoc(J(admin, "p1"), { clientId: "c1", clientName: "C", dueDate: "2026-12-31", archived: false }));
await deny("project with a bad date", () => updateDoc(J(admin, "p1"), { dueDate: "x" }));
await allow("admin saves template", () => setDoc(sub(admin, "templates", "t1"), { name: "T", description: "", tasks: [{ title: "a" }], createdAt: 1 }));
await allow("template for a service", () => setDoc(sub(admin, "templates", "t1"), { name: "T", description: "", service: "seo", tasks: [{ title: "a" }], createdAt: 1 }));
await deny("empty template", () => setDoc(sub(admin, "templates", "t2"), { name: "T", description: "", tasks: [], createdAt: 1 }));
await deny("worker saves template", () => setDoc(sub(emp, "templates", "t3"), { name: "T", description: "", tasks: [{ title: "a" }], createdAt: 1 }));
const article = (by) => ({ title: "A", category: "", body: "b", updatedBy: by, updatedAt: serverTimestamp() });
await allow("admin writes article", () => setDoc(sub(admin, "articles", "a1"), article("admin")));
await allow("worker reads articles", () => getDocs(collection(emp, "operionWorkspaces", ws, "articles")));
await deny("worker writes article", () => setDoc(sub(emp, "articles", "a2"), article("emp")));
await deny("stranger reads articles", () => getDocs(collection(rival, "operionWorkspaces", ws, "articles")));

// Time
const time = (by, extra = {}) => ({ taskId: "ap", taskTitle: "T", projectId: "p1", by, minutes: 30, date: "2026-12-24", note: "", createdAt: serverTimestamp(), ...extra });
const times = (db, ...filters) => getDocs(query(collection(db, "operionWorkspaces", ws, "time"), ...filters));
await allow("worker logs time", () => setDoc(sub(emp, "time", "m1"), time("emp")));
await deny("time for someone else", () => setDoc(sub(emp, "time", "m2"), time("emp2")));
await deny("time on a task that is not theirs", () => setDoc(sub(emp2, "time", "m3"), time("emp2")));
await deny("25 hours in one day", () => setDoc(sub(emp, "time", "m4"), time("emp", { minutes: 1500 })));
await allow("worker reads own time", () => times(emp, where("by", "==", "emp"), where("date", ">=", "2026-12-01"), orderBy("date", "desc")));
await deny("worker reads all time", () => times(emp));
await allow("admin reads all time", () => times(admin, where("date", ">=", "2026-12-01"), orderBy("date", "desc")));
await deny("admin deletes worker's time", () => deleteDoc(sub(admin, "time", "m1")));
await allow("worker deletes own time", () => deleteDoc(sub(emp, "time", "m1")));

// Audit log
const audit = (by) => ({ by, text: "did it", createdAt: serverTimestamp() });
await allow("audit line", () => setDoc(sub(admin, "audit", "l1"), audit("admin")));
await deny("employee writes an audit line", () => setDoc(sub(emp, "audit", "l3"), audit("emp")));
await deny("audit line in someone else's name", () => setDoc(sub(admin, "audit", "l2"), audit("boss")));
await allow("owner reads audit", () => getDocs(query(collection(boss, "operionWorkspaces", ws, "audit"), orderBy("createdAt", "desc"), limit(200))));
await deny("admin reads audit", () => getDocs(collection(admin, "operionWorkspaces", ws, "audit")));
await deny("owner deletes an audit line", () => deleteDoc(sub(boss, "audit", "l1")));
await deny("owner changes an audit line", () => updateDoc(sub(boss, "audit", "l1"), { text: "x" }));

// ClickUp-style features
const item = (extra = {}) => ({ name: "N", createdAt: 1, updatedAt: serverTimestamp(), ...extra });
for (const kind of ["spaces", "fields", "automations", "goals", "dashboards", "forms"]) {
  await allow(`admin saves ${kind}`, () => setDoc(sub(admin, kind, "k"), item()));
  await deny(`worker saves ${kind}`, () => setDoc(sub(emp, kind, "w"), item()));
  await allow(`worker reads ${kind}`, () => getDocs(collection(emp, "operionWorkspaces", ws, kind)));
  await deny(`stranger reads ${kind}`, () => getDocs(collection(rival, "operionWorkspaces", ws, kind)));
}
await deny("unknown list", () => setDoc(sub(boss, "madeup", "k"), item()));
await deny("generic list cannot reach reminders", () => setDoc(sub(boss, "reminders", "k"), item()));
await allow("goal with an owner", () => setDoc(sub(admin, "goals", "g"), item({ ownerIds: ["emp"], targets: [] })));
await allow("goal owner updates numbers", () => edit(sub(emp, "goals", "g"), { targets: [{ id: "a" }] }));
await deny("goal owner renames goal", () => edit(sub(emp, "goals", "g"), { name: "x" }));
await deny("other worker updates goal", () => edit(sub(emp2, "goals", "g"), { targets: [] }));

const full = { stageId: "s1", type: "bug", blockedBy: ["a"], linkIds: ["b"], custom: { f: 1 }, estimate: 60, points: 3, watcherIds: ["emp2"], order: 1, statusAt: 1, statusMs: { a: 5 }, priority: "urgent", repeat: "biweekly" };
await allow("task with every new field", () => setDoc(T(boss, "full"), task("boss", ["emp"], full)));
await allow("worker fills a custom field", () => updateDoc(T(emp, "full"), { "custom.g": "x", updatedAt: serverTimestamp() }));
await allow("worker moves to another stage", () => edit(T(emp, "full"), { stageId: "s2", statusAt: 2, statusMs: { a: 9 } }));
await deny("worker changes the estimate", () => edit(T(emp, "full"), { estimate: 5 }));
await deny("worker changes dependencies", () => edit(T(emp, "full"), { blockedBy: [] }));
await allow("watcher opens the task", () => getDoc(T(emp2, "full")));
await deny("watcher changes the task", () => edit(T(emp2, "full"), { status: "ongoing" }));
await deny("worker trashes a task", () => edit(T(emp, "full"), { status: "trashed" }));
await allow("admin trashes a task", () => edit(T(admin, "full"), { status: "trashed", trashedFrom: "assigned" }));
await deny("worker takes a task out of the trash", () => edit(T(emp, "full"), { status: "assigned" }));
await allow("trash list", () => tasks(admin, where("isPrivate", "==", false), where("status", "==", "trashed"), newest, limit(200)));
await allow("own trash list", () => tasks(emp, where("employeeIds", "array-contains", "emp"), where("status", "==", "trashed"), newest, limit(200)));
await allow("restore", () => edit(T(admin, "full"), { status: "assigned" }));

await allow("worker adds own subtask", () => setDoc(T(emp, "s1"), task("emp", ["emp"], { parentId: "full" })));
await deny("worker adds a subtask for a colleague", () => setDoc(T(emp, "s2"), task("emp", ["emp2"], { parentId: "full" })));
await deny("worker adds a subtask to someone else's task", () => setDoc(T(emp2, "s3"), task("emp2", ["emp2"], { parentId: "full" })));
await deny("worker adds a subtask in another project", () => setDoc(T(emp, "s4"), task("emp", ["emp"], { parentId: "full", projectId: "p9" })));
await allow("worker renames own subtask", () => edit(T(emp, "s1"), { title: "New", dueDate: "2027-01-01" }));
await deny("worker hands own subtask over", () => edit(T(emp, "s1"), { employeeIds: ["emp2"] }));
await deny("worker renames the boss's task", () => edit(T(emp, "full"), { title: "x" }));

const auto = (extra = {}) => item({ active: true, projectId: "", when: "status", toStatus: "review", set: { priority: "low" }, addPeople: ["emp2"], replacePeople: false, addTags: ["qa"], dueInDays: null, newTask: { title: "Check it", employeeIds: ["emp2"] }, ...extra });
await allow("automation", () => setDoc(sub(boss, "automations", "a1"), auto()));
await allow("automation that is off", () => setDoc(sub(boss, "automations", "a2"), auto({ active: false })));
const byAuto = { autoId: "a1", priority: "low", employeeIds: ["emp", "emp2"], tags: ["qa"] };
await allow("task for automation", () => setDoc(T(boss, "au"), task("boss", ["emp"])));
await deny("automation before its trigger", () => edit(T(emp, "au"), byAuto));
await allow("worker triggers it", () => edit(T(emp, "au"), { status: "review" }));
await deny("automation with another priority", () => edit(T(emp, "au"), { ...byAuto, priority: "urgent" }));
await deny("automation with another person", () => edit(T(emp, "au"), { ...byAuto, employeeIds: ["emp", "admin"] }));
await deny("automation that changes the title", () => edit(T(emp, "au"), { ...byAuto, title: "x" }));
await deny("automation that is switched off", () => edit(T(emp, "au"), { ...byAuto, autoId: "a2" }));
await allow("automation does what it says", () => edit(T(emp, "au"), byAuto));
await allow("automation makes its subtask", () => setDoc(T(emp, "au1"), task("emp", ["emp2"], { title: "Check it", parentId: "au", autoId: "a1" })));
await allow("automation on new tasks", () => setDoc(sub(boss, "automations", "a3"), auto({ when: "created", toStatus: "" })));
await allow("parent for own subtask", () => setDoc(T(boss, "auP"), task("boss", ["emp"])));
await allow("own subtask that starts an automation", () => setDoc(T(emp, "au3"), task("emp", ["emp"], { parentId: "auP" })));
await allow("automation on a task this person made", () => edit(T(emp, "au3"), { ...byAuto, autoId: "a3" }));
await allow("someone else's task", () => setDoc(T(boss, "au4"), task("boss", ["emp2"])));
await deny("automation on someone else's new task", () => edit(T(emp, "au4"), { ...byAuto, autoId: "a3" }));
await deny("made-up automation subtask", () => setDoc(T(emp, "au2"), task("emp", ["emp2"], { title: "Other", parentId: "au", autoId: "a1" })));

await allow("form", () => setDoc(sub(boss, "forms", "f1"), item({ active: true, projectId: "p1", assigneeIds: ["admin"], questions: [] })));
await allow("worker fills in a form", () => setDoc(T(emp, "fo"), task("emp", ["admin"], { formId: "f1" })));
await deny("form answer to someone else", () => setDoc(T(emp, "fo2"), task("emp", ["emp2"], { formId: "f1" })));

const view = (by, extra = {}) => ({ name: "V", kind: "list", scope: "p1", shared: false, by, config: "{}", createdAt: 1, updatedAt: serverTimestamp(), ...extra });
const list = (db, kind, ...filters) => getDocs(query(collection(db, "operionWorkspaces", ws, kind), ...filters));
await allow("worker saves own view", () => setDoc(sub(emp, "views", "v1"), view("emp")));
await deny("view in someone else's name", () => setDoc(sub(emp, "views", "v2"), view("boss")));
await deny("boss reads a private view", () => getDoc(sub(boss, "views", "v1")));
await allow("own views", () => list(emp, "views", where("by", "==", "emp")));
await allow("shared views", () => list(emp, "views", where("shared", "==", true)));
await deny("all views", () => list(emp, "views"));
await allow("shared view", () => setDoc(sub(boss, "views", "v3"), view("boss", { shared: true })));
await deny("worker changes a shared view of the boss", () => edit(sub(emp, "views", "v3"), { name: "x" }));

const note = (by, extra = {}) => ({ text: "Call", at: 5, taskId: "", by, createdAt: 1, updatedAt: serverTimestamp(), ...extra });
await allow("own reminder", () => setDoc(sub(emp, "reminders", "r1"), note("emp")));
await allow("repeating reminder, snoozed", () => setDoc(sub(emp, "reminders", "r1"), note("emp", { repeat: "weekly", base: 4 })));
await deny("made-up repeat", () => setDoc(sub(emp, "reminders", "r1"), note("emp", { repeat: "hourly" })));
await allow("sounds off", () => setDoc(sub(emp, "prefs", "emp"), { sounds: false, watcher: false }, { merge: true }));
await deny("sounds as text", () => setDoc(sub(emp, "prefs", "emp"), { sounds: "x" }, { merge: true }));
await deny("reminder for someone else", () => setDoc(sub(emp, "reminders", "r2"), note("boss")));
await deny("boss reads a worker's reminder", () => getDoc(sub(boss, "reminders", "r1")));
await allow("own reminders", () => list(emp, "reminders", where("by", "==", "emp")));
await allow("own prefs", () => setDoc(sub(emp, "prefs", "emp"), { favorites: ["p1"], notepad: "hi" }, { merge: true }));
await deny("someone else's notepad", () => getDoc(sub(boss, "prefs", "emp")));
await allow("mutes a chat", () => setDoc(sub(emp, "prefs", "emp"), { muted: ["c1"], chatAlerts: false }, { merge: true }));
await deny("muted is not a list", () => setDoc(sub(emp, "prefs", "emp"), { muted: "c1" }, { merge: true }));
await allow("missing own prefs are readable", () => getDoc(sub(admin, "prefs", "admin")));
await allow("own timer", () => setDoc(sub(emp, "timers", "emp"), { taskId: "ap", taskTitle: "T", projectId: "p1", startedAt: 1 }));
await deny("someone else's timer", () => setDoc(sub(emp, "timers", "emp2"), { taskId: "ap", taskTitle: "T", projectId: "p1", startedAt: 1 }));
await allow("stop timer: time saved, timer gone", () => save(emp, (b) => b.set(sub(emp, "time", "tt"), time("emp", { billable: true })), (b) => b.delete(sub(emp, "timers", "emp"))));
await allow("correct own time", () => updateDoc(sub(emp, "time", "tt"), { minutes: 45, billable: false }));
await deny("move own time to another task", () => updateDoc(sub(emp, "time", "tt"), { taskId: "t1" }));
await deny("boss changes a worker's time", () => updateDoc(sub(boss, "time", "tt"), { minutes: 5 }));

const channel = (by, extra = {}) => ({ name: "General", open: true, memberIds: [by], by, lastAt: 1, lastBy: by, createdAt: 1, updatedAt: serverTimestamp(), ...extra });
const message = (by, extra = {}) => ({ text: "Hi", by, createdAt: serverTimestamp(), ...extra });
await allow("open channel", () => setDoc(sub(emp, "channels", "c1"), channel("emp")));
await allow("closed channel", () => setDoc(sub(boss, "channels", "c2"), channel("boss", { open: false, memberIds: ["boss", "admin"] })));
await allow("open channels", () => list(emp2, "channels", where("open", "==", true)));
await allow("own channels", () => list(emp2, "channels", where("memberIds", "array-contains", "emp2")));
await deny("all channels", () => list(emp2, "channels"));
await allow("message with the channel's new time", () => save(emp2, (b) => b.set(sub(emp2, "channels", "c1", "messages", "m1"), message("emp2")), (b) => b.update(sub(emp2, "channels", "c1"), { lastAt: 2, lastBy: "emp2" })));
await allow("messages", () => getDocs(query(collection(emp, "operionWorkspaces", ws, "channels", "c1", "messages"), orderBy("createdAt", "desc"), limit(50))));
await deny("message in a closed channel", () => setDoc(sub(emp, "channels", "c2", "messages", "m2"), message("emp")));
await deny("read a closed channel", () => getDocs(collection(emp, "operionWorkspaces", ws, "channels", "c2", "messages")));
await deny("message in someone else's name", () => setDoc(sub(emp, "channels", "c1", "messages", "m3"), message("boss")));
await deny("stranger writes in an open channel", () => setDoc(sub(rival, "channels", "c1", "messages", "m4"), message("rival")));
await deny("let oneself into a closed channel", () => updateDoc(sub(emp, "channels", "c2"), { memberIds: ["emp"] }));
await allow("react to a message", () => updateDoc(sub(emp, "channels", "c1", "messages", "m1"), { reactions: { "👍": ["emp"] } }));
await deny("change someone else's message", () => updateDoc(sub(emp, "channels", "c1", "messages", "m1"), { text: "x", edited: true }));

// Reading marks, photos and voice messages
const talk = (by, extra = {}) => ({ lastAt: 3, lastBy: by, lastText: "Hi", count: increment(1), [`read.${by}`]: { at: 3, n: 1 }, ...extra });
const chatFile = (by, extra = {}) => ({ url: "data:image/jpeg;base64,xx", by, createdAt: serverTimestamp(), ...extra });
await allow("message counted", () => updateDoc(sub(emp, "channels", "c1"), talk("emp")));
await allow("own reading mark", () => updateDoc(sub(emp2, "channels", "c1"), { "read.emp2": { at: 3, n: 1 } }));
await deny("someone else's reading mark", () => updateDoc(sub(emp2, "channels", "c1"), { "read.emp": { at: 9, n: 9 } }));
await deny("jump in the count", () => updateDoc(sub(emp, "channels", "c1"), talk("emp", { count: 99 })));
await deny("speak as someone else", () => updateDoc(sub(emp, "channels", "c1"), { lastAt: 4, lastBy: "boss", lastText: "x" }));
await deny("reading mark in a closed chat", () => updateDoc(sub(emp, "channels", "c2"), { "read.emp": { at: 1, n: 1 } }));
await deny("last text of someone else", () => updateDoc(sub(emp2, "channels", "c1"), { lastText: "x" }));
await allow("photo message", () => save(emp, (b) => b.set(sub(emp, "channels", "c1", "messages", "p1"), message("emp", { text: "", media: { id: "f1", kind: "image", w: 4, h: 3 } })), (b) => b.set(sub(emp, "channels", "c1", "files", "f1"), chatFile("emp"))));
await deny("empty message", () => setDoc(sub(emp, "channels", "c1", "messages", "p2"), message("emp", { text: "" })));
await deny("odd media", () => setDoc(sub(emp, "channels", "c1", "messages", "p3"), message("emp", { media: { id: "f1", kind: "page" } })));
await allow("colleague opens the photo", () => getDoc(sub(emp2, "channels", "c1", "files", "f1")));
await deny("stranger opens the photo", () => getDoc(sub(rival, "channels", "c1", "files", "f1")));
await deny("photo in a closed chat", () => setDoc(sub(emp, "channels", "c2", "files", "f2"), chatFile("emp")));
await deny("web page as a photo", () => setDoc(sub(emp, "channels", "c1", "files", "f3"), chatFile("emp", { url: "data:text/html,xx" })));
await deny("photo too big", () => setDoc(sub(emp, "channels", "c1", "files", "f4"), chatFile("emp", { url: `data:image/jpeg;base64,${"x".repeat(400001)}` })));
await deny("colleague deletes a new photo", () => deleteDoc(sub(emp2, "channels", "c1", "files", "f1")));
// Written past the rules, because nobody can save an old date.
const old = await fetch(`http://127.0.0.1:8085/v1/projects/demo-operionos/databases/(default)/documents/operionWorkspaces/${ws}/channels/c1/files/old`, {
  method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
  body: JSON.stringify({ fields: { url: { stringValue: "data:image/jpeg;base64,x" }, by: { stringValue: "emp" }, createdAt: { timestampValue: new Date(Date.now() - 91 * 864e5).toISOString() } } }),
});
if (!old.ok) throw new Error(await old.text());
await allow("look for old photos", () => getDocs(query(collection(emp2, "operionWorkspaces", ws, "channels", "c1", "files"), where("createdAt", "<", new Date(Date.now() - 90 * 864e5)), limit(3))));
await allow("colleague clears a photo after 90 days", () => deleteDoc(sub(emp2, "channels", "c1", "files", "old")));
await allow("own photo deleted", () => deleteDoc(sub(emp, "channels", "c1", "files", "f1")));

await allow("whiteboard", () => setDoc(sub(emp, "whiteboards", "b1"), { name: "B", by: "emp", items: {}, createdAt: 1, updatedAt: serverTimestamp() }));
await allow("colleague draws", () => updateDoc(sub(emp2, "whiteboards", "b1"), { "items.x": { kind: "note" }, updatedAt: serverTimestamp() }));
await deny("colleague deletes the board", () => deleteDoc(sub(emp2, "whiteboards", "b1")));
await deny("stranger opens the board", () => getDoc(sub(rival, "whiteboards", "b1")));

await allow("comment for someone to act on", () => setDoc(sub(emp, "tasks", "ap", "feed", "x1"), line("emp", { assignedTo: "boss", resolved: false, replyTo: "c2" })));
await allow("resolve it", () => updateDoc(sub(boss, "tasks", "ap", "feed", "x1"), { resolved: true }));
await allow("react to a comment", () => updateDoc(sub(boss, "tasks", "ap", "feed", "x1"), { reactions: { "👍": ["boss"] } }));
await deny("react and rewrite", () => updateDoc(sub(boss, "tasks", "ap", "feed", "x1"), { reactions: {}, text: "x" }));
await allow("project with stages in a space", () => updateDoc(J(admin, "p1"), { spaceId: "k", folderId: "f", stages: [{ id: "s", name: "Doing", tone: 1, group: "ongoing" }], sprint: { start: "2026-12-01", end: "2026-12-14" } }));

// A person's day
const D = (db, n, date = "2026-12-24") => doc(db, "operionWorkspaces", ws, "days", `${date}_${n}`);
const dayOf = (n, extra = {}) => ({ by: n, date: "2026-12-24", plan: ["t1"], startedAt: 1, updatedAt: serverTimestamp(), ...extra });
await allow("own day", () => setDoc(D(emp, "emp"), dayOf("emp"), { merge: true }));
await allow("stuck on a task", () => setDoc(D(emp, "emp"), { by: "emp", date: "2026-12-24", stuck: { t1: { text: "No files", at: 1 } }, updatedAt: serverTimestamp() }, { merge: true }));
await allow("day closed", () => setDoc(D(emp, "emp"), dayOf("emp", { endedAt: 2, finished: 1, note: "ok" }), { merge: true }));
await deny("day for someone else", () => setDoc(D(emp, "emp2"), dayOf("emp2")));
await deny("own name on another's day", () => setDoc(D(emp, "emp2"), dayOf("emp")));
await deny("boss rewrites a worker's day", () => setDoc(D(boss, "emp"), dayOf("emp"), { merge: true }));
await deny("extra field in a day", () => setDoc(D(emp, "emp"), dayOf("emp", { salary: 1 })));
await deny("very long note", () => setDoc(D(emp, "emp"), dayOf("emp", { note: "x".repeat(1001) })));
await allow("own days today", () => list(emp, "days", where("by", "==", "emp"), where("date", "==", "2026-12-24")));
await deny("worker reads everyone's day", () => list(emp, "days", where("date", "==", "2026-12-24")));
await allow("managers read everyone's day", () => list(admin, "days", where("date", "==", "2026-12-24")));
await deny("rival reads days", () => list(rival, "days", where("date", "==", "2026-12-24")));
await deny("nobody deletes a day", () => deleteDoc(D(emp, "emp")));

// Phone, and saves as big as the app makes them
await allow("own phone", () => updateDoc(P(emp, "emp"), { phone: "+91 98765" }));
await deny("very long phone", () => updateDoc(P(emp, "emp"), { phone: "1".repeat(40) }));
await allow("template with 60 tasks in one save", () => save(admin, ...Array.from({ length: 60 }, (_, i) => (b) => {
  b.set(T(admin, `bulk${i}`), task("admin", ["emp"], { subtasks: Array.from({ length: 8 }, (__, k) => ({ id: `${k}`, title: "s", done: false })) }));
  b.set(sub(admin, "tasks", `bulk${i}`, "feed", "e"), line("admin", { kind: "event" }));
  b.set(sub(admin, "notifications", `bulk${i}`), notice("admin", "emp"));
})));
await allow("task for 50 people", () => save(boss, (b) => b.set(T(boss, "many"), task("boss", Array.from({ length: 50 }, (_, i) => `u${i}`))), ...Array.from({ length: 50 }, (_, i) => (b) => b.set(sub(boss, "notifications", `many${i}`), notice("boss", `u${i}`)))));
await allow("owner clears history of 60 tasks", () => save(boss, ...Array.from({ length: 60 }, (_, i) => (b) => b.delete(sub(boss, "tasks", `bulk${i}`, "feed", "e")))));
await allow("owner deletes 60 tasks", () => save(boss, ...Array.from({ length: 60 }, (_, i) => (b) => b.delete(T(boss, `bulk${i}`)))));

// Removal
await deny("employee reactivation by self is not possible", () => updateDoc(P(emp2, "emp2"), { active: true, role: "admin" }));
await allow("owner removes employee", () => updateDoc(P(boss, "emp2"), { active: false }));
await deny("removed employee reads tasks", () => tasks(emp2, where("employeeIds", "array-contains", "emp2")));
await deny("removed employee edits task", () => edit(T(emp2, "t1"), { status: "completed" }));
await deny("removed employee renames self", () => updateDoc(P(emp2, "emp2"), { name: "Ghost" }));
await deny("removed employee lets self back in", () => updateDoc(P(emp2, "emp2"), { active: true }));
await allow("owner lets employee back in", () => updateDoc(P(boss, "emp2"), { active: true }));
await allow("returned employee works", () => edit(T(emp2, "t1"), { status: "completed" }));
await deny("owner gives a working person another login", () => updateDoc(P(boss, "emp2"), { id: "other" }));
await deny("deleted but still active", () => updateDoc(P(boss, "emp2"), { deleted: true }));
await deny("admin deletes a person", () => updateDoc(P(admin, "emp2"), { active: false, deleted: true }));
await deny("person deletes self", () => updateDoc(P(emp2, "emp2"), { active: false, deleted: true }));
await deny("owner deletes self", () => updateDoc(P(boss, "boss"), { active: false, deleted: true }));
await allow("owner deletes a person", () => updateDoc(P(boss, "emp2"), { active: false, deleted: true }));
await deny("deleted person reads tasks", () => tasks(emp2, where("employeeIds", "array-contains", "emp2")));
await allow("deleted person sees that they are deleted", () => getDoc(P(emp2, "emp2")));
await deny("deleted person comes back with the old login", () => updateDoc(P(boss, "emp2"), { active: true, deleted: false }));
await allow("deleted person comes back with a new login", () => updateDoc(P(boss, "emp2"), { id: "emp2-new", active: true, deleted: false }));
await allow("demoted admin loses manager rights", async () => {
  await updateDoc(P(boss, "admin"), { role: "employee" });
  await deny("demoted admin shared query", () => tasks(admin, where("isPrivate", "==", false)));
});
await allow("owner deletes project", () => deleteDoc(J(boss, "p1")));

console.log(failed ? `${failed} FAILED` : "ALL PASSED");
await Promise.all(apps.map((app) => deleteApp(app)));
process.exit(failed ? 1 : 0);
