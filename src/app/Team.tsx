import { Mail, MessageCircle, MessagesSquare, Plus, Settings2, UserPlus } from "lucide-react";
import { useState } from "react";
import { updateMember, watchDays } from "../services/workspace";
import { chatWith } from "./actions";
import { useApp } from "./AppContext";
import { TeamDay } from "./Day";
import { DueList } from "./Home";
import { go, routeHash } from "./route";
import type { Day, Member, Role } from "./types";
import { Avatar, Loading, Menu, onBlank, PageHead, useSubmit, useWatch } from "./ui";
import { field, formatDate, isOverdue, memberUpdate, plural, today } from "./utils";

const accessOf = (member: Member) => (member.role === "employer" ? "Owner" : member.role === "admin" ? "Admin" : "Team");

// What the owner can do with a person; the same on the list and on the person's page.
function useManage() {
  const { who, tasks, confirm, run } = useApp();
  return {
    role: (member: Member, role: Role) => run(updateMember(who, member.email, { role }, `Gave ${member.name} ${role === "admin" ? "admin" : "team"} access`), `${member.name} updated.`),
    pause: (member: Member) =>
      confirm("Pause access", `Pause ${member.name}? They cannot open OperionOS until you give access back. Their login, tasks and chats stay.`, () =>
        run(updateMember(who, member.email, { active: false }, `Paused the access of ${member.name}`), `${member.name} paused.`),
      ),
    restore: (member: Member) => run(updateMember(who, member.email, { active: true }, `Gave ${member.name} access again`), `${member.name} is back. Their old password still works.`),
    remove: (member: Member) => {
      const left = tasks.filter((task) => task.status !== "completed" && task.employeeIds.includes(member.id)).length;
      confirm(
        "Delete employee",
        `Delete ${member.name} and their login? They lose access, chat and notifications now, and the login is erased when they next open OperionOS. ${left ? `${plural(left, "open task")} will need someone else. ` : ""}Finished work and messages stay under their name. This cannot be undone.`,
        () => run(updateMember(who, member.email, { active: false, deleted: true }, `Deleted ${member.name} (${member.email}) and their login`).then(() => go({ page: "team" })), `${member.name} deleted.`),
      );
    },
  };
}

export default function Team({ id }: { id: string }) {
  const { lookup, manager } = useApp();
  if (!id) return <List />;
  const member = lookup.get(id);
  return member ? <Person member={member} /> : <div className="empty-state">This person is not in your team. {manager && <a href="#/team">See the team</a>}</div>;
}

function List() {
  const { who, owner, members, people, tasks, open } = useApp();
  const manage = useManage();
  const paused = people.filter((person) => person.active === false && !person.deleted && person.role !== "employer").sort((a, b) => a.name.localeCompare(b.name));
  const [date, setDate] = useState(today);
  const { data: days, error } = useWatch<Day[]>((onData, onError) => watchDays(who, true, date, onData, onError), date);
  return (
    <>
      <PageHead title="Team" note={plural(members.length, "member")}>
        {owner && (
          <button className="primary-button" type="button" onClick={() => open({ kind: "invite" })}>
            <UserPlus size={16} />
            Add employee
          </button>
        )}
      </PageHead>
      {members.length || paused.length ? (
        <ul className="card people-list">
          {[...members, ...paused].map((member) => {
            const own = tasks.filter((task) => task.status !== "completed" && task.employeeIds.includes(member.id));
            const late = own.filter(isOverdue).length;
            const off = member.active === false;
            return (
              <li key={member.id} onClick={onBlank(() => go({ page: "team", id: member.id }))}>
                <Avatar person={member} className="person-avatar" />
                <div>
                  <a href={routeHash({ page: "team", id: member.id })}>{member.name}</a>
                  <small>{member.designation}</small>
                  <small>
                    {plural(own.length, "open task")}
                    {late > 0 && <span className="overdue"> · {late} late</span>}
                  </small>
                </div>
                {off ? <span className="chip high">Paused</span> : <span className="chip">{accessOf(member)}</span>}
                <Menu label={`Options for ${member.name}`}>
                  <button type="button" onClick={() => go({ page: "team", id: member.id })}>
                    Open page
                  </button>
                  {!off && (
                    <button type="button" onClick={() => open({ kind: "task", projectId: undefined, employeeIds: [member.id] })}>
                      Give task
                    </button>
                  )}
                  {owner && !off && (
                    <>
                      <button type="button" onClick={() => open({ kind: "login", member })}>
                        Send login mail
                      </button>
                      <button type="button" onClick={() => manage.pause(member)}>
                        Pause access
                      </button>
                    </>
                  )}
                  {owner && off && (
                    <button type="button" onClick={() => manage.restore(member)}>
                      Give access back
                    </button>
                  )}
                  {owner && (
                    <button className="delete-project-button" type="button" onClick={() => manage.remove(member)}>
                      Delete employee
                    </button>
                  )}
                </Menu>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="empty-state">No team members yet.</div>
      )}
      {members.length > 0 && (
        <section className="card">
          <div className="dash-head">
            <h3>{date === today() ? "Today" : formatDate(date)}</h3>
            <input type="date" aria-label="Day" value={date} max={today()} onChange={(event) => event.target.value && setDate(event.target.value)} />
          </div>
          {days ? <TeamDay days={days} date={date} /> : <Loading error={error} />}
        </section>
      )}
      <p className="muted">
        Team: sees own tasks. Admin: sees and gives out all shared work. Only the owner can add or delete people and change access.{" "}
        <button className="link-button" type="button" onClick={() => go({ page: "reports" })}>
          See workload report
        </button>
      </p>
    </>
  );
}

// One person: how to reach them, how they are doing, every task, and for the owner their access.
function Person({ member }: { member: Member }) {
  const app = useApp();
  const { user, manager, owner, tasks, days, loadOlder, open, run } = app;
  const mine = tasks.filter((task) => task.employeeIds.includes(member.id));
  const left = mine.filter((task) => task.status !== "completed");
  const here = member.active !== false;
  const managed = owner && !member.deleted && member.role !== "employer";
  const numbers: [string, number][] = [
    ["Open", left.length],
    ["Overdue", left.filter(isOverdue).length],
    ["In review", left.filter((task) => task.status === "review").length],
    ["Completed", mine.length - left.length],
  ];
  return (
    <>
      {manager && (
        <p className="crumb">
          <a href="#/team">Team</a>
        </p>
      )}
      <PageHead title={member.name} note={[member.designation, accessOf(member), member.deleted ? "Deleted" : !here && "Paused"].filter(Boolean).join(" · ")}>
        {here && manager && (
          <button className="primary-button" type="button" onClick={() => open({ kind: "task", projectId: undefined, employeeIds: [member.id] })}>
            <Plus size={16} />
            Give task
          </button>
        )}
        {here && member.id !== user.id && (
          <button className="secondary-button" type="button" onClick={() => run(chatWith(app, member.id).then((id) => go({ page: "chat", id })))}>
            <MessagesSquare size={16} />
            Chat
          </button>
        )}
        {here && manager && member.id !== user.id && (
          <button className="secondary-button" type="button" onClick={() => open({ kind: "message", title: `Tasks for ${member.name}`, phone: member.phone ?? "", text: memberUpdate(member, tasks) })}>
            <MessageCircle size={16} />
            WhatsApp tasks
          </button>
        )}
        {managed && (
          <button className="secondary-button" type="button" onClick={() => document.getElementById("manage")?.scrollIntoView({ behavior: "smooth" })}>
            <Settings2 size={16} />
            Manage
          </button>
        )}
      </PageHead>
      <dl className="stats">
        {numbers.map(([label, count]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{count}</dd>
          </div>
        ))}
      </dl>
      {here && manager && member.role !== "employer" && member.id !== user.id && days && (
        <section className="card">
          <h3>Today</h3>
          <TeamDay days={days} date={today()} only={member.id} />
        </section>
      )}
      <h3>Tasks</h3>
      {!manager && member.id !== user.id && <p className="muted">Only the tasks you share.</p>}
      {manager && loadOlder && (
        <p className="muted">
          Completed shows the newest ones.{" "}
          <button className="link-button" type="button" onClick={loadOlder}>
            Load older ones
          </button>
        </p>
      )}
      <DueList tasks={mine} />
      {managed ? (
        <Manage member={member} />
      ) : (
        <section className="card">
          <h3>Contact</h3>
          <p className="contact-lines">
            <a href={`mailto:${member.email}`}>{member.email}</a>
            {member.phone && <a href={`tel:${member.phone.replace(/[^+\d]/g, "")}`}>{member.phone}</a>}
          </p>
        </section>
      )}
    </>
  );
}

function Manage({ member }: { member: Member }) {
  const { who, open } = useApp();
  const manage = useManage();
  const here = member.active !== false;
  const [saved, setSaved] = useState(false);
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    setSaved(false);
    const name = field(form, "name");
    if (!name) throw new Error("Add a name.");
    await updateMember(who, member.email, { name, designation: field(form, "designation"), phone: field(form, "phone") }, `Changed the details of ${name}`);
    setSaved(true);
  }, "Could not save.");
  return (
    <div className="two-columns" id="manage">
      <section className="card">
        <h3>Details</h3>
        <form className="stack" onSubmit={onSubmit}>
          <label>
            Name
            <input name="name" defaultValue={member.name} maxLength={100} required />
          </label>
          <label>
            Designation
            <input name="designation" defaultValue={member.designation} maxLength={100} />
          </label>
          <label>
            WhatsApp number, with country code
            <input name="phone" type="tel" defaultValue={member.phone} maxLength={30} />
          </label>
          <a href={`mailto:${member.email}`}>{member.email}</a>
          {error}
          {saved && <p role="status">Saved.</p>}
          <button className="primary-button" type="submit" disabled={busy}>
            Save
          </button>
        </form>
      </section>
      <section className="card">
        <h3>Access</h3>
        <div className="stack">
          {here ? (
            <>
              <label>
                What {member.name} can see
                <select value={member.role} onChange={(event) => manage.role(member, event.target.value as Role)}>
                  <option value="employee">Team: own tasks only</option>
                  <option value="admin">Admin: all shared work</option>
                </select>
              </label>
              <button className="secondary-button" type="button" onClick={() => open({ kind: "login", member })}>
                <Mail size={16} />
                Send login mail
              </button>
              <button className="secondary-button" type="button" onClick={() => manage.pause(member)}>
                Pause access
              </button>
            </>
          ) : (
            <>
              <p className="muted">Paused: {member.name} cannot open OperionOS.</p>
              <button className="primary-button" type="button" onClick={() => manage.restore(member)}>
                Give access back
              </button>
            </>
          )}
          <button className="secondary-button danger" type="button" onClick={() => manage.remove(member)}>
            Delete employee
          </button>
        </div>
      </section>
    </div>
  );
}
