// Floating Slash Command ("/") and Wikilink ("[[") Menu for TipTap Core (Vanilla JS, Daijiro Desk style).

const SLASH_ITEMS = [
  { id: "h1", icon: "H1", label: "Título 1", detail: "# Título principal" },
  { id: "h2", icon: "H2", label: "Título 2", detail: "## Subtítulo" },
  { id: "task", icon: "☑", label: "Checklist", detail: "- [ ] Tarefa" },
  { id: "callout", icon: "◈", label: "Bloco de Destaque", detail: "> [!nota] Callout" },
  { id: "table", icon: "▦", label: "Tabela", detail: "Grade 3×3" },
  { id: "database", icon: "▤", label: "Banco de Dados de Pasta", detail: "Tabela / Kanban das notas da pasta" },
  { id: "code", icon: "<>", label: "Bloco de Código", detail: "```código```" },
  { id: "columns", icon: "▥", label: "2 Colunas", detail: "Blocos lado a lado" },
  { id: "image", icon: "Img", label: "Imagem", detail: "Importar imagem do cofre" },
];

export function attachSlashAndWikilinkMenu(editor, options = {}) {
  const menuEl = document.createElement("div");
  menuEl.className = "daijiro-slash-menu hidden";
  document.body.appendChild(menuEl);

  let state = null; // { mode: "slash"|"wikilink", from, to, items, selectedIdx }
  let suppressed = false;

  const isOpen = () => Boolean(state && state.items.length > 0 && !menuEl.classList.contains("hidden"));

  const close = (suppressCurrent = false) => {
    state = null;
    if (suppressCurrent) suppressed = true;
    menuEl.classList.add("hidden");
    menuEl.innerHTML = "";
  };

  const executeItem = (item) => {
    if (!state) return;
    const { mode, from, to } = state;
    close(true);

    if (mode === "wikilink") {
      const target = item.label || item.target || "";
      const tr = editor.state.tr;
      const after = editor.state.doc.textBetween(to, Math.min(to + 2, editor.state.doc.content.size));
      const replaceEnd = after === "]]" ? to + 2 : to;
      const wikilinkNode = editor.state.schema.nodes.wikilink?.create({
        target,
        label: target,
      });
      if (wikilinkNode) {
        tr.replaceWith(from, replaceEnd, [wikilinkNode, editor.state.schema.text(" ")]);
        editor.view.dispatch(tr);
      }
      editor.view.focus();
      return;
    }

    // Slash command: remove `/query` first
    editor.chain().focus().deleteRange({ from, to }).run();

    switch (item.id) {
      case "h1":
        editor.chain().focus().setHeading({ level: 1 }).run();
        break;
      case "h2":
        editor.chain().focus().setHeading({ level: 2 }).run();
        break;
      case "task":
        editor.chain().focus().toggleTaskList().run();
        break;
      case "callout":
        editor
          .chain()
          .focus()
          .insertContent({
            type: "callout",
            attrs: { calloutType: "nota", calloutTitle: "Nota" },
            content: [{ type: "paragraph", content: [{ type: "text", text: "Escreva aqui..." }] }],
          })
          .run();
        break;
      case "table":
        editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
        break;
      case "database":
        editor
          .chain()
          .focus()
          .insertContent({ type: "folderDatabase" })
          .run();
        break;
      case "code":
        editor.chain().focus().toggleCodeBlock().run();
        break;
      case "columns":
        editor
          .chain()
          .focus()
          .insertContent({
            type: "columnList",
            content: [
              {
                type: "column",
                content: [
                  { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Coluna 1" }] },
                  { type: "paragraph", content: [{ type: "text", text: "Conteúdo da esquerda..." }] },
                ],
              },
              {
                type: "column",
                content: [
                  { type: "heading", attrs: { level: 3 }, content: [{ type: "text", text: "Coluna 2" }] },
                  { type: "paragraph", content: [{ type: "text", text: "Conteúdo da direita..." }] },
                ],
              },
            ],
          })
          .run();
        break;
      case "image":
        options.onInsertImage?.();
        break;
    }
  };

  const renderMenu = () => {
    if (!state || !state.items.length) {
      close();
      return;
    }

    menuEl.innerHTML = "";
    state.items.forEach((item, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `daijiro-slash-item${idx === state.selectedIdx ? " active" : ""}`;

      const icon = document.createElement("span");
      icon.className = "daijiro-slash-ico";
      icon.textContent = item.icon || "✦";

      const main = document.createElement("span");
      main.className = "daijiro-slash-main";
      const title = document.createElement("span");
      title.className = "daijiro-slash-label";
      title.textContent = item.label;
      main.appendChild(title);

      if (item.detail) {
        const detail = document.createElement("span");
        detail.className = "daijiro-slash-detail";
        detail.textContent = item.detail;
        main.appendChild(detail);
      }

      btn.appendChild(icon);
      btn.appendChild(main);

      btn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        executeItem(item);
      });
      menuEl.appendChild(btn);
    });

    menuEl.classList.remove("hidden");

    try {
      const coords = editor.view.coordsAtPos(editor.state.selection.from);
      const menuRect = menuEl.getBoundingClientRect();
      const pad = 12;
      let left = coords.left;
      let top = coords.bottom + 6;
      if (left + menuRect.width > window.innerWidth - pad) {
        left = Math.max(pad, window.innerWidth - menuRect.width - pad);
      }
      if (top + menuRect.height > window.innerHeight - pad) {
        top = Math.max(pad, coords.top - menuRect.height - 6);
      }
      menuEl.style.left = `${Math.round(left)}px`;
      menuEl.style.top = `${Math.round(top)}px`;
    } catch (_) {}

    const activeEl = menuEl.querySelector(".daijiro-slash-item.active");
    activeEl?.scrollIntoView({ block: "nearest" });
  };

  const evaluateTrigger = () => {
    if (options.isRawMode?.()) {
      close();
      return;
    }

    const { selection } = editor.state;
    if (!selection.empty) {
      suppressed = false;
      close();
      return;
    }

    const { $from } = selection;
    const blockStart = $from.start();
    const textBefore = editor.state.doc.textBetween(blockStart, $from.pos, "\n", "\0");

    // 1. Check [[ wikilink trigger anywhere in current textblock
    const wikiMatch = /\[\[([^\[\]\n\0]*)$/.exec(textBefore);
    if (wikiMatch) {
      if (suppressed) return;
      const query = wikiMatch[1].trim().toLowerCase();
      const from = $from.pos - wikiMatch[0].length;
      const to = $from.pos;
      const notes = options.getVaultNoteCompletions ? options.getVaultNoteCompletions() : [];
      const items = notes
        .filter((n) => !query || n.label.toLowerCase().includes(query))
        .slice(0, 12)
        .map((n) => ({
          id: `wiki:${n.label}`,
          icon: "[[",
          label: n.label,
          detail: n.folder || "Raiz do cofre",
        }));

      if (!items.length && query) {
        items.push({
          id: `wiki-new:${wikiMatch[1].trim()}`,
          icon: "+",
          label: wikiMatch[1].trim(),
          detail: "Criar link para nova nota",
        });
      }

      if (!items.length) {
        close();
        return;
      }

      state = {
        mode: "wikilink",
        from,
        to,
        items,
        selectedIdx: state?.mode === "wikilink" ? Math.min(state.selectedIdx, items.length - 1) : 0,
      };
      renderMenu();
      return;
    }

    // 2. Check / slash command at start of an empty/command paragraph
    if ($from.parent.type.name === "paragraph" && !editor.isActive("codeBlock")) {
      const slashMatch = /^\/([^\s\0]*)$/.exec(textBefore);
      if (slashMatch) {
        if (suppressed) return;
        const query = slashMatch[1].toLowerCase();
        const items = SLASH_ITEMS.filter(
          (it) =>
            !query ||
            it.label.toLowerCase().includes(query) ||
            it.id.toLowerCase().includes(query)
        );
        if (!items.length) {
          close();
          return;
        }
        state = {
          mode: "slash",
          from: blockStart,
          to: $from.pos,
          items,
          selectedIdx: state?.mode === "slash" ? Math.min(state.selectedIdx, items.length - 1) : 0,
        };
        renderMenu();
        return;
      }
    }

    suppressed = false;
    close();
  };

  const onUpdate = () => {
    suppressed = false;
    evaluateTrigger();
  };

  const onSelectionUpdate = () => {
    evaluateTrigger();
  };

  const onKeyDown = (e) => {
    if (!isOpen()) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      state.selectedIdx = (state.selectedIdx + 1) % state.items.length;
      renderMenu();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      state.selectedIdx = (state.selectedIdx - 1 + state.items.length) % state.items.length;
      renderMenu();
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      executeItem(state.items[state.selectedIdx]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    }
  };

  const onBlur = () => {
    setTimeout(() => {
      if (!editor.isFocused) close();
    }, 120);
  };

  editor.on("update", onUpdate);
  editor.on("selectionUpdate", onSelectionUpdate);
  editor.on("blur", onBlur);
  editor.view.dom.addEventListener("keydown", onKeyDown, true);

  return {
    isOpen,
    close,
    destroy() {
      editor.off("update", onUpdate);
      editor.off("selectionUpdate", onSelectionUpdate);
      editor.off("blur", onBlur);
      editor.view.dom.removeEventListener("keydown", onKeyDown, true);
      menuEl.remove();
    },
  };
}
