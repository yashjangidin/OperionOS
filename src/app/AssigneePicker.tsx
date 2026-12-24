import type { DragEvent } from "react";
import { useApp } from "./AppContext";
import type { Member } from "./types";
import { Avatar } from "./ui";

export function AssigneePicker({ selectedIds, setSelectedIds }: { selectedIds: string[]; setSelectedIds: (ids: string[]) => void }) {
  const { user, members, lookup, nameOf } = useApp();
  const active = [user, ...members.filter((member) => member.id !== user.id)];
  // Someone who left the team is still on their old tasks and must be removable.
  const left = selectedIds.filter((id) => !active.some((person) => person.id === id)).map((id) => lookup.get(id) ?? ({ id, name: nameOf(id), designation: "" } as Member));
  const people = [...active, ...left];
  const selected = people.filter((person) => selectedIds.includes(person.id));
  const available = people.filter((person) => !selectedIds.includes(person.id));
  const move = (personId: string, include: boolean) => {
    const others = selectedIds.filter((id) => id !== personId);
    setSelectedIds(include ? [...others, personId] : others);
  };
  const drop = (event: DragEvent<HTMLDivElement>, include: boolean) => {
    event.preventDefault();
    const personId = event.dataTransfer.getData("text/plain");
    if (people.some((person) => person.id === personId)) move(personId, include);
  };
  const tile = (person: Member, include: boolean) => (
    <div
      className="employee-drag-tile"
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", person.id);
        event.dataTransfer.effectAllowed = "move";
      }}
      key={person.id}
    >
      <Avatar person={person} className="person-avatar" />
      <span>
        <strong>{person.name}</strong>
        <small>{person.designation}</small>
      </span>
      <button
        type="button"
        onClick={() => move(person.id, !include)}
        aria-label={include ? `Remove ${person.name}` : `Assign ${person.name}`}
      >
        {include ? "×" : "+"}
      </button>
    </div>
  );
  return (
    <div className="assignee-drag-picker">
      <div className="assignee-drag-zone" onDragOver={(event) => event.preventDefault()} onDrop={(event) => drop(event, false)}>
        <div className="assignee-zone-head">
          <strong>Employees</strong>
          <small>Drag to assign</small>
        </div>
        {available.length ? (
          available.map((person) => tile(person, false))
        ) : (
          <p className="assignee-zone-empty">All employees selected</p>
        )}
      </div>
      <div
        className="assignee-drag-zone selected"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => drop(event, true)}
      >
        <div className="assignee-zone-head">
          <strong>Assigned</strong>
          <small>{selected.length} selected</small>
        </div>
        {selected.length ? selected.map((person) => tile(person, true)) : <p className="assignee-zone-empty">Drop employees here</p>}
      </div>
    </div>
  );
}
