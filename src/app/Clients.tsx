import { MessageCircle, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { deleteClient, saveClient } from "../services/workspace";
import { useApp } from "./AppContext";
import { type DialogProps, RowsField } from "./Dialogs";
import { Onboarding, ServicePicks } from "./Onboarding";
import { answered, serviceName } from "./questions.ts";
import { go } from "./route";
import { TaskTable } from "./TaskTable";
import type { Client, ClientStatus } from "./types";
import { Meter, Modal, PageHead, RichEditor, RichText, useSubmit } from "./ui";
import { uninformed } from "./nudge";
import { useProgress } from "./useProgress";
import { clientUpdate, editedFields, field, formatDate, isOverdue, isoDay, newId, plural, safeUrl, sortByDueDate } from "./utils";

const STATUS: Record<ClientStatus, string> = { onboarding: "Onboarding", active: "Active", paused: "Paused", ended: "Ended" };

export default function Clients({ id }: { id: string }) {
  const { clients, projects, tasks, open } = useApp();
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const client = clients.find((item) => item.id === id);
  if (client) return <ClientPage client={client} />;
  const query = text.trim().toLowerCase();
  const waiting = uninformed(clients, projects, tasks);
  const shown = clients.filter(
    (item) =>
      (!status || item.status === status) &&
      [item.name, item.contactName, item.email, item.phone, ...(item.services ?? []).map(serviceName), ...Object.values(item.brief ?? {}), ...item.fields.map((row) => `${row.label} ${row.value}`)].join(" ").toLowerCase().includes(query),
  );
  return (
    <>
      <PageHead title="Clients" note={id ? "This client does not exist any more." : plural(clients.length, "client")}>
        <button className="primary-button" type="button" onClick={() => open({ kind: "client" })}>
          <Plus size={16} />
          Add client
        </button>
      </PageHead>
      <div className="filter-bar">
        <input type="search" placeholder="Find a client" aria-label="Find a client" value={text} onChange={(event) => setText(event.target.value)} />
        <select aria-label="Client status" value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">All</option>
          {Object.entries(STATUS).map(([value, label]) => (
            <option value={value} key={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {shown.length ? (
        <div className="card-grid">
          {shown.map((item) => {
            const own = projects.filter((project) => project.clientId === item.id && !project.archived);
            const openTasks = tasks.filter((task) => task.status !== "completed" && own.some((project) => project.id === task.projectId));
            return (
              <a className="item-card" href={`#/client/${item.id}`} key={item.id}>
                <span className="chip">{STATUS[item.status]}</span>
                <strong>{item.name}</strong>
                <small>{[item.contactName, plural(own.length, "project"), `${openTasks.length} open`].filter(Boolean).join(" · ")}</small>
                {item.status === "onboarding" && <small>{`Onboarding: ${answered(item).done} of ${answered(item).total} answered`}</small>}
                {waiting.includes(item) && <small className="overdue">{item.informedAt ? `Last update ${formatDate(isoDay(new Date(item.informedAt)))}` : "No update sent yet"}</small>}
              </a>
            );
          })}
        </div>
      ) : (
        <div className="empty-state">{clients.length ? "No client matches." : "No clients yet. Add the first one."}</div>
      )}
    </>
  );
}

function ClientPage({ client }: { client: Client }) {
  const { who, owner, workspace, projects, tasks, open, confirm, run } = useApp();
  const own = projects.filter((project) => project.clientId === client.id);
  const work = tasks.filter((task) => !task.isPrivate && own.some((project) => project.id === task.projectId));
  const openTasks = sortByDueDate(work.filter((task) => task.status !== "completed"));
  const progress = useProgress(own);
  const website = safeUrl(client.website);
  const onboarding = <Onboarding client={client} key={client.id} />;
  return (
    <>
      <p className="crumb">
        <a href="#/clients">Clients</a>
      </p>
      <PageHead title={client.name} note={[STATUS[client.status], client.informedAt && `last update ${formatDate(isoDay(new Date(client.informedAt)))}`].filter(Boolean).join(", ")}>
        <button className="secondary-button" type="button" onClick={() => open({ kind: "message", title: `Update for ${client.name}`, phone: client.phone, text: clientUpdate(client, work, workspace.companyName), clientId: client.id })}>
          <MessageCircle size={16} />
          WhatsApp update
        </button>
        <button className="secondary-button" type="button" onClick={() => open({ kind: "client", client })}>
          <Pencil size={16} />
          Edit
        </button>
        <button className="primary-button" type="button" onClick={() => open({ kind: "project", clientId: client.id })}>
          <Plus size={16} />
          New project
        </button>
      </PageHead>
      {client.status === "onboarding" && onboarding}
      <div className="two-columns">
        <section className="card">
          <h3>Details</h3>
          <dl className="facts">
            {client.contactName && (
              <>
                <dt>Contact</dt>
                <dd>{client.contactName}</dd>
              </>
            )}
            {client.email && (
              <>
                <dt>Email</dt>
                <dd>
                  <a href={`mailto:${encodeURIComponent(client.email)}`}>{client.email}</a>
                </dd>
              </>
            )}
            {client.phone && (
              <>
                <dt>Phone</dt>
                <dd>
                  <a href={`tel:${client.phone.replace(/[^\d+]/g, "")}`}>{client.phone}</a>
                </dd>
              </>
            )}
            {client.website && (
              <>
                <dt>Website</dt>
                <dd>{website ? <a href={website} target="_blank" rel="noreferrer">{client.website}</a> : client.website}</dd>
              </>
            )}
            {client.fields.map((row, index) => (
              <div className="fact-row" key={index}>
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
            {client.links.map((row, index) => {
              const url = safeUrl(row.url);
              return (
                <div className="fact-row" key={index}>
                  <dt>{row.label || "Link"}</dt>
                  <dd>{url ? <a href={url} target="_blank" rel="noreferrer">{row.url}</a> : row.url}</dd>
                </div>
              );
            })}
          </dl>
          {client.notes && (
            <>
              <h3>Notes</h3>
              <RichText text={client.notes} />
            </>
          )}
        </section>
        <section className="card">
          <h3>Access</h3>
          {client.access.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Service</th>
                    <th>Username</th>
                    <th>Password is kept in</th>
                  </tr>
                </thead>
                <tbody>
                  {client.access.map((row, index) => (
                    <tr key={index}>
                      <td>{row.label}</td>
                      <td data-label="Username">{row.username}</td>
                      <td data-label="Password is in">{row.kept}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">No access details yet.</p>
          )}
          <h3>Projects</h3>
          {own.length ? (
            own.map((project) => {
              const { done, total } = progress(project.id);
              return (
                <a className="line-link" href={`#/project/${project.id}`} key={project.id}>
                  <span>
                    {project.name}
                    <small>{`${done} of ${total} done${project.archived ? ", archived" : ""}`}</small>
                  </span>
                  <Meter value={total ? done / total : 0} label={`${project.name} progress`} />
                </a>
              );
            })
          ) : (
            <p className="muted">No projects for this client yet.</p>
          )}
        </section>
      </div>
      {client.status !== "onboarding" && onboarding}
      <section className="card">
        <TaskTable showProject groups={[{ id: "open", name: `Open work, ${openTasks.filter(isOverdue).length} overdue`, tasks: openTasks, empty: "Nothing open." }]} />
      </section>
      {owner && (
        <button
          className="link-button danger"
          type="button"
          onClick={() =>
            confirm("Delete client", `Delete ${client.name} and its details? Its projects stay, without a client. This cannot be undone.`, () => {
              go({ page: "clients" });
              run(deleteClient(who, client, own.map((project) => project.id)), "Client deleted.");
            })
          }
        >
          Delete client
        </button>
      )}
    </>
  );
}

const tidy = <T extends Record<string, string>>(rows: T[]) => rows.filter((row) => Object.values(row).some((value) => value.trim()));

export function ClientDialog({ client, onClose, onDone }: DialogProps & { client?: Client }) {
  const { who, projects, clients } = useApp();
  const [links, setLinks] = useState(client?.links ?? []);
  const [access, setAccess] = useState(client?.access ?? []);
  const [fields, setFields] = useState(client?.fields ?? []);
  const [services, setServices] = useState<string[]>([]);
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const name = field(form, "name");
    if (!name) throw new Error("Add the client's name.");
    const next: Client = {
      id: client?.id ?? newId(),
      name,
      contactName: field(form, "contactName"),
      email: field(form, "email"),
      phone: field(form, "phone"),
      website: field(form, "website"),
      status: field(form, "status") as ClientStatus,
      notes: field(form, "notes"),
      links: tidy(links),
      access: tidy(access),
      fields: tidy(fields),
      ...(client ? {} : { services }), // later they are changed on the client's page
      createdAt: client?.createdAt ?? Date.now(),
    };
    await saveClient(who, next, projects.filter((project) => project.clientId === next.id && project.clientName !== name).map((project) => project.id), client && editedFields(client, next, clients.find((item) => item.id === client.id) ?? client));
    onDone(client ? "Client saved." : `${name} added.`);
    go({ page: "client", id: next.id });
  }, "Could not save the client.");
  return (
    <Modal title={client ? "Edit client" : "Add client"} subtitle="Only managers can see client details." onClose={onClose} className="wide">
      <form className="stack" onSubmit={onSubmit}>
        <div className="form-grid">
          <label>
            Client name
            <input name="name" defaultValue={client?.name} maxLength={120} required />
          </label>
          <label>
            Status
            <select name="status" defaultValue={client?.status ?? "onboarding"}>
              {Object.entries(STATUS).map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Contact person
            <input name="contactName" defaultValue={client?.contactName} maxLength={100} />
          </label>
          <label>
            Email
            <input name="email" type="email" defaultValue={client?.email} maxLength={200} />
          </label>
          <label>
            WhatsApp number, with country code
            <input name="phone" type="tel" defaultValue={client?.phone} maxLength={30} />
          </label>
          <label>
            Website
            <input name="website" defaultValue={client?.website} placeholder="example.com" maxLength={500} />
          </label>
        </div>
        {!client && (
          <fieldset>
            <legend>What do you do for them?</legend>
            <ServicePicks chosen={services} onChange={setServices} />
          </fieldset>
        )}
        <RichEditor name="notes" defaultValue={client?.notes} placeholder="Notes: what they do, keywords, business hours, what they care about" rows={5} maxLength={20000} />
        <RowsField title="Links" columns={[{ key: "label", label: "Instagram" }, { key: "url", label: "https://" }]} rows={links} onChange={setLinks} />
        <RowsField title="Your own fields" columns={[{ key: "label", label: "Field" }, { key: "value", label: "Value" }]} rows={fields} onChange={setFields} />
        <RowsField
          title="Access"
          columns={[
            { key: "label", label: "Service" },
            { key: "username", label: "Username" },
            { key: "kept", label: "Password is kept in" },
          ]}
          rows={access}
          onChange={setAccess}
        />
        <p className="muted">Never type passwords here. Keep them in a password manager such as Bitwarden and write its name above.</p>
        {error}
        <button className="primary-button" type="submit" disabled={busy}>
          Save client
        </button>
      </form>
    </Modal>
  );
}
