import type { User } from "firebase/auth";
import { useEffect, useState } from "react";
import { hasFirebaseConfig, watchAuth } from "../services/firebaseAuth";
import { watchClients, watchMembers, watchNotices, watchProfile, watchProjects, watchTasks, watchWorkspace } from "../services/workspace";
import type { Client, Member, Notice, Project, Task, Workspace } from "./types";
import { errorText } from "./utils";

const PAGE = 200; // completed tasks loaded at the start; each "load older" gives four times as many
export type SessionData = {
  user: Member;
  workspace: Workspace;
  people: Member[];
  projects: Project[];
  tasks: Task[];
  clients: Client[]; // empty for employees
  notices: Notice[];
  loadOlder: (() => void) | null; // null when every completed task is already here
};
type Work = Partial<Omit<SessionData, "user" | "loadOlder">>;

// login -> profile -> workspace, members, projects, tasks... All live.
export function useSession() {
  const [login, setLogin] = useState<User | null | undefined>(hasFirebaseConfig ? undefined : null);
  const [profile, setProfile] = useState<Member | null | undefined>(undefined);
  const [work, setWork] = useState<Work>({});
  const [completed, setCompleted] = useState(PAGE);
  const [error, setError] = useState("");

  useEffect(() => watchAuth(setLogin), []);

  useEffect(() => {
    setProfile(undefined);
    setError("");
    setCompleted(PAGE);
    if (!login?.email) return undefined;
    return watchProfile(login.email, setProfile, (reason) => setError(errorText(reason, "Could not load your profile.")));
  }, [login]);

  const { id, role, workspaceId } = profile ?? {};
  const active = Boolean(profile) && profile?.active !== false;
  const put = (part: Work) => setWork((current) => ({ ...current, ...part }));
  const fail = (reason: Error) => {
    console.warn("Live updates stopped.", reason);
    setError("Live updates stopped. Reload the page.");
  };
  useEffect(() => {
    setWork({});
    if (!active || !id || !role || !workspaceId) return undefined;
    const stops = [
      watchWorkspace(workspaceId, (workspace) => workspace && put({ workspace }), fail),
      watchMembers(workspaceId, (people) => put({ people }), fail),
      watchProjects(workspaceId, (projects) => put({ projects }), fail),
      watchNotices({ ws: workspaceId, id }, (notices) => put({ notices }), fail),
      role === "employee" ? () => undefined : watchClients(workspaceId, (clients) => put({ clients }), fail),
    ];
    return () => {
      stops.forEach((stop) => stop());
      setError("");
    };
  }, [active, id, role, workspaceId]);
  useEffect(() => {
    if (!active || !id || !role || !workspaceId) return undefined;
    return watchTasks(workspaceId, { id, role }, completed, (tasks) => put({ tasks }), fail);
  }, [active, id, role, workspaceId, completed]);

  const { workspace, people, projects, tasks, notices } = work;
  const clients = role === "employee" ? [] : work.clients;
  const data: SessionData | null =
    active && profile && workspace && people && projects && tasks && notices && clients
      ? {
          user: profile,
          workspace,
          people,
          projects,
          tasks,
          notices,
          clients,
          loadOlder: tasks.filter((task) => task.status === "completed").length >= completed ? () => setCompleted((count) => count * 4) : null,
        }
      : null;
  const noAccess = Boolean(login) && (profile === null || profile?.active === false);
  return { signedOut: login === null, noAccess, data, error };
}
