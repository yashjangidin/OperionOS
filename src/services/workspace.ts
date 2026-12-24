// All reads and writes for the workspace app. Each task and project is its own document, so two people saving
// at once never overwrite each other. Screens update from the live listeners, not from local copies.
import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type DocumentSnapshot,
  type Query,
  type QueryConstraint,
  type WriteBatch,
} from "firebase/firestore";
import type { Article, AuditEntry, Client, FeedItem, Member, Notice, Project, Role, StoredFile, Task, Template, TimeEntry, Workspace } from "../app/types";
import { plainText } from "../app/richText";
import { COLORS, newId } from "../app/utils";
import { db } from "./firebaseAuth";

type Fail = (error: Error) => void;
export type Who = { ws: string; id: string }; // the workspace and the signed-in person making the change
export type NewFile = Pick<StoredFile, "name" | "kind" | "url">;

const profileRef = (email: string) => doc(db!, "operionUserProfiles", email.trim().toLowerCase());
const workspaceRef = (ws: string) => doc(db!, "operionWorkspaces", ws);
const list = (ws: string, ...path: string[]) => collection(db!, "operionWorkspaces", ws, ...path);
const taskRef = (ws: string, taskId: string) => doc(list(ws, "tasks"), taskId);

// Server times become plain numbers; one still being saved counts as now.
function read<T>(snapshot: DocumentSnapshot) {
  const data = Object.entries(snapshot.data({ serverTimestamps: "estimate" }) ?? {});
  return Object.fromEntries(data.map(([key, value]) => [key, value instanceof Timestamp ? value.toMillis() : value])) as T;
}

function watchDoc<T>(ref: DocumentReference, onData: (data: T | null) => void, onError: Fail) {
  return onSnapshot(
    ref,
    (snapshot) => {
      if (snapshot.exists()) onData(read<T>(snapshot));
      else if (!snapshot.metadata.fromCache) onData(null); // offline "missing" is not really missing
    },
    onError,
  );
}

function watchList<T>(source: Query, onData: (rows: T[]) => void, onError: Fail) {
  return onSnapshot(source, (snapshot) => onData(snapshot.docs.map((item) => ({ ...read<T>(item), id: item.id }))), onError);
}

// Every permission hangs on the profile, so a change counts only once the server has it.
// Otherwise a new owner's first requests go out too early and are refused.
export const watchProfile = (email: string, onData: (profile: Member | null) => void, onError: Fail) =>
  onSnapshot(
    profileRef(email),
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      if (snapshot.exists()) onData(read<Member>(snapshot));
      else if (!snapshot.metadata.fromCache) onData(null); // offline "missing" is not really missing
    },
    onError,
  );

export const watchWorkspace = (ws: string, onData: (workspace: Workspace | null) => void, onError: Fail) =>
  watchDoc<Workspace>(workspaceRef(ws), (data) => onData(data && { ...data, id: ws }), onError);

export function watchMembers(ws: string, onData: (members: Member[]) => void, onError: Fail) {
  return onSnapshot(
    query(collection(db!, "operionUserProfiles"), where("workspaceId", "==", ws)),
    (snapshot) => onData(snapshot.docs.map((item) => read<Member>(item))), // id here is the login's uid, not the document id
    onError,
  );
}

export const watchProjects = (ws: string, onData: (projects: Project[]) => void, onError: Fail) =>
  watchList<Project>(list(ws, "projects"), (rows) => onData(rows.sort((a, b) => a.createdAt - b.createdAt)), onError);

// All open tasks, and only the latest completed ones: old work would make every start slower and cost more.
// Managers: all shared tasks + their own private ones. Employees: only tasks assigned to them.
export function watchTasks(ws: string, user: { id: string; role: Role }, completed: number, onData: (tasks: Task[]) => void, onError: Fail) {
  const open = where("status", "in", ["assigned", "ongoing", "review"]);
  const done = [where("status", "==", "completed"), orderBy("updatedAt", "desc"), limit(completed)];
  const tasks = (...filters: QueryConstraint[]) => query(list(ws, "tasks"), ...filters);
  const mine = where("employeeIds", "array-contains", user.id);
  const shared = where("isPrivate", "==", false);
  const newest = orderBy("updatedAt", "desc");
  const sources =
    user.role === "employee"
      ? [tasks(mine, open, newest), tasks(mine, ...done)]
      : [tasks(shared, open, newest), tasks(shared, ...done), tasks(where("isPrivate", "==", true), where("createdBy", "==", user.id))];
  const parts = new Map<number, Task[]>();
  const stops = sources.map((source, index) =>
    watchList<Task>(
      source,
      (rows) => {
        parts.set(index, rows);
        // A task being completed can be in both lists for a moment.
        if (parts.size === sources.length) onData([...new Map([...parts.values()].flat().map((task) => [task.id, task])).values()]);
      },
      onError,
    ),
  );
  return () => stops.forEach((stop) => stop());
}

export async function countCompleted(who: Who, manager: boolean, projectId: string) {
  const mine = manager ? where("isPrivate", "==", false) : where("employeeIds", "array-contains", who.id);
  const result = await getCountFromServer(query(list(who.ws, "tasks"), mine, where("projectId", "==", projectId), where("status", "==", "completed")));
  return result.data().count;
}

export const watchTask = (ws: string, taskId: string, onData: (task: Task | null) => void, onError: Fail) =>
  watchDoc<Task>(taskRef(ws, taskId), (data) => onData(data && { ...data, id: taskId }), onError);
export const watchFeed = (ws: string, taskId: string, onData: (items: FeedItem[]) => void, onError: Fail) =>
  watchList<FeedItem>(query(list(ws, "tasks", taskId, "feed"), orderBy("createdAt")), onData, onError);
export const watchNotices = (who: Who, onData: (items: Notice[]) => void, onError: Fail) =>
  watchList<Notice>(query(list(who.ws, "notifications"), where("to", "==", who.id), orderBy("createdAt", "desc"), limit(50)), onData, onError);
export const watchClients = (ws: string, onData: (clients: Client[]) => void, onError: Fail) =>
  watchList<Client>(list(ws, "clients"), (rows) => onData(rows.sort((a, b) => a.name.localeCompare(b.name))), onError);
export const watchTemplates = (ws: string, onData: (templates: Template[]) => void, onError: Fail) =>
  watchList<Template>(list(ws, "templates"), (rows) => onData(rows.sort((a, b) => a.name.localeCompare(b.name))), onError);
export const watchArticles = (ws: string, onData: (articles: Article[]) => void, onError: Fail) =>
  watchList<Article>(list(ws, "articles"), (rows) => onData(rows.sort((a, b) => a.title.localeCompare(b.title))), onError);
export const watchAudit = (ws: string, onData: (entries: AuditEntry[]) => void, onError: Fail) =>
  watchList<AuditEntry>(query(list(ws, "audit"), orderBy("createdAt", "desc"), limit(200)), onData, onError);
// Managers see everyone's time, others their own.
export function watchTime(who: Who, everyone: boolean, from: string, onData: (entries: TimeEntry[]) => void, onError: Fail) {
  const range = [where("date", ">=", from), orderBy("date", "desc")];
  return watchList<TimeEntry>(query(list(who.ws, "time"), ...(everyone ? range : [where("by", "==", who.id), ...range])), onData, onError);
}
export const watchFiles = (ws: string, owner: "projects" | "tasks", id: string, onData: (files: StoredFile[]) => void, onError: Fail) =>
  watchList<StoredFile>(list(ws, owner, id, "files"), onData, onError);

function addEvent(batch: WriteBatch, who: Who, taskId: string, kind: FeedItem["kind"], text: string) {
  batch.set(doc(list(who.ws, "tasks", taskId, "feed"), newId()), { kind, text, by: who.id, createdAt: serverTimestamp() });
}
function addAudit(batch: WriteBatch, who: Who, text: string) {
  batch.set(doc(list(who.ws, "audit"), newId()), { by: who.id, text: text.slice(0, 500), createdAt: serverTimestamp() });
}
function addNotices(batch: WriteBatch, who: Who, to: string[], taskId: string, text: string) {
  for (const person of new Set(to)) {
    if (person === who.id) continue;
    batch.set(doc(list(who.ws, "notifications"), newId()), { to: person, from: who.id, text: text.slice(0, 400), taskId, read: false, createdAt: serverTimestamp() });
  }
}

export async function createWorkspace(owner: { id: string; name: string; email: string; companyName: string }) {
  const ws = newId();
  await setDoc(workspaceRef(ws), {
    id: ws,
    companyName: owner.companyName,
    employerId: owner.id,
    ownerEmail: owner.email,
    ownerName: owner.name,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await setDoc(profileRef(owner.email), { ...owner, role: "employer", designation: "Employer", workspaceId: ws, active: true, updatedAt: serverTimestamp() });
  // The account already works without this starter project, so a failure here must not undo the signup.
  await createProject({ ws, id: owner.id }, { name: "General work", description: "", color: COLORS[0] }).catch((error: unknown) =>
    console.warn("Starter project was not created.", error),
  );
}

export async function renameCompany(who: Who, companyName: string) {
  const batch = writeBatch(db!);
  batch.update(workspaceRef(who.ws), { companyName, updatedAt: serverTimestamp() });
  addAudit(batch, who, `Renamed the company to ${companyName}`);
  await batch.commit();
}

export async function addMember(who: Who, member: Member) {
  const batch = writeBatch(db!);
  batch.set(profileRef(member.email), { ...member, active: true, updatedAt: serverTimestamp() });
  addAudit(batch, who, `Added ${member.name} (${member.email})`);
  await batch.commit();
}

export async function updateMember(who: Who, email: string, patch: Partial<Pick<Member, "name" | "phone" | "designation" | "role" | "active">>, audit = "") {
  const batch = writeBatch(db!);
  batch.update(profileRef(email), { ...patch, updatedAt: serverTimestamp() });
  if (audit) addAudit(batch, who, audit);
  await batch.commit();
}

export async function createTasks(who: Who, tasks: Task[], batch = writeBatch(db!)) {
  for (const { id, ...task } of tasks) {
    batch.set(taskRef(who.ws, id), { ...task, updatedAt: serverTimestamp() });
    addEvent(batch, who, id, "event", "created this task");
    addNotices(batch, who, task.employeeIds, id, `gave you a task: ${task.title}`);
  }
  await batch.commit();
}

// `event` goes into the task's history, `notices` to people's inboxes, `next` is the new round of a repeating task.
export async function updateTask(
  who: Who,
  taskId: string,
  patch: Partial<Task>,
  extra: { event?: string; notices?: { to: string[]; text: string }[]; next?: Task | null } = {},
) {
  const write = (batch: WriteBatch) => {
    batch.update(taskRef(who.ws, taskId), { ...patch, ...(extra.next ? { repeat: "" } : {}), updatedAt: serverTimestamp() });
    if (extra.event) addEvent(batch, who, taskId, "event", extra.event);
    for (const notice of extra.notices ?? []) addNotices(batch, who, notice.to, taskId, notice.text);
    if (extra.next) {
      const { id, ...next } = extra.next;
      batch.set(taskRef(who.ws, id), { ...next, repeatOf: taskId, updatedAt: serverTimestamp() });
    }
  };
  if (extra.next)
    // Two people completing the same repeating task at once must not make two next rounds.
    return runTransaction(db!, async (transaction) => {
      const now = await transaction.get(taskRef(who.ws, taskId));
      if (now.data()?.status !== "completed") write(transaction as unknown as WriteBatch); // same methods
    });
  const batch = writeBatch(db!);
  write(batch);
  await batch.commit();
}

export async function addComment(who: Who, task: Task, text: string) {
  const batch = writeBatch(db!);
  addEvent(batch, who, task.id, "comment", text);
  if (!task.isPrivate) addNotices(batch, who, [...task.employeeIds, task.createdBy], task.id, `commented on ${task.title}: ${plainText(text)}`);
  await batch.commit();
}
const feedRef = (who: Who, taskId: string, itemId: string) => doc(list(who.ws, "tasks", taskId, "feed"), itemId);
export const editComment = (who: Who, taskId: string, itemId: string, text: string) => updateDoc(feedRef(who, taskId, itemId), { text, edited: true });
export const deleteComment = (who: Who, taskId: string, itemId: string) => commitAll([(batch) => batch.delete(feedRef(who, taskId, itemId))]);

async function taskParts(ws: string, taskId: string) {
  const [feed, files] = await Promise.all([getDocs(list(ws, "tasks", taskId, "feed")), getDocs(list(ws, "tasks", taskId, "files"))]);
  return [...feed.docs, ...files.docs].map((item) => item.ref);
}

export async function deleteTask(who: Who, task: Task) {
  const parts = await taskParts(who.ws, task.id);
  await deleteAll(parts);
  const batch = writeBatch(db!);
  batch.delete(taskRef(who.ws, task.id));
  if (!task.isPrivate) addAudit(batch, who, `Deleted the task "${task.title}"`);
  await batch.commit();
}

export async function createProject(
  who: Who,
  project: Pick<Project, "name" | "description" | "color"> & Partial<Pick<Project, "clientId" | "clientName" | "dueDate">>,
  files: NewFile[] = [],
  makeTasks: (projectId: string) => Task[] = () => [],
) {
  const ref = doc(list(who.ws, "projects"), newId());
  const batch = writeBatch(db!);
  batch.set(ref, { ...project, sections: [], createdAt: Date.now(), updatedAt: serverTimestamp() });
  addAudit(batch, who, `Created the project "${project.name}"`);
  await createTasks(who, makeTasks(ref.id), batch);
  // The project exists from here on, so a file that fails is reported instead of failing the whole project.
  const failed: string[] = [];
  for (const file of files) await addFile(who, "projects", ref.id, file).catch(() => failed.push(file.name));
  return { id: ref.id, failed };
}

export async function updateProject(who: Who, projectId: string, patch: Partial<Omit<Project, "id" | "createdAt">>, audit = "") {
  const batch = writeBatch(db!);
  batch.update(doc(list(who.ws, "projects"), projectId), { ...patch, updatedAt: serverTimestamp() });
  if (audit) addAudit(batch, who, audit);
  await batch.commit();
}

export async function deleteProject(who: Who, project: Project) {
  const [tasks, files] = await Promise.all([
    getDocs(query(list(who.ws, "tasks"), where("projectId", "==", project.id), where("isPrivate", "==", false))),
    getDocs(list(who.ws, "projects", project.id, "files")),
  ]);
  const parts: DocumentReference[] = [];
  // A few at a time: a big project would otherwise open hundreds of requests at once.
  for (let start = 0; start < tasks.docs.length; start += 20)
    parts.push(...(await Promise.all(tasks.docs.slice(start, start + 20).map((task) => taskParts(who.ws, task.id)))).flat());
  await deleteAll([...parts, ...files.docs.map((item) => item.ref)]);
  await deleteAll(tasks.docs.map((item) => item.ref));
  const batch = writeBatch(db!);
  batch.delete(doc(list(who.ws, "projects"), project.id));
  addAudit(batch, who, `Deleted the project "${project.name}" with ${tasks.size} tasks`);
  await batch.commit();
}

export const addFile = (who: Who, owner: "projects" | "tasks", id: string, file: NewFile) =>
  setDoc(doc(list(who.ws, owner, id, "files"), newId()), { ...file, by: who.id, createdAt: serverTimestamp() });
export const deleteFile = (who: Who, owner: "projects" | "tasks", id: string, fileId: string) =>
  deleteAll([doc(list(who.ws, owner, id, "files"), fileId)]);

// `changed` = only the edited fields of an existing client; without it the client is new.
export async function saveClient(who: Who, { id, ...data }: Client, projectIds: string[], changed?: Partial<Client>) {
  const batch = writeBatch(db!);
  const ref = doc(list(who.ws, "clients"), id);
  if (changed) batch.update(ref, { ...changed, updatedAt: serverTimestamp() });
  else batch.set(ref, { ...data, updatedAt: serverTimestamp() });
  for (const projectId of projectIds) batch.update(doc(list(who.ws, "projects"), projectId), { clientName: data.name, updatedAt: serverTimestamp() });
  addAudit(batch, who, `${changed ? "Changed" : "Added"} the client ${data.name}`);
  await batch.commit();
}
export async function deleteClient(who: Who, client: Client, projectIds: string[]) {
  const batch = writeBatch(db!);
  batch.delete(doc(list(who.ws, "clients"), client.id));
  for (const projectId of projectIds) batch.update(doc(list(who.ws, "projects"), projectId), { clientId: "", clientName: "", updatedAt: serverTimestamp() });
  addAudit(batch, who, `Deleted the client ${client.name}`);
  await batch.commit();
}

export const saveTemplate = (who: Who, { id, ...template }: Template) =>
  setDoc(doc(list(who.ws, "templates"), id), { ...template, updatedAt: serverTimestamp() });
export const deleteTemplate = (who: Who, id: string) => deleteAll([doc(list(who.ws, "templates"), id)]);

// A new article, or only the edited fields of an existing one.
export const saveArticle = (who: Who, id: string, article: Partial<Pick<Article, "title" | "category" | "body">>) =>
  setDoc(doc(list(who.ws, "articles"), id), { ...article, updatedBy: who.id, updatedAt: serverTimestamp() }, { merge: true });
export async function deleteArticle(who: Who, article: Article) {
  await commitAll([
    (batch) => batch.delete(doc(list(who.ws, "articles"), article.id)),
    (batch) => addAudit(batch, who, `Deleted the article "${article.title}"`),
  ]);
}

export const addTime = (who: Who, entry: Pick<TimeEntry, "taskId" | "taskTitle" | "projectId" | "minutes" | "date" | "note">) =>
  setDoc(doc(list(who.ws, "time"), newId()), { ...entry, by: who.id, createdAt: serverTimestamp() });
export const deleteTime = (who: Who, id: string) => deleteAll([doc(list(who.ws, "time"), id)]);

export const markRead = (who: Who, id: string) => updateDoc(doc(list(who.ws, "notifications"), id), { read: true });
// All of the person's messages, also those older than the ones on screen.
const myNotices = async (who: Who, ...filters: QueryConstraint[]) =>
  (await getDocs(query(list(who.ws, "notifications"), where("to", "==", who.id), ...filters))).docs.map((item) => item.ref);
export const markAllRead = async (who: Who) => commitAll((await myNotices(who, where("read", "==", false))).map((ref) => (batch) => batch.update(ref, { read: true })));
export const clearNotices = async (who: Who) => deleteAll(await myNotices(who));

// Everything the owner can see, for their own backup. Private tasks of other people are not included.
export async function exportAll(who: Who, people: Member[]) {
  const all = async (...path: string[]) => (await getDocs(list(who.ws, ...path))).docs.map((item) => ({ ...read<Record<string, unknown>>(item), id: item.id }));
  const tasks = (await getDocs(query(list(who.ws, "tasks"), where("isPrivate", "==", false)))).docs.map((item) => ({ ...read<Omit<Task, "id">>(item), id: item.id }));
  const [workspace, projects, clients, templates, articles, time] = await Promise.all([
    getDoc(workspaceRef(who.ws)).then((item) => read<Workspace>(item)),
    all("projects"),
    all("clients"),
    all("templates"),
    all("articles"),
    all("time"),
  ]);
  await commitAll([(batch) => addAudit(batch, who, "Exported all data")]);
  return { exportedAt: new Date().toISOString(), workspace, people, projects, tasks, clients, templates, articles, time };
}

const deleteAll = (refs: DocumentReference[]) => commitAll(refs.map((ref) => (batch) => batch.delete(ref)));
async function commitAll(writes: ((batch: WriteBatch) => void)[]) {
  for (let start = 0; start < writes.length; start += 400) {
    const batch = writeBatch(db!); // Firestore allows 500 per batch
    writes.slice(start, start + 400).forEach((write) => write(batch));
    await batch.commit();
  }
}
