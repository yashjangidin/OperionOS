// Small Firestore REST client for the seed and the migration. No extra packages.
//   emulator: connect("demo-operionos", "http://127.0.0.1:8085", "owner")
//   live:     connect("operionos", "https://firestore.googleapis.com", <access token>)
const encode = (v) =>
  v === null || v === undefined ? { nullValue: null }
  : typeof v === "boolean" ? { booleanValue: v }
  : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : v instanceof Date ? { timestampValue: v.toISOString() }
  : Array.isArray(v) ? { arrayValue: { values: v.map(encode) } }
  : typeof v === "object" ? { mapValue: { fields: encodeFields(v) } }
  : { stringValue: String(v) };
const encodeFields = (data) => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, encode(v)]));
const decode = (v) =>
  "integerValue" in v ? Number(v.integerValue)
  : "arrayValue" in v ? (v.arrayValue.values ?? []).map(decode)
  : "mapValue" in v ? decodeFields(v.mapValue.fields)
  : "nullValue" in v ? null
  : Object.values(v)[0];
const decodeFields = (fields = {}) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decode(v)]));

export function connect(project, host, token) {
  const root = `projects/${project}/databases/(default)/documents`;
  const call = async (method, path, body) => {
    const response = await fetch(`${host}/v1/${root}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "x-goog-user-project": project },
      body: body && JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
    return response.json();
  };
  return {
    // [{ id, data, updateTime }]
    async list(path) {
      const docs = [];
      let pageToken = "";
      do {
        const page = await call("GET", `/${path}?pageSize=300&pageToken=${encodeURIComponent(pageToken)}`);
        docs.push(...(page.documents ?? []));
        pageToken = page.nextPageToken ?? "";
      } while (pageToken);
      return docs.map((d) => ({ id: d.name.split("/").pop(), data: decodeFields(d.fields), updateTime: d.updateTime }));
    },
    set: (path, data) => ({ update: { name: `${root}/${path}`, fields: encodeFields(data) } }),
    // Changes only these fields; a field listed in `remove` is deleted. Fails if the document changed since updateTime.
    patch: (path, data, remove, updateTime) => ({
      update: { name: `${root}/${path}`, fields: encodeFields(data) },
      updateMask: { fieldPaths: [...Object.keys(data), ...remove] },
      currentDocument: { updateTime },
    }),
    // Which of these paths have no document, up to 300 at once.
    async missing(paths) {
      const answers = await call("POST", ":batchGet", { documents: paths.map((path) => `${root}/${path}`), mask: { fieldPaths: ["none"] } });
      return answers.filter((answer) => answer.missing).map((answer) => answer.missing.slice(root.length + 1));
    },
    // All or nothing, up to 500 writes.
    commit: (writes) => call("POST", ":commit", { writes }),
  };
}
