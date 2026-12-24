import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteArticle, saveArticle, watchArticles } from "../services/workspace";
import { useApp } from "./AppContext";
import { go } from "./route";
import type { Article } from "./types";
import { Loading, PageHead, RichEditor, RichText, useSubmit, useWatch } from "./ui";
import { editedFields, field, newId, timeAgo } from "./utils";

export default function Articles({ id, editing }: { id: string; editing: boolean }) {
  const { who, manager, nameOf, confirm, run } = useApp();
  const { data, error } = useWatch<Article[]>((onData, onError) => watchArticles(who.ws, onData, onError), "articles");
  const [text, setText] = useState("");
  if (!data) return <Loading error={error} />;
  const article = data.find((item) => item.id === id);
  if (id && editing && manager) return <ArticleForm id={id} article={article} categories={[...new Set(data.map((item) => item.category).filter(Boolean))]} />;
  if (article)
    return (
      <>
        <p className="crumb">
          <a href="#/articles">Knowledge base</a>
        </p>
        <PageHead title={article.title} note={`${article.category ? `${article.category} · ` : ""}${nameOf(article.updatedBy)}, ${timeAgo(article.updatedAt)}`}>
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
                aria-label="Delete article"
                onClick={() =>
                  confirm("Delete article", `Delete ${article.title}? This cannot be undone.`, () => {
                    go({ page: "articles" });
                    run(deleteArticle(who, article), "Article deleted.");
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
      </>
    );
  const query = text.trim().toLowerCase();
  const shown = data.filter((item) => `${item.title} ${item.category} ${item.body}`.toLowerCase().includes(query));
  const categories = [...new Set(shown.map((item) => item.category))].sort();
  return (
    <>
      <PageHead title="Knowledge base" note={id ? "That article does not exist any more." : "How your team works, in one place."}>
        {manager && (
          <button className="primary-button" type="button" onClick={() => go({ page: "article", id: newId(), tab: "edit" })}>
            <Plus size={16} />
            New article
          </button>
        )}
      </PageHead>
      <div className="filter-bar">
        <input type="search" placeholder="Find an article" aria-label="Find an article" value={text} onChange={(event) => setText(event.target.value)} />
      </div>
      {categories.map((category) => (
        <section className="card" key={category}>
          <h3>{category || "General"}</h3>
          {shown
            .filter((item) => item.category === category)
            .map((item) => (
              <a className="line-link" href={`#/article/${item.id}`} key={item.id}>
                <span>{item.title}</span>
                <small>{timeAgo(item.updatedAt)}</small>
              </a>
            ))}
        </section>
      ))}
      {!shown.length && <div className="empty-state">{data.length ? "Nothing matches." : "No articles yet."}</div>}
    </>
  );
}

function ArticleForm({ id, article, categories }: { id: string; article?: Article; categories: string[] }) {
  const { who } = useApp();
  const [before] = useState(article); // as it was when editing began
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const title = field(form, "title");
    if (!title) throw new Error("Add a title.");
    const next = { title, category: field(form, "category"), body: field(form, "body") };
    await saveArticle(who, id, before && article ? editedFields(before, next, article) : next);
    go({ page: "article", id });
  }, "Could not save the article.");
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
            <input name="category" defaultValue={article?.category} maxLength={60} list="article-categories" />
            <datalist id="article-categories">
              {categories.map((category) => (
                <option value={category} key={category} />
              ))}
            </datalist>
          </label>
        </div>
        <RichEditor name="body" defaultValue={article?.body} placeholder="Write here. Start a line with # for a heading." rows={18} maxLength={100000} />
        {error}
        <div className="confirm-actions">
          <button className="secondary-button" type="button" onClick={() => go(article ? { page: "article", id } : { page: "articles" })}>
            Cancel
          </button>
          <button className="primary-button" type="submit" disabled={busy}>
            Save article
          </button>
        </div>
      </form>
    </section>
  );
}
