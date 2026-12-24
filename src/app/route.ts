// The page lives in the address after "#", so refresh, back, bookmarks and shared links all work without server rules.
//   #/project/ID/board?task=ID
import { useEffect, useState } from "react";

export type Page = "home" | "inbox" | "tasks" | "projects" | "project" | "clients" | "client" | "templates" | "articles" | "article" | "time" | "team" | "reports" | "settings" | "space" | "trash" | "chat" | "goals" | "dashboards" | "automations" | "forms" | "whiteboards";
export type Route = { page: Page; id: string; tab: string; task: string };
const PAGES: Page[] = ["home", "inbox", "tasks", "projects", "project", "clients", "client", "templates", "articles", "article", "time", "team", "reports", "settings", "space", "trash", "chat", "goals", "dashboards", "automations", "forms", "whiteboards"];

function decode(part = "") {
  try {
    return decodeURIComponent(part);
  } catch {
    return "";
  }
}
export function parseRoute(hash: string): Route {
  const [path, search = ""] = hash.replace(/^#\/?/, "").split("?");
  const [page, id, tab] = path.split("/").map(decode);
  const known = PAGES.includes(page as Page) ? (page as Page) : "home";
  // Ids go into database paths, so anything that cannot be an id is dropped.
  const clean = (value: string) => (/^[\w-]{1,200}$/.test(value ?? "") ? value : "");
  return { page: known, id: clean(id), tab: clean(tab), task: clean(new URLSearchParams(search).get("task") ?? "") };
}
export function routeHash({ page = "home", id = "", tab = "", task = "" }: Partial<Route>) {
  return `#/${[page, id, tab].filter(Boolean).join("/")}${task ? `?task=${task}` : ""}`;
}
export function go(route: Partial<Route>) {
  window.location.hash = routeHash(route);
}
// A task window lies over the page: closing it steps back, so Back never needs an extra press or opens it again.
export function goOver(route: Partial<Route>) {
  window.history.pushState({ over: true }, "", routeHash(route));
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
export function leaveOver(route: Partial<Route>) {
  if (window.history.state?.over) window.history.back();
  else window.location.replace(routeHash(route)); // opened from a link
}
export function useRoute() {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const update = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  return route;
}
