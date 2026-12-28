# OperionOS Architecture

React single-page app (Vite, TypeScript). `src/main.tsx` mounts `src/app/WorkspaceApp.tsx`. Firebase Auth signs people in; Firestore holds the data and its rules enforce every permission. There is no server of our own.

## Code

| Part | File |
|---|---|
| Shell, pages, dialogs | `src/app/WorkspaceApp.tsx` |
| Team list and employee page | `src/app/Team.tsx` |
| Loading parts, surviving a release | `src/app/load.ts` |
| Addresses (`#/project/ID/board?task=ID`, `?find=words` = search over the page) | `src/app/route.ts` |
| Search inside the page; the matching itself (pure, tested) | `src/app/Search.tsx`, `find.ts` |
| My day, wrap-up, Team today, the one-line task box; their logic (pure, tested) | `src/app/Day.tsx`, `plan.ts`, `quick.ts` |
| Chat: list and groups, one open chat, photos and voice; unread and read logic (pure, tested) | `src/app/Chat.tsx`, `ChatRoom.tsx`, `ChatMedia.tsx`, `chats.ts` |
| Onboarding: questions per service (data, tested), and the form that saves each answer | `src/app/questions.ts`, `Onboarding.tsx` |
| Ready-made project plans (data) and the project window | `src/app/starterTemplates.ts`, `ProjectDialog.tsx` |
| What needs attention now (pure, tested); Opi the helper; notifications of the computer | `src/app/nudge.ts`, `Helper.tsx`, `alerts.ts`, `static/sw.js` |
| Live data for the signed-in person | `src/app/useSession.ts` |
| Every database read and write | `src/services/workspace.ts` |
| Rules of the product: who may do what, dates, repeats, filters | `src/app/utils.ts` |
| Tasks: statuses, subtasks, dependencies, repeats, formulas, automations (pure, tested) | `src/app/work.ts` |
| Saving a task, with its history, notices and automations | `src/app/actions.ts` |
| Views of a project or space: list, board, table, filters, saved views | `src/app/views.tsx`, `TaskTable.tsx`, `CalendarBoard.tsx`, `Gantt.tsx`, `MindMap.tsx` |
| Safe text formatting | `src/app/richText.ts` |
| Permissions on the server | `firestore.rules`, tested by `rules-tests/test.mjs` |

## Data

`operionProfiles/{uid}` is a person. `operionWorkspaces/{ws}` holds only company facts. Everything else is below it, one document per item:

`tasks` (with `feed` and `files`), `projects` (with `files`), `spaces`, `fields`, `views`, `goals`, `dashboards`, `automations`, `forms`, `channels` (with `messages`, and `files` for photos and voice, cleared after 90 days; the channel itself holds the last text, the message count and everyone's reading mark), `whiteboards`, `clients`, `templates`, `articles` (Docs), `time`, `timers`, `reminders`, `days` (one per person and date: planned task ids, where they are stuck, the evening note), `prefs`, `notifications`, `audit`.

- The owner is the `ownerEmail` on the workspace, never a role written in a profile.
- A task's `status` is one of four groups (assigned, ongoing, review, completed) or `trashed`. A project's own statuses sit on top as `stageId`.
- A subtask is a task with a `parentId`. The older `subtasks` list inside a task is its checklist.
- Automations run in the app of the person who made the change, right after the save. One never starts another, and the rules check what they write.
- A paused person has `active: false`. A deleted person also has `deleted: true`: access ends at once, and their own app erases the login when it next opens (Firebase lets nobody else do that without a server). The profile stays, so old work keeps the name. Adding the same email again needs a new login.
- All open tasks are loaded live. Completed tasks load newest first, 200 at the start. Project progress is counted by the database, so it is right even when old tasks are not loaded.
- Files live inside Firestore, up to 700 KB each. Anything bigger is added as a link.
- The audit log can only be added to.

## Roles

| | Owner | Admin | Employee |
|---|---|---|---|
| Projects, clients, templates, reports, approvals | yes | yes | no |
| Add employees | yes | yes | no |
| Add admins, edit, remove, change roles, company name | yes | no | no |
| Tasks | all | all | only their own |
| Private tasks | own only | own only | own only |

Hidden buttons are for comfort only. The rules file is what protects the data.

Client passwords are never stored. A client's Access list says only which password manager holds them.

Files served as they are live in `static/`. `public/` holds large images of the old site and is not published.
