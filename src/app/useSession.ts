import type { User } from "firebase/auth";
import { useEffect, useState } from "react";
import { deleteOwnLogin, hasFirebaseConfig, watchAuth } from "../services/firebaseAuth";
import { watchChannels, watchClients, watchItems, watchMembers, watchNotices, watchOwn, watchPrefs, watchProfile, watchProjects, watchShared, watchTasks, watchTimer, watchWorkspace } from "../services/workspace";
import type { Automation, Channel, Client, Field, Member, Notice, Prefs, Project, Reminder, SavedView, Space, Task, Timer, Workspace } from "./types";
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
  spaces: Space[];
  fields: Field[];
  automations: Automation[];
  views: SavedView[];
  reminders: Reminder[];
  channels: Channel[];
  prefs: Prefs;
  timer: Timer | null;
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

  const [erased, setErased] = useState(false);
  const deleted = Boolean(login && profile?.deleted && profile.id === login.uid);
  useEffect(() => {
    if (!deleted) return;
    setErased(true);
    // Refused when the sign-in is old. Then it happens the next time they sign in.
    deleteOwnLogin().catch((reason: unknown) => {
      setErased(false);
      console.warn("The login is erased at the next sign-in.", reason);
    });
  }, [deleted]);
  useEffect(() => {
    if (login) setErased(false);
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
    const who = { ws: workspaceId, id };
    const stops = [
      watchItems<Space>(workspaceId, "spaces", (spaces) => put({ spaces }), fail),
      watchItems<Field>(workspaceId, "fields", (fields) => put({ fields }), fail),
      watchItems<Automation>(workspaceId, "automations", (automations) => put({ automations }), fail),
      watchShared<SavedView>(who, "views", (views) => put({ views }), fail),
      watchOwn<Reminder>(who, "reminders", (reminders) => put({ reminders }), fail),
      watchChannels(who, (channels) => put({ channels }), fail),
      watchPrefs(who, (prefs) => put({ prefs }), fail),
      watchTimer(who, (timer) => put({ timer }), fail),
      watchWorkspace(workspaceId, (workspace) => workspace && put({ workspace }), fail),
      watchMembers(workspaceId, (people) => put({ people }), fail),
      watchProjects(workspaceId, (projects) => put({ projects }), fail),
      watchNotices(who, (notices) => put({ notices }), fail),
      role === "employee" ? () => undefined : watchClients(workspaceId, (clients) => put({ clients }), fail),
    ];
    return () => {
      stops.forEach((stop) => stop());
      setError("");
    };
  }, [active, id, role, workspaceId]);
  useEffect(() => {
    if (!active || !id || !role || !workspaceId) return undefined;
    return watchTasks(workspaceId, { id, role }, completed, (tasks) => put({ tasks: tasks.filter((task) => task.status !== "trashed") }), fail);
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
          // These arrive a moment later; the first screen does not wait for them.
          spaces: work.spaces ?? [],
          fields: work.fields ?? [],
          automations: work.automations ?? [],
          views: work.views ?? [],
          reminders: work.reminders ?? [],
          channels: work.channels ?? [],
          prefs: work.prefs ?? {},
          timer: work.timer ?? null,
          loadOlder: tasks.filter((task) => task.status === "completed").length >= completed ? () => setCompleted((count) => count * 4) : null,
        }
      : null;
  const noAccess = Boolean(login) && (profile === null || profile?.active === false);
  return { signedOut: login === null, noAccess, deleted, erased, data, error };
}
