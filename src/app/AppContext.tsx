import { createContext, useContext } from "react";
import type { Who } from "../services/workspace";
import type { Nudge } from "./nudge";
import type { Client, Day, Member, Project, Reminder, Section, Space, Task, Template } from "./types";
import type { SessionData } from "./useSession";

export type Dialog =
  | { kind: "invite" }
  | { kind: "member"; member: Member }
  | { kind: "login"; member: Pick<Member, "name" | "email" | "phone">; password?: string } // password: only right after adding someone
  | { kind: "project"; project?: Project; clientId?: string; templateId?: string; spaceId?: string }
  | { kind: "client"; client?: Client }
  | { kind: "template"; template?: Template }
  | { kind: "message"; title: string; phone: string; text: string; clientId?: string }
  | { kind: "wrap" }
  | { kind: "import"; project: Project }
  | { kind: "stages"; project: Project }
  | { kind: "fields"; projectId: string }
  | { kind: "space"; space?: Space }
  | { kind: "reminder"; taskId?: string; text?: string; reminder?: Reminder }
  | { kind: "task"; projectId: string | null | undefined; parentId?: string; dueDate?: string; title?: string; employeeIds?: string[] }; // null = private, undefined = ask for the project

export type AppValue = SessionData & {
  who: Who;
  manager: boolean; // employer or admin
  owner: boolean;
  members: Member[]; // active team without the owner, A-Z
  lookup: Map<string, Member>; // everyone, including removed people, by id
  nameOf: (id: string) => string;
  open: (dialog: Dialog) => void;
  openTask: (taskId: string) => void;
  run: (write: Promise<unknown>, done?: string) => void; // reports the result of a save
  confirm: (title: string, message: string, action: () => void) => void;
  saveTask: (task: Task, patch: Partial<Task>, done?: string) => void;
  writeTask: (task: Task, patch: Partial<Task>) => Promise<void>; // for forms, which wait for the result
  askDeleteTask: (task: Task) => void;
  askDeleteProject: (project: Project) => void;
  days: Day[] | null; // today: everyone's for managers, one's own for others; null = not loaded
  nudges: Nudge[]; // what needs attention, without what was hidden for now
  later: (nudge: Nudge, hours: number) => void; // hides one for a while, on this device
  putOff: number; // how many are hidden now
  showPutOff: () => void;
  saveSections: (project: Project, sections: Section[]) => void;
};

const AppContext = createContext<AppValue | null>(null);
export const AppProvider = AppContext.Provider;

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp needs AppProvider.");
  return value;
}
