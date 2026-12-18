// Sliding Side Peek Drawer for Daijiro Ink Notion-Style Database (Phase 3).
// Supports BOTH pureRows and real .md notes with concurrency protection and auto-flush on close.

import {
  COLUMN_TYPE_SVGS,
  formatIsoToBr,
  normalizeColorKey,
} from "./database-engine.js";
import {
  closeActiveDbPopover,
  openDatePopover,
  openIconPopover,
  openNewColumnPopover,
  openRowMenuPopover,
  openSelectPopover,
} from "./database-popovers.js";

const PEEK_WIDTH_KEY = "daijiro_db_peek_width";
let activePeekHandle = null;

export function closeDatabaseSidePeek() {
  if (activePeekHandle) {
    return activePeekHandle.close();
  }
  return Promise.resolve();
}

export function getActiveSidePeekRowKey() {
  return activePeekHandle ? activePeekHandle.getRowKey() : null;
}

export function openDatabaseSidePeek(opts) {
  // Flush & close existing drawer before opening the next one.
  const prevClose = activePeekHandle ? activePeekHandle.close(true) : Promise.resolve();
  prevClose.then(() => mountSidePeek(opts));
}

function getStoredWidth() {
  try {
    const n = Number(localStorage.getItem(PEEK_WIDTH_KEY));
    if (Number.isFinite(n) && n >= 360 && n <= 820) return n;
  } catch {
    // ignore storage errors
  }
  return 490;
}

function setStoredWidth(w) {
  try {
    localStorage.setItem(PEEK_WIDTH_KEY, String(Math.round(w)));
  } catch {
    // ignore storage errors
  }
}

function mountSidePeek({
  db,
  row: initialRow,
  vaultPath,
  engine,
  callbacks,
  onSchemaOrDataChanged,
  onUpdateCell,
  onRenameOption,
  onDeleteOption,
  onUpdateIcon,
  onRenameRow,
  onConvertPureRow,
  onDeleteRow,
}) {
  let row = initialRow;
  let closed = false;
  let bodyTimer = null;
  let titleTimer = null;
  let dirtyBody = false;
  let dirtyTitle = false;
  let latestBodyValue = row.quickNote || "";
  let currentNoteBodyLoaded = row.rowKind === "pure";

  const drawer = document.createElement("aside");
  drawer.className = "db-side-peek-drawer";
  drawer.setAttribute("role", "dialog");
  drawer.setAttribute("aria-label", "Detalhes do item");
  drawer.style.width = `${Math.min(getStoredWidth(), Math.max(340, window.innerWidth - 36))}px`;

  const updateDrawerBounds = () => {
    if (closed) return;
    const isFocus = document.body.classList.contains("focus-mode-on");
    if (isFocus) {
      drawer.style.top = "0px";
      drawer.style.bottom = "0px";
      return;
    }
    const topEl = document.querySelector(".topbar");
    const statusEl = document.querySelector(".statusbar");
    const topPx = topEl ? Math.max(0, Math.round(topEl.getBoundingClientRect().bottom)) : 52;
    const bottomPx = statusEl
      ? Math.max(0, Math.round(window.innerHeight - statusEl.getBoundingClientRect().top))
      : 54;
    drawer.style.top = `${topPx}px`;
    drawer.style.bottom = `${bottomPx}px`;
  };
  updateDrawerBounds();
  window.addEventListener("resize", updateDrawerBounds);

  // Left-edge resize handle
  const resizeHandle = document.createElement("div");
  resizeHandle.className = "db-peek-resize-handle";
  resizeHandle.title = "Arraste para redimensionar";
  drawer.appendChild(resizeHandle);

  resizeHandle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = drawer.getBoundingClientRect().width;
    resizeHandle.classList.add("dragging");

    const onMove = (ev) => {
      const delta = startX - ev.clientX;
      const maxW = Math.min(820, window.innerWidth - 40);
      const nextW = Math.max(360, Math.min(maxW, startW + delta));
      drawer.style.width = `${Math.round(nextW)}px`;
    };
    const onUp = () => {
      resizeHandle.classList.remove("dragging");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setStoredWidth(drawer.getBoundingClientRect().width);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });

  // Header
  const header = document.createElement("div");
  header.className = "db-peek-header";

  const originEl = document.createElement("div");
  originEl.className = "db-peek-origin-badge";

  const actionsEl = document.createElement("div");
  actionsEl.className = "db-peek-header-actions";

  const primaryActionBtn = document.createElement("button");
  primaryActionBtn.type = "button";
  primaryActionBtn.className = "db-peek-action-btn";

  const menuBtn = document.createElement("button");
  menuBtn.type = "button";
  menuBtn.className = "db-peek-icon-btn";
  menuBtn.textContent = "•••";
  menuBtn.title = "Ações do item";

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "db-peek-icon-btn";
  closeBtn.textContent = "×";
  closeBtn.title = "Fechar (Esc)";

  actionsEl.appendChild(primaryActionBtn);
  actionsEl.appendChild(menuBtn);
  actionsEl.appendChild(closeBtn);
  header.appendChild(originEl);
  header.appendChild(actionsEl);
  drawer.appendChild(header);

  // Scroll body
  const scroll = document.createElement("div");
  scroll.className = "db-peek-scroll";
  drawer.appendChild(scroll);

  // Title row
  const titleRow = document.createElement("div");
  titleRow.className = "db-peek-title-row";

  const iconBtn = document.createElement("button");
  iconBtn.type = "button";
  iconBtn.className = "db-peek-emoji-btn";
  iconBtn.title = "Alterar ícone";

  const titleInput = document.createElement("input");
  titleInput.type = "text";
  titleInput.className = "db-peek-title-input";
  titleInput.placeholder = "Sem título";

  titleRow.appendChild(iconBtn);
  titleRow.appendChild(titleInput);
  scroll.appendChild(titleRow);

  // Properties container
  const propsGrid = document.createElement("div");
  propsGrid.className = "db-peek-props-grid";
  scroll.appendChild(propsGrid);

  const addPropBtn = document.createElement("button");
  addPropBtn.type = "button";
  addPropBtn.className = "db-peek-add-prop-btn";
  addPropBtn.textContent = "+ Adicionar propriedade";
  scroll.appendChild(addPropBtn);

  const divider = document.createElement("div");
  divider.className = "db-peek-divider";
  scroll.appendChild(divider);

  // Body section
  const bodySection = document.createElement("div");
  bodySection.className = "db-peek-body-section";

  const bodyHead = document.createElement("div");
  bodyHead.className = "db-peek-body-head";
  const bodyStatus = document.createElement("span");
  bodyStatus.className = "db-peek-save-status";
  bodyHead.appendChild(bodyStatus);

  const conflictBanner = document.createElement("div");
  conflictBanner.className = "db-peek-conflict-banner hidden";
  conflictBanner.textContent =
    "Esta nota está aberta no editor principal. Edite o conteúdo diretamente lá para evitar conflitos.";

  const bodyTextarea = document.createElement("textarea");
  bodyTextarea.className = "db-peek-body-textarea";
  bodyTextarea.placeholder = "Escreva anotações em Markdown aqui…";

  bodySection.appendChild(bodyHead);
  bodySection.appendChild(conflictBanner);
  bodySection.appendChild(bodyTextarea);
  scroll.appendChild(bodySection);

  document.body.appendChild(drawer);
  requestAnimationFrame(() => {
    drawer.classList.add("is-open");
  });

  const isMainEditorConflict = () =>
    row.rowKind === "note" &&
    Boolean(row.notePath) &&
    callbacks.getCurrentOpenNotePath?.() === row.notePath;

  const flushTitle = async () => {
    if (titleTimer) {
      clearTimeout(titleTimer);
      titleTimer = null;
    }
    if (!dirtyTitle) return;
    dirtyTitle = false;
    const next = titleInput.value.trim();
    if (!next || next === row.title) return;
    const updatedRow = await onRenameRow(row, next);
    if (updatedRow) {
      row = updatedRow;
      renderHeader();
    }
  };

  const flushBody = async () => {
    if (bodyTimer) {
      clearTimeout(bodyTimer);
      bodyTimer = null;
    }
    if (!dirtyBody || !currentNoteBodyLoaded) return;
    if (isMainEditorConflict()) {
      dirtyBody = false;
      return;
    }
    dirtyBody = false;
    const val = bodyTextarea.value;
    latestBodyValue = val;
    bodyStatus.textContent = "Salvando…";
    try {
      if (row.rowKind === "pure") {
        const target = (db.pureRows || []).find((p) => p.id === row.id);
        if (target) {
          target.quickNote = val;
          target.updatedAt = Math.floor(Date.now() / 1000);
          row.quickNote = val;
          db.updatedAt = target.updatedAt;
          await engine.saveDatabaseNow(vaultPath, db);
        }
      } else if (row.notePath) {
        await engine.writeNoteBody(vaultPath, row.notePath, val);
      }
      bodyStatus.textContent = "Salvo";
    } catch (err) {
      bodyStatus.textContent = "Erro ao salvar";
      callbacks.onToast?.(`Erro ao salvar conteúdo: ${err}`);
    }
  };

  const renderHeader = () => {
    const isPure = row.rowKind === "pure";
    originEl.innerHTML = `${COLUMN_TYPE_SVGS.origin || ""}<span>${
      isPure ? "Registro local" : row.origin || "Raiz"
    }</span>`;
    primaryActionBtn.textContent = isPure
      ? "Converter em nota (.md)"
      : "Abrir em tela cheia ↗";
  };

  const renderTitleSection = () => {
    if (row.icon) {
      iconBtn.textContent = row.icon;
      iconBtn.classList.remove("is-empty");
    } else {
      iconBtn.innerHTML =
        row.rowKind === "note"
          ? '<svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2.2h5.2L12.5 5.5V13.8a1 1 0 0 1-1 1h-7.5a1 1 0 0 1-1-1V3.2a1 1 0 0 1 1-1z"/><path d="M9 2.2v3.5h3.5"/></svg>'
          : "☺";
      iconBtn.classList.add("is-empty");
    }
    if (document.activeElement !== titleInput) {
      titleInput.value = row.title || "";
    }
  };

  const renderProperties = () => {
    propsGrid.innerHTML = "";
    db.columns
      .filter((col) => col.type !== "title")
      .forEach((col) => {
        const line = document.createElement("div");
        line.className = "db-peek-prop-row";

        const label = document.createElement("div");
        label.className = "db-peek-prop-label";
        label.innerHTML = `<span class="db-col-ico">${
          COLUMN_TYPE_SVGS[col.type] || ""
        }</span><span class="db-peek-prop-name"></span>`;
        label.querySelector(".db-peek-prop-name").textContent = col.name;

        const valWrap = document.createElement("div");
        valWrap.className = "db-peek-prop-val";
        const val = row.values?.[col.id];

        if (col.type === "origin") {
          const badge = document.createElement("span");
          badge.className = "db-origin-badge";
          badge.textContent = row.origin || "Local";
          valWrap.appendChild(badge);
        } else if (col.type === "checkbox") {
          const cbWrap = document.createElement("label");
          cbWrap.className = "db-check-cell is-peek";
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.className = "db-custom-check";
          cb.checked = val === true || val === "true";
          cb.addEventListener("change", async () => {
            await onUpdateCell(row, col, cb.checked);
            renderProperties();
          });
          cbWrap.appendChild(cb);
          valWrap.appendChild(cbWrap);
        } else if (col.type === "select" || col.type === "multi_select") {
          const isMulti = col.type === "multi_select";
          const trigger = document.createElement("button");
          trigger.type = "button";
          trigger.className = "db-peek-pill-trigger";
          const items = isMulti
            ? (Array.isArray(val)
                ? val
                : typeof val === "string" && val.trim()
                  ? val.split(",").map((s) => s.trim())
                  : []
              ).filter(Boolean)
            : val
              ? [String(val).trim()].filter(Boolean)
              : [];

          if (items.length === 0) {
            const empty = document.createElement("span");
            empty.className = "db-peek-empty-val";
            empty.textContent = "Vazio";
            trigger.appendChild(empty);
          } else {
            items.forEach((lbl) => {
              const opt = (col.options || []).find(
                (o) => o.label.toLowerCase() === String(lbl).toLowerCase()
              );
              const pill = document.createElement("span");
              pill.className = `db-pill db-pill-${normalizeColorKey(opt?.colorKey)}`;
              pill.textContent = opt?.label || lbl;
              trigger.appendChild(pill);
            });
          }

          trigger.addEventListener("click", (e) => {
            e.stopPropagation();
            openSelectPopover(trigger, {
              db,
              col,
              isMulti,
              currentValue: row.values?.[col.id],
              onChange: async (nextVal) => {
                await onUpdateCell(row, col, nextVal);
                renderProperties();
              },
              onSchemaChange: () => {
                onSchemaOrDataChanged();
                renderProperties();
              },
              onRenameOption: async (oldLabel, nextLabel) => {
                await onRenameOption?.(col, oldLabel, nextLabel);
                renderProperties();
              },
              onDeleteOption: async (deletedLabel) => {
                await onDeleteOption?.(col, deletedLabel);
                renderProperties();
              },
            });
          });
          valWrap.appendChild(trigger);
        } else if (col.type === "date") {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "db-peek-pill-trigger";
          const strVal = val ? String(val) : "";
          if (strVal) {
            const sp = document.createElement("span");
            sp.className = "db-date-text";
            sp.textContent = formatIsoToBr(strVal);
            btn.appendChild(sp);
          } else {
            const empty = document.createElement("span");
            empty.className = "db-peek-empty-val";
            empty.textContent = "Sem data";
            btn.appendChild(empty);
          }
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            openDatePopover(btn, {
              currentValue: strVal,
              onChange: async (nextIso) => {
                await onUpdateCell(row, col, nextIso);
                renderProperties();
              },
            });
          });
          valWrap.appendChild(btn);
        } else if (col.type === "url") {
          const urlRow = document.createElement("div");
          urlRow.className = "db-peek-url-row";
          const inp = document.createElement("input");
          inp.type = "url";
          inp.className = "db-peek-inline-input";
          inp.placeholder = "https://…";
          inp.value = val ? String(val) : "";
          inp.addEventListener("change", () => {
            onUpdateCell(row, col, inp.value.trim() || null);
          });
          urlRow.appendChild(inp);

          if (val && String(val).trim()) {
            const openUrlBtn = document.createElement("button");
            openUrlBtn.type = "button";
            openUrlBtn.className = "db-cell-edit-mini";
            openUrlBtn.textContent = "↗";
            openUrlBtn.title = "Abrir URL no navegador";
            openUrlBtn.addEventListener("click", () => {
              let target = String(val).trim();
              if (!/^https?:\/\//i.test(target)) target = `https://${target}`;
              callbacks.onOpenExternalUrl?.(target);
            });
            urlRow.appendChild(openUrlBtn);
          }
          valWrap.appendChild(urlRow);
        } else {
          const inp = document.createElement("input");
          inp.type = col.type === "number" ? "number" : "text";
          if (col.type === "number") inp.step = "any";
          inp.className = "db-peek-inline-input";
          inp.placeholder = "Vazio";
          inp.value = val !== undefined && val !== null ? String(val) : "";
          inp.addEventListener("change", () => {
            const raw = inp.value.trim();
            if (col.type === "number") {
              const num = raw === "" ? null : Number(raw);
              onUpdateCell(row, col, Number.isNaN(num) ? raw : num);
            } else {
              onUpdateCell(row, col, raw || null);
            }
          });
          valWrap.appendChild(inp);
        }

        line.appendChild(label);
        line.appendChild(valWrap);
        propsGrid.appendChild(line);
      });
  };

  const loadBodyContent = async () => {
    const conflict = isMainEditorConflict();
    conflictBanner.classList.toggle("hidden", !conflict);
    bodyTextarea.readOnly = conflict;

    if (row.rowKind === "pure") {
      currentNoteBodyLoaded = true;
      latestBodyValue = row.quickNote || "";
      bodyTextarea.value = latestBodyValue;
      bodyStatus.textContent = "";
      return;
    }

    currentNoteBodyLoaded = false;
    bodyStatus.textContent = "Carregando…";
    try {
      const content = await engine.readNoteBody(vaultPath, row.notePath);
      if (closed) return;
      currentNoteBodyLoaded = true;
      latestBodyValue = content || "";
      bodyTextarea.value = latestBodyValue;
      bodyStatus.textContent = conflict ? "Somente leitura" : "";
    } catch (err) {
      if (closed) return;
      bodyStatus.textContent = "Erro ao ler";
      callbacks.onToast?.(`Não foi possível ler o corpo da nota: ${err}`);
    }
  };

  // Events
  iconBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    openIconPopover(iconBtn, {
      currentIcon: row.icon || "",
      onSelect: async (nextIcon) => {
        await onUpdateIcon(row, nextIcon);
        row.icon = nextIcon || null;
        renderTitleSection();
      },
    });
  });

  titleInput.addEventListener("input", () => {
    dirtyTitle = true;
    if (titleTimer) clearTimeout(titleTimer);
    titleTimer = setTimeout(flushTitle, 550);
  });
  titleInput.addEventListener("blur", () => {
    flushTitle();
  });
  titleInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      flushTitle().then(() => bodyTextarea.focus());
    }
  });

  bodyTextarea.addEventListener("input", () => {
    if (!currentNoteBodyLoaded || isMainEditorConflict()) return;
    dirtyBody = true;
    bodyStatus.textContent = "Editando…";
    if (bodyTimer) clearTimeout(bodyTimer);
    bodyTimer = setTimeout(flushBody, 420);
  });
  bodyTextarea.addEventListener("blur", () => {
    flushBody();
  });

  addPropBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    openNewColumnPopover(addPropBtn, {
      db,
      onAddColumn: async (newCol) => {
        db.columns.push(newCol);
        db.updatedAt = Math.floor(Date.now() / 1000);
        await engine.saveDatabaseNow(vaultPath, db);
        onSchemaOrDataChanged();
        renderProperties();
      },
    });
  });

  primaryActionBtn.addEventListener("click", async () => {
    await flushTitle();
    await flushBody();
    if (row.rowKind === "pure") {
      const converted = await onConvertPureRow(row);
      if (converted) {
        row = converted;
        renderHeader();
        renderTitleSection();
        renderProperties();
        await loadBodyContent();
      }
    } else if (row.notePath) {
      const notePath = row.notePath;
      await close();
      callbacks.onOpenNotePath?.(notePath);
    }
  });

  menuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    openRowMenuPopover(menuBtn, {
      row,
      onOpenFull: async () => {
        await flushTitle();
        await flushBody();
        if (row.rowKind === "pure") {
          const converted = await onConvertPureRow(row);
          if (converted?.notePath) {
            await close();
            callbacks.onOpenNotePath?.(converted.notePath);
          }
        } else if (row.notePath) {
          const np = row.notePath;
          await close();
          callbacks.onOpenNotePath?.(np);
        }
      },
      onConvert:
        row.rowKind === "pure"
          ? async () => {
              await flushTitle();
              await flushBody();
              const converted = await onConvertPureRow(row);
              if (converted) {
                row = converted;
                renderHeader();
                renderTitleSection();
                renderProperties();
                await loadBodyContent();
              }
            }
          : null,
      onDelete: async () => {
        const deleted = await onDeleteRow(row);
        if (deleted) await close(true);
      },
    });
  });

  const onDocMouseDown = (e) => {
    if (closed) return;
    if (drawer.contains(e.target)) return;
    if (e.target.closest?.(".db-popover")) return;
    if (e.target.closest?.(".daijiro-dialog-overlay")) return;
    close();
  };

  const onDocKeyDown = (e) => {
    if (closed) return;
    if (e.key === "Escape") {
      if (document.querySelector(".db-popover")) return;
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };

  const close = async (immediate = false) => {
    if (closed) return;
    closed = true;
    closeActiveDbPopover();
    window.removeEventListener("resize", updateDrawerBounds);
    document.removeEventListener("mousedown", onDocMouseDown, true);
    document.removeEventListener("keydown", onDocKeyDown, true);
    if (activePeekHandle === handle) activePeekHandle = null;

    await flushTitle();
    await flushBody();

    drawer.classList.remove("is-open");
    if (immediate) {
      drawer.remove();
    } else {
      setTimeout(() => drawer.remove(), 180);
    }
  };

  closeBtn.addEventListener("click", () => close());

  setTimeout(() => {
    if (!closed) {
      document.addEventListener("mousedown", onDocMouseDown, true);
      document.addEventListener("keydown", onDocKeyDown, true);
    }
  }, 0);

  const handle = {
    close,
    getRowKey: () => `${row.rowKind}:${row.notePath || row.id}`,
  };
  activePeekHandle = handle;

  renderHeader();
  renderTitleSection();
  renderProperties();
  loadBodyContent();

  return handle;
}
