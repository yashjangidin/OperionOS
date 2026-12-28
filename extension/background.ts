// Runs without a window: looks for due reminders and new messages, also while OperionOS is closed.
// shortcut: it asks every 5 minutes to stay within the free Firebase quota, so a message can come that much later.
import { doom, dueWords, leftOf, watched } from "../src/app/remind";
import { routeHash } from "../src/app/route";
import type { Reminder } from "../src/app/types";
import { isoDay, plural } from "../src/app/utils";
import { finishReminder, keep, kept, loadReminders, loadTasks, type Me, newNotices, openSite, SITE, snooze, whoAmI } from "./api";

const LOOK = 5; // minutes
const TASKS = 60 * 60_000; // the task list, which costs most, is asked less often; opening the window asks at once
const MORNING = 9;

const tell = (id: string, title: string, message: string, buttons: string[] = []) =>
  chrome.notifications.create(id, { type: "basic", iconUrl: "/icon-192.png", title, message, requireInteraction: buttons.length > 0, buttons: buttons.map((text) => ({ title: text })) });

// With OperionOS in front, the page itself shows the card.
async function siteInFront() {
  const window = await chrome.windows.getLastFocused().catch(() => null);
  if (!window?.focused) return false;
  const [tab] = await chrome.tabs.query({ active: true, windowId: window.id });
  return Boolean(tab?.url?.startsWith(SITE));
}

async function badge(me: Me) {
  const { tasks = [], reminders = [] } = await kept();
  const now = Date.now();
  const day = isoDay(new Date(now));
  const open = watched(tasks, me.id, me.role !== "employee").filter((task) => task.dueDate <= day);
  const late = open.some((task) => task.dueDate < day);
  const count = open.length + reminders.filter((item) => item.at <= now).length;
  await chrome.action.setBadgeText({ text: count ? String(count) : "" });
  await chrome.action.setBadgeBackgroundColor({ color: late ? "#a31c1b" : "#a66bff" });
  await chrome.action.setTitle({ title: count ? `OperionOS: ${plural(count, "thing")} for today` : "OperionOS" });
}

function whatIsLeft(item: Reminder, tasks: Awaited<ReturnType<typeof kept>>["tasks"] = []) {
  const task = tasks.find((other) => other.id === item.taskId);
  if (!task) return "Reminder";
  const left = leftOf(task, tasks);
  const open = [...left.steps, ...left.parts];
  return [`${task.title} · ${dueWords(task.dueDate, isoDay(new Date()))}`, open.length && `Left: ${open.slice(0, 3).map((part) => part.title).join(", ")}${open.length > 3 ? ` and ${open.length - 3} more` : ""}`].filter(Boolean).join("\n");
}

// Announces what is due, and sets the alarm for the next one.
async function remind(me: Me) {
  const { reminders = [], tasks, told = [] } = await kept();
  const now = Date.now();
  const due = reminders.filter((item) => item.at <= now);
  const news = due.filter((item) => !told.includes(`${item.id}/${item.at}`));
  await keep({ told: due.map((item) => `${item.id}/${item.at}`) });
  if (news.length && !(await siteInFront())) for (const item of news) tell(`reminder/${item.id}`, item.text, whatIsLeft(item, tasks), [item.repeat ? "Done for now" : "Done", "In 10 minutes"]);
  const next = Math.min(...reminders.filter((item) => item.at > now).map((item) => item.at));
  if (Number.isFinite(next)) await chrome.alarms.create("due", { when: next + 500 });
  else await chrome.alarms.clear("due");
  await badge(me);
}

async function messages(me: Me) {
  const { noticeAt, names = {} } = await kept();
  if (!noticeAt) return keep({ noticeAt: Date.now() }); // the first look starts from now on
  const fresh = await newNotices(me, noticeAt);
  if (!fresh.length) return undefined;
  await keep({ noticeAt: Math.max(...fresh.map((item) => item.createdAt)) + 1 });
  const unread = fresh.filter((item) => !item.read);
  if (!unread.length || (await siteInFront())) return undefined;
  const line = (item: (typeof unread)[number]) => `${names[item.from] ?? "Someone"} ${item.text}`;
  if (unread.length > 2) return tell("inbox", plural(unread.length, "new message"), unread.slice(0, 3).map(line).join("\n"));
  for (const item of unread) tell(`message/${item.id}/${item.taskId}`, names[item.from] ?? "OperionOS", item.text);
  return undefined;
}

// Once in the morning: what today holds.
async function morning(me: Me) {
  const { tasks = [], day } = await kept();
  const now = new Date();
  const date = isoDay(now);
  if (day === date || now.getHours() < MORNING) return;
  await keep({ day: date });
  const own = watched(tasks, me.id, false).filter((task) => task.dueDate <= date);
  const next = doom(own, me.id, false, now.getTime());
  if (own.length && next.task) tell("day", `${plural(own.length, "task")} for today`, `Start with ${next.task.title}. ${dueWords(next.task.dueDate, date)}.`);
}

let running: Promise<void> | null = null;
const look = (full = false) => (running ??= work(full).catch((reason: unknown) => console.warn("Will look again later.", reason)).finally(() => (running = null)));
async function work(full: boolean) {
  const me = await whoAmI();
  if (!me) {
    if ((await kept()).me) await chrome.storage.local.clear(); // signed out, or removed from the team
    return void (await chrome.action.setBadgeText({ text: "" }));
  }
  const { tasksAt = 0 } = await kept();
  await loadReminders(me);
  if (full || Date.now() - tasksAt > TASKS) await loadTasks(me);
  await remind(me);
  await messages(me);
  await morning(me);
}

const start = () => void chrome.alarms.create("look", { periodInMinutes: LOOK, delayInMinutes: 0.5 });
chrome.runtime.onInstalled.addListener(({ reason }) => {
  start();
  if (reason === "install") void chrome.tabs.create({ url: `${SITE}#/settings` });
});
chrome.runtime.onStartup.addListener(start);
chrome.alarms.onAlarm.addListener(async ({ name }) => {
  const { me } = await kept();
  if (name === "due" && me) await remind(me);
  await look();
});
chrome.runtime.onMessage.addListener((message, _sender, answer) => {
  if (message !== "look") return false;
  void look(true).then(() => answer(true));
  return true; // the answer comes later
});

async function act(id: string, button?: number) {
  chrome.notifications.clear(id);
  const [kind, key, taskId] = id.split("/");
  const { me, reminders = [] } = await kept();
  if (kind === "reminder") {
    const item = reminders.find((other) => other.id === key);
    if (!me || !item) return;
    if (button === undefined) return openSite(item.taskId ? routeHash({ page: "home", task: item.taskId }) : "#/inbox");
    await (button === 0 ? finishReminder(me, item) : snooze(me, item, Date.now() + 600_000));
    return void (await look());
  }
  await openSite(kind === "day" ? "#/home" : taskId ? routeHash({ page: "inbox", task: taskId }) : "#/inbox");
}
chrome.notifications.onClicked.addListener((id) => void act(id));
chrome.notifications.onButtonClicked.addListener((id, button) => void act(id, button));
