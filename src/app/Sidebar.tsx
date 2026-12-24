import { BookOpen, Building2, ChartColumn, CheckCircle2, Clock, Inbox, LayoutGrid, LayoutTemplate, type LucideIcon, LogOut, Menu, Plus, Settings, Users } from "lucide-react";
import { signOutFirebase } from "../services/firebaseAuth";
import { useApp } from "./AppContext";
import { type Page, type Route, routeHash } from "./route";
import { initials } from "./utils";

const LINKS: { page: Page; label: string; Icon: LucideIcon; manager?: boolean }[] = [
  { page: "home", label: "Home", Icon: LayoutGrid },
  { page: "inbox", label: "Inbox", Icon: Inbox },
  { page: "tasks", label: "My tasks", Icon: CheckCircle2 },
  { page: "projects", label: "Projects", Icon: LayoutGrid },
  { page: "clients", label: "Clients", Icon: Building2, manager: true },
  { page: "templates", label: "Templates", Icon: LayoutTemplate, manager: true },
  { page: "articles", label: "Knowledge base", Icon: BookOpen },
  { page: "time", label: "Time", Icon: Clock },
  { page: "team", label: "Team", Icon: Users, manager: true },
  { page: "reports", label: "Reports", Icon: ChartColumn, manager: true },
  { page: "settings", label: "Settings", Icon: Settings },
];
const PARENT: Partial<Record<Page, Page>> = { client: "clients", article: "articles" };

export function Sidebar({ route, unread, onHide }: { route: Route; unread: number; onHide: () => void }) {
  const { user, projects, manager, open } = useApp();
  const active = PARENT[route.page] ?? route.page;
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <span>Operion</span>
        <button className="sidebar-collapse-button" type="button" onClick={onHide} aria-label="Hide menu" title="Hide menu">
          <Menu size={18} />
        </button>
      </div>
      <nav className="sidebar-nav" aria-label="Main">
        {LINKS.filter((link) => manager || !link.manager).map(({ page, label, Icon }) => (
          <a className={`sidebar-nav-item ${active === page ? "active" : ""}`} href={routeHash({ page })} aria-current={active === page ? "page" : undefined} key={page}>
            <Icon size={18} />
            {label}
            {page === "inbox" && unread > 0 && <span className="nav-badge">{unread}</span>}
          </a>
        ))}
      </nav>
      <div className="sidebar-heading">
        <span>Projects</span>
        {manager && (
          <button type="button" aria-label="New project" title="New project" onClick={() => open({ kind: "project" })}>
            <Plus size={15} />
          </button>
        )}
      </div>
      <nav className="sidebar-projects" aria-label="Projects">
        {projects
          .filter((project) => !project.archived)
          .map((project) => (
            <a
              className={`sidebar-project ${route.page === "project" && route.id === project.id ? "active" : ""}`}
              href={routeHash({ page: "project", id: project.id })}
              key={project.id}
            >
              <span className="sidebar-project-icon" style={{ background: project.color }}>
                <LayoutGrid size={14} />
              </span>
              <span>{project.name}</span>
            </a>
          ))}
      </nav>
      <div className="sidebar-user">
        <span className="person-avatar">{initials(user.name)}</span>
        <span>
          {user.name}
          <small>{user.designation}</small>
        </span>
        <button type="button" aria-label="Sign out" title="Sign out" onClick={() => void signOutFirebase()}>
          <LogOut size={16} />
        </button>
      </div>
    </aside>
  );
}
