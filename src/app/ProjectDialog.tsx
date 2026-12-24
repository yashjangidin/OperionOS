import { useState } from "react";
import { createProject, saveClient, saveServices, updateProject, watchTemplates } from "../services/workspace";
import { useApp } from "./AppContext";
import type { DialogProps } from "./Dialogs";
import { FILE_TYPES, readLink, readUpload } from "./files";
import { serviceName } from "./questions.ts";
import { go } from "./route";
import { STARTER_TEMPLATES } from "./starterTemplates";
import type { Client, Project, Template } from "./types";
import { Modal, useSubmit, useWatch } from "./ui";
import { COLORS, editedFields, field, newId, plural, tasksFromTemplate, today } from "./utils";

export function ProjectDialog({ project, clientId, templateId, spaceId, onClose, onDone }: DialogProps & { project?: Project; clientId?: string; templateId?: string; spaceId?: string }) {
  const { who, user, members, projects, clients, spaces } = useApp();
  const place = `${project?.spaceId ?? spaceId ?? ""}/${project?.folderId ?? ""}`;
  const { data: saved } = useWatch<Template[]>((onData, onError) => watchTemplates(who.ws, onData, onError), "templates");
  const templates = [...STARTER_TEMPLATES, ...(saved ?? [])];
  const [template, setTemplate] = useState(templateId ?? "");
  const [clientChoice, setClientChoice] = useState(project?.clientId ?? clientId ?? "");
  const [newClientId] = useState(newId); // the same on a second try, so a failed save never leaves two clients
  const services = clients.find((item) => item.id === clientChoice)?.services ?? [];
  const fits = templates.filter((item) => item.service && services.includes(item.service));
  const choices = (list: typeof templates) =>
    list.map((item) => (
      <option value={item.id} key={item.id}>
        {item.name} ({plural(item.tasks.length, "task")})
      </option>
    ));
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "name");
    if (!name) throw new Error("Add a project name first.");
    const plan = templates.find((item) => item.id === template);
    const wanted = plan?.service ? [plan.service] : [];
    const added = clientChoice === "new";
    const client: Client | undefined = added
      ? { id: newClientId, name: field(form, "newClient"), contactName: "", email: "", phone: field(form, "newPhone"), website: "", status: "onboarding", notes: "", links: [], access: [], fields: [], services: wanted, createdAt: Date.now() }
      : clients.find((item) => item.id === clientChoice);
    if (added && !client?.name) throw new Error("Add the new client's name.");
    const [inSpace = "", inFolder = ""] = field(form, "place").split("/");
    const start = field(form, "sprintStart");
    const end = field(form, "sprintEnd");
    if (Boolean(start) !== Boolean(end) || start > end) throw new Error("A sprint needs a first day and a later last day.");
    const details = {
      name,
      spaceId: inSpace,
      folderId: inFolder,
      sprint: start ? { start, end } : null,
      description: field(form, "description"),
      dueDate: field(form, "dueDate"),
      clientId: client?.id ?? "",
      clientName: client?.name ?? "",
    };
    if (project) {
      const live = projects.find((item) => item.id === project.id) ?? project;
      await updateProject(who, project.id, editedFields(project, details, live), `Changed the project "${name}"`);
      onDone("Project saved.");
      return;
    }
    const picked = form.getAll("file").filter((item): item is File => item instanceof File && item.size > 0);
    const link = field(form, "link");
    const files = [...(await Promise.all(picked.map(readUpload))), ...(link ? [readLink(link)] : [])];
    if (client && added) await saveClient(who, client, []);
    else if (client && wanted.some((id) => !client.services?.includes(id))) await saveServices(who, client.id, [...(client.services ?? []), ...wanted]);
    const { id, failed } = await createProject(who, { ...details, color: COLORS[projects.length % COLORS.length] }, files, (projectId) =>
      plan ? tasksFromTemplate(plan, { projectId, start: field(form, "start"), employeeId: field(form, "employeeId"), createdBy: user.id }) : [],
    );
    onDone(`${name} created${plan ? ` with ${plural(plan.tasks.length, "task")}` : ""}.${failed.length ? ` Not added: ${failed.join(", ")}. Try again under Files.` : ""}`);
    go(client && added ? { page: "client", id: client.id } : { page: "project", id });
  }, "Could not save the project.");
  return (
    <Modal title={project ? "Edit project" : "New project"} onClose={onClose}>
      <form className="stack" onSubmit={onSubmit}>
        <input name="name" placeholder="Project name" aria-label="Project name" defaultValue={project?.name} maxLength={120} required />
        <textarea name="description" placeholder="What is this project about?" aria-label="Description" defaultValue={project?.description} rows={3} maxLength={5000} />
        <div className="form-grid">
          <label>
            Client
            <select value={clientChoice} onChange={(event) => setClientChoice(event.target.value)}>
              <option value="">No client</option>
              {!project && <option value="new">+ New client</option>}
              {clients.map((client) => (
                <option value={client.id} key={client.id}>
                  {client.name}
                </option>
              ))}
            </select>
          </label>
          {clientChoice === "new" && (
            <>
              <label>
                New client's name
                <input name="newClient" maxLength={120} required />
              </label>
              <label>
                WhatsApp number, with country code
                <input name="newPhone" type="tel" maxLength={30} />
              </label>
            </>
          )}
          <label>
            Due date
            <input name="dueDate" type="date" defaultValue={project?.dueDate} />
          </label>
          {spaces.length > 0 && (
            <label>
              Space
              <select name="place" defaultValue={place}>
                <option value="/">No space</option>
                {spaces.map((space) => (
                  <optgroup label={space.name} key={space.id}>
                    <option value={`${space.id}/`}>{space.name}</option>
                    {space.folders.map((folder) => (
                      <option value={`${space.id}/${folder.id}`} key={folder.id}>
                        {space.name} / {folder.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          )}
        </div>
        <details open={Boolean(project?.sprint)}>
          <summary>This project is a sprint</summary>
          <div className="form-grid">
            <label>
              First day
              <input name="sprintStart" type="date" defaultValue={project?.sprint?.start} />
            </label>
            <label>
              Last day
              <input name="sprintEnd" type="date" defaultValue={project?.sprint?.end} />
            </label>
          </div>
        </details>
        {!project && (
          <>
            <label>
              Start from a template
              <select value={template} onChange={(event) => setTemplate(event.target.value)}>
                <option value="">Empty project</option>
                {fits.length ? (
                  <>
                    <optgroup label={`For ${services.map(serviceName).join(", ")}`}>{choices(fits)}</optgroup>
                    <optgroup label="Others">{choices(templates.filter((item) => !fits.includes(item)))}</optgroup>
                  </>
                ) : (
                  choices(templates)
                )}
              </select>
            </label>
            {template && (
              <div className="form-grid">
                <label>
                  Work starts
                  <input name="start" type="date" defaultValue={today()} required />
                </label>
                <label>
                  Give all tasks to
                  <select name="employeeId" defaultValue={user.id}>
                    <option value={user.id}>{user.name}</option>
                    {members
                      .filter((member) => member.id !== user.id)
                      .map((member) => (
                        <option value={member.id} key={member.id}>
                          {member.name}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
            )}
            <div className="form-grid">
              <label>
                Files
                <input name="file" type="file" multiple accept={FILE_TYPES} />
              </label>
              <label>
                Link
                <input name="link" type="url" placeholder="https://" />
              </label>
            </div>
          </>
        )}
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          {project ? "Save project" : "Create project"}
        </button>
      </form>
    </Modal>
  );
}
