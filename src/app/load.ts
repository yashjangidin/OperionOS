import { type ComponentType, lazy } from "react";

// Parts of the app that load after the first screen. A release removes the files of the one before it, so an app
// that was open during a release cannot fetch a part it never opened: it then reloads itself into the new release.
const parts: (() => Promise<unknown>)[] = [];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function part<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  parts.push(load);
  return lazy(() => load().catch(() => again(load)));
}

export async function again<T>(load: () => Promise<T>): Promise<T> {
  await new Promise((done) => setTimeout(done, 800));
  try {
    return await load();
  } catch (error) {
    await fetch("/", { cache: "no-store" }); // offline: fails here, and the page says so instead of reloading into nothing
    const last = Number(sessionStorage.getItem("operion-reload") ?? 0);
    if (Date.now() - last < 60_000) throw error; // never reload in circles
    sessionStorage.setItem("operion-reload", String(Date.now()));
    window.location.reload();
    return new Promise(() => {}); // keep the loading sign until the reload
  }
}

// Fetches every part while nothing else happens, so each page opens at once and a release cannot take it away.
export async function loadAll() {
  for (const load of parts) await load().catch(() => {});
}
