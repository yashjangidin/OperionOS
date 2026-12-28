import { Bot, BookOpen, Building2, ChartColumn, CheckCircle2, ChevronDown, ClipboardList, Clock, Folder, FolderKanban, Goal, House, Inbox, Layers, LayoutDashboard, LayoutTemplate, type LucideIcon, LogOut, Menu, MessagesSquare, Plus, Presentation, Settings, Star, Trash2, Users } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { signOutFirebase } from "../services/firebaseAuth";
import { savePrefs } from "../services/workspace";
import { useApp } from "./AppContext";
import { Doom } from "./Doom";
import { unreadIn } from "./chats";
import { type Page, type Route, routeHash } from "./route";
import type { Project } from "./types";
import { Avatar, Logo, ProjectDot } from "./ui";

type Link = { page: Page; id?: string; label: string; Icon: LucideIcon; manager?: boolean };
const MAIN: Link[] = [
  { page: "home", label: "Home", Icon: House },
  { page: "inbox", label: "Inbox", Icon: Inbox },
  { page: "tasks", label: "My tasks", Icon: CheckCircle2 },
  { page: "team", label: "Team", Icon: Users, manager: true },
  { page: "chat", label: "Chat", Icon: MessagesSquare },
  { page: "articles", label: "Docs", Icon: BookOpen },
  { page: "goals", label: "Goals", Icon: Goal },
  { page: "dashboards", label: "Dashboards", Icon: LayoutDashboard },
  { page: "time", label: "Time", Icon: Clock },
];
const MORE: Link[] = [
  { page: "projects", label: "Projects", Icon: FolderKanban },
  { page: "clients", label: "Clients", Icon: Building2, manager: true },
  { page: "whiteboards", label: "Whiteboards", Icon: Presentation },
  { page: "forms", label: "Forms", Icon: ClipboardList },
  { page: "automations", label: "Automations", Icon: Bot, manager: true },
  { page: "templates", label: "Templates", Icon: LayoutTemplate, manager: true },
  { page: "reports", label: "Reports", Icon: ChartColumn, manager: true },
  { page: "trash", label: "Trash", Icon: Trash2 },
  { page: "settings", label: "Settings", Icon: Settings },
];
export const PAGES = [...MAIN, ...MORE];
const PARENT: Partial<Record<Page, Page>> = { client: "clients", article: "articles" };

export function Sidebar({ route, unread, onHide, onLeave }: { route: Route; unread: number; onHide: () => void; onLeave: () => void }) {
  const { user, who, projects, spaces, tasks, channels, prefs, manager, open, run } = useApp();
  const active = PARENT[route.page] ?? route.page;
  const closed = prefs.closed ?? [];
  const toggle = (id: string) => run(savePrefs(who, { closed: closed.includes(id) ? closed.filter((item) => item !== id) : [...closed, id] }));
  // "More" starts closed, everything else open. One of its own pages opens it too, until it is closed by hand.
  const inMore = MORE.some((item) => item.page === active);
  const [more, setMore] = useState<boolean | null>(null);
  useEffect(() => setMore(null), [active]);
  const moreOpen = more ?? (inMore || closed.includes("more"));
  const isClosed = (id: string) => (id === "more" ? !moreOpen : closed.includes(id));
  const press = (id: string) => {
    if (id === "more") setMore(!moreOpen);
    if (id !== "more" || closed.includes(id) === moreOpen) toggle(id); // for "more", saved means open
  };
  const newChat = channels.filter((channel) => channel.memberIds.includes(user.id) && !prefs.muted?.includes(channel.id)).reduce((sum, channel) => sum + unreadIn(channel, user.id, prefs.readAt?.[channel.id]), 0);
  const link = ({ page, label, Icon }: Link) => (
    <a className={`sidebar-nav-item ${active === page ? "active" : ""}`} href={routeHash({ page })} aria-current={active === page ? "page" : undefined} key={page}>
      <Icon size={18} />
      {label}
      {page === "inbox" && unread > 0 && <span className="nav-badge">{unread}</span>}
      {page === "chat" && newChat > 0 && <span className="nav-badge">{newChat > 99 ? "99+" : newChat}</span>}
    </a>
  );
  const projectLink = (project: Project) => (
    <a className={`sidebar-project ${route.page === "project" && route.id === project.id ? "active" : ""}`} href={routeHash({ page: "project", id: project.id })} key={project.id}>
      <ProjectDot project={project} size="small" />
      <span>{project.name}</span>
    </a>
  );
  const branch = (id: string, name: ReactNode, children: ReactNode, action?: ReactNode, link = false) => (
    <div className="tree" key={id}>
      <div className="tree-head">
        {/* A plain name opens and closes the group; a name that is a link leaves that to the arrow. */}
        <button className={link ? "" : "tree-toggle"} type="button" aria-expanded={!isClosed(id)} aria-label={link ? "Show or hide" : undefined} onClick={() => press(id)}>
          <ChevronDown className={`section-chevron ${isClosed(id) ? "collapsed" : ""}`} size={14} />
          {!link && name}
        </button>
        {link && name}
        {action}
      </div>
      {!isClosed(id) && <div className="tree-body">{children}</div>}
    </div>
  );
  const live = projects.filter((project) => !project.archived);
  const loose = live.filter((project) => !spaces.some((space) => space.id === project.spaceId));
  const favourites = (prefs.favorites ?? []).flatMap((key) => {
    const [page, id] = key.split("/");
    const name = page === "project" ? projects.find((item) => item.id === id)?.name : page === "space" ? (id === "all" ? "Everything" : spaces.find((item) => item.id === id)?.name) : tasks.find((item) => item.id === id)?.title;
    return name ? [{ key, name, href: page === "task" ? routeHash({ ...route, task: id }) : routeHash({ page: page as Page, id }) }] : [];
  });
  const moreLinks = MORE.filter((item) => manager || !item.manager);
  return (
    <aside className="sidebar" onClick={(event) => event.target instanceof Element && event.target.closest("a") && onLeave()}>
      <div className="sidebar-brand">
        <a href="#/home" title="Home">
          <Logo />
          OperionOS
        </a>
        <button className="sidebar-collapse-button" type="button" onClick={onHide} aria-label="Hide menu" title="Hide menu">
          <Menu size={18} />
        </button>
      </div>
      <div className="sidebar-scroll">
        <nav className="sidebar-nav" aria-label="Main">
          {MAIN.filter((item) => manager || !item.manager).map(link)}
        </nav>
        {branch("more", <span className="tree-name">More</span>, <nav className="sidebar-nav" aria-label="More">{moreLinks.map(link)}</nav>)}
        {favourites.length > 0 &&
          branch(
            "favourites",
            <span className="tree-name">Favourites</span>,
            favourites.map((item) => (
              <a className="sidebar-project" href={item.href} key={item.key}>
                <Star size={14} />
                <span>{item.name}</span>
              </a>
            )),
          )}
        <div className="sidebar-heading">
          <span>Spaces</span>
          {manager && (
            <button type="button" aria-label="New space" title="New space" onClick={() => open({ kind: "space" })}>
              <Plus size={15} />
            </button>
          )}
        </div>
        <nav aria-label="Spaces and projects">
          <a className={`sidebar-project ${route.page === "space" && route.id === "all" ? "active" : ""}`} href={routeHash({ page: "space", id: "all" })}>
            <Layers size={17} />
            <span>Everything</span>
          </a>
          {spaces.map((space) => {
            const own = live.filter((project) => project.spaceId === space.id);
            const inFolder = (id: string) => own.filter((project) => (space.folders.some((folder) => folder.id === project.folderId) ? project.folderId : "") === id);
            return branch(
              space.id,
              <a className={`tree-name ${route.page === "space" && route.id === space.id ? "active" : ""}`} href={routeHash({ page: "space", id: space.id })}>
                <span className={`group-dot tone-${space.tone}`} />
                {space.name}
              </a>,
              <>
                {space.folders.map((folder) =>
                  branch(
                    folder.id,
                    <span className="tree-name">
                      <Folder size={14} />
                      {folder.name}
                    </span>,
                    inFolder(folder.id).map(projectLink),
                  ),
                )}
                {inFolder("").map(projectLink)}
                {!own.length && <p className="tree-empty">No projects yet.</p>}
              </>,
              manager && (
                <button type="button" aria-label={`New project in ${space.name}`} title="New project" onClick={() => open({ kind: "project", spaceId: space.id })}>
                  <Plus size={14} />
                </button>
              ),
              true,
            );
          })}
        </nav>
        <div className="sidebar-heading">
          <span>Projects</span>
          {manager && (
            <button type="button" aria-label="New project" title="New project" onClick={() => open({ kind: "project" })}>
              <Plus size={15} />
            </button>
          )}
        </div>
        <nav aria-label="Projects">{loose.map(projectLink)}</nav>
      </div>
      <Doom />
      <div className="sidebar-user">
        <a href="#/settings" title="Your settings">
          <Avatar person={user} className="person-avatar" />
          <span>
            {user.name}
            <small>{user.designation}</small>
          </span>
        </a>
        <button type="button" aria-label="Sign out" title="Sign out" onClick={() => void signOutFirebase()}>
          <LogOut size={16} />
        </button>
      </div>
    </aside>
  );
}
