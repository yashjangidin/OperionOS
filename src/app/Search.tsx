import { ArrowUpRight, BookOpen, Building2, FolderKanban, Layers, type LucideIcon, MessagesSquare, Plus, Search as SearchIcon, User, X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { watchArticles } from "../services/workspace";
import { useApp } from "./AppContext";
import { People, StatusPick } from "./pickers";
import { go, goOver, leaveOver, type Page, parseRoute, type Route, routeHash } from "./route";
import { type Found, marks, search, taskWords } from "./find";
import { PAGES } from "./Sidebar";
import type { Article } from "./types";
import { Avatar, ProjectDot, useWatch } from "./ui";
import { formatDate, isOverdue, plural } from "./utils";

const here = () => parseRoute(window.location.hash);
// Opens the search over the page: the page stays as it is underneath, with everything typed in it.
export function openSearch() {
  if (here().find === null && !document.querySelector("[aria-modal=true]")) goOver({ ...here(), find: "" });
  document.getElementById("search-field")?.focus();
}

const ICONS: Record<string, LucideIcon> = { Spaces: Layers, Projects: FolderKanban, Clients: Building2, Docs: BookOpen, People: User, Chats: MessagesSquare, Pages: ArrowUpRight };
const KINDS = ["Tasks", "Projects", "Clients", "Docs", "People", "Spaces", "Chats", "Pages"];
const FEW = 5; // per kind, while every kind is shown

function readRecent(key: string): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(list) ? list.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

// The field sits in the top bar; what it finds fills the page below (`room`).
export function Search({ route, room }: { route: Route; room: HTMLElement | null }) {
  const { who, user, manager, tasks, projects, clients, spaces, channels, members, people, lookup, nameOf, open, openTask } = useApp();
  const on = route.find !== null;
  const [text, setText] = useState(route.find ?? "");
  const [kind, setKind] = useState("");
  const [at, setAt] = useState(0);
  const recentKey = `operion-searches-${user.id}`;
  const [recent, setRecent] = useState(() => readRecent(recentKey));
  const timer = useRef(0);
  const { data: articles } = useWatch<Article[]>((onData, onError) => (on ? watchArticles(who.ws, onData, onError) : () => undefined), `search${on}`);

  useEffect(() => {
    window.clearTimeout(timer.current);
    setText(route.find ?? "");
  }, [route]);
  // The words go into the address a moment later, so Back returns to them.
  const keep = (value: string) => {
    window.clearTimeout(timer.current);
    if (here().find !== null) window.history.replaceState(window.history.state, "", routeHash({ ...here(), find: value }));
  };
  const type = (value: string, only = "") => {
    setText(value);
    setAt(0);
    setKind(only);
    if (!on) return goOver({ ...here(), find: value });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => keep(value), 300);
  };
  const close = () => {
    window.clearTimeout(timer.current);
    leaveOver({ ...here(), find: null });
    document.getElementById("search-field")?.blur();
  };
  const remember = (list: string[]) => {
    setRecent(list);
    try {
      localStorage.setItem(recentKey, JSON.stringify(list));
    } catch {
      // Only this visit then.
    }
  };

  const items = useMemo<Found[]>(() => {
    if (!on) return [];
    const sorted = [...tasks].sort((a, b) => Number(a.status === "completed") - Number(b.status === "completed") || (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt));
    return [
      ...sorted.map((item) => {
        const project = projects.find((other) => other.id === item.projectId);
        return { id: item.id, kind: "Tasks", name: item.title, hint: project?.name ?? (item.isPrivate ? "Private" : ""), words: taskWords(item, user, nameOf, project) };
      }),
      ...projects.map((item) => ({ id: item.id, kind: "Projects", name: item.name, hint: [item.clientName, item.archived && "Archived"].filter(Boolean).join(" · "), words: `${item.clientName ?? ""} project` })),
      ...clients.map((item) => ({ id: item.id, kind: "Clients", name: item.name, hint: item.contactName, words: [item.contactName, item.email, item.phone, ...Object.values(item.brief ?? {}), ...item.fields.map((row) => `${row.label} ${row.value}`), "client"].join(" ") })),
      ...(articles ?? []).map((item) => ({ id: item.id, kind: "Docs", name: item.title, hint: item.category, words: `${item.category} ${item.body}` })),
      ...people
        .filter((item) => item.active !== false)
        .map((item) => ({ id: item.id, kind: "People", name: item.name, hint: item.designation, words: `${item.designation} ${item.email}` })),
      ...spaces.map((item) => ({ id: item.id, kind: "Spaces", name: item.name, hint: "", words: `space ${item.folders.map((folder) => folder.name).join(" ")}` })),
      ...channels.map((item) => ({ id: item.id, kind: "Chats", name: item.name, hint: "", words: "chat channel" })),
      ...PAGES.filter((item) => manager || !item.manager).map((item) => ({ id: item.page, kind: "Pages", name: item.label, hint: "", words: "" })),
    ];
  }, [on, tasks, projects, clients, articles, people, spaces, channels, user, manager, lookup]);
  const found = useMemo(() => search(items, text), [items, text]);
  const groups = KINDS.map((name) => ({ name, list: found.filter((item) => item.kind === name) }))
    .filter((group) => group.list.length)
    .sort((a, b) => (b.list[0].score ?? 0) - (a.list[0].score ?? 0));
  const only = groups.some((group) => group.name === kind) ? kind : "";
  const shown = groups.filter((group) => !only || group.name === only).map((group) => ({ ...group, rows: group.list.slice(0, only ? 100 : FEW) }));
  const rows = shown.flatMap((group) => group.rows);
  const current = Math.min(at, Math.max(0, rows.length - 1));
  const typed = text.trim();

  const pick = (item: Found) => {
    keep(text);
    if (typed) remember([typed, ...recent.filter((other) => other.toLowerCase() !== typed.toLowerCase())].slice(0, 6));
    if (item.kind === "Tasks") return openTask(item.id);
    const pages: Record<string, Partial<Route>> = { People: { page: "team" }, Projects: { page: "project" }, Clients: { page: "client" }, Docs: { page: "article" }, Spaces: { page: "space" }, Chats: { page: "chat" } };
    go(item.kind === "Pages" ? { page: item.id as Page } : { ...pages[item.kind], id: item.id });
  };
  const create = () => open({ kind: "task", projectId: manager ? undefined : null, title: typed.slice(0, 200) });
  const keys = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && on) {
      event.preventDefault();
      if (text) type("");
      else close();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!on) return openSearch();
      const next = (current + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % Math.max(1, rows.length);
      setAt(next);
      document.getElementById(`found-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (rows[current]) pick(rows[current]);
      else if (typed) create();
    }
  };

  const quick = [
    ["My overdue", "mine overdue"],
    ["Due today", "mine due today"],
    ["Due tomorrow", "mine due tomorrow"],
    ["My week", "mine this week"],
    ...(manager ? [["Late in the team", "team overdue"], ["Waiting for approval", "waiting for approval"], ["Nobody has it", "unassigned open"]] : []),
    ["Urgent", "urgent open"],
  ];
  const latest = items.filter((item) => item.kind === "Tasks").slice(0, 8);
  const icon = (item: Found): ReactNode => {
    if (item.kind === "People") return <Avatar person={lookup.get(item.id)} />;
    const project = item.kind === "Projects" && projects.find((other) => other.id === item.id);
    if (project) return <ProjectDot project={project} size="small" />;
    const Icon = ICONS[item.kind] ?? SearchIcon;
    return <Icon size={17} />;
  };
  const line = (item: Found, index: number) => {
    const task = item.kind === "Tasks" ? tasks.find((other) => other.id === item.id) : undefined;
    const theirs = item.kind === "People" ? tasks.filter((other) => other.status !== "completed" && other.employeeIds.includes(item.id)).length : 0;
    return (
      <li className={index === current && typed ? "on" : ""} key={item.kind + item.id} onPointerMove={() => index >= 0 && index !== current && setAt(index)}>
        {task ? <StatusPick task={task} /> : <span className="found-icon">{icon(item)}</span>}
        <button type="button" id={index >= 0 ? `found-${index}` : undefined} onClick={() => pick(item)}>
          <span>
            {marks(item.name, text).map((part, place) => (part.hit ? <mark key={place}>{part.text}</mark> : part.text))}
            <small>{[item.hint, theirs > 0 && plural(theirs, "open task")].filter(Boolean).join(" · ")}</small>
          </span>
          {task && task.employeeIds.length > 0 && <People ids={task.employeeIds} max={3} />}
          {task?.dueDate && <small className={isOverdue(task) ? "overdue" : ""}>{formatDate(task.dueDate)}</small>}
        </button>
      </li>
    );
  };

  return (
    <>
      <div className="search-bar" role="search">
        <SearchIcon size={16} />
        <input
          id="search-field"
          type="text"
          autoComplete="off"
          enterKeyHint="search"
          aria-label="Search everything"
          aria-controls="search-page"
          placeholder="Search tasks, people, anything"
          maxLength={200}
          value={text}
          onClick={openSearch}
          onChange={(event) => type(event.target.value, kind)}
          onKeyDown={keys}
        />
        {on ? (
          <button type="button" aria-label="Close search" title="Close search" onClick={close}>
            <X size={16} />
          </button>
        ) : (
          <kbd>Ctrl K</kbd>
        )}
      </div>
      {on &&
        room &&
        createPortal(
          <div className="page search-page" id="search-page">
            <div className="chips" role="group" aria-label="Quick looks">
              {quick.map(([label, words]) => {
                const count = search(items.filter((item) => item.kind === "Tasks"), words).length;
                return (
                  <button className={typed === words ? "active" : ""} type="button" aria-pressed={typed === words} key={label} onClick={() => type(typed === words ? "" : words, "Tasks")}>
                    {label} <strong>{count}</strong>
                  </button>
                );
              })}
            </div>
            {typed ? (
              <>
                {groups.length > 1 && (
                  <div className="chips kinds" role="group" aria-label="Kind">
                    {["", ...groups.map((group) => group.name)].map((name) => (
                      <button className={only === name ? "active" : ""} type="button" aria-pressed={only === name} key={name} onClick={() => (setKind(name), setAt(0))}>
                        {name || "All"} {name ? groups.find((group) => group.name === name)?.list.length : found.length}
                      </button>
                    ))}
                  </div>
                )}
                <p className="sr-only" role="status">
                  {found.length ? `${plural(found.length, "result")}. Up and down to choose, Enter to open.` : "Nothing found."}
                </p>
                {shown.map((group) => (
                  <section className="card" key={group.name}>
                    <h3>{group.name}</h3>
                    <ul className="found">{group.rows.map((item) => line(item, rows.indexOf(item)))}</ul>
                    {group.list.length > group.rows.length &&
                      (only ? (
                        <p className="muted">The first 100 of {group.list.length}. Add a word to narrow it.</p>
                      ) : (
                        <button className="link-button" type="button" onClick={() => (setKind(group.name), setAt(0))}>
                          See all {group.list.length}
                        </button>
                      ))}
                  </section>
                ))}
                {!found.length && <div className="empty-state">Nothing found for “{typed}”. Try a name, a project, or words like “today” or “overdue”.</div>}
                {found[0]?.name.toLowerCase() !== typed.toLowerCase() && (
                  <button className="secondary-button" type="button" onClick={create}>
                    <Plus size={16} />
                    Create the task “{typed.length > 40 ? `${typed.slice(0, 40)}…` : typed}”
                  </button>
                )}
              </>
            ) : (
              <>
                {recent.length > 0 && (
                  <section className="card">
                    <div className="dash-head">
                      <h3>Searched before</h3>
                      <button className="link-button" type="button" onClick={() => remember([])}>
                        Clear
                      </button>
                    </div>
                    <div className="chips">
                      {recent.map((words) => (
                        <button type="button" key={words} onClick={() => type(words)}>
                          {words}
                        </button>
                      ))}
                    </div>
                  </section>
                )}
                {latest.length > 0 && (
                  <section className="card">
                    <h3>Changed last</h3>
                    <ul className="found">{latest.map((item) => line(item, -1))}</ul>
                  </section>
                )}
                {manager && members.length > 0 && (
                  <section className="card">
                    <h3>Who has what</h3>
                    <ul className="found">{items.filter((item) => item.kind === "People").map((item) => line(item, -1))}</ul>
                  </section>
                )}
              </>
            )}
          </div>,
          room,
        )}
    </>
  );
}
