// Local-First Database Engine Client (IPC wrappers, debounced persistence, date & color helpers).

export const COLOR_KEYS = [
  { id: "gray", label: "Cinza" },
  { id: "brown", label: "Marrom" },
  { id: "orange", label: "Laranja" },
  { id: "yellow", label: "Amarelo" },
  { id: "green", label: "Verde" },
  { id: "blue", label: "Azul" },
  { id: "purple", label: "Roxo" },
  { id: "pink", label: "Rosa" },
  { id: "red", label: "Vermelho" },
];

const LEGACY_COLOR_MAP = {
  slate: "gray",
  sand: "brown",
  amber: "yellow",
  sage: "green",
  sky: "blue",
  lavender: "purple",
  rose: "pink",
};

export function normalizeColorKey(rawKey) {
  const k = String(rawKey || "").trim().toLowerCase();
  if (LEGACY_COLOR_MAP[k]) return LEGACY_COLOR_MAP[k];
  if (COLOR_KEYS.some((c) => c.id === k)) return k;
  return "gray";
}

export const EMOJI_CATEGORIES = [
  { label: "Estudo", items: ["📘", "📚", "🧠", "🎓", "🔬", "🗂️"] },
  { label: "Escrita", items: ["✍️", "📝", "📄", "🗒️", "📖", "✒️"] },
  { label: "Vídeo", items: ["🎬", "🎥", "🎙️", "📺", "🎞️", "🎧"] },
  { label: "Código", items: ["💻", "⚙️", "🧩", "🛠️", "🧪", "🚀"] },
  { label: "Status", items: ["✅", "⏳", "🔥", "⭐", "📌", "⚠️"] },
  { label: "Objetos", items: ["📁", "💡", "🏷️", "🔗", "📅", "✨"] },
];

export const COLUMN_TYPE_SVGS = {
  title:
    '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12L5.5 4l3 8M3.3 9.8h4.4M11.2 8.2a1.8 1.8 0 1 1 2.6 1.6v2.2m0-1.1a1.5 1.5 0 1 1-2.6-.7"/></svg>',
  text:
    '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M2.5 4.5h11M2.5 8h8.5M2.5 11.5h6"/></svg>',
  select:
    '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="5.5"/><path d="M5.8 7.5L8 9.8l2.2-2.3"/></svg>',
  multi_select:
    '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="3" cy="4.5" r=".8" fill="currentColor"/><circle cx="3" cy="8" r=".8" fill="currentColor"/><circle cx="3" cy="11.5" r=".8" fill="currentColor"/><path d="M6 4.5h7.5M6 8h7.5M6 11.5h7.5"/></svg>',
  date:
    '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.2" y="3" width="11.6" height="10.5" rx="1.8"/><path d="M5 1.8v2.4M11 1.8v2.4M2.2 6.5h11.6"/></svg>',
  url:
    '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.8 9.2a3 3 0 0 0 4.3 0l1.9-1.9a3 3 0 0 0-4.3-4.3L7.6 4.1M9.2 6.8a3 3 0 0 0-4.3 0L3 8.7a3 3 0 0 0 4.3 4.3l1.1-1.1"/></svg>',
  number:
    '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M6 2.8L4.5 13.2M11.5 2.8L10 13.2M2.5 6h11M2.2 10h11"/></svg>',
  checkbox:
    '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.4" y="2.4" width="11.2" height="11.2" rx="2.2"/><path d="M5.2 8.2l2 2 3.6-4.2"/></svg>',
  origin:
    '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4.2a1.4 1.4 0 0 1 1.4-1.4h3l1.3 1.4h4.9A1.4 1.4 0 0 1 14 5.6v6.2a1.4 1.4 0 0 1-1.4 1.4H3.4A1.4 1.4 0 0 1 2 11.8z"/></svg>',
};

export const VIEW_TYPE_SVGS = {
  table:
    '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.8" width="12" height="10.4" rx="1.5"/><path d="M2 6.5h12M6.2 6.5v6.7M10.4 6.5v6.7"/></svg>',
  kanban:
    '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="3.2" height="10.5" rx="1"/><rect x="6.4" y="2.5" width="3.2" height="7" rx="1"/><rect x="10.8" y="2.5" width="3.2" height="9" rx="1"/></svg>',
  list:
    '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.2h11M2.5 8h11M2.5 11.8h11"/></svg>',
};

export const COLUMN_TYPES = [
  { id: "text", label: "Texto" },
  { id: "select", label: "Seleção (Tag única)" },
  { id: "multi_select", label: "Múltiplas tags" },
  { id: "date", label: "Data" },
  { id: "url", label: "Link (URL)" },
  { id: "number", label: "Número" },
  { id: "checkbox", label: "Checkbox" },
  { id: "origin", label: "Origem (pasta)" },
];

export function nextColorKey(index = 0) {
  return COLOR_KEYS[index % COLOR_KEYS.length].id;
}

export function makeColumnSlug(name, existingColumns = []) {
  const base =
    String(name || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "") || "prop";
  let candidate = base;
  let n = 2;
  const taken = new Set(existingColumns.map((c) => c.id.toLowerCase()));
  while (taken.has(candidate.toLowerCase()) || candidate === "title" || candidate === "origin") {
    candidate = `${base}_${n}`;
    n += 1;
  }
  return candidate;
}

export function makeOptionId(label) {
  const slug =
    String(label || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "opt";
  return `opt_${slug}_${Date.now().toString(36).slice(-4)}`;
}

/**
 * Formats ISO date string YYYY-MM-DD as Brazilian DD/MM/AAAA for display.
 */
export function formatIsoToBr(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
  if (!m) return String(iso || "");
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Normalizes DD/MM/YYYY or YYYY-MM-DD input into ISO YYYY-MM-DD (or empty string).
 */
export function normalizeDateInput(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return "";
}

export function createDatabaseEngine({ invoke }) {
  const saveTimers = new Map();
  const pendingDbs = new Map();

  async function saveImmediate(vaultPath, dbObj) {
    if (!invoke || !vaultPath || !dbObj?.id) return dbObj;
    const saved = await invoke("db_save", { vaultPath, database: dbObj });
    return saved;
  }

  function scheduleSave(vaultPath, dbObj, delayMs = 260) {
    if (!dbObj?.id) return;
    pendingDbs.set(dbObj.id, { vaultPath, dbObj: structuredClone(dbObj) });
    clearTimeout(saveTimers.get(dbObj.id));
    const t = setTimeout(async () => {
      const entry = pendingDbs.get(dbObj.id);
      pendingDbs.delete(dbObj.id);
      saveTimers.delete(dbObj.id);
      if (entry) {
        try {
          await saveImmediate(entry.vaultPath, entry.dbObj);
        } catch (_) {}
      }
    }, delayMs);
    saveTimers.set(dbObj.id, t);
  }

  async function flushSave(dbId) {
    const t = saveTimers.get(dbId);
    if (t) {
      clearTimeout(t);
      saveTimers.delete(dbId);
    }
    const entry = pendingDbs.get(dbId);
    if (entry) {
      pendingDbs.delete(dbId);
      return saveImmediate(entry.vaultPath, entry.dbObj);
    }
    return null;
  }

  return {
    createDatabase(vaultPath, template, title = null) {
      return invoke("db_create", { vaultPath, template, title });
    },
    loadDatabase(vaultPath, dbId) {
      return invoke("db_load", { vaultPath, dbId });
    },
    saveDatabase(vaultPath, dbObj) {
      clearTimeout(saveTimers.get(dbObj.id));
      pendingDbs.delete(dbObj.id);
      return saveImmediate(vaultPath, dbObj);
    },
    saveDatabaseNow(vaultPath, dbObj) {
      clearTimeout(saveTimers.get(dbObj.id));
      pendingDbs.delete(dbObj.id);
      return saveImmediate(vaultPath, dbObj);
    },
    scheduleSave,
    flushSave,
    async listRows(vaultPath, dbId, searchQuery = "", viewId = null) {
      await flushSave(dbId);
      return invoke("db_list_rows", {
        vaultPath,
        dbId,
        searchQuery: searchQuery || null,
        viewId: viewId || null,
      });
    },
    updateNoteProperty(vaultPath, notePath, key, value) {
      return invoke("db_update_note_property", {
        vaultPath,
        notePath,
        key,
        value: value === undefined ? null : value,
      });
    },
    createNoteRow(vaultPath, dbId, title, initialValues = {}) {
      return invoke("db_create_note_row", {
        vaultPath,
        dbId,
        title,
        initialValues,
      });
    },
    convertPureRowToNote(vaultPath, dbId, rowId) {
      return invoke("db_convert_pure_row_to_note", {
        vaultPath,
        dbId,
        rowId,
      });
    },
    unlinkNoteRow(vaultPath, dbId, notePath) {
      return invoke("db_unlink_note_row", {
        vaultPath,
        dbId,
        notePath,
      });
    },
    listVaultFolders(vaultPath) {
      return invoke("list_vault_folders", { rootPath: vaultPath });
    },
    readNoteBody(vaultPath, notePath) {
      return invoke("db_read_note_body", { vaultPath, notePath });
    },
    writeNoteBody(vaultPath, notePath, body) {
      return invoke("db_write_note_body", { vaultPath, notePath, body });
    },
  };
}
