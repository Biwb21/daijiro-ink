import { Node } from "@tiptap/core";
import {
  COLUMN_TYPE_SVGS,
  VIEW_TYPE_SVGS,
  formatIsoToBr,
  makeColumnSlug,
  normalizeColorKey,
} from "./database-engine.js";
import {
  closeDatabaseSidePeek,
  openDatabaseSidePeek,
} from "./database-peek.js";
import {
  closeActiveDbPopover,
  openColumnHeaderPopover,
  openDatePopover,
  openDbMenuPopover,
  openFilterPopover,
  openIconPopover,
  openNewColumnPopover,
  openNewViewPopover,
  openRowMenuPopover,
  openSelectPopover,
  openSortPopover,
  openSourcePopover,
  openViewSettingsPopover,
} from "./database-popovers.js";

function nowSecs() {
  return Math.floor(Date.now() / 1000);
}

function getOptionColorKey(col, label) {
  const found = (col.options || []).find(
    (o) => o.label.toLowerCase() === String(label || "").toLowerCase()
  );
  return normalizeColorKey(found?.colorKey);
}

function ensureSelectOption(col, label) {
  const clean = String(label || "").trim();
  if (!clean) return;
  if (!Array.isArray(col.options)) col.options = [];
  const exists = col.options.some((o) => o.label.toLowerCase() === clean.toLowerCase());
  if (!exists) {
    col.options.push({
      id: `opt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      label: clean,
      colorKey: "gray",
    });
  }
}

const DOC_ICON_SVG =
  '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2.2h5.2L12.8 5.8V13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3.2a1 1 0 0 1 1-1z"/><path d="M9 2.4v3.6h3.6"/></svg>';

const SEARCH_ICON_SVG =
  '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.4 10.4L13.8 13.8"/></svg>';

export const DaijiroDatabase = Node.create({
  name: "daijiroDatabase",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  addOptions() {
    return {
      engine: null,
      getVaultPath: () => null,
      getCurrentOpenNotePath: () => null,
      onOpenNotePath: null,
      onRenameNotePath: null,
      onDeleteNotePath: null,
      onOpenExternalUrl: null,
      onVaultChanged: null,
      showInputDialog: null,
      showConfirmDialog: null,
      showChoiceDialog: null,
      onToast: null,
    };
  },

  addAttributes() {
    return {
      dbId: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-db-id") || "",
        renderHTML: (attrs) => ({ "data-db-id": attrs.dbId || "" }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="daijiro-database"]' }];
  },

  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "daijiro-database",
        "data-db-id": node.attrs.dbId || "",
        class: "daijiro-db-block",
      },
    ];
  },

  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dbId = node.attrs.dbId || "";
      let db = null;
      let rows = [];
      let vaultFolders = [];
      let loading = true;
      let loadError = "";
      let searchQuery = "";
      let searchExpanded = false;
      let showFilterBar = false;
      let sourcePopoverOpen = false;
      let searchTimer = null;
      let dragColId = null;
      let dragCardRowKey = null;
      let dragJustEndedAt = 0;
      let destroyed = false;

      const root = document.createElement("div");
      root.className = "daijiro-db-block";
      root.setAttribute("data-type", "daijiro-database");
      root.setAttribute("data-db-id", dbId);
      root.contentEditable = "false";

      const titleBarEl = document.createElement("div");
      titleBarEl.className = "db-title-bar";

      const viewsBarEl = document.createElement("div");
      viewsBarEl.className = "db-views-bar";

      const chipsEl = document.createElement("div");
      chipsEl.className = "db-filter-chips hidden";

      const bodyEl = document.createElement("div");
      bodyEl.className = "db-body";

      root.appendChild(titleBarEl);
      root.appendChild(viewsBarEl);
      root.appendChild(chipsEl);
      root.appendChild(bodyEl);

      const engine = this.options.engine;
      const getVault = () => this.options.getVaultPath?.() || "";

      const getDefaultCardProps = () => {
        if (!db) return [];
        return db.columns
          .filter((c) => c.type !== "title")
          .slice(0, 3)
          .map((c) => c.id);
      };

      const getActiveView = () => {
        if (!db) return null;
        if (!Array.isArray(db.views) || !db.views.length) {
          db.views = [
            {
              id: "view_table",
              name: "Tabela",
              type: "table",
              filters: [],
              sort: null,
              groupByColumnId: null,
              hiddenColumns: [],
              cardProperties: getDefaultCardProps(),
            },
          ];
        }
        let view = db.views.find((v) => v.id === db.activeViewId);
        if (!view) {
          view = db.views[0];
          db.activeViewId = view.id;
        }
        if (!Array.isArray(view.filters)) view.filters = [];
        if (!Array.isArray(view.hiddenColumns)) view.hiddenColumns = [];
        if (!Array.isArray(view.cardProperties)) {
          view.cardProperties = getDefaultCardProps();
        }
        return view;
      };

      const persistDbSoon = () => {
        const vp = getVault();
        if (!vp || !db || !engine) return;
        db.updatedAt = nowSecs();
        engine.scheduleSave(vp, db);
      };

      const refreshRowsOnly = async () => {
        if (destroyed) return;
        const vp = getVault();
        if (!vp || !dbId || !engine) return;
        try {
          const view = getActiveView();
          rows = await engine.listRows(vp, dbId, searchQuery, view?.id || null);
          loadError = "";
        } catch (err) {
          loadError = String(err || "Erro ao listar registros");
          rows = [];
        }
        if (!destroyed) {
          renderFilterChips();
          renderBody();
        }
      };

      const loadAll = async () => {
        if (destroyed) return;
        const vp = getVault();
        if (!vp || !dbId || !engine) {
          loading = false;
          loadError = !vp
            ? "Abra uma pasta do cofre em Pastas para carregar este banco."
            : "Referência de banco inválida.";
          render();
          return;
        }
        loading = true;
        loadError = "";
        render();
        try {
          db = await engine.loadDatabase(vp, dbId);
          if (db && db.showTitle === undefined) db.showTitle = true;
          vaultFolders = await engine.listVaultFolders(vp);
          const view = getActiveView();
          rows = await engine.listRows(vp, dbId, searchQuery, view?.id || null);
        } catch (err) {
          loadError = String(err || "Erro ao carregar banco");
        } finally {
          loading = false;
          if (!destroyed) render();
        }
      };

      const updateRowPropertyValue = async (row, col, rawVal) => {
        const vp = getVault();
        if (!vp || !db || !engine) return;

        let normalized = rawVal;
        if (col.type === "checkbox") {
          normalized = Boolean(rawVal);
        } else if (col.type === "number") {
          const numStr = String(rawVal ?? "").trim();
          normalized = numStr === "" ? null : Number(numStr);
          if (typeof normalized === "number" && Number.isNaN(normalized)) normalized = null;
        } else if (col.type === "multi_select") {
          normalized = Array.isArray(rawVal)
            ? rawVal.map((s) => String(s).trim()).filter(Boolean)
            : [];
        } else {
          const s = String(rawVal ?? "").trim();
          normalized = s === "" ? null : s;
        }

        if (!row.values) row.values = {};
        if (normalized === null || (Array.isArray(normalized) && !normalized.length)) {
          delete row.values[col.id];
        } else {
          row.values[col.id] = normalized;
        }

        if (row.rowKind === "pure") {
          const pr = db.pureRows.find((r) => r.id === row.id);
          if (pr) {
            if (!pr.values) pr.values = {};
            if (normalized === null || (Array.isArray(normalized) && !normalized.length)) {
              delete pr.values[col.id];
            } else {
              pr.values[col.id] = normalized;
            }
            pr.updatedAt = nowSecs();
            persistDbSoon();
          }
        } else if (row.notePath) {
          try {
            await engine.updateNoteProperty(vp, row.notePath, col.id, normalized);
          } catch (err) {
            this.options.onToast?.(String(err));
          }
        }
      };

      const updateRowIcon = async (row, nextIcon) => {
        const cleanIcon = nextIcon ? String(nextIcon).trim() : null;
        row.icon = cleanIcon;

        if (row.rowKind === "pure") {
          const pr = db.pureRows.find((r) => r.id === row.id);
          if (pr) {
            pr.icon = cleanIcon;
            pr.updatedAt = nowSecs();
            persistDbSoon();
          }
        } else if (row.notePath) {
          try {
            await engine.updateNoteProperty(getVault(), row.notePath, "icon", cleanIcon);
          } catch (err) {
            this.options.onToast?.(String(err));
          }
        }
        renderBody();
      };

      const renameRowTitle = async (row, nextName, { skipRenderBody = false } = {}) => {
        const clean = String(nextName || "").trim();
        if (!clean || clean === row.title) return row;

        if (row.rowKind === "pure") {
          row.title = clean;
          const pr = db.pureRows.find((r) => r.id === row.id);
          if (pr) {
            pr.title = clean;
            pr.updatedAt = nowSecs();
            persistDbSoon();
          }
          if (!skipRenderBody) renderBody();
          return row;
        }

        if (row.notePath && this.options.onRenameNotePath) {
          const res = await this.options.onRenameNotePath(row.notePath, clean);
          if (res && res.new_path) {
            await refreshRowsOnly();
            return rows.find((r) => r.notePath === res.new_path) || row;
          }
        }
        return null;
      };

      const propagateOptionRename = async (col, oldLabel, nextLabel) => {
        const vp = getVault();
        if (!vp || !db || !engine || !oldLabel || !nextLabel) return;
        const oldLow = oldLabel.toLowerCase();
        const isMulti = col.type === "multi_select";
        let touchedPure = false;

        for (const r of rows) {
          const cur = r.values?.[col.id];
          if (isMulti) {
            const arr = Array.isArray(cur)
              ? cur
              : typeof cur === "string" && cur.trim()
                ? cur.split(",").map((s) => s.trim())
                : [];
            if (arr.some((x) => String(x).toLowerCase() === oldLow)) {
              const nextArr = arr.map((x) =>
                String(x).toLowerCase() === oldLow ? nextLabel : String(x)
              );
              r.values[col.id] = nextArr;
              if (r.rowKind === "note" && r.notePath) {
                await engine.updateNoteProperty(vp, r.notePath, col.id, nextArr);
              }
            }
          } else if (cur && String(cur).trim().toLowerCase() === oldLow) {
            r.values[col.id] = nextLabel;
            if (r.rowKind === "note" && r.notePath) {
              await engine.updateNoteProperty(vp, r.notePath, col.id, nextLabel);
            }
          }
        }

        for (const pr of db.pureRows || []) {
          const cur = pr.values?.[col.id];
          if (isMulti) {
            const arr = Array.isArray(cur)
              ? cur
              : typeof cur === "string" && cur.trim()
                ? cur.split(",").map((s) => s.trim())
                : [];
            if (arr.some((x) => String(x).toLowerCase() === oldLow)) {
              pr.values[col.id] = arr.map((x) =>
                String(x).toLowerCase() === oldLow ? nextLabel : String(x)
              );
              pr.updatedAt = nowSecs();
              touchedPure = true;
            }
          } else if (cur && String(cur).trim().toLowerCase() === oldLow) {
            pr.values[col.id] = nextLabel;
            pr.updatedAt = nowSecs();
            touchedPure = true;
          }
        }

        if (touchedPure) {
          await engine.saveDatabaseNow(vp, db);
        } else {
          persistDbSoon();
        }
        renderBody();
      };

      const propagateOptionDelete = async (col, deletedLabel) => {
        const vp = getVault();
        if (!vp || !db || !engine || !deletedLabel) return;
        const delLow = deletedLabel.toLowerCase();
        const isMulti = col.type === "multi_select";

        for (const r of rows) {
          const cur = r.values?.[col.id];
          if (isMulti) {
            const arr = Array.isArray(cur) ? cur : [];
            if (arr.some((x) => String(x).toLowerCase() === delLow)) {
              const nextArr = arr.filter((x) => String(x).toLowerCase() !== delLow);
              if (nextArr.length) r.values[col.id] = nextArr;
              else delete r.values[col.id];
              if (r.rowKind === "note" && r.notePath) {
                await engine.updateNoteProperty(
                  vp,
                  r.notePath,
                  col.id,
                  nextArr.length ? nextArr : null
                );
              }
            }
          } else if (cur && String(cur).trim().toLowerCase() === delLow) {
            delete r.values[col.id];
            if (r.rowKind === "note" && r.notePath) {
              await engine.updateNoteProperty(vp, r.notePath, col.id, null);
            }
          }
        }

        for (const pr of db.pureRows || []) {
          const cur = pr.values?.[col.id];
          if (isMulti) {
            const arr = Array.isArray(cur) ? cur : [];
            if (arr.some((x) => String(x).toLowerCase() === delLow)) {
              const nextArr = arr.filter((x) => String(x).toLowerCase() !== delLow);
              if (nextArr.length) pr.values[col.id] = nextArr;
              else delete pr.values[col.id];
              pr.updatedAt = nowSecs();
            }
          } else if (cur && String(cur).trim().toLowerCase() === delLow) {
            delete pr.values[col.id];
            pr.updatedAt = nowSecs();
          }
        }

        await engine.saveDatabaseNow(vp, db);
        renderBody();
      };

      const convertPureRowInternal = async (row, openFullAfter = false) => {
        const vp = getVault();
        if (!vp || !db || !engine || row.rowKind !== "pure") return null;
        try {
          await engine.flushSave(db.id);
          const payload = await engine.convertPureRowToNote(vp, db.id, row.id);
          this.options.onVaultChanged?.();
          await loadAll();
          const newRow = payload?.path
            ? rows.find((r) => r.notePath === payload.path) || null
            : null;
          if (openFullAfter && payload?.path) {
            await closeDatabaseSidePeek();
            await this.options.onOpenNotePath?.(payload.path);
          }
          this.options.onToast?.(`Convertida em nota: ${payload?.name || row.title}`);
          return newRow;
        } catch (err) {
          this.options.onToast?.(String(err));
          return null;
        }
      };

      const handleDeleteRow = async (row) => {
        const vp = getVault();
        if (!vp || !db || !engine) return false;

        if (row.rowKind === "pure") {
          const ok = this.options.showConfirmDialog
            ? await this.options.showConfirmDialog({
                title: "Excluir registro",
                message: `Remover "${row.title || "Sem título"}" deste banco de dados?`,
                confirmLabel: "Excluir",
                danger: true,
              })
            : true;
          if (!ok) return false;
          db.pureRows = db.pureRows.filter((r) => r.id !== row.id);
          await engine.saveDatabaseNow(vp, db);
          await refreshRowsOnly();
          return true;
        }

        const hasFilter =
          Boolean(db.source.tagFilter?.trim()) ||
          Boolean(db.source.propertyFilter?.key?.trim());

        if (hasFilter && this.options.showChoiceDialog) {
          const choice = await this.options.showChoiceDialog({
            title: `Nota "${row.title}"`,
            message:
              "Esta linha representa um arquivo .md real no seu cofre. Deseja remover apenas o marcador que a inclui neste banco ou apagar o arquivo .md do disco?",
            choices: [
              { id: "unlink", label: "Desvincular do banco (manter .md)" },
              { id: "delete", label: "Apagar arquivo .md do disco", danger: true },
            ],
          });
          if (choice === "unlink") {
            try {
              await engine.unlinkNoteRow(vp, db.id, row.notePath);
              this.options.onVaultChanged?.();
              await refreshRowsOnly();
              this.options.onToast?.("Nota desvinculada do filtro");
              return true;
            } catch (err) {
              this.options.onToast?.(String(err));
              return false;
            }
          } else if (choice === "delete") {
            const ok = await this.options.onDeleteNotePath?.(row.notePath);
            await refreshRowsOnly();
            return Boolean(ok);
          }
          return false;
        }

        const ok = this.options.showConfirmDialog
          ? await this.options.showConfirmDialog({
              title: "Apagar nota do disco",
              message: `Esta linha é o arquivo real "${row.title}.md". Deseja apagá-lo permanentemente do disco?`,
              confirmLabel: "Apagar arquivo",
              danger: true,
            })
          : false;
        if (!ok) return false;
        const deleted = await this.options.onDeleteNotePath?.(row.notePath);
        await refreshRowsOnly();
        return Boolean(deleted);
      };

      const openSidePeekForRow = (row) => {
        const vp = getVault();
        if (!vp || !db || !engine || !row) return;

        // Resolve the freshest state from pureRows / rows in case inline edits occurred right before opening
        let freshRow =
          rows.find(
            (r) =>
              r.rowKind === row.rowKind &&
              (r.notePath ? r.notePath === row.notePath : r.id === row.id)
          ) || row;
        if (freshRow.rowKind === "pure") {
          const pr = (db.pureRows || []).find((p) => p.id === freshRow.id);
          if (pr) {
            freshRow.title = pr.title;
            freshRow.icon = pr.icon ?? freshRow.icon;
            freshRow.values = pr.values ? { ...pr.values } : freshRow.values;
            freshRow.quickNote = pr.quickNote ?? freshRow.quickNote;
          }
        }

        openDatabaseSidePeek({
          db,
          row: freshRow,
          vaultPath: vp,
          engine,
          callbacks: this.options,
          onSchemaOrDataChanged: () => {
            persistDbSoon();
            renderViewsBar();
            renderBody();
          },
          onUpdateCell: async (targetRow, col, nextVal) => {
            await updateRowPropertyValue(targetRow, col, nextVal);
            renderBody();
          },
          onRenameOption: (col, oldLabel, nextLabel) =>
            propagateOptionRename(col, oldLabel, nextLabel),
          onDeleteOption: (col, deletedLabel) =>
            propagateOptionDelete(col, deletedLabel),
          onUpdateIcon: (targetRow, ic) => updateRowIcon(targetRow, ic),
          onRenameRow: (targetRow, nextName) => renameRowTitle(targetRow, nextName),
          onConvertPureRow: (targetRow) => convertPureRowInternal(targetRow, false),
          onDeleteRow: (targetRow) => handleDeleteRow(targetRow),
        });
      };

      const handleOpenRow = async (row, forceFull = false) => {
        if (!row) return;
        if (row.rowKind === "note" && row.notePath) {
          if (forceFull) {
            await closeDatabaseSidePeek();
            await this.options.onOpenNotePath?.(row.notePath);
          } else {
            openSidePeekForRow(row);
          }
          return;
        }

        if (forceFull || db?.source?.openPureRowMode === "create_note") {
          await convertPureRowInternal(row, true);
          return;
        }
        openSidePeekForRow(row);
      };

      const createPureRow = async (initialValues = {}) => {
        const vp = getVault();
        if (!vp || !db || !engine) return null;
        closeActiveDbPopover();
        const ts = nowSecs();
        const cleanVals = {};
        Object.entries(initialValues || {}).forEach(([k, v]) => {
          if (v !== null && v !== undefined && String(v).trim() !== "") {
            cleanVals[k] = v;
          }
        });
        const newRow = {
          id: `row_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          title: "Novo item",
          icon: null,
          values: cleanVals,
          quickNote: "",
          createdAt: ts,
          updatedAt: ts,
        };
        db.pureRows.unshift(newRow);
        await engine.saveDatabaseNow(vp, db);
        await refreshRowsOnly();
        const inserted = rows.find((r) => r.id === newRow.id && r.rowKind === "pure");
        if (inserted && db.source.openPureRowMode !== "create_note") {
          openSidePeekForRow(inserted);
        }
        return inserted;
      };

      const createNoteRowPrompt = async (initialValues = {}) => {
        const vp = getVault();
        if (!vp || !db || !engine) return;
        closeActiveDbPopover();
        const title = await this.options.showInputDialog?.({
          title: "Nova nota (.md) no banco",
          placeholder: "Nome da nota...",
          confirmLabel: "Criar nota",
        });
        if (!title || !title.trim()) return;
        try {
          await engine.createNoteRow(vp, db.id, title.trim(), initialValues);
          this.options.onVaultChanged?.();
          await refreshRowsOnly();
        } catch (err) {
          this.options.onToast?.(String(err));
        }
      };

      const removeDatabaseBlockFromNote = async () => {
        const ok = this.options.showConfirmDialog
          ? await this.options.showConfirmDialog({
              title: "Remover bloco da nota",
              message: `Remover a visualização "${db?.title || "Banco de dados"}" desta nota? O arquivo em .daijiro/databases/ permanecerá salvo.`,
              confirmLabel: "Remover bloco",
              danger: true,
            })
          : true;
        if (!ok) return;
        const pos = typeof getPos === "function" ? getPos() : null;
        if (typeof pos === "number") {
          const { state, dispatch } = editor.view;
          const live = state.doc.nodeAt(pos);
          if (live) {
            dispatch(state.tr.delete(pos, pos + live.nodeSize));
            editor.view.focus();
          }
        }
      };

      const renderTitleBar = () => {
        titleBarEl.innerHTML = "";
        if (!db || db.showTitle === false) {
          titleBarEl.classList.add("hidden");
          return;
        }
        titleBarEl.classList.remove("hidden");
        const titleInp = document.createElement("input");
        titleInp.type = "text";
        titleInp.className = "db-top-title";
        titleInp.value = db.title || "Banco de dados";
        titleInp.placeholder = "Sem título";
        titleInp.addEventListener("change", () => {
          db.title = titleInp.value.trim() || "Banco de dados";
          titleInp.value = db.title;
          persistDbSoon();
        });
        titleBarEl.appendChild(titleInp);
      };

      const openSettingsForView = (anchorEl, targetView) => {
        openViewSettingsPopover(anchorEl, {
          db,
          view: targetView,
          canDelete: db.views.length > 1,
          onChange: (reloadNeeded) => {
            persistDbSoon();
            renderViewsBar();
            renderFilterChips();
            if (reloadNeeded) {
              refreshRowsOnly();
            } else {
              renderBody();
            }
          },
          onDuplicate: async () => {
            const copy = JSON.parse(JSON.stringify(targetView));
            copy.id = `view_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
            copy.name = `${targetView.name} (cópia)`;
            db.views.push(copy);
            db.activeViewId = copy.id;
            await engine.saveDatabaseNow(getVault(), db);
            renderViewsBar();
            refreshRowsOnly();
          },
          onDelete: async () => {
            if (db.views.length <= 1) return;
            db.views = db.views.filter((v) => v.id !== targetView.id);
            if (db.activeViewId === targetView.id) {
              db.activeViewId = db.views[0].id;
            }
            await engine.saveDatabaseNow(getVault(), db);
            renderViewsBar();
            refreshRowsOnly();
          },
        });
      };

      const renderViewsBar = () => {
        viewsBarEl.innerHTML = "";
        if (!db) return;
        const activeView = getActiveView();

        // Left: View tabs + "+" button
        const tabsWrap = document.createElement("div");
        tabsWrap.className = "db-views-tabs";

        db.views.forEach((v) => {
          const tab = document.createElement("button");
          tab.type = "button";
          tab.className = `db-view-tab${v.id === activeView.id ? " is-active" : ""}`;
          tab.title =
            v.id === activeView.id
              ? "Clique para configurar esta visualização"
              : `Alternar para ${v.name}`;
          tab.innerHTML = `<span class="db-view-tab-ico">${
            VIEW_TYPE_SVGS[v.type] || VIEW_TYPE_SVGS.table
          }</span><span class="db-view-tab-name"></span>`;
          tab.querySelector(".db-view-tab-name").textContent = v.name || "Visão";

          tab.addEventListener("click", async (e) => {
            e.stopPropagation();
            if (v.id !== activeView.id) {
              db.activeViewId = v.id;
              persistDbSoon();
              renderViewsBar();
              await refreshRowsOnly();
            } else {
              openSettingsForView(tab, v);
            }
          });
          tab.addEventListener("contextmenu", (e) => {
            e.preventDefault();
            e.stopPropagation();
            openSettingsForView(tab, v);
          });
          tabsWrap.appendChild(tab);
        });

        const addViewBtn = document.createElement("button");
        addViewBtn.type = "button";
        addViewBtn.className = "db-view-add-btn";
        addViewBtn.textContent = "+";
        addViewBtn.title = "Adicionar visualização (Tabela, Kanban, Lista)";
        addViewBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          openNewViewPopover(addViewBtn, {
            onCreateView: async ({ name, type }) => {
              const firstSelect = db.columns.find((c) => c.type === "select");
              const nv = {
                id: `view_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
                name,
                type,
                filters: [],
                sort: null,
                groupByColumnId: type === "kanban" ? firstSelect?.id || null : null,
                hiddenColumns: [],
                cardProperties: getDefaultCardProps(),
              };
              db.views.push(nv);
              db.activeViewId = nv.id;
              await engine.saveDatabaseNow(getVault(), db);
              renderViewsBar();
              await refreshRowsOnly();
            },
          });
        });
        tabsWrap.appendChild(addViewBtn);

        // Right: controls
        const right = document.createElement("div");
        right.className = "db-top-right";

        const activeFilterCount = activeView?.filters?.length || 0;
        const hasSort = Boolean(activeView?.sort?.columnId);
        const hasCustomSource =
          db.source.scope === "folders" ||
          !db.source.includeNotes ||
          Boolean(db.source.tagFilter?.trim()) ||
          Boolean(db.source.propertyFilter?.key?.trim());

        const mkGhostBtn = (label, active, onClick, title = "", hasDot = false) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `db-ghost-btn${active ? " is-active" : ""}`;
          const sp = document.createElement("span");
          sp.textContent = label;
          b.appendChild(sp);
          if (hasDot) {
            const dot = document.createElement("span");
            dot.className = "db-btn-dot";
            dot.setAttribute("aria-hidden", "true");
            b.appendChild(dot);
          }
          if (title) b.title = title;
          b.addEventListener("click", (e) => {
            e.stopPropagation();
            onClick(b);
          });
          return b;
        };

        right.appendChild(
          mkGhostBtn(
            activeFilterCount ? `Filtrar (${activeFilterCount})` : "Filtrar",
            activeFilterCount > 0 || showFilterBar,
            (btn) => {
              showFilterBar = !showFilterBar;
              renderFilterChips();
              openFilterPopover(btn, {
                db,
                view: activeView,
                onFiltersChange: () => {
                  persistDbSoon();
                  renderViewsBar();
                  renderFilterChips();
                  refreshRowsOnly();
                },
              });
            },
            "Filtrar linhas"
          )
        );

        right.appendChild(
          mkGhostBtn(
            "Ordenar",
            hasSort,
            (btn) => {
              openSortPopover(btn, {
                db,
                view: activeView,
                onSortChange: () => {
                  persistDbSoon();
                  renderViewsBar();
                  refreshRowsOnly();
                },
              });
            },
            "Ordenar visualização"
          )
        );

        const updateSourceBtnUi = (btn) => {
          btn.classList.toggle("is-active", sourcePopoverOpen);
          const customNow =
            db.source.scope === "folders" ||
            !db.source.includeNotes ||
            Boolean(db.source.tagFilter?.trim()) ||
            Boolean(db.source.propertyFilter?.key?.trim());
          let dot = btn.querySelector(".db-btn-dot");
          if (customNow && !dot) {
            dot = document.createElement("span");
            dot.className = "db-btn-dot";
            dot.setAttribute("aria-hidden", "true");
            btn.appendChild(dot);
          } else if (!customNow && dot) {
            dot.remove();
          }
        };

        right.appendChild(
          mkGhostBtn(
            "Fonte",
            sourcePopoverOpen,
            (btn) => {
              sourcePopoverOpen = true;
              updateSourceBtnUi(btn);
              openSourcePopover(btn, {
                db,
                vaultFolders,
                onSourceChange: async (shouldReload) => {
                  await engine.saveDatabaseNow(getVault(), db);
                  updateSourceBtnUi(btn);
                  if (shouldReload) refreshRowsOnly();
                },
                onClose: () => {
                  if (sourcePopoverOpen) {
                    sourcePopoverOpen = false;
                    if (btn.isConnected) {
                      updateSourceBtnUi(btn);
                    } else {
                      renderViewsBar();
                    }
                  }
                },
              });
            },
            "Configurar notas .md, pastas e abertura",
            hasCustomSource
          )
        );

        // Collapsible magnifying-glass inline search
        const searchWrap = document.createElement("div");
        searchWrap.className = `db-search-wrap${searchExpanded || searchQuery ? " is-open" : ""}`;

        const searchBtn = document.createElement("button");
        searchBtn.type = "button";
        searchBtn.className = "db-ghost-btn db-search-ico-btn";
        searchBtn.title = "Buscar no banco";
        searchBtn.setAttribute("aria-label", "Buscar no banco");
        searchBtn.innerHTML = SEARCH_ICON_SVG;

        const searchInp = document.createElement("input");
        searchInp.type = "text";
        searchInp.className = "db-inline-search-inp";
        searchInp.placeholder = "Filtrar por texto…";
        searchInp.value = searchQuery;

        searchBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          searchExpanded = !searchExpanded || Boolean(searchQuery);
          searchWrap.classList.toggle("is-open", searchExpanded);
          if (searchExpanded) {
            requestAnimationFrame(() => searchInp.focus());
          }
        });

        searchInp.addEventListener("input", () => {
          searchQuery = searchInp.value;
          clearTimeout(searchTimer);
          searchTimer = setTimeout(refreshRowsOnly, 150);
        });
        searchInp.addEventListener("keydown", (e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            if (searchQuery) {
              searchQuery = "";
              searchInp.value = "";
              refreshRowsOnly();
            } else {
              searchExpanded = false;
              searchWrap.classList.remove("is-open");
            }
          }
        });
        searchInp.addEventListener("blur", () => {
          if (!searchQuery.trim()) {
            searchExpanded = false;
            searchWrap.classList.remove("is-open");
          }
        });

        searchWrap.appendChild(searchBtn);
        searchWrap.appendChild(searchInp);
        right.appendChild(searchWrap);

        // ••• DB Menu
        right.appendChild(
          mkGhostBtn(
            "•••",
            false,
            (btn) => {
              openDbMenuPopover(btn, {
                db,
                onToggleTitle: () => {
                  db.showTitle = db.showTitle === false;
                  persistDbSoon();
                  renderTitleBar();
                },
                onToggleColVisible: (col, vis) => {
                  col.visible = true;
                  if (vis) {
                    activeView.hiddenColumns = activeView.hiddenColumns.filter(
                      (id) => id !== col.id
                    );
                  } else if (!activeView.hiddenColumns.includes(col.id)) {
                    activeView.hiddenColumns.push(col.id);
                  }
                  persistDbSoon();
                  renderBody();
                },
                onReload: () => loadAll(),
                onDeleteBlock: removeDatabaseBlockFromNote,
              });
            },
            "Mais opções do banco"
          )
        );

        viewsBarEl.appendChild(tabsWrap);
        viewsBarEl.appendChild(right);
      };

      const renderFilterChips = () => {
        if (!db) {
          chipsEl.classList.add("hidden");
          return;
        }
        const view = getActiveView();
        const filters = view?.filters || [];
        const visible = showFilterBar || filters.length > 0;
        chipsEl.classList.toggle("hidden", !visible);
        chipsEl.innerHTML = "";
        if (!visible) return;

        const opLabels = {
          contains: ":",
          equals: "=",
          not_equals: "≠",
          not_empty: "preenchido",
          is_empty: "vazio",
          checked: "marcado",
          unchecked: "desmarcado",
        };

        filters.forEach((flt, idx) => {
          const col = db.columns.find((c) => c.id === flt.columnId);
          const colName = col ? col.name : flt.columnId;
          const opText = opLabels[flt.operator] || flt.operator;
          const needsVal = !["not_empty", "is_empty", "checked", "unchecked"].includes(
            flt.operator
          );

          const chip = document.createElement("div");
          chip.className = "db-filter-chip";

          const txtBtn = document.createElement("button");
          txtBtn.type = "button";
          txtBtn.className = "db-filter-chip-btn";
          txtBtn.textContent = needsVal
            ? `${colName} ${opText} ${flt.value || "…"}`
            : `${colName}: ${opText}`;
          txtBtn.addEventListener("click", () => {
            openFilterPopover(txtBtn, {
              db,
              view,
              onFiltersChange: () => {
                persistDbSoon();
                renderViewsBar();
                renderFilterChips();
                refreshRowsOnly();
              },
            });
          });

          const rmBtn = document.createElement("button");
          rmBtn.type = "button";
          rmBtn.className = "db-filter-chip-rm";
          rmBtn.textContent = "×";
          rmBtn.title = "Remover filtro";
          rmBtn.addEventListener("click", () => {
            view.filters.splice(idx, 1);
            persistDbSoon();
            renderViewsBar();
            renderFilterChips();
            refreshRowsOnly();
          });

          chip.appendChild(txtBtn);
          chip.appendChild(rmBtn);
          chipsEl.appendChild(chip);
        });

        const addChip = document.createElement("button");
        addChip.type = "button";
        addChip.className = "db-filter-add-chip";
        addChip.textContent = "+ Filtro";
        addChip.addEventListener("click", () => {
          openFilterPopover(addChip, {
            db,
            view,
            onFiltersChange: () => {
              persistDbSoon();
              renderViewsBar();
              renderFilterChips();
              refreshRowsOnly();
            },
          });
        });
        chipsEl.appendChild(addChip);
      };

      const renderRowIconButton = (row) => {
        const iconBtn = document.createElement("button");
        iconBtn.type = "button";
        iconBtn.className = `db-row-icon-btn${
          row.icon
            ? " has-emoji"
            : row.rowKind === "note"
              ? " is-note-doc"
              : " is-empty-pure"
        }`;
        iconBtn.title = "Escolher ícone";
        if (row.icon) {
          iconBtn.textContent = row.icon;
        } else if (row.rowKind === "note") {
          iconBtn.innerHTML = DOC_ICON_SVG;
        } else {
          iconBtn.innerHTML = '<span class="db-pure-dot" aria-hidden="true"></span>';
        }
        iconBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          openIconPopover(iconBtn, {
            currentIcon: row.icon,
            onSelect: (ic) => updateRowIcon(row, ic),
          });
        });
        return iconBtn;
      };

      const renderCellContent = (row, col, compact = false) => {
        const val = row.values?.[col.id];

        if (col.type === "origin") {
          const span = document.createElement("span");
          span.className = `db-cell-origin${row.rowKind === "pure" ? " is-local" : ""}`;
          span.textContent = row.rowKind === "pure" ? "Local" : row.origin || "Raiz";
          return span;
        }

        if (col.type === "checkbox") {
          const wrap = document.createElement("label");
          wrap.className = `db-check-cell${compact ? " is-compact" : ""}`;
          wrap.addEventListener("click", (e) => e.stopPropagation());
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.className = "db-custom-check";
          cb.checked = val === true || val === "true";
          cb.addEventListener("change", () => {
            updateRowPropertyValue(row, col, cb.checked);
          });
          wrap.appendChild(cb);
          if (compact) {
            const cap = document.createElement("span");
            cap.className = "db-compact-check-lbl";
            cap.textContent = col.name;
            wrap.appendChild(cap);
          }
          return wrap;
        }

        if (col.type === "select") {
          const curStr = val == null ? "" : String(val).trim();
          if (curStr) ensureSelectOption(col, curStr);

          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `db-cell-trigger${compact ? " is-compact" : ""}`;
          const draw = () => {
            btn.innerHTML = "";
            const latest = row.values?.[col.id];
            const text = latest == null ? "" : String(latest).trim();
            if (text) {
              const pill = document.createElement("span");
              pill.className = `db-pill db-pill-${getOptionColorKey(col, text)}`;
              pill.textContent = text;
              btn.appendChild(pill);
            } else if (compact) {
              const empty = document.createElement("span");
              empty.className = "db-compact-empty";
              empty.textContent = col.name;
              btn.appendChild(empty);
            }
          };
          draw();
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            openSelectPopover(btn, {
              db,
              col,
              isMulti: false,
              currentValue: row.values?.[col.id],
              onChange: async (next) => {
                await updateRowPropertyValue(row, col, next);
                if (getActiveView()?.type === "kanban") {
                  await refreshRowsOnly();
                } else {
                  draw();
                }
              },
              onSchemaChange: () => {
                persistDbSoon();
                renderBody();
              },
              onRenameOption: (oldLabel, nextLabel) =>
                propagateOptionRename(col, oldLabel, nextLabel),
              onDeleteOption: (deletedLabel) =>
                propagateOptionDelete(col, deletedLabel),
            });
          });
          return btn;
        }

        if (col.type === "multi_select") {
          const wrap = document.createElement("div");
          wrap.className = `db-cell-trigger db-cell-multi${compact ? " is-compact" : ""}`;

          const getTags = () => {
            const cur = row.values?.[col.id];
            return Array.isArray(cur)
              ? cur.map((x) => String(x).trim()).filter(Boolean)
              : typeof cur === "string" && cur.trim()
                ? cur.split(",").map((s) => s.trim()).filter(Boolean)
                : [];
          };

          const draw = () => {
            wrap.innerHTML = "";
            const tags = getTags();
            if (!tags.length && compact) {
              const empty = document.createElement("span");
              empty.className = "db-compact-empty";
              empty.textContent = col.name;
              wrap.appendChild(empty);
              return;
            }
            tags.forEach((tag) => {
              ensureSelectOption(col, tag);
              const pill = document.createElement("span");
              pill.className = `db-pill db-pill-${getOptionColorKey(col, tag)}`;
              pill.textContent = tag;
              const rm = document.createElement("button");
              rm.type = "button";
              rm.className = "db-pill-rm";
              rm.textContent = "×";
              rm.addEventListener("click", async (e) => {
                e.stopPropagation();
                const next = tags.filter((t) => t !== tag);
                await updateRowPropertyValue(row, col, next);
                draw();
              });
              pill.appendChild(rm);
              wrap.appendChild(pill);
            });
          };
          draw();

          wrap.addEventListener("click", (e) => {
            if (e.target.closest(".db-pill-rm")) return;
            e.stopPropagation();
            openSelectPopover(wrap, {
              db,
              col,
              isMulti: true,
              currentValue: row.values?.[col.id],
              onChange: async (nextArr) => {
                await updateRowPropertyValue(row, col, nextArr);
                draw();
              },
              onSchemaChange: () => {
                persistDbSoon();
                renderBody();
              },
              onRenameOption: (oldLabel, nextLabel) =>
                propagateOptionRename(col, oldLabel, nextLabel),
              onDeleteOption: (deletedLabel) =>
                propagateOptionDelete(col, deletedLabel),
            });
          });
          return wrap;
        }

        if (col.type === "date") {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `db-cell-trigger db-cell-date${compact ? " is-compact" : ""}`;
          const draw = () => {
            const cur = row.values?.[col.id];
            const iso = cur && /^\d{4}-\d{2}-\d{2}$/.test(String(cur)) ? String(cur) : "";
            btn.textContent = iso ? formatIsoToBr(iso) : "";
            btn.classList.toggle("is-empty", !iso);
          };
          draw();
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            openDatePopover(btn, {
              currentValue: row.values?.[col.id],
              onChange: async (nextIso) => {
                await updateRowPropertyValue(row, col, nextIso);
                draw();
              },
            });
          });
          return btn;
        }

        if (col.type === "url") {
          const wrap = document.createElement("div");
          wrap.className = "db-cell-url-wrap";
          let editing = false;

          const draw = () => {
            wrap.innerHTML = "";
            const urlStr = row.values?.[col.id] == null ? "" : String(row.values[col.id]).trim();

            if (editing || (!urlStr && !compact)) {
              const inp = document.createElement("input");
              inp.type = "text";
              inp.className = "db-cell-bare-inp";
              inp.value = urlStr;
              inp.placeholder = editing ? "https://…" : "";
              inp.addEventListener("click", (e) => e.stopPropagation());
              inp.addEventListener("change", async () => {
                await updateRowPropertyValue(row, col, inp.value);
                editing = false;
                draw();
              });
              inp.addEventListener("blur", () => {
                editing = false;
                draw();
              });
              inp.addEventListener("keydown", (e) => {
                if (e.key === "Escape") {
                  editing = false;
                  draw();
                }
              });
              wrap.appendChild(inp);
              if (editing) requestAnimationFrame(() => inp.focus());
              return;
            }

            if (!urlStr) return;

            const a = document.createElement("a");
            a.className = "db-cell-url-link";
            a.href = urlStr;
            a.textContent = urlStr.replace(/^https?:\/\/(?:www\.)?/i, "");
            a.title = urlStr;
            a.addEventListener("click", (e) => {
              e.preventDefault();
              e.stopPropagation();
              this.options.onOpenExternalUrl?.(urlStr);
            });

            const editBtn = document.createElement("button");
            editBtn.type = "button";
            editBtn.className = "db-cell-url-edit";
            editBtn.textContent = "✎";
            editBtn.title = "Editar URL";
            editBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              editing = true;
              draw();
            });

            wrap.appendChild(a);
            wrap.appendChild(editBtn);
          };
          draw();
          return wrap;
        }

        if (compact) {
          const sp = document.createElement("span");
          sp.className = "db-compact-text-val";
          sp.textContent = val == null ? "" : String(val);
          return sp;
        }

        if (col.type === "number") {
          const inp = document.createElement("input");
          inp.type = "number";
          inp.className = "db-cell-bare-inp is-num";
          inp.value = val == null ? "" : String(val);
          inp.addEventListener("change", () => {
            updateRowPropertyValue(row, col, inp.value);
          });
          return inp;
        }

        const inp = document.createElement("input");
        inp.type = "text";
        inp.className = "db-cell-bare-inp";
        inp.value = val == null ? "" : String(val);
        inp.addEventListener("change", () => {
          updateRowPropertyValue(row, col, inp.value);
        });
        return inp;
      };

      const appendRowHoverActions = (container, row) => {
        const hoverActs = document.createElement("div");
        hoverActs.className = "db-row-hover-acts";

        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "db-row-open-btn";
        openBtn.textContent = "Abrir ↗";
        openBtn.title =
          row.rowKind === "note"
            ? "Abrir no painel lateral (Shift+clique para tela cheia)"
            : "Abrir registro (Shift+clique para converter em .md)";
        openBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          handleOpenRow(row, e.shiftKey);
        });

        const moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "db-row-more-btn";
        moreBtn.textContent = "•••";
        moreBtn.title = "Ações da linha";
        moreBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          openRowMenuPopover(moreBtn, {
            row,
            onOpenPeek: () => openSidePeekForRow(row),
            onOpenFull: () => handleOpenRow(row, true),
            onConvert:
              row.rowKind === "pure"
                ? () => convertPureRowInternal(row, false)
                : null,
            onDelete: () => handleDeleteRow(row),
          });
        });

        hoverActs.appendChild(openBtn);
        hoverActs.appendChild(moreBtn);
        container.appendChild(hoverActs);
      };

      const appendIntegratedFooter = (parent) => {
        const addRowBar = document.createElement("div");
        addRowBar.className = "db-footer-add-row";

        const btnNewPure = document.createElement("button");
        btnNewPure.type = "button";
        btnNewPure.className = "db-footer-new-btn";
        btnNewPure.textContent = "+ Novo";
        btnNewPure.addEventListener("click", () => createPureRow({}));

        const btnNewMd = document.createElement("button");
        btnNewMd.type = "button";
        btnNewMd.className = "db-footer-note-btn";
        btnNewMd.textContent = "+ Nota .md";
        btnNewMd.addEventListener("click", () => createNoteRowPrompt({}));

        addRowBar.appendChild(btnNewPure);
        addRowBar.appendChild(btnNewMd);
        parent.appendChild(addRowBar);

        const noteCount = rows.filter((r) => r.rowKind === "note").length;
        const countBar = document.createElement("div");
        countBar.className = "db-footer-count";
        countBar.textContent = noteCount
          ? `CONTAGEM ${rows.length} · ${noteCount} ${noteCount === 1 ? "nota" : "notas"}`
          : `CONTAGEM ${rows.length}`;
        parent.appendChild(countBar);
      };

      // =========================================================================
      // VIEW 1: TABLE (with explicit <colgroup> 1:1 resize fix)
      // =========================================================================
      const renderTableView = (view) => {
        const hiddenSet = new Set(view.hiddenColumns || []);
        const visibleCols = db.columns.filter(
          (c) => c.type === "title" || (!hiddenSet.has(c.id) && c.visible !== false)
        );

        const tableWrap = document.createElement("div");
        tableWrap.className = "db-table-scroll";

        const table = document.createElement("table");
        table.className = "db-grid-table";

        const colgroup = document.createElement("colgroup");
        const colEls = [];
        visibleCols.forEach((col) => {
          const colEl = document.createElement("col");
          const defaultW = col.type === "title" ? 240 : col.type === "checkbox" ? 96 : 150;
          const widthPx = col.width || defaultW;
          colEl.style.width = `${widthPx}px`;
          colgroup.appendChild(colEl);
          colEls.push({ col, colEl });
        });
        const addColEl = document.createElement("col");
        addColEl.className = "db-col-add";
        addColEl.style.width = "36px";
        colgroup.appendChild(addColEl);
        table.appendChild(colgroup);

        const thead = document.createElement("thead");
        const headTr = document.createElement("tr");
        const thEls = [];

        visibleCols.forEach((col, vIdx) => {
          const th = document.createElement("th");
          th.className = "db-th";
          thEls.push(th);
          const colIdx = db.columns.findIndex((c) => c.id === col.id);

          if (col.type !== "title") {
            th.draggable = true;
            th.addEventListener("dragstart", (e) => {
              dragColId = col.id;
              th.classList.add("is-dragging");
              e.dataTransfer?.setData("text/plain", col.id);
            });
            th.addEventListener("dragend", () => {
              dragColId = null;
              th.classList.remove("is-dragging");
            });
            th.addEventListener("dragover", (e) => {
              if (!dragColId || dragColId === col.id) return;
              e.preventDefault();
              th.classList.add("is-drop-target");
            });
            th.addEventListener("dragleave", () => {
              th.classList.remove("is-drop-target");
            });
            th.addEventListener("drop", (e) => {
              e.preventDefault();
              th.classList.remove("is-drop-target");
              if (!dragColId || dragColId === col.id) return;
              const fromIdx = db.columns.findIndex((c) => c.id === dragColId);
              const toIdx = db.columns.findIndex((c) => c.id === col.id);
              if (fromIdx > 0 && toIdx > 0) {
                const [moved] = db.columns.splice(fromIdx, 1);
                db.columns.splice(toIdx, 0, moved);
                persistDbSoon();
                renderBody();
              }
            });
          }

          const headBtn = document.createElement("button");
          headBtn.type = "button";
          headBtn.className = "db-th-trigger";

          const ico = document.createElement("span");
          ico.className = "db-col-ico";
          ico.innerHTML = COLUMN_TYPE_SVGS[col.type] || COLUMN_TYPE_SVGS.text;

          const lbl = document.createElement("span");
          lbl.className = "db-col-name";
          const isSorted = view.sort && view.sort.columnId === col.id;
          const arrow = isSorted ? (view.sort.direction === "desc" ? " ↓" : " ↑") : "";
          lbl.textContent = `${col.name}${arrow}`;

          headBtn.appendChild(ico);
          headBtn.appendChild(lbl);
          headBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            openColumnHeaderPopover(headBtn, {
              col,
              colIndex: colIdx,
              totalCols: db.columns.length,
              onRename: (nextName) => {
                col.name = nextName;
                persistDbSoon();
                renderBody();
              },
              onSort: (dir) => {
                view.sort = { columnId: col.id, direction: dir };
                persistDbSoon();
                renderViewsBar();
                refreshRowsOnly();
              },
              onMove: (delta) => {
                const nextIdx = colIdx + delta;
                if (nextIdx <= 0 || nextIdx >= db.columns.length) return;
                const [moved] = db.columns.splice(colIdx, 1);
                db.columns.splice(nextIdx, 0, moved);
                persistDbSoon();
                renderBody();
              },
              onHide: () => {
                if (!view.hiddenColumns.includes(col.id)) {
                  view.hiddenColumns.push(col.id);
                }
                persistDbSoon();
                renderBody();
              },
              onDelete: async () => {
                const ok = this.options.showConfirmDialog
                  ? await this.options.showConfirmDialog({
                      title: "Excluir coluna",
                      message: `Excluir a coluna "${col.name}" deste banco?`,
                      confirmLabel: "Excluir",
                      danger: true,
                    })
                  : true;
                if (!ok) return;
                db.columns = db.columns.filter((c) => c.id !== col.id);
                await engine.saveDatabaseNow(getVault(), db);
                renderBody();
              },
            });
          });
          th.appendChild(headBtn);

          // 1:1 Pointer Column Width Resizer
          const resizer = document.createElement("span");
          resizer.className = "db-col-resizer";
          resizer.title = "Arrastar para redimensionar coluna";
          resizer.addEventListener("pointerdown", (e) => {
            e.preventDefault();
            e.stopPropagation();
            const startX = e.clientX;
            const startW = Math.round(th.getBoundingClientRect().width);
            const minW = col.type === "title" ? 160 : 90;
            const wasDraggable = th.draggable;
            th.draggable = false;
            resizer.classList.add("is-resizing");

            // Lock all columns to exact rendered widths at drag start
            colEls.forEach((entry, idx) => {
              const rectW = Math.round(thEls[idx].getBoundingClientRect().width);
              entry.colEl.style.width = `${rectW}px`;
            });

            const onMove = (ev) => {
              const nextW = Math.round(Math.max(minW, Math.min(640, startW + (ev.clientX - startX))));
              col.width = nextW;
              colEls[vIdx].colEl.style.width = `${nextW}px`;
            };
            const onUp = () => {
              window.removeEventListener("pointermove", onMove);
              window.removeEventListener("pointerup", onUp);
              window.removeEventListener("pointercancel", onUp);
              resizer.classList.remove("is-resizing");
              th.draggable = wasDraggable;
              persistDbSoon();
            };
            window.addEventListener("pointermove", onMove);
            window.addEventListener("pointerup", onUp);
            window.addEventListener("pointercancel", onUp);
          });
          th.appendChild(resizer);

          headTr.appendChild(th);
        });

        const addColTh = document.createElement("th");
        addColTh.className = "db-th-add";
        const addColBtn = document.createElement("button");
        addColBtn.type = "button";
        addColBtn.className = "db-th-add-btn";
        addColBtn.textContent = "+";
        addColBtn.title = "Adicionar nova coluna";
        addColBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          openNewColumnPopover(addColBtn, {
            db,
            onAddColumn: async (newCol) => {
              db.columns.push(newCol);
              await engine.saveDatabaseNow(getVault(), db);
              renderBody();
              refreshRowsOnly();
            },
          });
        });
        addColTh.appendChild(addColBtn);
        headTr.appendChild(addColTh);

        thead.appendChild(headTr);
        table.appendChild(thead);

        const tbody = document.createElement("tbody");
        if (!rows.length) {
          const emptyTr = document.createElement("tr");
          const emptyTd = document.createElement("td");
          emptyTd.colSpan = visibleCols.length + 1;
          emptyTd.className = "db-empty-td";
          emptyTd.textContent = "Nenhum registro encontrado.";
          emptyTr.appendChild(emptyTd);
          tbody.appendChild(emptyTr);
        } else {
          rows.forEach((row) => {
            const tr = document.createElement("tr");
            tr.className = `db-tr ${row.rowKind === "pure" ? "is-pure-row" : "is-note-row"}`;

            visibleCols.forEach((col) => {
              const td = document.createElement("td");
              td.className = col.type === "title" ? "db-td db-td-title" : "db-td";

              if (col.type === "title") {
                const wrap = document.createElement("div");
                wrap.className = "db-title-cell-wrap";
                wrap.appendChild(renderRowIconButton(row));

                const titleInp = document.createElement("input");
                titleInp.type = "text";
                titleInp.className = "db-row-title-inp";
                titleInp.value = row.title || "";
                titleInp.placeholder = "Sem título";
                titleInp.addEventListener("input", () => {
                  if (row.rowKind === "pure") {
                    const liveName = titleInp.value.trim() || "Sem título";
                    row.title = liveName;
                    const pr = db.pureRows.find((r) => r.id === row.id);
                    if (pr) {
                      pr.title = liveName;
                      pr.updatedAt = nowSecs();
                      persistDbSoon();
                    }
                  }
                });
                titleInp.addEventListener("change", async () => {
                  const nextName = titleInp.value.trim();
                  if (!nextName) {
                    titleInp.value = row.title;
                    return;
                  }
                  if (row.rowKind === "pure") {
                    await renameRowTitle(row, nextName, { skipRenderBody: true });
                  } else if (nextName !== row.title) {
                    const updated = await renameRowTitle(row, nextName);
                    if (!updated) titleInp.value = row.title;
                  }
                });
                wrap.appendChild(titleInp);
                appendRowHoverActions(wrap, row);
                td.appendChild(wrap);
              } else {
                td.appendChild(renderCellContent(row, col, false));
              }

              tr.appendChild(td);
            });

            const tailTd = document.createElement("td");
            tailTd.className = "db-td db-td-tail";
            tr.appendChild(tailTd);
            tbody.appendChild(tr);
          });
        }

        table.appendChild(tbody);
        tableWrap.appendChild(table);
        bodyEl.appendChild(tableWrap);
        appendIntegratedFooter(bodyEl);
      };

      // =========================================================================
      // VIEW 2: KANBAN
      // =========================================================================
      const renderKanbanView = (view) => {
        const selectCols = db.columns.filter((c) => c.type === "select");
        if (selectCols.length === 0) {
          const empty = document.createElement("div");
          empty.className = "db-kanban-empty-state";
          empty.innerHTML =
            "<p>Para usar o quadro Kanban, crie uma coluna do tipo <strong>Seleção (Select)</strong>.</p>";
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "db-pop-mini-btn primary";
          btn.textContent = "Criar coluna Status (Select)";
          btn.addEventListener("click", async () => {
            const newCol = {
              id: makeColumnSlug("Status", db.columns),
              name: "Status",
              type: "select",
              width: null,
              visible: true,
              options: [
                { id: "st_todo", label: "A fazer", colorKey: "gray" },
                { id: "st_doing", label: "Em andamento", colorKey: "yellow" },
                { id: "st_done", label: "Concluído", colorKey: "green" },
              ],
            };
            db.columns.push(newCol);
            view.groupByColumnId = newCol.id;
            await engine.saveDatabaseNow(getVault(), db);
            renderBody();
          });
          empty.appendChild(btn);
          bodyEl.appendChild(empty);
          return;
        }

        const groupCol =
          selectCols.find((c) => c.id === view.groupByColumnId) || selectCols[0];
        if (view.groupByColumnId !== groupCol.id) {
          view.groupByColumnId = groupCol.id;
          persistDbSoon();
        }

        const cardCols = (view.cardProperties || [])
          .map((cid) => db.columns.find((c) => c.id === cid))
          .filter((c) => c && c.type !== "title" && c.id !== groupCol.id);

        // Ensure options exist for any row value encountered
        rows.forEach((r) => {
          const raw = r.values?.[groupCol.id];
          if (raw && String(raw).trim()) {
            ensureSelectOption(groupCol, String(raw).trim());
          }
        });

        const lanes = [
          ...(groupCol.options || []).map((opt) => ({
            key: opt.label,
            label: opt.label,
            colorKey: normalizeColorKey(opt.colorKey),
            isUncategorized: false,
          })),
          {
            key: "__none__",
            label: "Sem categoria",
            colorKey: "gray",
            isUncategorized: true,
          },
        ];

        const board = document.createElement("div");
        board.className = "db-kanban-board";

        lanes.forEach((lane) => {
          const laneRows = rows.filter((r) => {
            const raw = r.values?.[groupCol.id];
            const text = raw == null ? "" : String(raw).trim();
            if (lane.isUncategorized) {
              return (
                !text ||
                !(groupCol.options || []).some(
                  (o) => o.label.toLowerCase() === text.toLowerCase()
                )
              );
            }
            return text.toLowerCase() === lane.label.toLowerCase();
          });

          const laneEl = document.createElement("div");
          laneEl.className = `db-kanban-lane${lane.isUncategorized ? " is-uncategorized" : ""}`;

          laneEl.addEventListener("dragover", (e) => {
            if (!dragCardRowKey) return;
            e.preventDefault();
            laneEl.classList.add("is-drop-target");
          });
          laneEl.addEventListener("dragleave", (e) => {
            if (!laneEl.contains(e.relatedTarget)) {
              laneEl.classList.remove("is-drop-target");
            }
          });
          laneEl.addEventListener("drop", async (e) => {
            e.preventDefault();
            laneEl.classList.remove("is-drop-target");
            if (!dragCardRowKey) return;
            const targetKey = dragCardRowKey;
            dragCardRowKey = null;
            const movedRow = rows.find(
              (r) => `${r.rowKind}:${r.notePath || r.id}` === targetKey
            );
            if (!movedRow) return;
            const nextVal = lane.isUncategorized ? null : lane.label;
            const prevVal = movedRow.values?.[groupCol.id] || null;
            if (String(prevVal || "").toLowerCase() === String(nextVal || "").toLowerCase()) {
              return;
            }
            await updateRowPropertyValue(movedRow, groupCol, nextVal);
            await refreshRowsOnly();
          });

          const laneHead = document.createElement("div");
          laneHead.className = "db-kanban-lane-head";
          if (lane.isUncategorized) {
            const lbl = document.createElement("span");
            lbl.className = "db-kanban-none-lbl";
            lbl.textContent = lane.label;
            laneHead.appendChild(lbl);
          } else {
            const pill = document.createElement("span");
            pill.className = `db-pill db-pill-${lane.colorKey}`;
            pill.textContent = lane.label;
            laneHead.appendChild(pill);
          }
          const cnt = document.createElement("span");
          cnt.className = "db-kanban-count";
          cnt.textContent = String(laneRows.length);
          laneHead.appendChild(cnt);
          laneEl.appendChild(laneHead);

          const cardsWrap = document.createElement("div");
          cardsWrap.className = "db-kanban-cards";

          laneRows.forEach((row) => {
            const rowKey = `${row.rowKind}:${row.notePath || row.id}`;
            const card = document.createElement("div");
            card.className = `db-kanban-card ${
              row.rowKind === "pure" ? "is-pure-row" : "is-note-row"
            }`;
            card.draggable = true;

            card.addEventListener("dragstart", (e) => {
              dragCardRowKey = rowKey;
              card.classList.add("is-dragging");
              e.dataTransfer?.setData("text/plain", rowKey);
            });
            card.addEventListener("dragend", () => {
              dragCardRowKey = null;
              dragJustEndedAt = Date.now();
              card.classList.remove("is-dragging");
              board
                .querySelectorAll(".db-kanban-lane.is-drop-target")
                .forEach((el) => el.classList.remove("is-drop-target"));
            });
            card.addEventListener("click", (e) => {
              if (Date.now() - dragJustEndedAt < 250) return;
              if (
                e.target.closest(
                  "button, input, a, label, .db-cell-trigger, .db-check-cell"
                )
              ) {
                return;
              }
              handleOpenRow(row, e.shiftKey);
            });

            const cardTop = document.createElement("div");
            cardTop.className = "db-kanban-card-top";
            cardTop.appendChild(renderRowIconButton(row));

            const titleSpan = document.createElement("span");
            titleSpan.className = "db-kanban-card-title";
            titleSpan.textContent = row.title || "Sem título";
            cardTop.appendChild(titleSpan);

            appendRowHoverActions(cardTop, row);
            card.appendChild(cardTop);

            if (cardCols.length > 0) {
              const propsBox = document.createElement("div");
              propsBox.className = "db-kanban-card-props";
              let anyPropRendered = false;
              cardCols.forEach((col) => {
                const v = row.values?.[col.id];
                const hasVal =
                  col.type === "origin" ||
                  col.type === "checkbox" ||
                  (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && String(v).trim() !== "");
                if (!hasVal && col.type !== "select" && col.type !== "multi_select") return;
                const propItem = document.createElement("div");
                propItem.className = "db-kanban-card-prop";
                propItem.appendChild(renderCellContent(row, col, true));
                propsBox.appendChild(propItem);
                anyPropRendered = true;
              });
              if (anyPropRendered) card.appendChild(propsBox);
            }

            cardsWrap.appendChild(card);
          });

          laneEl.appendChild(cardsWrap);

          const laneFoot = document.createElement("div");
          laneFoot.className = "db-kanban-lane-foot";

          const addPureBtn = document.createElement("button");
          addPureBtn.type = "button";
          addPureBtn.className = "db-kanban-add-btn";
          addPureBtn.textContent = "+ Novo";
          addPureBtn.addEventListener("click", () => {
            const init = lane.isUncategorized ? {} : { [groupCol.id]: lane.label };
            createPureRow(init);
          });

          const addNoteBtn = document.createElement("button");
          addNoteBtn.type = "button";
          addNoteBtn.className = "db-kanban-add-note-btn";
          addNoteBtn.textContent = "+ Nota .md";
          addNoteBtn.addEventListener("click", () => {
            const init = lane.isUncategorized ? {} : { [groupCol.id]: lane.label };
            createNoteRowPrompt(init);
          });

          laneFoot.appendChild(addPureBtn);
          laneFoot.appendChild(addNoteBtn);
          laneEl.appendChild(laneFoot);

          board.appendChild(laneEl);
        });

        bodyEl.appendChild(board);
      };

      // =========================================================================
      // VIEW 3: LIST
      // =========================================================================
      const renderListView = (view) => {
        const cardCols = (view.cardProperties || [])
          .map((cid) => db.columns.find((c) => c.id === cid))
          .filter((c) => c && c.type !== "title");

        const listEl = document.createElement("div");
        listEl.className = "db-list-view";

        if (!rows.length) {
          const empty = document.createElement("div");
          empty.className = "db-empty-td";
          empty.textContent = "Nenhum registro encontrado.";
          listEl.appendChild(empty);
        } else {
          rows.forEach((row) => {
            const item = document.createElement("div");
            item.className = `db-list-row ${
              row.rowKind === "pure" ? "is-pure-row" : "is-note-row"
            }`;
            item.addEventListener("click", (e) => {
              if (
                e.target.closest(
                  "button, input, a, label, .db-cell-trigger, .db-check-cell"
                )
              ) {
                return;
              }
              handleOpenRow(row, e.shiftKey);
            });

            const left = document.createElement("div");
            left.className = "db-list-row-left";
            left.appendChild(renderRowIconButton(row));

            const titleSpan = document.createElement("span");
            titleSpan.className = "db-list-row-title";
            titleSpan.textContent = row.title || "Sem título";
            left.appendChild(titleSpan);
            appendRowHoverActions(left, row);

            const right = document.createElement("div");
            right.className = "db-list-row-right";
            cardCols.forEach((col) => {
              const slot = document.createElement("div");
              slot.className = "db-list-prop-slot";
              slot.appendChild(renderCellContent(row, col, true));
              right.appendChild(slot);
            });

            item.appendChild(left);
            item.appendChild(right);
            listEl.appendChild(item);
          });
        }

        bodyEl.appendChild(listEl);
        appendIntegratedFooter(bodyEl);
      };

      const renderBody = () => {
        bodyEl.innerHTML = "";
        if (loading && !db) {
          bodyEl.innerHTML =
            '<div class="daijiro-db-state-msg">Carregando banco de dados…</div>';
          return;
        }
        if (loadError) {
          const err = document.createElement("div");
          err.className = "daijiro-db-state-msg is-error";
          err.textContent = loadError;
          bodyEl.appendChild(err);
          return;
        }
        if (!db) return;

        const view = getActiveView();
        if (view.type === "kanban") {
          renderKanbanView(view);
        } else if (view.type === "list") {
          renderListView(view);
        } else {
          renderTableView(view);
        }
      };

      const render = () => {
        if (destroyed) return;
        renderTitleBar();
        renderViewsBar();
        renderFilterChips();
        renderBody();
      };

      loadAll();

      return {
        dom: root,
        ignoreMutation: () => true,
        stopEvent: (e) =>
          Boolean(
            e.target instanceof Element &&
              e.target.closest(
                "input, select, textarea, button, a, label, .db-title-bar, .db-views-bar, .db-filter-chips, .db-grid-table, .db-kanban-board, .db-list-view, .db-footer-add-row"
              )
          ),
        update(updatedNode) {
          if (updatedNode.type.name !== "daijiroDatabase") return false;
          if ((updatedNode.attrs.dbId || "") !== dbId) return false;
          return true;
        },
        destroy() {
          destroyed = true;
          clearTimeout(searchTimer);
          closeActiveDbPopover();
          engine?.flushSave(dbId);
        },
      };
    };
  },
});
