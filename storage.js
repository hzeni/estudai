// Camada de armazenamento do EstudAI 4.0
// Implementa a mesma interface que o app usava dentro do Claude
// (window.claude.use("db") / "downloads"), agora gravando no Supabase.

const TABLE = "docs";

function parentOf(path) {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}
function idOf(path) {
  return path.split("/").pop() || "";
}
function unwrap(v) {
  if (v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 1 && typeof v.__ts === "number") return v.__ts;
  return v;
}
function matches(data, f) {
  const a = unwrap(data ? data[f.field] : undefined);
  const b = Array.isArray(f.value) ? f.value.map(unwrap) : unwrap(f.value);
  switch (f.op) {
    case "==": case "eq": return a === b;
    case "!=": case "ne": return a !== b;
    case "<": case "lt": return a != null && a < b;
    case "<=": case "lte": return a != null && a <= b;
    case ">": case "gt": return a != null && a > b;
    case ">=": case "gte": return a != null && a >= b;
    case "in": return Array.isArray(b) && b.includes(a);
    case "not-in": return Array.isArray(b) && !b.includes(a);
    case "array-contains": return Array.isArray(a) && a.includes(b);
    default: return true;
  }
}
function snapDoc(path, row) {
  const data = row ? row.data : undefined;
  return { id: idOf(path), exists: !!row, data: () => (data === undefined ? undefined : structuredClone(data)) };
}
function snapCol(rows) {
  const docs = rows.map((r) => ({ id: idOf(r.path), data: () => structuredClone(r.data) }));
  return { docs, size: docs.length, empty: docs.length === 0 };
}

export function createDb(supabase, userId) {
  const listeners = new Set();

  async function fetchDoc(path) {
    const { data, error } = await supabase.from(TABLE).select("path,data").eq("user_id", userId).eq("path", path).maybeSingle();
    if (error) throw error;
    return data;
  }
  async function fetchCol(path, filters) {
    const rows = [];
    const page = 1000;
    for (let from = 0; ; from += page) {
      const { data, error } = await supabase.from(TABLE).select("path,data").eq("user_id", userId).eq("parent", path).order("path").range(from, from + page - 1);
      if (error) throw error;
      rows.push(...data);
      if (data.length < page) break;
    }
    return rows.filter((r) => filters.every((f) => matches(r.data, f)));
  }

  function notify(path) {
    const parent = parentOf(path);
    for (const l of listeners) {
      if ((l.kind === "doc" && l.path === path) || (l.kind === "col" && l.path === parent)) l.refresh();
    }
  }
  function refreshAll() {
    for (const l of listeners) l.refresh();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshAll();
  });
  window.addEventListener("focus", refreshAll);

  function listen(kind, path, load, cb, onErr) {
    let timer = null;
    let alive = true;
    const l = {
      kind, path,
      refresh() {
        clearTimeout(timer);
        timer = setTimeout(async () => {
          try { const v = await load(); if (alive) cb(v); }
          catch (e) { if (alive && onErr) onErr(e); }
        }, 60);
      },
    };
    listeners.add(l);
    l.refresh();
    return () => { alive = false; clearTimeout(timer); listeners.delete(l); };
  }

  function doc(path) {
    return {
      async get() { return snapDoc(path, await fetchDoc(path)); },
      async set(value) {
        const { error } = await supabase.from(TABLE).upsert(
          { user_id: userId, path, parent: parentOf(path), data: value, updated_at: new Date().toISOString() },
          { onConflict: "user_id,path" }
        );
        if (error) throw error;
        notify(path);
      },
      async delete() {
        const { error } = await supabase.from(TABLE).delete().eq("user_id", userId).eq("path", path);
        if (error) throw error;
        notify(path);
      },
      onSnapshot(cb, onErr) {
        return listen("doc", path, async () => snapDoc(path, await fetchDoc(path)), cb, onErr);
      },
    };
  }

  function collection(path, filters = []) {
    return {
      where(field, op, value) { return collection(path, [...filters, { field, op, value }]); },
      async get() { return snapCol(await fetchCol(path, filters)); },
      onSnapshot(cb, onErr) {
        return listen("col", path, async () => snapCol(await fetchCol(path, filters)), cb, onErr);
      },
    };
  }

  return { doc, collection };
}

export const downloads = {
  async save({ filename, data, mimeType }) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mimeType || "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "arquivo";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return true;
  },
};
