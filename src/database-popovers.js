// Custom Floating Popovers for Daijiro Ink Notion-Style Database (Phase 2).
// Zero native prompt/confirm/alert and zero backdrop-filter blur.

import {
  COLOR_KEYS,
  COLUMN_TYPES,
  COLUMN_TYPE_SVGS,
  EMOJI_CATEGORIES,
  VIEW_TYPE_SVGS,
  makeColumnSlug,
  makeOptionId,
  nextColorKey,
  normalizeColorKey,
} from "./database-engine.js";

let activeCloseFn = null;

export function closeActiveDbPopover() {
  if (activeCloseFn) {
    const fn = activeCloseFn;
    activeCloseFn = null;
    fn();
  }
}

export function openDbPopover(anchorEl, buildFn, options = {}) {
  closeActiveDbPopover();

  const pop = document.createElement("div");
  pop.className = `db-popover${options.className ? ` ${options.className}` : ""}`;
  pop.setAttribute("role", "dialog");
  document.body.appendChild(pop);

  let lastValidRect = null;
  if (anchorEl?.getBoundingClientRect) {
    const initial = anchorEl.getBoundingClientRect();
    if (initial.width > 0 || initial.height > 0) {
      lastValidRect = initial;
    }
  }

  const reposition = () => {
    if (!document.contains(pop)) return;
    if (anchorEl?.isConnected && anchorEl.getBoundingClientRect) {
      const live = anchorEl.getBoundingClientRect();
      if (live.width > 0 || live.height > 0) {
        lastValidRect = live;
      }
    }

    const popRect = pop.getBoundingClientRect();
    const pad = 10;

    if (!lastValidRect) {
      const centerLeft = Math.max(pad, (window.innerWidth - popRect.width) / 2);
      const centerTop = Math.max(pad, (window.innerHeight - popRect.height) / 2);
      pop.style.left = `${Math.round(centerLeft)}px`;
      pop.style.top = `${Math.round(centerTop)}px`;
      return;
    }

    let left = options.alignRight
      ? lastValidRect.right - popRect.width
      : lastValidRect.left;
    left = Math.max(pad, Math.min(window.innerWidth - popRect.width - pad, left));

    let top = lastValidRect.bottom + 5;
    if (top + popRect.height > window.innerHeight - pad) {
      const above = lastValidRect.top - popRect.height - 5;
      top =
        above >= pad
          ? above
          : Math.max(pad, window.innerHeight - popRect.height - pad);
    }

    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  };

  const cleanup = () => {
    document.removeEventListener("mousedown", onDocMouseDown, true);
    document.removeEventListener("keydown", onKeyDown, true);
    pop.remove();
    options.onClose?.();
  };

  const close = () => {
    if (activeCloseFn === close) activeCloseFn = null;
    cleanup();
  };

  const onDocMouseDown = (e) => {
    if (pop.contains(e.target)) return;
    if (options.ignoreAnchorClick && anchorEl.contains(e.target)) return;
    close();
  };

  const onKeyDown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };

  activeCloseFn = close;
  buildFn(pop, { close, reposition });
  reposition();
  requestAnimationFrame(reposition);

  setTimeout(() => {
    if (activeCloseFn === close) {
      document.addEventListener("mousedown", onDocMouseDown, true);
      document.addEventListener("keydown", onKeyDown, true);
    }
  }, 0);

  return close;
}

// =========================================================================
// 1. Select / Multi-Select Popover (filter, create, recolor, rename, delete)
// =========================================================================

export function openSelectPopover(
  anchorEl,
  {
    db,
    col,
    isMulti,
    currentValue,
    onChange,
    onSchemaChange,
    onRenameOption,
    onDeleteOption,
  }
) {
  let selectedList = isMulti
    ? (Array.isArray(currentValue)
        ? currentValue
        : typeof currentValue === "string" && currentValue.trim()
          ? currentValue.split(",").map((s) => s.trim())
          : []
      )
        .map((s) => String(s || "").trim())
        .filter(Boolean)
    : currentValue
      ? [String(currentValue).trim()].filter(Boolean)
      : [];

  // Ensure any existing YAML/cell option text is registered in col.options so it can be edited/recolored/deleted.
  if (!Array.isArray(col.options)) col.options = [];
  selectedList.forEach((lbl) => {
    const exists = col.options.some(
      (o) => o.label.toLowerCase() === lbl.toLowerCase()
    );
    if (!exists) {
      col.options.push({
        id: makeOptionId(lbl),
        label: lbl,
        colorKey: nextColorKey(col.options.length),
      });
    }
  });

  let query = "";
  let editingOptId = null;

  openDbPopover(anchorEl, (pop, { close, reposition }) => {
    const render = () => {
      pop.innerHTML = "";

      const top = document.createElement("div");
      top.className = "db-pop-search-wrap";

      if (isMulti && selectedList.length) {
        const curWrap = document.createElement("div");
        curWrap.className = "db-pop-selected-bar";
        selectedList.forEach((lbl) => {
          const opt = (col.options || []).find(
            (o) => o.label.toLowerCase() === lbl.toLowerCase()
          );
          const ck = normalizeColorKey(opt?.colorKey);
          const pill = document.createElement("span");
          pill.className = `db-pill db-pill-${ck}`;
          pill.textContent = opt?.label || lbl;
          const rm = document.createElement("button");
          rm.type = "button";
          rm.className = "db-pill-rm";
          rm.textContent = "×";
          rm.addEventListener("click", (e) => {
            e.stopPropagation();
            selectedList = selectedList.filter((x) => x.toLowerCase() !== lbl.toLowerCase());
            onChange([...selectedList]);
            render();
          });
          pill.appendChild(rm);
          curWrap.appendChild(pill);
        });
        top.appendChild(curWrap);
      }

      const inp = document.createElement("input");
      inp.type = "text";
      inp.className = "db-pop-input";
      inp.placeholder = "Filtrar ou criar opção…";
      inp.value = query;
      inp.addEventListener("input", () => {
        query = inp.value;
        renderList();
      });
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const trimmed = query.trim();
          if (!trimmed) return;
          const existing = (col.options || []).find(
            (o) => o.label.toLowerCase() === trimmed.toLowerCase()
          );
          if (existing) {
            query = "";
            pickOption(existing.label);
          } else {
            if (!Array.isArray(col.options)) col.options = [];
            const created = {
              id: makeOptionId(trimmed),
              label: trimmed,
              colorKey: nextColorKey(col.options.length),
            };
            col.options.push(created);
            onSchemaChange?.();
            query = "";
            pickOption(created.label);
          }
        }
      });
      top.appendChild(inp);
      pop.appendChild(top);

      const listEl = document.createElement("div");
      listEl.className = "db-pop-list";
      pop.appendChild(listEl);

      const pickOption = (label) => {
        if (isMulti) {
          const exists = selectedList.some((x) => x.toLowerCase() === label.toLowerCase());
          selectedList = exists
            ? selectedList.filter((x) => x.toLowerCase() !== label.toLowerCase())
            : [...selectedList, label];
          onChange([...selectedList]);
          render();
        } else {
          const isSame = selectedList[0]?.toLowerCase() === label.toLowerCase();
          onChange(isSame ? "" : label);
          close();
        }
      };

      const renderList = () => {
        listEl.innerHTML = "";
        const q = query.trim().toLowerCase();
        const opts = (col.options || []).filter(
          (o) => !q || o.label.toLowerCase().includes(q)
        );

        if (!isMulti && selectedList.length && !q) {
          const clearBtn = document.createElement("button");
          clearBtn.type = "button";
          clearBtn.className = "db-pop-item is-muted";
          clearBtn.textContent = "Limpar seleção";
          clearBtn.addEventListener("click", () => {
            onChange("");
            close();
          });
          listEl.appendChild(clearBtn);
        }

        opts.forEach((opt) => {
          const row = document.createElement("div");
          row.className = "db-pop-opt-row";

          const isSelected = selectedList.some(
            (s) => s.toLowerCase() === opt.label.toLowerCase()
          );
          const pickBtn = document.createElement("button");
          pickBtn.type = "button";
          pickBtn.className = `db-pop-opt-pick${isSelected ? " is-selected" : ""}`;

          const pill = document.createElement("span");
          pill.className = `db-pill db-pill-${normalizeColorKey(opt.colorKey)}`;
          pill.textContent = opt.label;

          const check = document.createElement("span");
          check.className = "db-pop-check";
          check.textContent = isSelected ? "✓" : "";

          pickBtn.appendChild(pill);
          pickBtn.appendChild(check);
          pickBtn.addEventListener("click", () => pickOption(opt.label));

          const cfgBtn = document.createElement("button");
          cfgBtn.type = "button";
          cfgBtn.className = "db-pop-opt-cfg";
          cfgBtn.textContent = "•••";
          cfgBtn.title = "Editar cor, nome ou excluir opção";
          cfgBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            editingOptId = editingOptId === opt.id ? null : opt.id;
            renderList();
            reposition();
          });

          row.appendChild(pickBtn);
          row.appendChild(cfgBtn);
          listEl.appendChild(row);

          if (editingOptId === opt.id) {
            const sub = document.createElement("div");
            sub.className = "db-pop-opt-edit";

            const renameRow = document.createElement("div");
            renameRow.className = "db-pop-opt-rename-row";

            const renameInp = document.createElement("input");
            renameInp.type = "text";
            renameInp.className = "db-pop-input is-sm";
            renameInp.value = opt.label;
            renameInp.placeholder = "Nome da opção";

            const commitRename = () => {
              const next = renameInp.value.trim();
              if (!next || next === opt.label) return;
              const oldLabel = opt.label;
              opt.label = next;
              const hadSelected = selectedList.some(
                (s) => s.toLowerCase() === oldLabel.toLowerCase()
              );
              if (hadSelected) {
                selectedList = selectedList.map((s) =>
                  s.toLowerCase() === oldLabel.toLowerCase() ? next : s
                );
                onChange(isMulti ? [...selectedList] : next);
              }
              onRenameOption?.(oldLabel, next);
              onSchemaChange?.();
              render();
            };

            const okBtn = document.createElement("button");
            okBtn.type = "button";
            okBtn.className = "db-pop-mini-btn primary";
            okBtn.textContent = "OK";
            okBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              commitRename();
            });

            renameInp.addEventListener("keydown", (e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitRename();
              }
            });
            renameInp.addEventListener("blur", () => {
              commitRename();
            });

            renameRow.appendChild(renameInp);
            renameRow.appendChild(okBtn);
            sub.appendChild(renameRow);

            const colors = document.createElement("div");
            colors.className = "db-pop-colors";
            COLOR_KEYS.forEach((ck) => {
              const sw = document.createElement("button");
              sw.type = "button";
              sw.className = `db-swatch db-pill-${ck.id}${
                normalizeColorKey(opt.colorKey) === ck.id ? " active" : ""
              }`;
              sw.title = ck.label;
              sw.addEventListener("click", (e) => {
                e.stopPropagation();
                opt.colorKey = ck.id;
                onSchemaChange?.();
                render();
              });
              colors.appendChild(sw);
            });
            sub.appendChild(colors);

            const delOptBtn = document.createElement("button");
            delOptBtn.type = "button";
            delOptBtn.className = "db-pop-item danger";
            delOptBtn.textContent = "Excluir opção";
            delOptBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              const removedLabel = opt.label;
              col.options = (col.options || []).filter((o) => o.id !== opt.id);
              selectedList = selectedList.filter(
                (s) => s.toLowerCase() !== removedLabel.toLowerCase()
              );
              editingOptId = null;
              onDeleteOption?.(removedLabel);
              onSchemaChange?.();
              onChange(isMulti ? [...selectedList] : selectedList[0] || "");
              render();
            });
            sub.appendChild(delOptBtn);

            listEl.appendChild(sub);
          }
        });

        const trimmed = query.trim();
        const exactMatch = (col.options || []).some(
          (o) => o.label.toLowerCase() === trimmed.toLowerCase()
        );
        if (trimmed && !exactMatch) {
          const createBtn = document.createElement("button");
          createBtn.type = "button";
          createBtn.className = "db-pop-create";
          const nextCk = nextColorKey((col.options || []).length);
          createBtn.innerHTML = `Criar <span class="db-pill db-pill-${nextCk}">${trimmed.replace(/</g, "&lt;")}</span>`;
          createBtn.addEventListener("click", () => {
            if (!Array.isArray(col.options)) col.options = [];
            col.options.push({
              id: makeOptionId(trimmed),
              label: trimmed,
              colorKey: nextCk,
            });
            onSchemaChange?.();
            query = "";
            pickOption(trimmed);
          });
          listEl.appendChild(createBtn);
        }

        reposition();
      };

      renderList();
      if (!editingOptId) {
        requestAnimationFrame(() => inp.focus());
      }
    };

    render();
  });
}

// =========================================================================
// 2. Date Popover (ISO YYYY-MM-DD, Hoje, Limpar)
// =========================================================================

export function openDatePopover(anchorEl, { currentValue, onChange }) {
  const iso =
    currentValue && /^\d{4}-\d{2}-\d{2}$/.test(String(currentValue))
      ? String(currentValue)
      : "";

  openDbPopover(anchorEl, (pop, { close }) => {
    const title = document.createElement("div");
    title.className = "db-pop-section-title";
    title.textContent = "Data";
    pop.appendChild(title);

    const inp = document.createElement("input");
    inp.type = "date";
    inp.className = "db-pop-date-inp";
    inp.value = iso;
    inp.addEventListener("change", () => {
      onChange(inp.value);
      close();
    });
    pop.appendChild(inp);

    const row = document.createElement("div");
    row.className = "db-pop-btn-row";

    const todayBtn = document.createElement("button");
    todayBtn.type = "button";
    todayBtn.className = "db-pop-mini-btn";
    todayBtn.textContent = "Hoje";
    todayBtn.addEventListener("click", () => {
      const d = new Date();
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      onChange(`${y}-${m}-${day}`);
      close();
    });

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "db-pop-mini-btn";
    clearBtn.textContent = "Limpar";
    clearBtn.addEventListener("click", () => {
      onChange("");
      close();
    });

    row.appendChild(todayBtn);
    row.appendChild(clearBtn);
    pop.appendChild(row);

    requestAnimationFrame(() => inp.focus());
  });
}

// =========================================================================
// 3. Emoji / Icon Picker Popover
// =========================================================================

export function openIconPopover(anchorEl, { currentIcon, onSelect }) {
  openDbPopover(anchorEl, (pop, { close }) => {
    pop.classList.add("db-pop-icon-picker");

    const top = document.createElement("div");
    top.className = "db-pop-icon-top";

    const customInp = document.createElement("input");
    customInp.type = "text";
    customInp.className = "db-pop-input is-sm";
    customInp.placeholder = "Cole um emoji…";
    customInp.value = currentIcon || "";
    customInp.maxLength = 8;
    customInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        onSelect(customInp.value.trim() || null);
        close();
      }
    });

    const applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = "db-pop-mini-btn primary";
    applyBtn.textContent = "Usar";
    applyBtn.addEventListener("click", () => {
      onSelect(customInp.value.trim() || null);
      close();
    });

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "db-pop-mini-btn";
    clearBtn.textContent = "Remover";
    clearBtn.addEventListener("click", () => {
      onSelect(null);
      close();
    });

    top.appendChild(customInp);
    top.appendChild(applyBtn);
    top.appendChild(clearBtn);
    pop.appendChild(top);

    EMOJI_CATEGORIES.forEach((cat) => {
      const catEl = document.createElement("div");
      catEl.className = "db-pop-emoji-cat";
      const lbl = document.createElement("div");
      lbl.className = "db-pop-section-title";
      lbl.textContent = cat.label;
      catEl.appendChild(lbl);

      const grid = document.createElement("div");
      grid.className = "db-pop-emoji-grid";
      cat.items.forEach((em) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "db-pop-emoji-btn";
        b.textContent = em;
        b.addEventListener("click", () => {
          onSelect(em);
          close();
        });
        grid.appendChild(b);
      });
      catEl.appendChild(grid);
      pop.appendChild(catEl);
    });
  });
}

// =========================================================================
// 4. Column Header Action Popover & New Column Popover
// =========================================================================

export function openColumnHeaderPopover(
  anchorEl,
  {
    col,
    colIndex,
    totalCols,
    onRename,
    onSort,
    onMove,
    onHide,
    onDelete,
  }
) {
  openDbPopover(anchorEl, (pop, { close }) => {
    const nameInp = document.createElement("input");
    nameInp.type = "text";
    nameInp.className = "db-pop-input";
    nameInp.value = col.name;
    nameInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const v = nameInp.value.trim();
        if (v) onRename(v);
        close();
      }
    });
    nameInp.addEventListener("blur", () => {
      const v = nameInp.value.trim();
      if (v && v !== col.name) onRename(v);
    });
    pop.appendChild(nameInp);

    const addItem = (label, fn, disabled = false, danger = false) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `db-pop-item${danger ? " danger" : ""}`;
      b.textContent = label;
      b.disabled = disabled;
      b.addEventListener("click", () => {
        fn();
        close();
      });
      pop.appendChild(b);
    };

    addItem("Ordenar A → Z", () => onSort("asc"));
    addItem("Ordenar Z → A", () => onSort("desc"));

    if (col.type !== "title") {
      const sep = document.createElement("div");
      sep.className = "db-pop-sep";
      pop.appendChild(sep);

      addItem("Mover para esquerda", () => onMove(-1), colIndex <= 1);
      addItem("Mover para direita", () => onMove(1), colIndex >= totalCols - 1);
      addItem("Ocultar coluna", () => onHide());
      addItem("Excluir coluna", () => onDelete(), false, true);
    }

    requestAnimationFrame(() => nameInp.focus());
  });
}

export function openNewColumnPopover(anchorEl, { db, onAddColumn }) {
  openDbPopover(anchorEl, (pop, { close, reposition }) => {
    const title = document.createElement("div");
    title.className = "db-pop-section-title";
    title.textContent = "Nova coluna";
    pop.appendChild(title);

    const nameInp = document.createElement("input");
    nameInp.type = "text";
    nameInp.className = "db-pop-input";
    nameInp.placeholder = "Nome da coluna…";
    pop.appendChild(nameInp);

    const optsInp = document.createElement("input");
    optsInp.type = "text";
    optsInp.className = "db-pop-input hidden";
    optsInp.placeholder = "Opções separadas por vírgula…";
    pop.appendChild(optsInp);

    let chosenType = "text";
    const typeList = document.createElement("div");
    typeList.className = "db-pop-list";

    const renderTypes = () => {
      typeList.innerHTML = "";
      COLUMN_TYPES.forEach((t) => {
        if (t.id === "origin" && db.columns.some((c) => c.type === "origin")) return;
        const b = document.createElement("button");
        b.type = "button";
        b.className = `db-pop-item db-pop-type-item${chosenType === t.id ? " active" : ""}`;
        b.innerHTML = `<span class="db-col-ico">${COLUMN_TYPE_SVGS[t.id] || ""}</span><span>${t.label}</span>`;
        b.addEventListener("click", () => {
          chosenType = t.id;
          const isChoice = t.id === "select" || t.id === "multi_select";
          optsInp.classList.toggle("hidden", !isChoice);
          if (t.id === "origin" && !nameInp.value.trim()) {
            nameInp.value = "Origem";
          }
          renderTypes();
          reposition();
        });
        typeList.appendChild(b);
      });
    };
    renderTypes();
    pop.appendChild(typeList);

    const submit = () => {
      const name =
        nameInp.value.trim() || (chosenType === "origin" ? "Origem" : "");
      if (!name) {
        nameInp.focus();
        return;
      }
      const id =
        chosenType === "origin"
          ? "origin"
          : makeColumnSlug(name, db.columns);
      const rawOpts = optsInp.value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const options =
        chosenType === "select" || chosenType === "multi_select"
          ? rawOpts.map((lbl, idx) => ({
              id: makeOptionId(lbl),
              label: lbl,
              colorKey: nextColorKey(idx),
            }))
          : [];
      onAddColumn({
        id,
        name,
        type: chosenType,
        width: null,
        visible: true,
        options,
      });
      close();
    };

    const createBtn = document.createElement("button");
    createBtn.type = "button";
    createBtn.className = "db-pop-mini-btn primary full";
    createBtn.textContent = "Criar coluna";
    createBtn.addEventListener("click", submit);
    pop.appendChild(createBtn);

    nameInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submit();
      }
    });

    requestAnimationFrame(() => nameInp.focus());
  }, { alignRight: true });
}

// =========================================================================
// 5. Filter, Sort, Source, DB Menu & Row Menu Popovers
// =========================================================================

export function openFilterPopover(anchorEl, { db, view, onFiltersChange }) {
  openDbPopover(anchorEl, (pop, { reposition }) => {
    const render = () => {
      pop.innerHTML = "";
      const title = document.createElement("div");
      title.className = "db-pop-section-title";
      title.textContent = "Filtros da visualização";
      pop.appendChild(title);

      (view.filters || []).forEach((flt, idx) => {
        const row = document.createElement("div");
        row.className = "db-pop-filter-row";

        const colSel = document.createElement("select");
        colSel.className = "db-pop-select";
        db.columns.forEach((c) => {
          const o = document.createElement("option");
          o.value = c.id;
          o.textContent = c.name;
          if (c.id === flt.columnId) o.selected = true;
          colSel.appendChild(o);
        });
        colSel.addEventListener("change", () => {
          flt.columnId = colSel.value;
          onFiltersChange();
        });

        const opSel = document.createElement("select");
        opSel.className = "db-pop-select";
        [
          ["contains", "contém"],
          ["equals", "igual a"],
          ["not_equals", "diferente"],
          ["not_empty", "preenchido"],
          ["is_empty", "vazio"],
          ["checked", "marcado"],
          ["unchecked", "desmarcado"],
        ].forEach(([val, lbl]) => {
          const o = document.createElement("option");
          o.value = val;
          o.textContent = lbl;
          if (val === flt.operator) o.selected = true;
          opSel.appendChild(o);
        });
        opSel.addEventListener("change", () => {
          flt.operator = opSel.value;
          onFiltersChange();
          render();
        });

        const valInp = document.createElement("input");
        valInp.type = "text";
        valInp.className = "db-pop-input is-sm";
        valInp.value = flt.value || "";
        valInp.placeholder = "Valor…";
        if (["not_empty", "is_empty", "checked", "unchecked"].includes(flt.operator)) {
          valInp.classList.add("hidden");
        }
        valInp.addEventListener("input", () => {
          flt.value = valInp.value;
          onFiltersChange();
        });

        const rm = document.createElement("button");
        rm.type = "button";
        rm.className = "db-pop-opt-cfg";
        rm.textContent = "×";
        rm.addEventListener("click", () => {
          view.filters.splice(idx, 1);
          onFiltersChange();
          render();
        });

        row.appendChild(colSel);
        row.appendChild(opSel);
        row.appendChild(valInp);
        row.appendChild(rm);
        pop.appendChild(row);
      });

      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "db-pop-mini-btn";
      addBtn.textContent = "+ Adicionar regra";
      addBtn.addEventListener("click", () => {
        const defCol = db.columns.find((c) => c.type !== "title") || db.columns[0];
        if (!Array.isArray(view.filters)) view.filters = [];
        view.filters.push({
          columnId: defCol?.id || "title",
          operator: "contains",
          value: "",
        });
        onFiltersChange();
        render();
      });
      pop.appendChild(addBtn);
      reposition();
    };
    render();
  }, { alignRight: true, className: "db-pop-wide", onClose });
}

export function openSortPopover(anchorEl, { db, view, onSortChange }) {
  openDbPopover(anchorEl, (pop, { close }) => {
    const title = document.createElement("div");
    title.className = "db-pop-section-title";
    title.textContent = "Ordenar por";
    pop.appendChild(title);

    const colSel = document.createElement("select");
    colSel.className = "db-pop-select full";
    db.columns.forEach((c) => {
      const o = document.createElement("option");
      o.value = c.id;
      o.textContent = c.name;
      if (view.sort?.columnId === c.id) o.selected = true;
      colSel.appendChild(o);
    });
    pop.appendChild(colSel);

    const dirRow = document.createElement("div");
    dirRow.className = "db-pop-btn-row";

    const ascBtn = document.createElement("button");
    ascBtn.type = "button";
    ascBtn.className = `db-pop-mini-btn${view.sort?.direction !== "desc" ? " primary" : ""}`;
    ascBtn.textContent = "Crescente (A → Z)";
    ascBtn.addEventListener("click", () => {
      view.sort = { columnId: colSel.value, direction: "asc" };
      onSortChange();
      close();
    });

    const descBtn = document.createElement("button");
    descBtn.type = "button";
    descBtn.className = `db-pop-mini-btn${view.sort?.direction === "desc" ? " primary" : ""}`;
    descBtn.textContent = "Decrescente (Z → A)";
    descBtn.addEventListener("click", () => {
      view.sort = { columnId: colSel.value, direction: "desc" };
      onSortChange();
      close();
    });

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "db-pop-mini-btn";
    clearBtn.textContent = "Limpar";
    clearBtn.addEventListener("click", () => {
      view.sort = null;
      onSortChange();
      close();
    });

    dirRow.appendChild(ascBtn);
    dirRow.appendChild(descBtn);
    dirRow.appendChild(clearBtn);
    pop.appendChild(dirRow);
  }, { alignRight: true });
}

export function openSourcePopover(
  anchorEl,
  { db, vaultFolders, onSourceChange, onClose }
) {
  openDbPopover(
    anchorEl,
    (pop, { reposition }) => {
    const s = db.source;
    const render = () => {
      pop.innerHTML = "";
      const title = document.createElement("div");
      title.className = "db-pop-section-title";
      title.textContent = "Fonte de dados";
      pop.appendChild(title);

      const grid = document.createElement("div");
      grid.className = "db-pop-source-grid";
      grid.innerHTML = `
        <label class="db-field">
          <span>Notas do cofre</span>
          <label class="db-checkline">
            <input type="checkbox" class="db-src-include" ${s.includeNotes ? "checked" : ""} />
            <span>Incluir notas (.md)</span>
          </label>
        </label>
        <label class="db-field">
          <span>Escopo</span>
          <select class="db-pop-select db-src-scope">
            <option value="vault" ${s.scope === "vault" ? "selected" : ""}>Todo o cofre</option>
            <option value="folders" ${s.scope === "folders" ? "selected" : ""}>Pastas específicas</option>
          </select>
        </label>
        <label class="db-field">
          <span>Filtro por Tag (#)</span>
          <input type="text" class="db-pop-input is-sm db-src-tag" value="${(s.tagFilter || "").replace(/"/g, "&quot;")}" placeholder="ex: roteiro" />
        </label>
        <label class="db-field">
          <span>Filtro YAML (chave : valor)</span>
          <div class="db-kv-pair">
            <input type="text" class="db-pop-input is-sm db-src-pkey" value="${(s.propertyFilter?.key || "").replace(/"/g, "&quot;")}" placeholder="chave" />
            <input type="text" class="db-pop-input is-sm db-src-pval" value="${(s.propertyFilter?.value || "").replace(/"/g, "&quot;")}" placeholder="valor" />
          </div>
        </label>
        <label class="db-field">
          <span>Pasta padrão ao converter .md</span>
          <select class="db-pop-select db-src-def-folder"></select>
        </label>
        <label class="db-field">
          <span>Abrir linha local</span>
          <select class="db-pop-select db-src-open-mode">
            <option value="side_peek" ${s.openPureRowMode !== "create_note" ? "selected" : ""}>Painel lateral (Side Peek)</option>
            <option value="create_note" ${s.openPureRowMode === "create_note" ? "selected" : ""}>Criar e abrir nota (.md)</option>
          </select>
        </label>
      `;
      pop.appendChild(grid);

      const defSel = grid.querySelector(".db-src-def-folder");
      const folderChoices = vaultFolders.length ? vaultFolders : [""];
      folderChoices.forEach((fp) => {
        const o = document.createElement("option");
        o.value = fp;
        o.textContent = fp || "Raiz do cofre";
        if (fp === (s.defaultNoteFolder || "")) o.selected = true;
        defSel.appendChild(o);
      });

      const foldersWrap = document.createElement("div");
      foldersWrap.className = `db-src-folders-wrap${s.scope === "folders" ? "" : " hidden"}`;
      const fHead = document.createElement("div");
      fHead.className = "db-src-folders-head";
      fHead.innerHTML = `<span>Pastas incluídas:</span><label class="db-checkline"><input type="checkbox" class="db-src-sub" ${s.includeSubfolders ? "checked" : ""} /><span>Subpastas</span></label>`;
      foldersWrap.appendChild(fHead);

      const fList = document.createElement("div");
      fList.className = "db-src-folder-list";
      const selectedSet = new Set(s.folders || []);
      folderChoices.forEach((fp) => {
        const lbl = document.createElement("label");
        lbl.className = "db-folder-chip";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = selectedSet.has(fp);
        cb.addEventListener("change", () => {
          if (cb.checked) selectedSet.add(fp);
          else selectedSet.delete(fp);
          s.folders = Array.from(selectedSet);
          onSourceChange(true);
        });
        const sp = document.createElement("span");
        sp.textContent = fp || "Raiz";
        lbl.appendChild(cb);
        lbl.appendChild(sp);
        fList.appendChild(lbl);
      });
      foldersWrap.appendChild(fList);
      pop.appendChild(foldersWrap);

      grid.querySelector(".db-src-include").addEventListener("change", (e) => {
        s.includeNotes = e.target.checked;
        s.mode = s.includeNotes ? "hybrid" : "pure_only";
        onSourceChange(true);
      });
      grid.querySelector(".db-src-scope").addEventListener("change", (e) => {
        s.scope = e.target.value;
        foldersWrap.classList.toggle("hidden", s.scope !== "folders");
        reposition();
        onSourceChange(true);
      });
      fHead.querySelector(".db-src-sub").addEventListener("change", (e) => {
        s.includeSubfolders = e.target.checked;
        onSourceChange(true);
      });
      grid.querySelector(".db-src-tag").addEventListener("change", (e) => {
        s.tagFilter = e.target.value.trim();
        onSourceChange(true);
      });
      const syncProp = () => {
        const pk = grid.querySelector(".db-src-pkey").value.trim();
        const pv = grid.querySelector(".db-src-pval").value.trim();
        s.propertyFilter = pk ? { key: pk, value: pv } : null;
        onSourceChange(true);
      };
      grid.querySelector(".db-src-pkey").addEventListener("change", syncProp);
      grid.querySelector(".db-src-pval").addEventListener("change", syncProp);
      defSel.addEventListener("change", () => {
        s.defaultNoteFolder = defSel.value;
        onSourceChange(false);
      });
      grid.querySelector(".db-src-open-mode").addEventListener("change", (e) => {
        s.openPureRowMode = e.target.value;
        onSourceChange(false);
      });

      reposition();
    };
    render();
  }, { alignRight: true, className: "db-pop-wide", onClose });
}

export function openDbMenuPopover(
  anchorEl,
  { db, onToggleTitle, onToggleColVisible, onReload, onDeleteBlock }
) {
  let showingCols = false;
  openDbPopover(anchorEl, (pop, { close, reposition }) => {
    const render = () => {
      pop.innerHTML = "";
      if (showingCols) {
        const back = document.createElement("button");
        back.type = "button";
        back.className = "db-pop-item is-muted";
        back.textContent = "← Voltar";
        back.addEventListener("click", () => {
          showingCols = false;
          render();
        });
        pop.appendChild(back);

        db.columns.forEach((col) => {
          const row = document.createElement("label");
          row.className = "db-pop-check-item";
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = col.visible !== false;
          cb.disabled = col.type === "title";
          cb.addEventListener("change", () => {
            onToggleColVisible(col, cb.checked);
          });
          const sp = document.createElement("span");
          sp.textContent = col.name;
          row.appendChild(cb);
          row.appendChild(sp);
          pop.appendChild(row);
        });
        reposition();
        return;
      }

      const mk = (label, fn, danger = false) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `db-pop-item${danger ? " danger" : ""}`;
        b.textContent = label;
        b.addEventListener("click", fn);
        pop.appendChild(b);
      };

      mk(db.showTitle === false ? "Mostrar título" : "Ocultar título", () => {
        onToggleTitle();
        close();
      });
      mk("Visibilidade das colunas →", () => {
        showingCols = true;
        render();
      });
      mk("Recarregar notas", () => {
        onReload();
        close();
      });
      const sep = document.createElement("div");
      sep.className = "db-pop-sep";
      pop.appendChild(sep);
      mk(
        "Remover bloco da nota",
        () => {
          close();
          onDeleteBlock();
        },
        true
      );
      reposition();
    };
    render();
  }, { alignRight: true });
}

export function openRowMenuPopover(
  anchorEl,
  { row, onOpenPeek, onOpenFull, onConvert, onDelete }
) {
  openDbPopover(anchorEl, (pop, { close }) => {
    const mk = (label, fn, danger = false) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `db-pop-item${danger ? " danger" : ""}`;
      b.textContent = label;
      b.addEventListener("click", () => {
        close();
        fn();
      });
      pop.appendChild(b);
    };

    if (onOpenPeek) {
      mk("Abrir no painel lateral", () => onOpenPeek());
    }
    if (onOpenFull) {
      mk(
        row.rowKind === "note"
          ? "Abrir nota em tela cheia ↗"
          : "Converter e abrir em tela cheia ↗",
        () => onOpenFull()
      );
    }
    if (row.rowKind === "pure" && onConvert) {
      mk("Converter em nota (.md)", () => onConvert());
    }
    const sep = document.createElement("div");
    sep.className = "db-pop-sep";
    pop.appendChild(sep);
    mk("Excluir", () => onDelete(), true);
  }, { alignRight: true });
}

export function openNewViewPopover(anchorEl, { onCreateView }) {
  openDbPopover(anchorEl, (pop, { close }) => {
    const title = document.createElement("div");
    title.className = "db-pop-section-title";
    title.textContent = "Nova visualização";
    pop.appendChild(title);

    const nameInp = document.createElement("input");
    nameInp.type = "text";
    nameInp.className = "db-pop-input";
    nameInp.placeholder = "Nome da aba (ex: Quadro)…";
    pop.appendChild(nameInp);

    const types = [
      { id: "table", label: "Tabela" },
      { id: "kanban", label: "Kanban (Quadro)" },
      { id: "list", label: "Lista" },
    ];
    let chosenType = "kanban";

    const list = document.createElement("div");
    list.className = "db-pop-list";
    const renderTypes = () => {
      list.innerHTML = "";
      types.forEach((t) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `db-pop-item db-pop-type-item${chosenType === t.id ? " active" : ""}`;
        b.innerHTML = `<span class="db-col-ico">${VIEW_TYPE_SVGS[t.id] || ""}</span><span>${t.label}</span>`;
        b.addEventListener("click", () => {
          chosenType = t.id;
          renderTypes();
        });
        list.appendChild(b);
      });
    };
    renderTypes();
    pop.appendChild(list);

    const submit = () => {
      const defName = types.find((t) => t.id === chosenType)?.label.split(" ")[0] || "Nova visão";
      onCreateView({
        name: nameInp.value.trim() || defName,
        type: chosenType,
      });
      close();
    };

    const createBtn = document.createElement("button");
    createBtn.type = "button";
    createBtn.className = "db-pop-mini-btn primary full";
    createBtn.textContent = "Criar visualização";
    createBtn.addEventListener("click", submit);
    pop.appendChild(createBtn);

    nameInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submit();
      }
    });

    requestAnimationFrame(() => nameInp.focus());
  });
}

export function openViewSettingsPopover(
  anchorEl,
  { db, view, canDelete, onChange, onDuplicate, onDelete }
) {
  openDbPopover(anchorEl, (pop, { close, reposition }) => {
    const render = () => {
      pop.innerHTML = "";
      const secTitle = document.createElement("div");
      secTitle.className = "db-pop-section-title";
      secTitle.textContent = "Configurar visualização";
      pop.appendChild(secTitle);

      const nameInp = document.createElement("input");
      nameInp.type = "text";
      nameInp.className = "db-pop-input";
      nameInp.value = view.name || "";
      nameInp.placeholder = "Nome da visualização…";
      nameInp.addEventListener("change", () => {
        const next = nameInp.value.trim();
        if (next && next !== view.name) {
          view.name = next;
          onChange(true);
        }
      });
      nameInp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          nameInp.blur();
          close();
        }
      });
      pop.appendChild(nameInp);

      const typeLbl = document.createElement("div");
      typeLbl.className = "db-pop-sub-label";
      typeLbl.textContent = "Layout";
      pop.appendChild(typeLbl);

      const typeRow = document.createElement("div");
      typeRow.className = "db-pop-layout-row";
      [
        ["table", "Tabela"],
        ["kanban", "Kanban"],
        ["list", "Lista"],
      ].forEach(([tid, tlbl]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `db-pop-layout-btn${view.type === tid ? " active" : ""}`;
        b.innerHTML = `${VIEW_TYPE_SVGS[tid] || ""}<span>${tlbl}</span>`;
        b.addEventListener("click", () => {
          view.type = tid;
          if (tid === "kanban" && !view.groupByColumnId) {
            const firstSel = db.columns.find((c) => c.type === "select");
            if (firstSel) view.groupByColumnId = firstSel.id;
          }
          onChange(true);
          render();
        });
        typeRow.appendChild(b);
      });
      pop.appendChild(typeRow);

      if (view.type === "kanban") {
        const selectCols = db.columns.filter((c) => c.type === "select");
        const grpLbl = document.createElement("div");
        grpLbl.className = "db-pop-sub-label";
        grpLbl.textContent = "Agrupar por (Select)";
        pop.appendChild(grpLbl);

        if (selectCols.length === 0) {
          const empty = document.createElement("div");
          empty.className = "db-pop-empty-hint";
          empty.textContent = "Nenhuma coluna do tipo Seleção no banco.";
          pop.appendChild(empty);
        } else {
          const grpSel = document.createElement("select");
          grpSel.className = "db-pop-select full";
          selectCols.forEach((c) => {
            const o = document.createElement("option");
            o.value = c.id;
            o.textContent = c.name;
            if (view.groupByColumnId === c.id) o.selected = true;
            grpSel.appendChild(o);
          });
          grpSel.addEventListener("change", () => {
            view.groupByColumnId = grpSel.value;
            onChange(true);
          });
          pop.appendChild(grpSel);
        }
      }

      const propsLbl = document.createElement("div");
      propsLbl.className = "db-pop-sub-label";
      propsLbl.textContent =
        view.type === "table"
          ? "Colunas visíveis"
          : "Propriedades nos itens";
      pop.appendChild(propsLbl);

      const propsList = document.createElement("div");
      propsList.className = "db-pop-list";
      if (!Array.isArray(view.cardProperties)) view.cardProperties = [];
      if (!Array.isArray(view.hiddenColumns)) view.hiddenColumns = [];

      db.columns
        .filter((c) => c.type !== "title")
        .forEach((col) => {
          const row = document.createElement("label");
          row.className = "db-pop-check-item";
          const cb = document.createElement("input");
          cb.type = "checkbox";
          if (view.type === "table") {
            cb.checked = !view.hiddenColumns.includes(col.id) && col.visible !== false;
            cb.addEventListener("change", () => {
              if (cb.checked) {
                view.hiddenColumns = view.hiddenColumns.filter((id) => id !== col.id);
                col.visible = true;
              } else if (!view.hiddenColumns.includes(col.id)) {
                view.hiddenColumns.push(col.id);
              }
              onChange(false);
            });
          } else {
            cb.checked = view.cardProperties.includes(col.id);
            cb.addEventListener("change", () => {
              if (cb.checked) {
                if (!view.cardProperties.includes(col.id)) {
                  view.cardProperties.push(col.id);
                }
              } else {
                view.cardProperties = view.cardProperties.filter((id) => id !== col.id);
              }
              onChange(false);
            });
          }
          const sp = document.createElement("span");
          sp.textContent = col.name;
          row.appendChild(cb);
          row.appendChild(sp);
          propsList.appendChild(row);
        });
      pop.appendChild(propsList);

      const sep = document.createElement("div");
      sep.className = "db-pop-sep";
      pop.appendChild(sep);

      const dupBtn = document.createElement("button");
      dupBtn.type = "button";
      dupBtn.className = "db-pop-item";
      dupBtn.textContent = "Duplicar visualização";
      dupBtn.addEventListener("click", () => {
        close();
        onDuplicate();
      });
      pop.appendChild(dupBtn);

      if (canDelete) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "db-pop-item danger";
        delBtn.textContent = "Excluir visualização";
        delBtn.addEventListener("click", () => {
          close();
          onDelete();
        });
        pop.appendChild(delBtn);
      }

      reposition();
    };
    render();
  });
}
