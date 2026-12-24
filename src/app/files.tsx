import { Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { addFile, deleteFile, type NewFile, watchFiles } from "../services/workspace";
import { useApp } from "./AppContext";
import type { StoredFile } from "./types";
import { Loading, useWatch } from "./ui";
import { errorText } from "./utils";

// shortcut: files live inside Firestore, so about 700 KB each; move to Firebase Storage for bigger ones.
const MAX_FILE_BYTES = 700_000;
export const FILE_TYPES = "image/*,.csv,.xls,.xlsx,.pdf,.doc,.docx,.ppt,.pptx,.txt,.zip";

function dataUrl(file: Blob, name: string) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Could not read ${name}.`));
    reader.readAsDataURL(file);
  });
}
// Phone photos are far over the limit, so big pictures are made smaller instead of refused.
async function shrink(file: File) {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = picture.width * scale;
  canvas.height = picture.height * scale;
  canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
}
export async function readUpload(file: File): Promise<NewFile> {
  let blob: Blob = file;
  if (file.size > MAX_FILE_BYTES && /^image\/(jpeg|png|webp)$/.test(file.type)) blob = (await shrink(file).catch(() => null)) ?? file;
  if (blob.size > MAX_FILE_BYTES) throw new Error(`${file.name} is too big. Files can be up to 700 KB; add bigger ones as a link.`);
  // An empty type would make a "data:" address without one, which is fine, but `kind` must not be empty.
  return { name: file.name.slice(0, 500), kind: blob.type || "file", url: await dataUrl(blob, file.name) };
}
export function readLink(value: string): NewFile {
  const link = value.trim();
  if (!/^https?:\/\/\S+$/i.test(link)) throw new Error("Links must start with https://");
  return { name: link.replace(/^https?:\/\//i, "").slice(0, 500), kind: "link", url: link.replace(/^https?/i, (scheme) => scheme.toLowerCase()) };
}

export function Files({ owner, id, canAdd, canDeleteAny }: { owner: "projects" | "tasks"; id: string; canAdd: boolean; canDeleteAny: boolean }) {
  const { who, confirm, run } = useApp();
  const { data: files, error: loadError } = useWatch<StoredFile[]>((onData, onError) => watchFiles(who.ws, owner, id, onData, onError), `${owner}/${id}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const add = async (make: () => Promise<NewFile[]>) => {
    setBusy(true);
    setError("");
    try {
      for (const file of await make()) await addFile(who, owner, id, file);
      setLink("");
    } catch (reason) {
      setError(errorText(reason, "Could not add the file."));
    } finally {
      setBusy(false);
    }
  };
  if (!files) return <Loading error={loadError} />;
  return (
    <div className="files">
      {canAdd && (
        <div className="files-add">
          <button className="add-task-button" type="button" disabled={busy} onClick={() => input.current?.click()}>
            <Plus size={16} />
            {busy ? "Adding..." : "Add files"}
          </button>
          <input
            ref={input}
            type="file"
            hidden
            multiple
            accept={FILE_TYPES}
            aria-label="Add files"
            onChange={(event) => {
              const picked = [...(event.target.files ?? [])];
              event.target.value = "";
              if (picked.length) void add(() => Promise.all(picked.map(readUpload)));
            }}
          />
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void add(async () => [readLink(link)]);
            }}
          >
            <input type="url" placeholder="or paste a link" aria-label="Link" value={link} onChange={(event) => setLink(event.target.value)} />
            <button className="add-task-button" type="submit" disabled={busy || !link}>
              Add link
            </button>
          </form>
        </div>
      )}
      {error && (
        <div className="banner error" role="alert">
          {error}
        </div>
      )}
      {files.length > 0 ? (
        <div className="media-grid">
          {files.map((file) => (
            <div className="media-card" key={file.id}>
              {file.kind.startsWith("image/") && file.url ? <img src={file.url} alt={file.name} /> : <span className="media-card-icon">{file.kind === "link" ? "↗" : "▣"}</span>}
              <strong>{file.name}</strong>
              {file.kind === "link" ? (
                <a className="media-download-button" href={file.url} target="_blank" rel="noreferrer">
                  Open
                </a>
              ) : file.url ? (
                <a className="media-download-button" href={file.url} download={file.name}>
                  Download
                </a>
              ) : (
                <small className="media-download-unavailable">Download unavailable for older upload</small>
              )}
              {(canDeleteAny || file.by === who.id) && (
                <button
                  className="media-delete"
                  type="button"
                  aria-label={`Delete ${file.name}`}
                  onClick={() => confirm("Delete file", `Delete ${file.name}?`, () => run(deleteFile(who, owner, id, file.id), "File deleted."))}
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        owner === "projects" && <div className="empty-state">No files in this project yet.</div>
      )}
    </div>
  );
}
