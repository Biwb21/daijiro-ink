// Subtle floating & edge controls for TipTap simple Markdown tables.

export function attachTableControls(editorPaneEl, editor, options = {}) {
  const barEl = document.createElement("div");
  barEl.className = "table-ctrl-bar hidden";
  barEl.innerHTML =
    '<button type="button" class="table-ctrl-btn" data-tact="delRow" title="Excluir linha atual">−Lin</button>' +
    '<button type="button" class="table-ctrl-btn" data-tact="delCol" title="Excluir coluna atual">−Col</button>' +
    '<button type="button" class="table-ctrl-btn" data-tact="toggleHeader" title="Alternar linha de cabeçalho">Cab.</button>' +
    '<button type="button" class="table-ctrl-btn danger" data-tact="delTable" title="Excluir tabela">×</button>';

  const addRowBtn = document.createElement("button");
  addRowBtn.type = "button";
  addRowBtn.className = "table-edge-add is-bottom hidden";
  addRowBtn.title = "Adicionar linha abaixo";
  addRowBtn.setAttribute("aria-label", "Adicionar linha abaixo");
  addRowBtn.textContent = "+";

  const addColBtn = document.createElement("button");
  addColBtn.type = "button";
  addColBtn.className = "table-edge-add is-right hidden";
  addColBtn.title = "Adicionar coluna à direita";
  addColBtn.setAttribute("aria-label", "Adicionar coluna à direita");
  addColBtn.textContent = "+";

  document.body.appendChild(barEl);
  document.body.appendChild(addRowBtn);
  document.body.appendChild(addColBtn);

  let activeTable = null;
  let hideTimer = null;

  const isEnabled = () => !options.isRawMode?.();

  function getFocusedTableEl() {
    if (!isEnabled() || !editor.isActive("table")) return null;
    try {
      const { from } = editor.state.selection;
      const domInfo = editor.view.domAtPos(from);
      const node = domInfo.node instanceof Element ? domInfo.node : domInfo.node?.parentElement;
      const tbl = node?.closest?.("table");
      if (tbl && !tbl.closest(".daijiro-db-block") && editor.view.dom.contains(tbl)) {
        return tbl;
      }
    } catch (_) {}
    return null;
  }

  function hideAll() {
    activeTable = null;
    barEl.classList.add("hidden");
    addRowBtn.classList.add("hidden");
    addColBtn.classList.add("hidden");
  }

  function positionControls(tableEl) {
    if (!tableEl || !document.contains(tableEl) || !isEnabled()) {
      hideAll();
      return;
    }
    const rect = tableEl.getBoundingClientRect();
    const scroller = editorPaneEl.querySelector(".tiptap-scroller");
    const bounds = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };

    if (rect.width <= 0 || rect.height <= 0 || rect.bottom < bounds.top + 10 || rect.top > bounds.bottom - 10) {
      hideAll();
      return;
    }

    activeTable = tableEl;
    barEl.classList.remove("hidden");
    addRowBtn.classList.remove("hidden");
    addColBtn.classList.remove("hidden");

    const barRect = barEl.getBoundingClientRect();
    const barLeft = Math.max(10, Math.min(window.innerWidth - barRect.width - 10, rect.right - barRect.width));
    const barTop = Math.max(bounds.top + 4, rect.top - barRect.height - 6);
    barEl.style.left = `${Math.round(barLeft)}px`;
    barEl.style.top = `${Math.round(barTop)}px`;

    addRowBtn.style.left = `${Math.round(rect.left + rect.width / 2 - 13)}px`;
    addRowBtn.style.top = `${Math.round(rect.bottom + 4)}px`;

    addColBtn.style.left = `${Math.round(rect.right + 5)}px`;
    addColBtn.style.top = `${Math.round(rect.top + rect.height / 2 - 13)}px`;
  }

  function ensureSelectionInTable(tableEl, preferLastCell = false) {
    if (!tableEl) return false;
    const focused = getFocusedTableEl();
    if (focused === tableEl && editor.isActive("table")) return true;

    const cells = tableEl.querySelectorAll("td, th");
    if (!cells.length) return false;
    const cell = preferLastCell ? cells[cells.length - 1] : cells[0];
    try {
      const pos = editor.view.posAtDOM(cell, 0);
      editor.chain().focus().setTextSelection(pos + 1).run();
      return editor.isActive("table");
    } catch (_) {
      return false;
    }
  }

  function runTableAction(action) {
    const tbl = activeTable || getFocusedTableEl();
    if (!tbl) return;

    if (action === "addRow") {
      if (!ensureSelectionInTable(tbl, true)) return;
      editor.chain().focus().addRowAfter().run();
    } else if (action === "addCol") {
      if (!ensureSelectionInTable(tbl, true)) return;
      editor.chain().focus().addColumnAfter().run();
    } else if (action === "delRow") {
      if (!ensureSelectionInTable(tbl, false)) return;
      editor.chain().focus().deleteRow().run();
    } else if (action === "delCol") {
      if (!ensureSelectionInTable(tbl, false)) return;
      editor.chain().focus().deleteColumn().run();
    } else if (action === "toggleHeader") {
      if (!ensureSelectionInTable(tbl, false)) return;
      editor.chain().focus().toggleHeaderRow().run();
    } else if (action === "delTable") {
      if (!ensureSelectionInTable(tbl, false)) return;
      editor.chain().focus().deleteTable().run();
      hideAll();
      return;
    }

    requestAnimationFrame(() => {
      const nextTbl = getFocusedTableEl() || (document.contains(tbl) ? tbl : null);
      if (nextTbl) positionControls(nextTbl);
      else hideAll();
    });
  }

  const keepFocus = (e) => e.preventDefault();
  barEl.addEventListener("mousedown", keepFocus);
  addRowBtn.addEventListener("mousedown", keepFocus);
  addColBtn.addEventListener("mousedown", keepFocus);

  barEl.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tact]");
    if (!btn) return;
    runTableAction(btn.dataset.tact);
  });
  addRowBtn.addEventListener("click", () => runTableAction("addRow"));
  addColBtn.addEventListener("click", () => runTableAction("addCol"));

  const scheduleHideIfNotFocused = () => {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      const focused = getFocusedTableEl();
      if (focused) {
        positionControls(focused);
      } else {
        hideAll();
      }
    }, 180);
  };

  [barEl, addRowBtn, addColBtn].forEach((el) => {
    el.addEventListener("mouseenter", () => clearTimeout(hideTimer));
    el.addEventListener("mouseleave", scheduleHideIfNotFocused);
  });

  const onMouseMove = (e) => {
    if (!isEnabled()) return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    if (barEl.contains(target) || addRowBtn.contains(target) || addColBtn.contains(target)) {
      clearTimeout(hideTimer);
      return;
    }
    const tbl = target.closest(".daijiro-prosemirror table");
    if (tbl && !tbl.closest(".daijiro-db-block")) {
      clearTimeout(hideTimer);
      positionControls(tbl);
      return;
    }
    const focused = getFocusedTableEl();
    if (focused) {
      clearTimeout(hideTimer);
      positionControls(focused);
    } else if (activeTable) {
      scheduleHideIfNotFocused();
    }
  };

  const syncFromSelection = () => {
    if (!isEnabled()) {
      hideAll();
      return;
    }
    const focused = getFocusedTableEl();
    if (focused) {
      clearTimeout(hideTimer);
      positionControls(focused);
    } else if (activeTable) {
      const rect = activeTable.getBoundingClientRect();
      if (!rect.width) hideAll();
    }
  };

  const onScrollOrResize = () => {
    if (!activeTable) return;
    const focused = getFocusedTableEl();
    if (focused) positionControls(focused);
    else hideAll();
  };

  editorPaneEl.addEventListener("mousemove", onMouseMove);
  editorPaneEl.addEventListener("scroll", onScrollOrResize, true);
  window.addEventListener("resize", onScrollOrResize);
  editor.on("selectionUpdate", syncFromSelection);
  editor.on("update", syncFromSelection);

  return {
    hide: hideAll,
    destroy() {
      clearTimeout(hideTimer);
      editorPaneEl.removeEventListener("mousemove", onMouseMove);
      editorPaneEl.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
      editor.off("selectionUpdate", syncFromSelection);
      editor.off("update", syncFromSelection);
      barEl.remove();
      addRowBtn.remove();
      addColBtn.remove();
    },
  };
}
