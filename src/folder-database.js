import { Node } from "@tiptap/core";

export function getDefaultDatabaseConfig(folderPath = "") {
  return {
    folderPath: folderPath || "",
    viewMode: "table", // "table" | "kanban"
    sortBy: "title",
    sortDir: "asc",
    filter: "",
    selectFilterValue: "",
    columns: [
      {
        key: "status",
        label: "Status",
        type: "select",
        options: ["Ideia", "Em andamento", "Concluído"],
      },
      { key: "data", label: "Data", type: "date" },
      { key: "feito", label: "Feito", type: "checkbox" },
    ],
  };
}

export function normalizeDatabaseConfig(raw) {
  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch (_) {
      parsed = {};
    }
  }
  const base = getDefaultDatabaseConfig();
  if (!parsed || typeof parsed !== "object") return base;

  const cols = Array.isArray(parsed.columns) && parsed.columns.length
    ? parsed.columns
        .filter((c) => c && typeof c === "object" && String(c.key || "").trim())
        .map((c) => ({
          key: String(c.key).trim(),
          label: String(c.label || c.key).trim(),
          type: ["text", "select", "checkbox", "date", "number"].includes(c.type)
            ? c.type
            : "text",
          options: Array.isArray(c.options)
            ? c.options.map((o) => String(o).trim()).filter(Boolean)
            : [],
        }))
    : base.columns;

  return {
    folderPath: typeof parsed.folderPath === "string" ? parsed.folderPath : "",
    viewMode: parsed.viewMode === "kanban" ? "kanban" : "table",
    sortBy: typeof parsed.sortBy === "string" && parsed.sortBy ? parsed.sortBy : "title",
    sortDir: parsed.sortDir === "desc" ? "desc" : "asc",
    filter: typeof parsed.filter === "string" ? parsed.filter : "",
    selectFilterValue:
      typeof parsed.selectFilterValue === "string" ? parsed.selectFilterValue : "",
    columns: cols,
  };
}

function toPropertyKey(label) {
  return String(label || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "") || "prop";
}

function formatFolderLabel(folderPath, vaultPath) {
  if (!folderPath) return "Pasta atual";
  if (vaultPath && folderPath === vaultPath) return "Raiz do cofre";
  if (vaultPath && folderPath.startsWith(vaultPath)) {
    const rel = folderPath.slice(vaultPath.length).replace(/^[\\/]+/, "");
    return rel || "Raiz do cofre";
  }
  const parts = folderPath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || folderPath;
}

export const FolderDatabase = Node.create({
  name: "folderDatabase",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  addOptions() {
    return {
      getVaultPath: () => null,
      listVaultFolders: null,
      queryFolderDatabase: null,
      updateNoteFrontmatter: null,
      createDatabaseNote: null,
      onOpenNotePath: null,
      showInputDialog: null,
      showConfirmDialog: null,
      onVaultChanged: null,
      onToast: null,
    };
  },

  addAttributes() {
    return {
      config: {
        default: getDefaultDatabaseConfig(),
        parseHTML: (el) => normalizeDatabaseConfig(el.getAttribute("data-config") || "{}"),
        renderHTML: (attrs) => ({
          "data-config": JSON.stringify(normalizeDatabaseConfig(attrs.config)),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="folder-database"]' }];
  },

  renderHTML({ node }) {
    const cfg = normalizeDatabaseConfig(node.attrs.config);
    return [
      "div",
      {
        "data-type": "folder-database",
        "data-config": JSON.stringify(cfg),
        class: "daijiro-db-block",
      },
    ];
  },

  addNodeView() {
    return ({ node, editor, getPos }) => {
      let currentNode = node;
      let config = normalizeDatabaseConfig(node.attrs.config);
      let rows = [];
      let folders = [];
      let loading = false;
      let loadError = "";
      let showColForm = false;
      let destroyed = false;

      const root = document.createElement("div");
      root.className = "daijiro-db-block";
      root.setAttribute("data-type", "folder-database");
      root.contentEditable = "false";

      const effectiveFolder = () => config.folderPath || this.options.getVaultPath?.() || "";

      const commitConfig = (nextPatch) => {
        config = normalizeDatabaseConfig({ ...config, ...nextPatch });
        const pos = typeof getPos === "function" ? getPos() : null;
        if (typeof pos === "number") {
          const { state, dispatch } = editor.view;
          const tr = state.tr.setNodeMarkup(pos, undefined, { config });
          dispatch(tr);
        }
      };

      const loadFoldersAndRows = async () => {
        if (destroyed) return;
        const vaultPath = this.options.getVaultPath?.() || "";
        const targetFolder = effectiveFolder();
        loading = true;
        loadError = "";
        render();

        try {
          if (vaultPath && this.options.listVaultFolders) {
            folders = await this.options.listVaultFolders(vaultPath);
          } else {
            folders = targetFolder ? [targetFolder] : [];
          }

          if (targetFolder && this.options.queryFolderDatabase) {
            rows = await this.options.queryFolderDatabase(targetFolder);
          } else {
            rows = [];
          }
        } catch (err) {
          loadError = String(err || "Erro ao consultar pasta");
          rows = [];
        } finally {
          loading = false;
          if (!destroyed) render();
        }
      };

      const updateRowProperty = async (row, key, value) => {
        const cleanVal = value === null || value === undefined ? "" : String(value).trim();
        if (cleanVal) {
          row.properties[key] = cleanVal;
        } else {
          delete row.properties[key];
        }
        if (config.viewMode === "kanban") {
          renderBody();
        }
        try {
          await this.options.updateNoteFrontmatter?.(
            row.path,
            key,
            cleanVal ? cleanVal : null
          );
        } catch (err) {
          this.options.onToast?.(String(err));
          await loadFoldersAndRows();
        }
      };

      const createNoteWithProps = async (initialProps = {}) => {
        const folder = effectiveFolder();
        if (!folder) {
          this.options.onToast?.("Abra uma pasta em Pastas para criar notas");
          return;
        }
        const title = await this.options.showInputDialog?.({
          title: "Nova nota no banco",
          placeholder: "Nome da nota...",
          confirmLabel: "Criar nota",
        });
        if (!title || !title.trim()) return;

        try {
          await this.options.createDatabaseNote?.(folder, title.trim(), initialProps);
          this.options.onVaultChanged?.();
          await loadFoldersAndRows();
        } catch (err) {
          this.options.onToast?.(String(err));
        }
      };

      const getFilteredSortedRows = () => {
        const q = (config.filter || "").trim().toLowerCase();
        const selectCol = config.columns.find((c) => c.type === "select");
        const selFilter = config.selectFilterValue || "";

        const filtered = rows.filter((row) => {
          if (selFilter && selectCol) {
            const val = (row.properties?.[selectCol.key] || "").trim();
            if (selFilter === "__empty__") {
              if (val) return false;
            } else if (val !== selFilter) {
              return false;
            }
          }
          if (!q) return true;
          if ((row.title || "").toLowerCase().includes(q)) return true;
          return Object.values(row.properties || {}).some((v) =>
            String(v || "").toLowerCase().includes(q)
          );
        });

        const dir = config.sortDir === "desc" ? -1 : 1;
        const sortBy = config.sortBy || "title";
        filtered.sort((a, b) => {
          const av =
            sortBy === "title"
              ? (a.title || "").toLowerCase()
              : String(a.properties?.[sortBy] || "").toLowerCase();
          const bv =
            sortBy === "title"
              ? (b.title || "").toLowerCase()
              : String(b.properties?.[sortBy] || "").toLowerCase();
          if (av < bv) return -1 * dir;
          if (av > bv) return 1 * dir;
          return (a.title || "").localeCompare(b.title || "");
        });

        return filtered;
      };

      const headerEl = document.createElement("div");
      headerEl.className = "daijiro-db-header";

      const colFormWrap = document.createElement("div");
      colFormWrap.className = "daijiro-db-col-form hidden";

      const bodyEl = document.createElement("div");
      bodyEl.className = "daijiro-db-body";

      root.appendChild(headerEl);
      root.appendChild(colFormWrap);
      root.appendChild(bodyEl);

      const renderColForm = () => {
        colFormWrap.classList.toggle("hidden", !showColForm);
        if (!showColForm) {
          colFormWrap.innerHTML = "";
          return;
        }
        colFormWrap.innerHTML = `
          <div class="daijiro-db-col-form-row">
            <input type="text" class="daijiro-db-cf-name" placeholder="Nome da coluna (ex: Prioridade)" />
            <select class="daijiro-db-cf-type">
              <option value="text">Texto</option>
              <option value="select">Status / Tag</option>
              <option value="checkbox">Checkbox</option>
              <option value="date">Data</option>
              <option value="number">Número</option>
            </select>
            <input type="text" class="daijiro-db-cf-opts hidden" placeholder="Opções: Alta, Média, Baixa" />
            <button type="button" class="daijiro-db-btn primary daijiro-db-cf-add">Adicionar</button>
            <button type="button" class="daijiro-db-btn daijiro-db-cf-cancel">Cancelar</button>
          </div>
        `;
        const nameInp = colFormWrap.querySelector(".daijiro-db-cf-name");
        const typeSel = colFormWrap.querySelector(".daijiro-db-cf-type");
        const optsInp = colFormWrap.querySelector(".daijiro-db-cf-opts");
        const addBtn = colFormWrap.querySelector(".daijiro-db-cf-add");
        const cancelBtn = colFormWrap.querySelector(".daijiro-db-cf-cancel");

        typeSel.addEventListener("change", () => {
          optsInp.classList.toggle("hidden", typeSel.value !== "select");
        });
        cancelBtn.addEventListener("click", () => {
          showColForm = false;
          renderColForm();
        });
        const submit = () => {
          const label = nameInp.value.trim();
          if (!label) {
            nameInp.focus();
            return;
          }
          let key = toPropertyKey(label);
          while (config.columns.some((c) => c.key === key)) {
            key = `${key}_2`;
          }
          const type = typeSel.value;
          const options =
            type === "select"
              ? optsInp.value
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean)
              : [];
          const nextCol = {
            key,
            label,
            type,
            options: type === "select" && !options.length ? ["Opção 1", "Opção 2"] : options,
          };
          showColForm = false;
          commitConfig({ columns: [...config.columns, nextCol] });
          render();
        };
        addBtn.addEventListener("click", submit);
        nameInp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        });
        requestAnimationFrame(() => nameInp.focus());
      };

      const renderHeader = () => {
        headerEl.innerHTML = "";
        const vaultPath = this.options.getVaultPath?.() || "";
        const curFolder = effectiveFolder();

        // Left group: Folder selector + quick search + select filter
        const left = document.createElement("div");
        left.className = "daijiro-db-head-left";

        const folderSel = document.createElement("select");
        folderSel.className = "daijiro-db-select daijiro-db-folder-sel";
        folderSel.title = "Pasta conectada ao banco";
        const folderChoices = folders.length ? folders : curFolder ? [curFolder] : [];
        if (!folderChoices.length) {
          const opt = document.createElement("option");
          opt.value = "";
          opt.textContent = "Sem pasta aberta";
          folderSel.appendChild(opt);
        } else {
          if (curFolder && !folderChoices.includes(curFolder)) {
            folderChoices.unshift(curFolder);
          }
          folderChoices.forEach((fp) => {
            const opt = document.createElement("option");
            opt.value = fp;
            opt.textContent = formatFolderLabel(fp, vaultPath);
            if (fp === curFolder) opt.selected = true;
            folderSel.appendChild(opt);
          });
        }
        folderSel.addEventListener("change", () => {
          commitConfig({ folderPath: folderSel.value, selectFilterValue: "" });
          loadFoldersAndRows();
        });
        left.appendChild(folderSel);

        const searchInp = document.createElement("input");
        searchInp.type = "text";
        searchInp.className = "daijiro-db-search";
        searchInp.placeholder = "Buscar nota…";
        searchInp.value = config.filter || "";
        searchInp.addEventListener("input", () => {
          config.filter = searchInp.value;
          renderBody();
        });
        searchInp.addEventListener("blur", () => {
          commitConfig({ filter: searchInp.value });
        });
        left.appendChild(searchInp);

        const selectCol = config.columns.find((c) => c.type === "select");
        if (selectCol) {
          const filterSel = document.createElement("select");
          filterSel.className = "daijiro-db-select";
          filterSel.title = `Filtrar por ${selectCol.label}`;

          const allOpt = document.createElement("option");
          allOpt.value = "";
          allOpt.textContent = `${selectCol.label}: Todos`;
          filterSel.appendChild(allOpt);

          const emptyOpt = document.createElement("option");
          emptyOpt.value = "__empty__";
          emptyOpt.textContent = "Sem status";
          filterSel.appendChild(emptyOpt);

          const knownOpts = new Set(selectCol.options || []);
          rows.forEach((r) => {
            const v = (r.properties?.[selectCol.key] || "").trim();
            if (v) knownOpts.add(v);
          });
          knownOpts.forEach((optVal) => {
            const o = document.createElement("option");
            o.value = optVal;
            o.textContent = optVal;
            filterSel.appendChild(o);
          });
          filterSel.value = config.selectFilterValue || "";
          filterSel.addEventListener("change", () => {
            commitConfig({ selectFilterValue: filterSel.value });
            renderBody();
          });
          left.appendChild(filterSel);
        }

        // Right group: View segmented toggle + + Coluna + Refresh
        const right = document.createElement("div");
        right.className = "daijiro-db-head-right";

        const seg = document.createElement("div");
        seg.className = "daijiro-db-seg";
        const btnTable = document.createElement("button");
        btnTable.type = "button";
        btnTable.className = `daijiro-db-seg-btn${config.viewMode === "table" ? " active" : ""}`;
        btnTable.textContent = "Tabela";
        btnTable.addEventListener("click", () => {
          if (config.viewMode === "table") return;
          commitConfig({ viewMode: "table" });
          render();
        });
        const btnKanban = document.createElement("button");
        btnKanban.type = "button";
        btnKanban.className = `daijiro-db-seg-btn${config.viewMode === "kanban" ? " active" : ""}`;
        btnKanban.textContent = "Kanban";
        btnKanban.addEventListener("click", () => {
          if (config.viewMode === "kanban") return;
          commitConfig({ viewMode: "kanban" });
          render();
        });
        seg.appendChild(btnTable);
        seg.appendChild(btnKanban);
        right.appendChild(seg);

        const btnAddCol = document.createElement("button");
        btnAddCol.type = "button";
        btnAddCol.className = "daijiro-db-btn";
        btnAddCol.textContent = "+ Coluna";
        btnAddCol.title = "Adicionar coluna de propriedade";
        btnAddCol.addEventListener("click", () => {
          showColForm = !showColForm;
          renderColForm();
        });
        right.appendChild(btnAddCol);

        const btnRefresh = document.createElement("button");
        btnRefresh.type = "button";
        btnRefresh.className = "daijiro-db-btn daijiro-db-refresh";
        btnRefresh.textContent = "↻";
        btnRefresh.title = "Atualizar notas da pasta";
        btnRefresh.addEventListener("click", () => loadFoldersAndRows());
        right.appendChild(btnRefresh);

        headerEl.appendChild(left);
        headerEl.appendChild(right);
      };

      const renderTableCellEditor = (row, col) => {
        const val = row.properties?.[col.key] ?? "";

        if (col.type === "checkbox") {
          const wrap = document.createElement("label");
          wrap.className = "daijiro-db-check-wrap";
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.className = "daijiro-db-check";
          cb.checked = val === "true" || val === "1" || val.toLowerCase() === "sim";
          cb.addEventListener("change", () => {
            updateRowProperty(row, col.key, cb.checked ? "true" : "false");
          });
          wrap.appendChild(cb);
          return wrap;
        }

        if (col.type === "select") {
          const sel = document.createElement("select");
          sel.className = "daijiro-db-pill-select";
          if (!val) sel.classList.add("is-empty");

          const emptyOpt = document.createElement("option");
          emptyOpt.value = "";
          emptyOpt.textContent = "—";
          sel.appendChild(emptyOpt);

          const opts = new Set(col.options || []);
          if (val) opts.add(val);
          opts.forEach((optText) => {
            const o = document.createElement("option");
            o.value = optText;
            o.textContent = optText;
            sel.appendChild(o);
          });
          sel.value = val;
          sel.addEventListener("change", () => {
            sel.classList.toggle("is-empty", !sel.value);
            updateRowProperty(row, col.key, sel.value);
          });
          return sel;
        }

        if (col.type === "date") {
          const inp = document.createElement("input");
          inp.type = "date";
          inp.className = "daijiro-db-cell-input is-date";
          inp.value = /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : "";
          inp.addEventListener("change", () => {
            updateRowProperty(row, col.key, inp.value);
          });
          return inp;
        }

        if (col.type === "number") {
          const inp = document.createElement("input");
          inp.type = "number";
          inp.className = "daijiro-db-cell-input is-num";
          inp.value = val;
          inp.placeholder = "0";
          inp.addEventListener("change", () => {
            updateRowProperty(row, col.key, inp.value);
          });
          return inp;
        }

        const inp = document.createElement("input");
        inp.type = "text";
        inp.className = "daijiro-db-cell-input";
        inp.value = val;
        inp.placeholder = "—";
        inp.addEventListener("change", () => {
          updateRowProperty(row, col.key, inp.value);
        });
        return inp;
      };

      const renderTableView = (visibleRows) => {
        const tableWrap = document.createElement("div");
        tableWrap.className = "daijiro-db-table-wrap";

        const table = document.createElement("table");
        table.className = "daijiro-db-table";

        const thead = document.createElement("thead");
        const headTr = document.createElement("tr");

        const mkSortTh = (key, label, removable = false) => {
          const th = document.createElement("th");
          const inner = document.createElement("div");
          inner.className = "daijiro-db-th-inner";

          const sortBtn = document.createElement("button");
          sortBtn.type = "button";
          sortBtn.className = "daijiro-db-th-btn";
          const arrow =
            config.sortBy === key ? (config.sortDir === "asc" ? " ↑" : " ↓") : "";
          sortBtn.textContent = `${label}${arrow}`;
          sortBtn.title = "Ordenar por esta coluna";
          sortBtn.addEventListener("click", () => {
            const nextDir =
              config.sortBy === key && config.sortDir === "asc" ? "desc" : "asc";
            commitConfig({ sortBy: key, sortDir: nextDir });
            renderBody();
            // Update header arrows cleanly
            renderTableHeaderArrows();
          });
          inner.appendChild(sortBtn);

          if (removable) {
            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "daijiro-db-th-del";
            delBtn.textContent = "×";
            delBtn.title = `Remover coluna "${label}" da visualização`;
            delBtn.addEventListener("click", async (e) => {
              e.stopPropagation();
              const ok = this.options.showConfirmDialog
                ? await this.options.showConfirmDialog({
                    title: "Remover coluna",
                    message: `Remover a coluna "${label}" desta visualização? As propriedades salvas nas notas não serão apagadas.`,
                    confirmLabel: "Remover",
                    danger: true,
                  })
                : true;
              if (!ok) return;
              commitConfig({
                columns: config.columns.filter((c) => c.key !== key),
              });
              render();
            });
            inner.appendChild(delBtn);
          }

          th.appendChild(inner);
          return th;
        };

        const renderTableHeaderArrows = () => {
          headTr.innerHTML = "";
          headTr.appendChild(mkSortTh("title", "Nota", false));
          config.columns.forEach((col) => {
            headTr.appendChild(mkSortTh(col.key, col.label, true));
          });
        };
        renderTableHeaderArrows();

        thead.appendChild(headTr);
        table.appendChild(thead);

        const tbody = document.createElement("tbody");
        if (!visibleRows.length) {
          const emptyTr = document.createElement("tr");
          const emptyTd = document.createElement("td");
          emptyTd.colSpan = Math.max(1, 1 + config.columns.length);
          emptyTd.className = "daijiro-db-empty-cell";
          emptyTd.textContent = effectiveFolder()
            ? "Nenhuma nota encontrada nesta pasta."
            : "Abra uma pasta do cofre em Pastas para visualizar as notas.";
          emptyTr.appendChild(emptyTd);
          tbody.appendChild(emptyTr);
        } else {
          visibleRows.forEach((row) => {
            const tr = document.createElement("tr");

            const titleTd = document.createElement("td");
            titleTd.className = "daijiro-db-title-cell";
            const titleWrap = document.createElement("div");
            titleWrap.className = "daijiro-db-title-wrap";

            const titleSpan = document.createElement("span");
            titleSpan.className = "daijiro-db-row-title";
            titleSpan.textContent = row.title;
            titleSpan.title = row.path;
            titleSpan.addEventListener("click", () => {
              this.options.onOpenNotePath?.(row.path);
            });

            const openBtn = document.createElement("button");
            openBtn.type = "button";
            openBtn.className = "daijiro-db-open-btn";
            openBtn.textContent = "Abrir ↗";
            openBtn.title = `Abrir ${row.name}`;
            openBtn.addEventListener("click", () => {
              this.options.onOpenNotePath?.(row.path);
            });

            titleWrap.appendChild(titleSpan);
            titleWrap.appendChild(openBtn);
            titleTd.appendChild(titleWrap);
            tr.appendChild(titleTd);

            config.columns.forEach((col) => {
              const td = document.createElement("td");
              td.className = "daijiro-db-cell";
              td.appendChild(renderTableCellEditor(row, col));
              tr.appendChild(td);
            });

            tbody.appendChild(tr);
          });
        }
        table.appendChild(tbody);
        tableWrap.appendChild(table);
        bodyEl.appendChild(tableWrap);

        const footer = document.createElement("div");
        footer.className = "daijiro-db-footer";
        const addNoteBtn = document.createElement("button");
        addNoteBtn.type = "button";
        addNoteBtn.className = "daijiro-db-new-btn";
        addNoteBtn.textContent = "+ Nova nota";
        addNoteBtn.addEventListener("click", () => createNoteWithProps({}));
        footer.appendChild(addNoteBtn);
        bodyEl.appendChild(footer);
      };

      const renderKanbanView = (visibleRows) => {
        const selectCol = config.columns.find((c) => c.type === "select") || {
          key: "status",
          label: "Status",
          options: ["Ideia", "Em andamento", "Concluído"],
        };

        const laneValues = [...(selectCol.options || [])];
        const uncategorized = [];
        const byLane = new Map();
        laneValues.forEach((v) => byLane.set(v, []));

        visibleRows.forEach((row) => {
          const val = (row.properties?.[selectCol.key] || "").trim();
          if (!val) {
            uncategorized.push(row);
          } else {
            if (!byLane.has(val)) {
              laneValues.push(val);
              byLane.set(val, []);
            }
            byLane.get(val).push(row);
          }
        });

        const lanes = [];
        if (uncategorized.length > 0 || laneValues.length === 0) {
          lanes.push({ key: "", label: "Sem status", items: uncategorized });
        }
        laneValues.forEach((opt) => {
          lanes.push({ key: opt, label: opt, items: byLane.get(opt) || [] });
        });

        const board = document.createElement("div");
        board.className = "daijiro-db-kanban";

        lanes.forEach((lane) => {
          const colEl = document.createElement("div");
          colEl.className = "daijiro-db-lane";

          const head = document.createElement("div");
          head.className = "daijiro-db-lane-head";
          const titleSpan = document.createElement("span");
          titleSpan.className = "daijiro-db-lane-title";
          titleSpan.textContent = lane.label;
          const countSpan = document.createElement("span");
          countSpan.className = "daijiro-db-lane-count";
          countSpan.textContent = String(lane.items.length);
          head.appendChild(titleSpan);
          head.appendChild(countSpan);
          colEl.appendChild(head);

          const cardsWrap = document.createElement("div");
          cardsWrap.className = "daijiro-db-lane-cards";

          lane.items.forEach((row) => {
            const card = document.createElement("div");
            card.className = "daijiro-db-card";

            const cardTitle = document.createElement("button");
            cardTitle.type = "button";
            cardTitle.className = "daijiro-db-card-title";
            cardTitle.textContent = row.title;
            cardTitle.addEventListener("click", () => {
              this.options.onOpenNotePath?.(row.path);
            });
            card.appendChild(cardTitle);

            // Secondary metadata pills
            const meta = document.createElement("div");
            meta.className = "daijiro-db-card-meta";
            let hasMeta = false;
            config.columns.forEach((c) => {
              if (c.key === selectCol.key) return;
              const raw = (row.properties?.[c.key] || "").trim();
              if (!raw || raw === "false") return;
              hasMeta = true;
              const tag = document.createElement("span");
              tag.className = "daijiro-db-card-tag";
              tag.textContent = c.type === "checkbox" ? `✓ ${c.label}` : raw;
              meta.appendChild(tag);
            });
            if (hasMeta) card.appendChild(meta);

            const moveRow = document.createElement("div");
            moveRow.className = "daijiro-db-card-foot";
            const statusSel = document.createElement("select");
            statusSel.className = "daijiro-db-pill-select is-compact";
            const emptyOpt = document.createElement("option");
            emptyOpt.value = "";
            emptyOpt.textContent = "Sem status";
            statusSel.appendChild(emptyOpt);
            laneValues.forEach((optVal) => {
              const o = document.createElement("option");
              o.value = optVal;
              o.textContent = optVal;
              statusSel.appendChild(o);
            });
            statusSel.value = row.properties?.[selectCol.key] || "";
            statusSel.addEventListener("change", () => {
              updateRowProperty(row, selectCol.key, statusSel.value);
            });
            moveRow.appendChild(statusSel);
            card.appendChild(moveRow);

            cardsWrap.appendChild(card);
          });

          colEl.appendChild(cardsWrap);

          const addBtn = document.createElement("button");
          addBtn.type = "button";
          addBtn.className = "daijiro-db-new-btn is-lane";
          addBtn.textContent = "+ Nova nota";
          addBtn.addEventListener("click", () => {
            const props = lane.key ? { [selectCol.key]: lane.key } : {};
            createNoteWithProps(props);
          });
          colEl.appendChild(addBtn);

          board.appendChild(colEl);
        });

        bodyEl.appendChild(board);
      };

      const renderBody = () => {
        bodyEl.innerHTML = "";
        if (loading && !rows.length) {
          const msg = document.createElement("div");
          msg.className = "daijiro-db-state-msg";
          msg.textContent = "Carregando notas da pasta…";
          bodyEl.appendChild(msg);
          return;
        }
        if (loadError) {
          const errEl = document.createElement("div");
          errEl.className = "daijiro-db-state-msg is-error";
          errEl.textContent = loadError;
          bodyEl.appendChild(errEl);
          return;
        }

        const visibleRows = getFilteredSortedRows();
        if (config.viewMode === "kanban") {
          renderKanbanView(visibleRows);
        } else {
          renderTableView(visibleRows);
        }
      };

      const render = () => {
        if (destroyed) return;
        renderHeader();
        renderColForm();
        renderBody();
      };

      loadFoldersAndRows();

      return {
        dom: root,
        ignoreMutation: () => true,
        stopEvent: (e) =>
          Boolean(
            e.target instanceof Element &&
              e.target.closest(
                "input, select, textarea, button, label, .daijiro-db-col-form, .daijiro-db-card, .daijiro-db-table"
              )
          ),
        update(updatedNode) {
          if (updatedNode.type.name !== "folderDatabase") return false;
          const prevFolder = effectiveFolder();
          currentNode = updatedNode;
          config = normalizeDatabaseConfig(currentNode.attrs.config);
          if (effectiveFolder() !== prevFolder) {
            loadFoldersAndRows();
          } else {
            render();
          }
          return true;
        },
        destroy() {
          destroyed = true;
        },
      };
    };
  },
});
