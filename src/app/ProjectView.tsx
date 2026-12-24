import { Plus } from "lucide-react";
import { useState } from "react";
import { createProject, saveTemplate, updateProject } from "../services/workspace";
import { addTasks } from "./actions";
import { useApp } from "./AppContext";
import { Star } from "./pickers";
import { go, routeHash } from "./route";
import { copyTasks } from "./TaskTable";
import type { Project } from "./types";
import { Menu, Meter, Modal, ProjectDot, RichText, useSubmit } from "./ui";
import { useProgress } from "./useProgress";
import { field, formatDate, newId, templateFromTasks } from "./utils";
import { TaskViews } from "./views";

export function ProjectView({ project, tab }: { project: Project; tab: string }) {
  const app = useApp();
  const { who, manager, owner, clients, spaces, tasks: allTasks, open, run, confirm, saveSections, askDeleteProject } = app;
  const [adding, setAdding] = useState(false);
  const tasks = allTasks.filter((task) => !task.isPrivate && task.projectId === project.id);
  const { done, total } = useProgress([project])(project.id);
  const client = clients.find((item) => item.id === project.clientId);
  const space = spaces.find((item) => item.id === project.spaceId);
  const folder = space?.folders.find((item) => item.id === project.folderId);
  const { sprint } = project;
  const copy = async () => {
    const { id: _id, createdAt: _createdAt, archived: _archived, ...details } = project;
    const { id } = await createProject(who, { ...details, name: `${project.name} (copy)`.slice(0, 120) }, [], () => []);
    await addTasks(app, copyTasks(app, tasks, { projectId: id }));
    go({ page: "project", id });
  };
  return (
    <>
      {space && (
        <p className="crumb">
          <a href={routeHash({ page: "space", id: space.id })}>{space.name}</a>
          {folder && ` / ${folder.name}`}
        </p>
      )}
      <div className="project-top">
        <ProjectDot project={project} size="large" />
        <div>
          <h2>{project.name}</h2>
          <p className="muted">
            {client ? <a href={routeHash({ page: "client", id: client.id })}>{client.name}</a> : project.clientName}
            {project.clientName && " · "}
            {[`${done} of ${total} done`, project.dueDate && `due ${formatDate(project.dueDate)}`, sprint && `sprint ${formatDate(sprint.start)} to ${formatDate(sprint.end)}`, project.archived && "archived"].filter(Boolean).join(" · ")}
          </p>
          <Meter value={total ? done / total : 0} label="Project progress" />
        </div>
        <div className="page-actions">
          <Star id={`project/${project.id}`} name={project.name} />
          {manager && (
            <>
              <button className="primary-button" type="button" onClick={() => open({ kind: "task", projectId: project.id })}>
                <Plus size={16} />
                Add task
              </button>
              <Menu label="Project actions">
                <button type="button" onClick={() => open({ kind: "project", project })}>
                  Edit project
                </button>
                <button type="button" onClick={() => open({ kind: "stages", project })}>
                  Statuses
                </button>
                <button type="button" onClick={() => open({ kind: "fields", projectId: project.id })}>
                  Custom fields
                </button>
                <button type="button" onClick={() => open({ kind: "import", project })}>
                  Import tasks from CSV
                </button>
                <button type="button" onClick={() => run(copy(), "Project copied.")}>
                  Duplicate
                </button>
                <button
                  type="button"
                  disabled={!tasks.length}
                  onClick={() => run(saveTemplate(who, { id: newId(), name: project.name, description: project.description.slice(0, 1000), tasks: templateFromTasks(tasks), createdAt: Date.now() }), "Saved in Templates.")}
                >
                  Save as template
                </button>
                <button
                  type="button"
                  onClick={() =>
                    run(
                      updateProject(who, project.id, { archived: !project.archived }, `${project.archived ? "Restored" : "Archived"} the project "${project.name}"`),
                      project.archived ? "Project restored." : "Project archived. Find it under Projects.",
                    )
                  }
                >
                  {project.archived ? "Restore" : "Archive"}
                </button>
                {owner && (
                  <button className="delete-project-button" type="button" onClick={() => askDeleteProject(project)}>
                    Delete project
                  </button>
                )}
              </Menu>
            </>
          )}
        </div>
      </div>
      {project.description && (
        <div className="project-about">
          <RichText text={project.description} />
        </div>
      )}
      <TaskViews
        page="project"
        id={project.id}
        tab={tab}
        tasks={tasks}
        projects={[project]}
        project={project}
        onDeleteSection={
          manager
            ? (section) => confirm("Delete section", `Delete ${section.name}? Its tasks move to the first section.`, () => saveSections(project, project.sections.filter((item) => item.id !== section.id)))
            : undefined
        }
      >
        {manager && (
          <button className="add-section-button" type="button" onClick={() => setAdding(true)}>
            <Plus size={17} />
            Add section
          </button>
        )}
      </TaskViews>
      {adding && (
        <Modal title="Add section" onClose={() => setAdding(false)}>
          <SectionForm project={project} onDone={() => setAdding(false)} />
        </Modal>
      )}
    </>
  );
}

function SectionForm({ project, onDone }: { project: Project; onDone: () => void }) {
  const { who } = useApp();
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "sectionName");
    if (!name) throw new Error("Add a name.");
    await updateProject(who, project.id, { sections: [...project.sections, { id: newId(), name }] });
    onDone();
  }, "Could not add the section.");
  return (
    <form className="stack" onSubmit={onSubmit}>
      <input name="sectionName" placeholder="Section name" aria-label="Section name" maxLength={80} required />
      {error}
      <button className="primary-button" type="submit" disabled={busy || project.sections.length >= 50}>
        Add section
      </button>
    </form>
  );
}
