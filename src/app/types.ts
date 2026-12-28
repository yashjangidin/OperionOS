export type Role = "employer" | "admin" | "employee";
export type TaskStatus = "assigned" | "ongoing" | "review" | "completed" | "trashed";
export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type Repeat = "" | "daily" | "weekdays" | "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly";
export type TaskType = "task" | "milestone" | "bug" | "idea" | "request" | "meeting";
export type FieldValue = string | number | boolean | string[] | null;

export type Member = {
  id: string;
  name: string;
  email: string;
  role: Role;
  designation: string;
  workspaceId: string;
  companyName: string;
  phone?: string;
  active?: boolean; // false = no access: paused, or deleted
  deleted?: boolean; // their app erases the login when it next opens; the name stays for old work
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
  subtasks?: Subtask[]; // the checklist; real subtasks are tasks with a parentId
  tags?: string[];
  needsApproval?: boolean;
  repeat?: Repeat;
  stageId?: string; // the project's own status inside the group `status`
  parentId?: string;
  type?: TaskType;
  blockedBy?: string[]; // tasks that must be finished first
  linkIds?: string[];
  custom?: Record<string, FieldValue>; // field id -> value
  estimate?: number; // minutes
  points?: number;
  watcherIds?: string[];
  order?: number; // place when sorted by hand
  statusAt?: number;
  statusMs?: Record<string, number>; // time spent per stage before the current one
  trashedFrom?: TaskStatus;
  autoId?: string; // the automation that made the last change or the task
  formId?: string;
};
export type FeedItem = {
  id: string;
  kind: "comment" | "event";
  text: string;
  by: string;
  createdAt: number;
  edited?: boolean;
  replyTo?: string;
  assignedTo?: string; // a comment someone has to deal with
  resolved?: boolean;
  reactions?: Record<string, string[]>; // emoji -> person ids
};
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
  spaceId?: string;
  folderId?: string;
  stages?: Stage[]; // empty = the four standard ones
  sprint?: { start: string; end: string } | null;
};
export type Stage = { id: string; name: string; tone: number; group: TaskStatus; limit?: number };
export type Space = { id: string; name: string; tone: number; folders: { id: string; name: string }[]; createdAt: number };
export type Field = {
  id: string;
  name: string;
  type: "text" | "number" | "money" | "date" | "checkbox" | "dropdown" | "labels" | "people" | "rating" | "progress" | "url" | "email" | "phone" | "formula";
  options?: { id: string; name: string }[];
  formula?: string;
  projectIds: string[]; // empty = every project
  createdAt: number;
};
export type Automation = {
  id: string;
  name: string;
  active: boolean;
  projectId: string; // "" = every project
  when: "status" | "created" | "priority" | "assigned" | "due" | "checklist" | "comment" | "unblocked";
  toStatus: string; // status group or stage id, "" = any
  ifPriority: TaskPriority | "";
  ifTag: string;
  ifPerson: string;
  set: { status?: TaskStatus | ""; priority?: TaskPriority | ""; sectionId?: string };
  addPeople: string[];
  replacePeople: boolean;
  addTags: string[];
  dueInDays: number | null;
  comment: string;
  notify: string[];
  newTask: { title: string; employeeIds: string[] } | null; // made as a subtask
  createdAt: number;
};
export type Target = { id: string; name: string; type: "number" | "money" | "done" | "tasks"; start: number; goal: number; current: number; projectId?: string };
export type Goal = { id: string; name: string; description: string; folder: string; ownerIds: string[]; dueDate: string; targets: Target[]; createdAt: number };
export type Card = { id: string; kind: string; title: string; projectId: string; text?: string; wide?: boolean };
export type Dashboard = { id: string; name: string; cards: Card[]; createdAt: number };
export type SavedView = { id: string; name: string; kind: string; scope: string; shared: boolean; by: string; config: string; createdAt: number }; // config = JSON of ViewConfig
export type Prefs = { favorites?: string[]; notepad?: string; readAt?: Record<string, number>; closed?: string[]; muted?: string[]; chatAlerts?: boolean; sounds?: boolean; watcher?: boolean }; // muted = ids of chats
// One person's working day; id = date_person. Task names are left out, because a plan can hold private tasks.
export type Day = { id: string; by: string; date: string; plan?: string[]; stuck?: Record<string, { text: string; at: number }>; startedAt?: number; endedAt?: number; finished?: number; note?: string };
export type Timer = { taskId: string; taskTitle: string; projectId: string; startedAt: number };
export type Reminder = { id: string; text: string; at: number; taskId: string; by: string; createdAt: number; repeat?: Repeat; base?: number }; // base = the own time of a repeating one that was snoozed
export type Channel = { id: string; name: string; open: boolean; memberIds: string[]; projectId?: string; by: string; lastAt: number; lastBy: string; createdAt: number; lastText?: string; count?: number; read?: Record<string, { at: number; n: number }> }; // read = per person the time of the last message seen, and how many
export type Media = { id: string; kind: "image" | "audio"; w?: number; h?: number; seconds?: number }; // the photo or sound itself is in the channel's `files`
export type Message = { id: string; text: string; by: string; createdAt: number; media?: Media; edited?: boolean; replyTo?: string; reactions?: Record<string, string[]> };
export type Question = { id: string; label: string; type: "text" | "long" | "date" | "choice" | "email" | "phone" | "number"; required: boolean; options: string[]; into: string; showIf?: { id: string; value: string } }; // into = title, description, dueDate, priority
export type Form = { id: string; name: string; description: string; projectId: string; assigneeIds: string[]; questions: Question[]; active: boolean; createdAt: number };
export type Whiteboard = { id: string; name: string; by: string; items: Record<string, BoardItem>; createdAt: number };
export type BoardItem = { kind: "note" | "box" | "oval" | "text" | "line" | "pen"; x: number; y: number; w: number; h: number; tone: number; text?: string; points?: number[]; from?: string; to?: string; taskId?: string; z: number };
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
  services?: string[]; // ids from questions.ts
  brief?: Record<string, string>; // the answer to each onboarding question
  createdAt: number;
  informedAt?: number; // the last update written for them
};

export type TemplateTask = { title: string; description: string; days: number; subtasks: string[] };
export type Template = { id: string; name: string; description: string; tasks: TemplateTask[]; service?: string; createdAt: number };
export type Article = { id: string; title: string; category: string; body: string; updatedBy: string; updatedAt: number; parentId?: string; projectId?: string };
export type TimeEntry = { id: string; taskId: string; taskTitle: string; projectId: string; by: string; minutes: number; date: string; note: string; billable?: boolean; createdAt: number };
export type Notice = { id: string; to: string; from: string; text: string; taskId: string; read: boolean; createdAt: number };
export type AuditEntry = { id: string; by: string; text: string; createdAt: number };
