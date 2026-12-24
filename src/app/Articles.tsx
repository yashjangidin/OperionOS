import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteArticle, saveArticle, watchArticles } from "../services/workspace";
import { useApp } from "./AppContext";
import { go, routeHash } from "./route";
import type { Article, Project } from "./types";
import { Loading, PageHead, RichEditor, RichText, useSubmit, useWatch } from "./ui";
import { editedFields, field, newId, timeAgo } from "./utils";

export default function Articles({ id, editing }: { id: string; editing: boolean }) {
  const { who, manager, projects, nameOf, confirm, run } = useApp();
  const { data, error } = useWatch<Article[]>((onData, onError) => watchArticles(who.ws, onData, onError), "articles");
  const [text, setText] = useState("");
  if (!data) return <Loading error={error} />;
  const article = data.find((item) => item.id === id);
  if (id && editing && manager) return <ArticleForm id={id} article={article} all={data} projects={projects} key={id} />;
  const under = (parentId: string) => data.filter((item) => item.parentId === parentId).sort((a, b) => a.title.localeCompare(b.title));
  // A page whose parent was deleted shows at the top again.
  const isTop = (item: Article) => !data.some((other) => other.id === item.parentId);
  const addButton = (label: string, parentId = "") => (
    <button className={parentId ? "secondary-button" : "primary-button"} type="button" onClick={() => go({ page: "article", id: newId(), tab: parentId ? `edit-${parentId}` : "edit" })}>
      <Plus size={16} />
      {label}
    </button>
  );
  const pages = under(id);
  const project = projects.find((item) => item.id === article?.projectId);
  if (article)
    return (
      <>
        <p className="crumb">
          <a href="#/articles">Docs</a>
          {above(article, data).map((item) => (
            <span key={item.id}>
              {" / "}
              <a href={`#/article/${item.id}`}>{item.title}</a>
            </span>
          ))}
        </p>
        <PageHead title={article.title} note={`${article.category ? `${article.category} · ` : ""}${nameOf(article.updatedBy)}, ${timeAgo(article.updatedAt)}`}>
          {project && (
            <a className="chip" href={routeHash({ page: "project", id: project.id })}>
              {project.name}
            </a>
          )}
          {manager && (
            <>
              <a className="secondary-button" href={`#/article/${id}/edit`}>
                <Pencil size={16} />
                Edit
              </a>
              <button
                className="icon-button"
                type="button"
                title="Delete"
                aria-label="Delete doc"
                onClick={() =>
                  confirm("Delete doc", `Delete ${article.title}? ${pages.length ? "The pages inside it stay and move up. " : ""}This cannot be undone.`, () => {
                    go({ page: "articles" });
                    run(deleteArticle(who, article), "Doc deleted.");
                  })
                }
              >
                <Trash2 size={16} />
              </button>
            </>
          )}
        </PageHead>
        <section className="card article">
          <RichText text={article.body} />
        </section>
        {(pages.length > 0 || manager) && <h3>Pages inside</h3>}
        {pages.length > 0 && (
          <section className="card">
            {pages.map((item) => (
              <a className="line-link" href={`#/article/${item.id}`} key={item.id}>
                <span>{item.title}</span>
                <small>{timeAgo(item.updatedAt)}</small>
              </a>
            ))}
          </section>
        )}
        {manager && addButton("Add a page inside", id)}
      </>
    );
  const query = text.trim().toLowerCase();
  const shown = data.filter((item) => `${item.title} ${item.category} ${item.body}`.toLowerCase().includes(query));
  // While searching, every hit shows on its own; otherwise pages sit under their parent.
  const tops = query ? shown : shown.filter(isTop);
  const categories = [...new Set(tops.map((item) => item.category))].sort();
  const line = (item: Article, depth: number, seen: string[] = []): React.ReactNode[] => [
    <a className="line-link" href={`#/article/${item.id}`} style={{ paddingLeft: 10 + depth * 24 }} key={item.id}>
      <span>{item.title}</span>
      <small>{timeAgo(item.updatedAt)}</small>
    </a>,
    ...(query ? [] : under(item.id).filter((child) => !seen.includes(child.id)).flatMap((child) => line(child, depth + 1, [...seen, item.id]))),
  ];
  return (
    <>
      <PageHead title="Docs" note={id ? "That doc does not exist any more." : "How your team works, in one place."}>
        {manager && addButton("New doc")}
      </PageHead>
      <div className="filter-bar">
        <input type="search" placeholder="Find a doc" aria-label="Find a doc" value={text} onChange={(event) => setText(event.target.value)} />
      </div>
      {categories.map((category) => (
        <section className="card" key={category}>
          <h3>{category || "General"}</h3>
          {tops.filter((item) => item.category === category).flatMap((item) => line(item, 0))}
        </section>
      ))}
      {!shown.length && <div className="empty-state">{data.length ? "Nothing matches." : "No docs yet."}</div>}
    </>
  );
}

// The pages above this one, from the top. A page can never end up inside itself.
function above(article: Article, all: Article[]) {
  const path: Article[] = [];
  for (let next = all.find((item) => item.id === article.parentId); next && next !== article && !path.includes(next); next = all.find((item) => item.id === path[0].parentId)) path.unshift(next);
  return path;
}

function ArticleForm({ id, article, all, projects }: { id: string; article?: Article; all: Article[]; projects: Project[] }) {
  const { who } = useApp();
  const categories = [...new Set(all.map((item) => item.category).filter(Boolean))];
  const parentId = article?.parentId ?? window.location.hash.match(/\/edit-([^/?]+)/)?.[1] ?? "";
  const parents = all.filter((item) => item.id !== id && !above(item, all).some((other) => other.id === id));
  const [before] = useState(article); // as it was when editing began
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const title = field(form, "title");
    if (!title) throw new Error("Add a title.");
    const next = { title, category: field(form, "category"), body: field(form, "body"), parentId: field(form, "parentId"), projectId: field(form, "projectId") };
    await saveArticle(who, id, before && article ? editedFields(before, next, article) : next);
    go({ page: "article", id });
  }, "Could not save the doc.");
  return (
    <section className="card">
      <form className="stack" onSubmit={onSubmit}>
        <div className="form-grid">
          <label>
            Title
            <input name="title" defaultValue={article?.title} maxLength={200} required />
          </label>
          <label>
            Category
            <input name="category" defaultValue={article?.category ?? all.find((item) => item.id === parentId)?.category} maxLength={60} list="article-categories" />
            <datalist id="article-categories">
              {categories.map((category) => (
                <option value={category} key={category} />
              ))}
            </datalist>
          </label>
          <label>
            Inside
            <select name="parentId" defaultValue={parents.some((item) => item.id === parentId) ? parentId : ""}>
              <option value="">On its own</option>
              {parents.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Project
            <select name="projectId" defaultValue={projects.some((item) => item.id === article?.projectId) ? article?.projectId : ""}>
              <option value="">No project</option>
              {projects.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <RichEditor name="body" defaultValue={article?.body} placeholder="Write here. Start a line with # for a heading." rows={18} maxLength={100000} />
        {error}
        <div className="confirm-actions">
          <button className="secondary-button" type="button" onClick={() => go(article ? { page: "article", id } : { page: "articles" })}>
            Cancel
          </button>
          <button className="primary-button" type="submit" disabled={busy}>
            Save doc
          </button>
        </div>
      </form>
    </section>
  );
}
