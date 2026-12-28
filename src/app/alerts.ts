// Notifications of the computer itself. They come while OperionOS is open in a tab or its own window, also behind other
// programs. shortcut: nothing arrives when it is fully closed; that needs a push server.
import { useEffect, useRef, useState } from "react";
import { DIRECT } from "./chats";
import { fresh, type Nudge, reason, sumUp } from "./nudge";
import { parseRoute, routeHash } from "./route";
import type { Channel, Notice, Prefs } from "./types";
import { isoDay, plural } from "./utils";

const OFF = "operion-alerts-off";
const TOLD = "operion-told-";
function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // storage switched off
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Then it may be told again after a reload.
  }
}

export type AlertState = "on" | "off" | "blocked" | "missing";
function state(): AlertState {
  if (!("Notification" in window)) return "missing";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && read(OFF) !== "1" ? "on" : "off";
}
const CHANGED = "operion-alerts";
export async function turnAlerts(on: boolean) {
  if (!("Notification" in window)) return;
  if (on && Notification.permission === "default") await Notification.requestPermission();
  write(OFF, on ? "0" : "1");
  window.dispatchEvent(new Event(CHANGED));
  if (on && state() === "on") await tell("Desktop alerts are on", "Deadlines, approvals and messages will show up here.", "hello", "#/home");
}
export function useAlertState() {
  const [now, setNow] = useState(state);
  useEffect(() => {
    const update = () => setNow(state());
    window.addEventListener(CHANGED, update);
    window.addEventListener("focus", update); // allowed or blocked in the browser meanwhile
    return () => {
      window.removeEventListener(CHANGED, update);
      window.removeEventListener("focus", update);
    };
  }, []);
  return now;
}

// The same `tag` in a second tab replaces the first one instead of showing twice.
export async function tell(title: string, body: string, tag: string, hash: string, stay = false) {
  const options: NotificationOptions = { body, tag, icon: "/icon-192.png", data: { hash }, requireInteraction: stay };
  try {
    const worker = await navigator.serviceWorker.getRegistration();
    if (worker?.active) return await worker.showNotification(title, options);
  } catch {
    // No service worker here; the plain kind works on a computer.
  }
  try {
    const shown = new Notification(title, options);
    shown.onclick = () => {
      window.focus();
      window.location.hash = hash;
      shown.close();
    };
  } catch {
    // Android allows them only from a service worker.
  }
}

export function useDesktopAlerts(userId: string, list: Nudge[], notices: Notice[], nameOf: (id: string) => string, now: number) {
  const on = useAlertState() === "on";
  // Ready before the first one has to be shown.
  useEffect(() => {
    if (on) navigator.serviceWorker?.register("/sw.js").catch((reason: unknown) => console.warn("Desktop alerts use the plain kind.", reason));
  }, [on]);
  useEffect(() => {
    const come = (event: MessageEvent) => {
      if (typeof event.data?.hash === "string") window.location.hash = routeHash(parseRoute(event.data.hash));
    };
    navigator.serviceWorker?.addEventListener("message", come);
    return () => navigator.serviceWorker?.removeEventListener("message", come);
  }, []);
  useEffect(() => {
    if (!on) return;
    const helped = document.documentElement.dataset.extension === "on"; // our browser extension announces reminders and messages
    let told: { days: Record<string, string>; notice?: number } = { days: {} };
    try {
      told = { ...told, ...JSON.parse(read(TOLD + userId) ?? "{}") };
    } catch {
      // Damaged: start again.
    }
    const day = isoDay(new Date(now));
    const news = fresh(list, told.days, now);
    const newest = Math.max(0, ...notices.map((notice) => notice.createdAt || 0));
    const mail = notices.filter((notice) => !notice.read && notice.createdAt > (told.notice ?? newest));
    if (!news.length && !mail.length && told.notice !== undefined) return;
    write(
      TOLD + userId,
      JSON.stringify({
        days: { ...Object.fromEntries(Object.entries(told.days).filter(([, when]) => when === day)), ...Object.fromEntries(news.map((item) => [`${item.id}/${item.level}`, day])) },
        notice: Math.max(newest, told.notice ?? 0),
      }),
    );
    const place = (item: Nudge) => (item.taskId ? routeHash({ page: "home", task: item.taskId }) : item.projectId ? routeHash({ page: "project", id: item.projectId }) : "#/inbox");
    const alone = news.filter((item) => item.reminderId);
    const rest = news.filter((item) => !item.reminderId);
    // One by one when there are few; a pile becomes a single summary.
    for (const item of [...(helped ? [] : alone), ...(rest.length <= 2 ? rest : [])]) void tell(item.title, reason(item), item.id, place(item), item.level === 3);
    if (rest.length > 2) void tell(sumUp(rest), rest.slice(0, 3).map((item) => `${item.title}: ${reason(item)}`).join("\n"), "summary", "#/home", rest[0].level === 3);
    if (helped) return;
    if (mail.length <= 2) for (const item of mail) void tell(nameOf(item.from), item.text, `notice/${item.id}`, item.taskId ? routeHash({ page: "inbox", task: item.taskId }) : "#/inbox");
    else void tell(plural(mail.length, "new message"), mail.slice(0, 3).map((item) => `${nameOf(item.from)} ${item.text}`).join("\n"), "messages", "#/inbox");
  });
}

// New chat messages, except in the chat that is on screen. They make no line in the inbox; the chat itself keeps the count.
export function useChatAlerts(userId: string, channels: Channel[], nameOf: (id: string) => string, { chatAlerts, muted }: Prefs) {
  const on = useAlertState() === "on" && chatAlerts !== false;
  const counts = useRef<Map<string, number> | null>(null);
  useEffect(() => {
    const before = counts.current;
    counts.current = new Map(channels.map((channel) => [channel.id, channel.count ?? 0]));
    if (!on || !before) return;
    for (const channel of channels) {
      const hash = routeHash({ page: "chat", id: channel.id });
      const looking = document.visibilityState === "visible" && document.hasFocus() && window.location.hash === hash;
      if (looking || muted?.includes(channel.id) || channel.lastBy === userId || !channel.memberIds.includes(userId) || (channel.count ?? 0) <= (before.get(channel.id) ?? 0)) continue;
      const from = nameOf(channel.lastBy);
      void tell(channel.name === DIRECT ? from : channel.name, channel.name === DIRECT ? (channel.lastText ?? "") : `${from}: ${channel.lastText ?? ""}`, `chat/${channel.id}`, hash);
    }
  }, [channels, on, userId, nameOf, muted]);
}
