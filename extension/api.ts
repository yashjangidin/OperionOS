// The extension's own small door to the database: single questions instead of live listeners, because its
// background part sleeps between two looks. The rules of the database decide what each person may see.
import { initializeApp } from "firebase/app";
import { connectAuthEmulator, indexedDBLocalPersistence, initializeAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth/web-extension";
import { collection, connectFirestoreEmulator, deleteDoc, doc, type DocumentSnapshot, getDoc, getDocs, getFirestore, limit, orderBy, query, type QueryConstraint, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch } from "firebase/firestore/lite";
import { nextTime } from "../src/app/remind";
import type { Member, Notice, Reminder, Task } from "../src/app/types";
import { newId } from "../src/app/utils";

const practice = import.meta.env.MODE === "practice";
export const SITE = practice ? "http://localhost:5180/" : "https://operion-os.vercel.app/";
const env = import.meta.env;
const app = initializeApp(practice ? { apiKey: "practice", projectId: "demo-operionos", appId: "practice" } : { apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, projectId: env.VITE_FIREBASE_PROJECT_ID, appId: env.VITE_FIREBASE_APP_ID });
const auth = initializeAuth(app, { persistence: indexedDBLocalPersistence });
const db = getFirestore(app);
if (practice) {
  connectAuthEmulator(auth, "http://127.0.0.1:9095", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8085);
}

export type Me = Pick<Member, "id" | "name" | "role" | "email"> & { ws: string };
export type Kept = { me?: Me; tasks?: Task[]; tasksAt?: number; reminders?: Reminder[]; names?: Record<string, string>; noticeAt?: number; told?: string[]; day?: string };
export const kept = () => chrome.storage.local.get() as Promise<Kept>;
export const keep = (part: Kept) => chrome.storage.local.set(part);

const read = <T>(snapshot: DocumentSnapshot) => Object.fromEntries(Object.entries({ id: snapshot.id, ...snapshot.data() } as Record<string, unknown>).map(([key, value]) => [key, value instanceof Timestamp ? value.toMillis() : value])) as T;
const list = (me: Me, kind: string) => collection(db, "operionWorkspaces", me.ws, kind);
const all = async <T>(from: ReturnType<typeof collection>, ...filters: QueryConstraint[]) => (await getDocs(query(from, ...filters))).docs.map((item) => read<T>(item));

export async function signIn(email: string, password: string) {
  await signInWithEmailAndPassword(auth, email.trim(), password);
  const me = await whoAmI();
  if (!me) {
    await leave();
    throw new Error("This login has no OperionOS company.");
  }
}
export async function leave() {
  await signOut(auth);
  await chrome.storage.local.clear();
}
// Null = signed out, or removed from the team. Without a connection it throws instead.
export async function whoAmI(): Promise<Me | null> {
  await auth.authStateReady();
  // The window has just signed in: the background part hears it a moment later.
  if (!auth.currentUser) await Promise.race([new Promise<void>((done) => onAuthStateChanged(auth, (user) => user && done())), new Promise((done) => setTimeout(done, 1500))]);
  const email = auth.currentUser?.email?.toLowerCase();
  if (!email) return null;
  const snapshot = await getDoc(doc(db, "operionUserProfiles", email));
  const profile = snapshot.exists() ? read<Member & { workspaceId: string }>(snapshot) : null;
  if (!profile || profile.active === false || !profile.workspaceId) return null;
  const me = { id: profile.id, name: profile.name, role: profile.role, email, ws: profile.workspaceId };
  await keep({ me });
  return me;
}

// Open work: a manager's team, else one's own. The same questions as watchTasks in the app.
export async function loadTasks(me: Me) {
  const open = [where("status", "in", ["assigned", "ongoing", "review"]), orderBy("updatedAt", "desc")];
  const mine = all<Task>(list(me, "tasks"), where("employeeIds", "array-contains", me.id), ...open);
  const team = me.role === "employee" ? [] : all<Task>(list(me, "tasks"), where("isPrivate", "==", false), ...open);
  const people = await all<Member>(collection(db, "operionUserProfiles"), where("workspaceId", "==", me.ws));
  const tasks = [...new Map([...(await team), ...(await mine)].map((task) => [task.id, task])).values()];
  await keep({ tasks, tasksAt: Date.now(), names: Object.fromEntries(people.map((person) => [person.id, person.name])) });
}
export async function loadReminders(me: Me) {
  await keep({ reminders: await all<Reminder>(list(me, "reminders"), where("by", "==", me.id)) });
}
export const newNotices = (me: Me, after: number) =>
  all<Notice>(list(me, "notifications"), where("to", "==", me.id), where("createdAt", ">", new Date(after)), orderBy("createdAt", "desc"), limit(20));

const reminderRef = (me: Me, id: string) => doc(list(me, "reminders"), id);
export const addReminder = (me: Me, text: string, at: number) => setDoc(reminderRef(me, newId()), { text, at, taskId: "", by: me.id, createdAt: Date.now(), repeat: "", updatedAt: serverTimestamp() });
export const finishReminder = (me: Me, item: Reminder) =>
  item.repeat ? updateDoc(reminderRef(me, item.id), { at: nextTime(item), base: 0, updatedAt: serverTimestamp() }) : deleteDoc(reminderRef(me, item.id));
export const snooze = (me: Me, item: Reminder, at: number) => updateDoc(reminderRef(me, item.id), { at, ...(item.repeat ? { base: item.base || item.at } : {}), updatedAt: serverTimestamp() });

// A private task for oneself, with the same first line of history as in the app.
export async function addTask(me: Me, part: Pick<Task, "title" | "description" | "dueDate" | "priority">) {
  const batch = writeBatch(db);
  const ref = doc(list(me, "tasks"), newId());
  const now = Date.now();
  batch.set(ref, { ...part, employeeIds: [me.id], createdBy: me.id, isPrivate: true, projectId: "", sectionId: "", assignedDate: "", status: "assigned", createdAt: now, statusAt: now, updatedAt: serverTimestamp() });
  batch.set(doc(collection(ref, "feed"), newId()), { kind: "event", text: "created this task", by: me.id, createdAt: serverTimestamp() });
  await batch.commit();
}

export async function openSite(hash = "#/home") {
  const [tab] = await chrome.tabs.query({ url: `${SITE.replace(/:\d+\/$/, "/")}*` });
  if (!tab?.id) return void (await chrome.tabs.create({ url: SITE + hash }));
  await chrome.tabs.update(tab.id, { active: true, url: SITE + hash });
  await chrome.windows.update(tab.windowId, { focused: true });
}
