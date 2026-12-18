import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import Table from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import { TextSelection } from "@tiptap/pm/state";

import { markdownToHtml, docToMarkdown } from "./tiptap-markdown.js";
import {
  Column,
  ColumnList,
  Callout,
  Wikilink,
  DaijiroImage,
  LinkCard,
  DaijiroBehavior,
  Highlight,
} from "./tiptap-extensions.js";
import { attachSlashAndWikilinkMenu } from "./slash-menu.js";
import { attachBlockDragController } from "./block-drag.js";
import { attachTableControls } from "./table-controls.js";
import { DaijiroDatabase } from "./database-block.js";

export function createEditor(hostEl, callbacks = {}) {
  let hemingwayEnabled = false;
  let typewriterEnabled = false;
  let isRawMode = false;
  let suppressDocChange = false;
  let isPointerSelecting = false;
  let typingPulseTimer = null;

  const resolveImageSrc = callbacks.resolveImageSrc || ((s) => s);

  // Scroll container inside #editor-host (mirrors .cm-scroller geometry & scrolling)
  const scrollerEl = document.createElement("div");
  scrollerEl.className = "tiptap-scroller";

  const mountEl = document.createElement("div");
  mountEl.className = "tiptap-mount";
  scrollerEl.appendChild(mountEl);

  // Optional Raw Markdown <textarea> for </> inspection toggle
  const rawTextarea = document.createElement("textarea");
  rawTextarea.className = "raw-md-textarea hidden";
  rawTextarea.spellcheck = false;
  rawTextarea.setAttribute("aria-label", "Editor Markdown cru");
  rawTextarea.placeholder = "Markdown cru…";

  hostEl.innerHTML = "";
  hostEl.appendChild(scrollerEl);
  hostEl.appendChild(rawTextarea);

  let slashMenu = null;
  let blockDrag = null;
  let tableControls = null;

  function centerActiveBlockIfTypewriter() {
    if (!typewriterEnabled || isRawMode) return;
    requestAnimationFrame(() => {
      try {
        const { from } = editor.state.selection;
        const coords = editor.view.coordsAtPos(from);
        const scrollerRect = scrollerEl.getBoundingClientRect();
        const targetOffset = scrollerRect.top + scrollerRect.height * 0.45;
        const delta = coords.top - targetOffset;
        if (Math.abs(delta) > 12) {
          scrollerEl.scrollBy({ top: delta, behavior: "smooth" });
        }
      } catch (_) {}
    });
  }

  function getActiveFormatState() {
    if (isRawMode || !editor) {
      return {
        h1: false,
        h2: false,
        bold: false,
        italic: false,
        strike: false,
        inlineCode: false,
        highlight: false,
        list: false,
        orderedList: false,
        task: false,
        quote: false,
        code: false,
        table: false,
        link: false,
      };
    }
    return {
      h1: editor.isActive("heading", { level: 1 }),
      h2: editor.isActive("heading", { level: 2 }),
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      strike: editor.isActive("strike"),
      inlineCode: editor.isActive("code"),
      highlight: editor.isActive("highlight"),
      list: editor.isActive("bulletList"),
      orderedList: editor.isActive("orderedList"),
      task: editor.isActive("taskList"),
      quote: editor.isActive("blockquote"),
      code: editor.isActive("codeBlock"),
      table: editor.isActive("table"),
      link: editor.isActive("link"),
    };
  }

  function emitFormatState() {
    callbacks.onFormatStateChange?.(getActiveFormatState());
  }

  function emitSelectionForBubbleMenu() {
    if (!callbacks.onSelectionChange) return;
    if (isRawMode || !editor) {
      callbacks.onSelectionChange(null);
      return;
    }
    const { from, to, empty } = editor.state.selection;
    if (empty || isPointerSelecting || slashMenu?.isOpen()) {
      callbacks.onSelectionChange(null);
      return;
    }
    if (editor.isActive("codeBlock")) {
      callbacks.onSelectionChange(null);
      return;
    }
    try {
      let rect = null;
      const domSel = window.getSelection();
      if (domSel && domSel.rangeCount > 0 && !domSel.isCollapsed) {
        const range = domSel.getRangeAt(0);
        if (editor.view.dom.contains(range.commonAncestorContainer)) {
          const r = range.getBoundingClientRect();
          if (r && r.width > 0 && r.height > 0) {
            rect = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
          }
        }
      }
      const start = editor.view.coordsAtPos(from);
      const end = editor.view.coordsAtPos(to);
      if (!rect) {
        rect = {
          left: Math.min(start.left, end.left),
          right: Math.max(start.right, end.right),
          top: Math.min(start.top, end.top),
          bottom: Math.max(start.bottom, end.bottom),
        };
      }
      callbacks.onSelectionChange({
        from,
        to,
        start,
        end,
        rect,
        text: editor.state.doc.textBetween(from, to, " "),
      });
    } catch (_) {
      callbacks.onSelectionChange(null);
    }
  }

  const editor = new Editor({
    element: mountEl,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4, 5, 6] },
        codeBlock: true,
        blockquote: true,
        horizontalRule: true,
      }),
      TaskList,
      TaskItem.configure({
        nested: true,
      }),
      DaijiroImage.configure({
        inline: false,
        allowBase64: true,
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
      }),
      Placeholder.configure({
        placeholder:
          "Comece a escrever… (digite / para blocos, [[ para notas, ou arraste ⋮⋮ para colunas)",
      }),
      Table.configure({
        resizable: false,
      }),
      TableRow,
      TableHeader,
      TableCell,
      Column,
      ColumnList,
      Callout,
      Wikilink.configure({
        onOpenWikilink: (target) => callbacks.onOpenWikilink?.(target),
      }),
      Highlight,
      LinkCard.configure({
        fetchLinkPreview: callbacks.fetchLinkPreview || null,
        onOpenExternalUrl: callbacks.onOpenExternalUrl || null,
      }),
      DaijiroDatabase.configure({
        engine: callbacks.databaseEngine || null,
        getVaultPath: callbacks.getVaultPath || (() => null),
        getCurrentOpenNotePath: callbacks.getCurrentOpenNotePath || (() => null),
        onOpenNotePath: callbacks.onOpenNotePath || null,
        onRenameNotePath: callbacks.onRenameNotePath || null,
        onDeleteNotePath: callbacks.onDeleteNotePath || null,
        onOpenExternalUrl: callbacks.onOpenExternalUrl || null,
        onVaultChanged: callbacks.onVaultChanged || null,
        showInputDialog: callbacks.showInputDialog || null,
        showConfirmDialog: callbacks.showConfirmDialog || null,
        showChoiceDialog: callbacks.showChoiceDialog || null,
        onToast: callbacks.onToast || null,
      }),
      DaijiroBehavior.configure({
        isHemingway: () => hemingwayEnabled,
        onBlock: () => callbacks.onBlock?.(),
        onEnter: () => callbacks.onEnter?.(),
        isMenuOpen: () => Boolean(slashMenu?.isOpen()),
      }),
    ],
    content: "<p></p>",
    editorProps: {
      attributes: {
        class: "daijiro-prosemirror",
        spellcheck: "false",
      },
      handleClick(_view, _pos, event) {
        const target = event.target;
        if (target instanceof HTMLElement) {
          if (target.matches('input[type="checkbox"]')) {
            callbacks.onToggleTask?.();
          }
          const anchor = target.closest("a");
          if (anchor && anchor.href && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            callbacks.onOpenExternalUrl?.(anchor.href);
            return true;
          }
        }
        return false;
      },
    },
    onUpdate({ editor: ed }) {
      ed.view.dom.classList.add("is-typing");
      clearTimeout(typingPulseTimer);
      typingPulseTimer = setTimeout(() => {
        ed.view.dom.classList.remove("is-typing");
      }, 420);

      emitFormatState();
      if (suppressDocChange || isRawMode) return;
      const md = docToMarkdown(ed.state.doc);
      rawTextarea.value = md;
      callbacks.onDocChange?.(md);
    },
    onSelectionUpdate() {
      callbacks.onCursorChange?.();
      centerActiveBlockIfTypewriter();
      emitFormatState();
      emitSelectionForBubbleMenu();
    },
    onTransaction() {
      emitFormatState();
    },
  });

  // Attach Slash + [[ Wikilink Floating Menu
  slashMenu = attachSlashAndWikilinkMenu(editor, {
    isRawMode: () => isRawMode,
    getVaultNoteCompletions: callbacks.getVaultNoteCompletions || (() => []),
    onInsertImage: () => callbacks.onRequestImage?.(),
    onInsertDatabase: () => callbacks.onRequestDatabase?.(),
  });

  // Attach Notion-style ⋮⋮ Block Handle + Drag-and-Drop Columns
  const paneEl = hostEl.closest("#editor-pane") || hostEl;
  blockDrag = attachBlockDragController(paneEl, editor, {
    isRawMode: () => isRawMode,
    onSendBlockToTasks: callbacks.onSendBlockToTasks,
  });

  // Attach polished TipTap Simple Table Controls
  tableControls = attachTableControls(paneEl, editor, {
    isRawMode: () => isRawMode,
  });

  // Pointer selection guard so bubble menu doesn't flicker mid-drag
  editor.view.dom.addEventListener("mousedown", () => {
    isPointerSelecting = true;
    callbacks.onSelectionChange?.(null);
  });
  window.addEventListener("mouseup", () => {
    if (!isPointerSelecting) return;
    isPointerSelecting = false;
    setTimeout(emitSelectionForBubbleMenu, 0);
  });

  // Clicking empty padding below content focuses end of document
  scrollerEl.addEventListener("mousedown", (e) => {
    if (e.target === scrollerEl || e.target === mountEl) {
      e.preventDefault();
      editor.commands.focus("end");
    }
  });
  scrollerEl.addEventListener("scroll", () => {
    callbacks.onSelectionChange?.(null);
  });

  // Raw textarea events
  rawTextarea.addEventListener("input", () => {
    if (suppressDocChange || !isRawMode) return;
    callbacks.onDocChange?.(rawTextarea.value);
  });
  rawTextarea.addEventListener("keydown", (e) => {
    if (hemingwayEnabled && (e.key === "Backspace" || e.key === "Delete")) {
      e.preventDefault();
      callbacks.onBlock?.();
      return;
    }
    if (e.key === "Enter") {
      callbacks.onEnter?.();
    }
  });

  // Raw textarea helpers
  function updateRawLine(transformFn) {
    const val = rawTextarea.value;
    const start = rawTextarea.selectionStart;
    const lineStart = val.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    let lineEnd = val.indexOf("\n", start);
    if (lineEnd === -1) lineEnd = val.length;
    const line = val.slice(lineStart, lineEnd);
    const nextLine = transformFn(line);
    rawTextarea.value = val.slice(0, lineStart) + nextLine + val.slice(lineEnd);
    const pos = lineStart + nextLine.length;
    rawTextarea.selectionStart = pos;
    rawTextarea.selectionEnd = pos;
    rawTextarea.focus();
    callbacks.onDocChange?.(rawTextarea.value);
  }

  function wrapRawSelection(before, after, fallback) {
    const start = rawTextarea.selectionStart;
    const end = rawTextarea.selectionEnd;
    const val = rawTextarea.value;
    const selected = val.slice(start, end);
    let insert;
    if (selected.startsWith(before) && selected.endsWith(after) && selected.length >= before.length + after.length) {
      insert = selected.slice(before.length, selected.length - after.length);
    } else {
      insert = `${before}${selected || fallback}${after}`;
    }
    rawTextarea.value = val.slice(0, start) + insert + val.slice(end);
    rawTextarea.selectionStart = start;
    rawTextarea.selectionEnd = start + insert.length;
    rawTextarea.focus();
    callbacks.onDocChange?.(rawTextarea.value);
  }

  // Public API consumed by src/main.js
  return {
    get view() {
      return isRawMode ? { dom: rawTextarea } : editor.view;
    },

    get editor() {
      return editor;
    },

    getValue() {
      return isRawMode ? rawTextarea.value : docToMarkdown(editor.state.doc);
    },

    setValue(text, moveCursorEnd = false) {
      const normalized = String(text || "");
      rawTextarea.value = normalized;
      suppressDocChange = true;
      try {
        const html = markdownToHtml(normalized, { resolveImageSrc });
        editor.commands.setContent(html, false);
        if (moveCursorEnd) {
          editor.commands.focus("end");
        }
      } finally {
        suppressDocChange = false;
      }
      slashMenu?.close();
      blockDrag?.hide();
      tableControls?.hide();
      emitFormatState();
    },

    focus() {
      if (isRawMode) rawTextarea.focus();
      else editor.commands.focus();
    },

    focusStart() {
      if (isRawMode) {
        rawTextarea.selectionStart = 0;
        rawTextarea.selectionEnd = 0;
        rawTextarea.focus();
      } else {
        editor.commands.focus("start");
      }
    },

    hasFocus() {
      return isRawMode ? document.activeElement === rawTextarea : editor.isFocused;
    },

    setHemingway(val) {
      hemingwayEnabled = Boolean(val);
    },

    setTypewriter(val) {
      typewriterEnabled = Boolean(val);
      if (typewriterEnabled) centerActiveBlockIfTypewriter();
    },

    setRawMode(enabled) {
      const next = Boolean(enabled);
      if (next === isRawMode) return;
      isRawMode = next;
      slashMenu?.close();
      blockDrag?.hide();
      tableControls?.hide();
      callbacks.onSelectionChange?.(null);

      if (isRawMode) {
        rawTextarea.value = docToMarkdown(editor.state.doc);
        scrollerEl.classList.add("hidden");
        rawTextarea.classList.remove("hidden");
      } else {
        suppressDocChange = true;
        try {
          const html = markdownToHtml(rawTextarea.value, { resolveImageSrc });
          editor.commands.setContent(html, false);
        } finally {
          suppressDocChange = false;
        }
        rawTextarea.classList.add("hidden");
        scrollerEl.classList.remove("hidden");
      }
      emitFormatState();
    },

    isOverlayMenuOpen() {
      return Boolean(slashMenu?.isOpen());
    },

    closeOverlayMenus() {
      slashMenu?.close();
      blockDrag?.hide();
      tableControls?.hide();
      emitFormatState();
    },

    toggleLinePrefix(prefix) {
      if (isRawMode) {
        updateRawLine((line) =>
          line.startsWith(prefix) ? line.slice(prefix.length) : `${prefix}${line}`
        );
        return;
      }

      const chain = editor.chain().focus();
      if (prefix === "# ") chain.toggleHeading({ level: 1 }).run();
      else if (prefix === "## ") chain.toggleHeading({ level: 2 }).run();
      else if (prefix === "### ") chain.toggleHeading({ level: 3 }).run();
      else if (prefix === "- ") chain.toggleBulletList().run();
      else if (prefix === "- [ ] ") chain.toggleTaskList().run();
      else if (prefix === "> ") chain.toggleBlockquote().run();
      else chain.toggleBulletList().run();
    },

    cycleHeading() {
      if (isRawMode) {
        updateRawLine((line) => {
          if (line.startsWith("### ")) return line.slice(4);
          if (line.startsWith("## ")) return `### ${line.slice(3)}`;
          if (line.startsWith("# ")) return `## ${line.slice(2)}`;
          return `# ${line}`;
        });
        return;
      }

      if (editor.isActive("heading", { level: 1 })) {
        editor.chain().focus().setHeading({ level: 2 }).run();
      } else if (editor.isActive("heading", { level: 2 })) {
        editor.chain().focus().setHeading({ level: 3 }).run();
      } else if (editor.isActive("heading", { level: 3 })) {
        editor.chain().focus().setParagraph().run();
      } else {
        editor.chain().focus().setHeading({ level: 1 }).run();
      }
    },

    wrapSelection(before, after, fallback = "texto") {
      if (isRawMode) {
        wrapRawSelection(before, after, fallback);
        return;
      }

      if (before === "**") editor.chain().focus().toggleBold().run();
      else if (before === "*") editor.chain().focus().toggleItalic().run();
      else if (before === "~~") editor.chain().focus().toggleStrike().run();
      else if (before === "`") editor.chain().focus().toggleCode().run();
      else if (before === "[[") {
        const { from, to, empty } = editor.state.selection;
        const selectedText = empty
          ? fallback
          : editor.state.doc.textBetween(from, to, " ").trim() || fallback;
        editor
          .chain()
          .focus()
          .insertContentAt(
            { from, to },
            { type: "wikilink", attrs: { target: selectedText, label: selectedText } }
          )
          .run();
      }
    },

    toggleOrderedList() {
      if (isRawMode) {
        updateRawLine((line) => (/^\d+\.\s/.test(line) ? line.replace(/^\d+\.\s/, "") : `1. ${line}`));
        return;
      }
      editor.chain().focus().toggleOrderedList().run();
    },

    toggleHighlight() {
      if (isRawMode) {
        wrapRawSelection("==", "==", "destaque");
        return;
      }
      editor.chain().focus().toggleHighlight().run();
    },

    getSelectedText() {
      if (isRawMode) {
        const s = rawTextarea.selectionStart;
        const e = rawTextarea.selectionEnd;
        return s !== e ? rawTextarea.value.slice(s, e).trim() : "";
      }
      const { from, to, empty } = editor.state.selection;
      if (empty) return "";
      return editor.state.doc.textBetween(from, to, " ").trim();
    },

    getSelectedOrCurrentBlockText() {
      const selected = this.getSelectedText();
      if (selected) return selected;

      if (isRawMode) {
        const val = rawTextarea.value;
        const pos = rawTextarea.selectionStart;
        const start = val.lastIndexOf("\n", Math.max(0, pos - 1)) + 1;
        let end = val.indexOf("\n", pos);
        if (end === -1) end = val.length;
        return val
          .slice(start, end)
          .replace(/^[-*+]\s+\[[ xX]\]\s+/, "")
          .replace(/^[-*+]\s+/, "")
          .replace(/^\d+\.\s+/, "")
          .trim();
      }

      const { $from } = editor.state.selection;
      for (let d = $from.depth; d >= 1; d -= 1) {
        const node = $from.node(d);
        if (node.type.name === "taskItem" || node.type.name === "listItem") {
          const text = node.textContent.trim();
          if (text) return text;
        }
      }
      return $from.parent ? $from.parent.textContent.trim() : "";
    },

    insertCodeBlock() {
      if (isRawMode) {
        wrapRawSelection("```\n", "\n```", "código");
        return;
      }
      editor.chain().focus().toggleCodeBlock().run();
    },

    insertTableTemplate() {
      if (isRawMode) {
        const tpl = "\n| Coluna 1 | Coluna 2 |\n| --- | --- |\n| Item | Valor |\n";
        const pos = rawTextarea.selectionStart;
        rawTextarea.setRangeText(tpl, pos, rawTextarea.selectionEnd, "end");
        rawTextarea.focus();
        callbacks.onDocChange?.(rawTextarea.value);
        return;
      }
      editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    },

    insertDatabaseBlock(dbId) {
      if (!dbId) return;
      if (isRawMode) {
        const tpl = `\n<div data-type="daijiro-database" data-db-id="${dbId}"></div>\n`;
        const pos = rawTextarea.selectionStart;
        rawTextarea.setRangeText(tpl, pos, rawTextarea.selectionEnd, "end");
        rawTextarea.focus();
        callbacks.onDocChange?.(rawTextarea.value);
        return;
      }
      editor
        .chain()
        .focus()
        .insertContent({ type: "daijiroDatabase", attrs: { dbId } })
        .run();
    },

    insertColumnsTemplate(count = 2) {
      const colCount = Math.max(2, Math.min(3, count));
      if (isRawMode) {
        const cols = Array.from(
          { length: colCount },
          (_, i) => `<div data-type="column">\n\n### Coluna ${i + 1}\n\nConteúdo...\n\n</div>`
        ).join("\n");
        const tpl = `\n<div data-type="column-list">\n${cols}\n</div>\n`;
        const pos = rawTextarea.selectionStart;
        rawTextarea.setRangeText(tpl, pos, rawTextarea.selectionEnd, "end");
        rawTextarea.focus();
        callbacks.onDocChange?.(rawTextarea.value);
        return;
      }

      const columns = Array.from({ length: colCount }, (_, i) => ({
        type: "column",
        content: [
          {
            type: "heading",
            attrs: { level: 3 },
            content: [{ type: "text", text: `Coluna ${i + 1}` }],
          },
          {
            type: "paragraph",
            content: [{ type: "text", text: "Conteúdo..." }],
          },
        ],
      }));
      editor.chain().focus().insertContent({ type: "columnList", content: columns }).run();
    },

    insertCalloutTemplate(type = "nota", title = "Nota") {
      if (isRawMode) {
        const tpl = `\n> [!${type}] ${title}\n> Escreva aqui...\n`;
        const pos = rawTextarea.selectionStart;
        rawTextarea.setRangeText(tpl, pos, rawTextarea.selectionEnd, "end");
        rawTextarea.focus();
        callbacks.onDocChange?.(rawTextarea.value);
        return;
      }
      editor
        .chain()
        .focus()
        .insertContent({
          type: "callout",
          attrs: { calloutType: type, calloutTitle: title },
          content: [{ type: "paragraph", content: [{ type: "text", text: "Escreva aqui..." }] }],
        })
        .run();
    },

    insertWikilinkTrigger() {
      if (isRawMode) {
        wrapRawSelection("[[", "]]", "Nota");
        return;
      }
      editor.chain().focus().insertContent("[[").run();
    },

    insertImageMarkdown(relPath, alt = "") {
      if (isRawMode) {
        const mdImg = `![${alt}](${relPath})`;
        const pos = rawTextarea.selectionStart;
        rawTextarea.setRangeText(mdImg, pos, rawTextarea.selectionEnd, "end");
        rawTextarea.focus();
        callbacks.onDocChange?.(rawTextarea.value);
        return;
      }
      const src = resolveImageSrc(relPath) || relPath;
      editor
        .chain()
        .focus()
        .setImage({ src, rawSrc: relPath, alt })
        .run();
    },

    async insertMarkdownLink() {
      if (isRawMode) {
        const start = rawTextarea.selectionStart;
        const end = rawTextarea.selectionEnd;
        const selected = rawTextarea.value.slice(start, end) || "texto";
        const ins = `[${selected}]()`;
        rawTextarea.setRangeText(ins, start, end, "start");
        const urlPos = start + selected.length + 3;
        rawTextarea.selectionStart = urlPos;
        rawTextarea.selectionEnd = urlPos;
        rawTextarea.focus();
        callbacks.onDocChange?.(rawTextarea.value);
        return;
      }

      if (editor.isActive("link") && editor.state.selection.empty) {
        editor.chain().focus().unsetLink().run();
        return;
      }

      const currentHref = editor.getAttributes("link")?.href || "https://";
      if (callbacks.onRequestLinkUrl) {
        const url = await callbacks.onRequestLinkUrl(currentHref);
        if (url === null) return;
        const trimmed = String(url).trim();
        if (!trimmed) {
          editor.chain().focus().unsetLink().run();
          return;
        }
        if (editor.state.selection.empty) {
          editor
            .chain()
            .focus()
            .insertContent(`<a href="${trimmed}">${trimmed}</a>`)
            .run();
        } else {
          editor.chain().focus().setLink({ href: trimmed }).run();
        }
      }
    },

    goToLine(lineNumber) {
      const targetLine = Math.max(1, Number(lineNumber) || 1);
      if (isRawMode) {
        const lines = rawTextarea.value.split("\n");
        let offset = 0;
        for (let i = 0; i < Math.min(targetLine - 1, lines.length); i += 1) {
          offset += lines[i].length + 1;
        }
        rawTextarea.focus();
        rawTextarea.selectionStart = offset;
        rawTextarea.selectionEnd = offset;
        const lineHeight = parseFloat(getComputedStyle(rawTextarea).lineHeight) || 26;
        rawTextarea.scrollTop = Math.max(0, (targetLine - 3) * lineHeight);
        return;
      }

      // Match serialized line content to ProseMirror textblock
      const mdLines = docToMarkdown(editor.state.doc).split("\n");
      const rawLine = (mdLines[targetLine - 1] || "")
        .replace(/^#{1,6}\s+/, "")
        .replace(/^>\s*(?:\[![^\]]+\]\s*)?/, "")
        .replace(/^[-*+]\s+(?:\[[ xX]\]\s+)?/, "")
        .trim();

      let matchedPos = null;
      if (rawLine) {
        const needle = rawLine.slice(0, 40).toLowerCase();
        editor.state.doc.descendants((node, pos) => {
          if (matchedPos !== null) return false;
          if (node.isTextblock && node.textContent.toLowerCase().includes(needle)) {
            matchedPos = pos + 1;
            return false;
          }
        });
      }

      if (matchedPos === null) {
        // Fallback: approximate by block index ratio
        const ratio = Math.min(1, (targetLine - 1) / Math.max(1, mdLines.length));
        const maxPos = Math.max(1, editor.state.doc.content.size - 1);
        matchedPos = Math.min(maxPos, Math.max(1, Math.floor(ratio * maxPos)));
      }

      try {
        const tr = editor.state.tr.setSelection(
          TextSelection.near(editor.state.doc.resolve(matchedPos))
        );
        editor.view.dispatch(tr);
        editor.view.focus();
        const domInfo = editor.view.domAtPos(editor.state.selection.from);
        const el =
          domInfo.node instanceof HTMLElement ? domInfo.node : domInfo.node?.parentElement;
        el?.scrollIntoView({ block: "center", behavior: "smooth" });
      } catch (_) {
        editor.commands.focus();
      }
    },
  };
}
