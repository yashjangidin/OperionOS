export type Role = "employer" | "admin" | "employee";
export type TaskStatus = "assigned" | "ongoing" | "review" | "completed";
export type TaskPriority = "low" | "medium" | "high";
export type Repeat = "" | "daily" | "weekly" | "monthly";

export type Member = {
  id: string;
  name: string;
  email: string;
  role: Role;
  designation: string;
  workspaceId: string;
  companyName: string;
  phone?: string;
  active?: boolean; // false = removed from the team
};

export type Subtask = { id: string; title: string; done: boolean };
export type Task = {
  id: string;
  title: string;
  description: string;
  employeeIds: string[];
  createdBy: string;
  assignedDate: string; // YYYY-MM-DD or ""
  dueDate: string;
  status: TaskStatus;
  priority: TaskPriority;
  projectId: string;
  sectionId: string; // "" = the project's first section
  isPrivate: boolean;
  createdAt: number;
  // Tasks saved before these existed do not have them.
  updatedAt?: number;
  completedAt?: number;
  subtasks?: Subtask[];
  tags?: string[];
  needsApproval?: boolean;
  repeat?: Repeat;
};
export type FeedItem = { id: string; kind: "comment" | "event"; text: string; by: string; createdAt: number; edited?: boolean };
export type StoredFile = { id: string; name: string; kind: string; url: string; by?: string; createdAt: number };

export type Section = { id: string; name: string };
export type Project = {
  id: string;
  name: string;
  description: string;
  color: string;
  sections: Section[];
  createdAt: number;
  clientId?: string;
  clientName?: string; // copied here because only managers can open client records
  dueDate?: string;
  archived?: boolean;
};
export type Workspace = { id: string; companyName: string; employerId: string };

export type ClientStatus = "onboarding" | "active" | "paused" | "ended";
export type Client = {
  id: string;
  name: string;
  contactName: string;
  email: string;
  phone: string;
  website: string;
  status: ClientStatus;
  notes: string;
  links: { label: string; url: string }[];
  access: { label: string; username: string; kept: string }[]; // kept = where the password is, never the password
  fields: { label: string; value: string }[];
  createdAt: number;
};

export type TemplateTask = { title: string; description: string; days: number; subtasks: string[] };
export type Template = { id: string; name: string; description: string; tasks: TemplateTask[]; createdAt: number };
export type Article = { id: string; title: string; category: string; body: string; updatedBy: string; updatedAt: number };
export type TimeEntry = { id: string; taskId: string; taskTitle: string; projectId: string; by: string; minutes: number; date: string; note: string; createdAt: number };
export type Notice = { id: string; to: string; from: string; text: string; taskId: string; read: boolean; createdAt: number };
export type AuditEntry = { id: string; by: string; text: string; createdAt: number };
