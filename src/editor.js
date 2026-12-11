import {
  EditorState,
  Compartment,
  Prec,
  Transaction,
  EditorSelection,
} from "@codemirror/state";
import {
  EditorView,
  keymap,
  drawSelection,
  highlightActiveLine,
  placeholder,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentMore,
  indentLess,
} from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import {
  HighlightStyle,
  syntaxHighlighting,
  indentUnit,
} from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { startCompletion } from "@codemirror/autocomplete";

const daijiroHighlightStyle = HighlightStyle.define([
  { tag: tags.heading1, color: "var(--cream-bright)", fontWeight: "700" },
  { tag: tags.heading2, color: "var(--cream-bright)", fontWeight: "700" },
  { tag: tags.heading3, color: "var(--cream-bright)", fontWeight: "600" },
  { tag: [tags.heading4, tags.heading5, tags.heading6], color: "var(--cream-bright)", fontWeight: "600" },
  { tag: tags.strong, color: "var(--cream-bright)", fontWeight: "700" },
  { tag: tags.emphasis, color: "var(--cream)", fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through", color: "var(--muted)" },
  { tag: tags.quote, color: "var(--cream-soft)", fontStyle: "italic" },
  { tag: [tags.monospace, tags.processingInstruction], color: "var(--cream-soft)" },
  { tag: [tags.link, tags.url], color: "var(--accent-text)" },
  { tag: tags.meta, color: "var(--muted)" },
]);

export function createEditor(hostEl, callbacks = {}) {
  let hemingwayEnabled = false;
  let typewriterEnabled = false;
  let typingPulseTimer = null;
  let suppressDocChange = false;

  const livePreviewCompartment = new Compartment();
  const autocompleteCompartment = new Compartment();

  function handleSmartListEnter(view) {
    const sel = view.state.selection.main;
    if (!sel.empty) return false;

    const line = view.state.doc.lineAt(sel.head);
    const lineBeforeCaret = line.text.slice(0, sel.head - line.from);
    const restOfLine = line.text.slice(sel.head - line.from);

    const taskMatch = lineBeforeCaret.match(/^(\s*)([-*+])\s+\[( |x|X)\]\s+(.*)$/);
    if (taskMatch) {
      const [, indent, bullet, , content] = taskMatch;
      if (content.trim() === "" && restOfLine.trim() === "") {
        view.dispatch({
          changes: { from: line.from, to: sel.head, insert: "" },
          scrollIntoView: true,
        });
      } else {
        const ins = `\n${indent}${bullet} [ ] `;
        view.dispatch({
          changes: { from: sel.head, to: sel.head, insert: ins },
          selection: EditorSelection.cursor(sel.head + ins.length),
          scrollIntoView: true,
        });
      }
      return true;
    }

    const bulletMatch = lineBeforeCaret.match(/^(\s*)([-*+])\s+(.*)$/);
    if (bulletMatch) {
      const [, indent, bullet, content] = bulletMatch;
      if (content.trim() === "" && restOfLine.trim() === "") {
        view.dispatch({
          changes: { from: line.from, to: sel.head, insert: "" },
          scrollIntoView: true,
        });
      } else {
        const ins = `\n${indent}${bullet} `;
        view.dispatch({
          changes: { from: sel.head, to: sel.head, insert: ins },
          selection: EditorSelection.cursor(sel.head + ins.length),
          scrollIntoView: true,
        });
      }
      return true;
    }

    const orderedMatch = lineBeforeCaret.match(/^(\s*)(\d+)([.)])\s+(.*)$/);
    if (orderedMatch) {
      const [, indent, numStr, punct, content] = orderedMatch;
      if (content.trim() === "" && restOfLine.trim() === "") {
        view.dispatch({
          changes: { from: line.from, to: sel.head, insert: "" },
          scrollIntoView: true,
        });
      } else {
        const nextNum = parseInt(numStr, 10) + 1;
        const ins = `\n${indent}${nextNum}${punct} `;
        view.dispatch({
          changes: { from: sel.head, to: sel.head, insert: ins },
          selection: EditorSelection.cursor(sel.head + ins.length),
          scrollIntoView: true,
        });
      }
      return true;
    }

    const quoteMatch = lineBeforeCaret.match(/^(\s*>\s?)(.*)$/);
    if (quoteMatch) {
      const [, prefix, content] = quoteMatch;
      if (content.trim() === "" && restOfLine.trim() === "") {
        view.dispatch({
          changes: { from: line.from, to: sel.head, insert: "" },
          scrollIntoView: true,
        });
      } else {
        const ins = `\n${prefix}`;
        view.dispatch({
          changes: { from: sel.head, to: sel.head, insert: ins },
          selection: EditorSelection.cursor(sel.head + ins.length),
          scrollIntoView: true,
        });
      }
      return true;
    }

    return false;
  }

  function handleSmartTab(view) {
    const sel = view.state.selection.main;
    const line = view.state.doc.lineAt(sel.head);
    const isListLine = /^\s*([-*+]\s+|\d+[.)]\s+)/.test(line.text);
    if (!sel.empty || isListLine) {
      return indentMore(view);
    }
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert: "  " },
      selection: EditorSelection.cursor(sel.from + 2),
      scrollIntoView: true,
    });
    return true;
  }

  function centerActiveLine(smooth = true) {
    if (!typewriterEnabled) return;
    requestAnimationFrame(() => {
      const head = view.state.selection.main.head;
      const coords = view.coordsAtPos(head);
      if (!coords) return;
      const scroller = view.scrollDOM;
      const scrollerRect = scroller.getBoundingClientRect();
      const targetOffset = scrollerRect.top + scrollerRect.height * 0.44;
      const delta = coords.top - targetOffset;
      if (Math.abs(delta) > 3) {
        scroller.scrollBy({
          top: delta,
          behavior: smooth ? "smooth" : "auto",
        });
      }
    });
  }

  const hemingwayFilter = EditorState.transactionFilter.of((tr) => {
    if (hemingwayEnabled && tr.docChanged && tr.isUserEvent("delete")) {
      return [];
    }
    return tr;
  });

  const smartKeymap = Prec.high(
    keymap.of([
      {
        key: "Enter",
        run: (v) => handleSmartListEnter(v),
      },
      {
        key: "Tab",
        run: (v) => handleSmartTab(v),
        shift: (v) => indentLess(v),
      },
    ])
  );

  const hemingwayKeymap = Prec.highest(
    keymap.of([
      {
        key: "Backspace",
        run: () => {
          if (!hemingwayEnabled) return false;
          if (callbacks.onBlock) callbacks.onBlock();
          return true;
        },
      },
      {
        key: "Delete",
        run: () => {
          if (!hemingwayEnabled) return false;
          if (callbacks.onBlock) callbacks.onBlock();
          return true;
        },
      },
      {
        key: "Mod-x",
        run: () => {
          if (!hemingwayEnabled) return false;
          if (callbacks.onBlock) callbacks.onBlock();
          return true;
        },
      },
    ])
  );

  const domHandlers = EditorView.domEventHandlers({
    keydown(e) {
      if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (callbacks.onEnter) callbacks.onEnter();
      }
    },
    mousedown(e, v) {
      if (e.target === v.scrollDOM) {
        requestAnimationFrame(() => v.focus());
      }
    },
  });

  const updateListener = EditorView.updateListener.of((update) => {
    if (update.focusChanged && callbacks.onFocusChange) {
      callbacks.onFocusChange(update.view.hasFocus);
    }

    if (update.docChanged && !suppressDocChange) {
      update.view.dom.classList.add("cm-typing");
      clearTimeout(typingPulseTimer);
      typingPulseTimer = setTimeout(() => {
        update.view.dom.classList.remove("cm-typing");
      }, 450);

      if (callbacks.onDocChange) {
        callbacks.onDocChange(update.state.doc.toString());
      }
    }

    if (update.selectionSet || update.docChanged) {
      if (callbacks.onCursorChange) {
        callbacks.onCursorChange();
      }
      if (typewriterEnabled && (update.docChanged || update.selectionSet)) {
        centerActiveLine(true);
      }
    }
  });

  const state = EditorState.create({
    doc: "",
    extensions: [
      markdown({ base: markdownLanguage }),
      syntaxHighlighting(daijiroHighlightStyle),
      history(),
      drawSelection({ cursorBlinkRate: 0 }),
      highlightActiveLine(),
      indentUnit.of("  "),
      EditorView.lineWrapping,
      placeholder("Comece a escrever em Markdown... Use [[Nome da Nota]] para conectar ideias."),
      hemingwayFilter,
      hemingwayKeymap,
      smartKeymap,
      keymap.of([...defaultKeymap, ...historyKeymap]),
      domHandlers,
      updateListener,
      livePreviewCompartment.of([]),
      autocompleteCompartment.of([]),
      EditorView.contentAttributes.of({
        spellcheck: "true",
        "aria-label": "Editor Markdown",
      }),
    ],
  });

  const view = new EditorView({
    state,
    parent: hostEl,
  });

  return {
    view,
    getValue() {
      return view.state.doc.toString();
    },
    setValue(text, moveCursorEnd = false) {
      const next = String(text ?? "");
      const anchor = moveCursorEnd ? next.length : 0;
      suppressDocChange = true;
      try {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: next },
          selection: EditorSelection.cursor(anchor),
          annotations: Transaction.addToHistory.of(false),
        });
      } finally {
        suppressDocChange = false;
      }
    },
    focus() {
      view.focus();
    },
    hasFocus() {
      return view.hasFocus;
    },
    setHemingway(val) {
      hemingwayEnabled = Boolean(val);
    },
    setTypewriter(val) {
      typewriterEnabled = Boolean(val);
      if (typewriterEnabled) centerActiveLine(true);
    },
    centerActiveLine,
    setLivePreviewExtension(ext) {
      view.dispatch({
        effects: livePreviewCompartment.reconfigure(ext || []),
      });
    },
    setAutocompleteExtension(ext) {
      view.dispatch({
        effects: autocompleteCompartment.reconfigure(ext || []),
      });
    },
    getSelectionRange() {
      const sel = view.state.selection.main;
      return { from: sel.from, to: sel.to, head: sel.head, anchor: sel.anchor };
    },
    replaceDocRange(from, to, insert, cursorOffset = null) {
      const nextCursor = cursorOffset === null ? from + insert.length : from + cursorOffset;
      view.dispatch({
        changes: { from, to, insert },
        selection: EditorSelection.cursor(nextCursor),
        scrollIntoView: true,
      });
      view.focus();
    },
    toggleLinePrefix(prefix) {
      const sel = view.state.selection.main;
      const line = view.state.doc.lineAt(sel.head);
      if (line.text.startsWith(prefix)) {
        view.dispatch({
          changes: { from: line.from, to: line.from + prefix.length, insert: "" },
          scrollIntoView: true,
        });
      } else {
        // Strip existing heading prefix if toggling between H1/H2
        const headingStrip = /^#{1,6}\s+/.exec(line.text);
        const stripLen = /^#{1,6}\s+$/.test(prefix) && headingStrip ? headingStrip[0].length : 0;
        view.dispatch({
          changes: { from: line.from, to: line.from + stripLen, insert: prefix },
          selection: EditorSelection.cursor(
            Math.max(line.from + prefix.length, sel.head - stripLen + prefix.length)
          ),
          scrollIntoView: true,
        });
      }
      view.focus();
    },
    wrapSelection(before, after = before, fallback = "texto") {
      const sel = view.state.selection.main;
      const selected = view.state.doc.sliceString(sel.from, sel.to);
      if (selected) {
        const insert = `${before}${selected}${after}`;
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert },
          selection: EditorSelection.range(
            sel.from + before.length,
            sel.from + before.length + selected.length
          ),
          scrollIntoView: true,
        });
      } else {
        const insert = `${before}${fallback}${after}`;
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert },
          selection: EditorSelection.range(
            sel.from + before.length,
            sel.from + before.length + fallback.length
          ),
          scrollIntoView: true,
        });
      }
      view.focus();
    },
    insertCodeBlock() {
      const sel = view.state.selection.main;
      const selected = view.state.doc.sliceString(sel.from, sel.to);
      const line = view.state.doc.lineAt(sel.from);
      const needsLeadingNl = line.text.trim().length > 0 && sel.from === sel.to ? "\n" : "";
      const body = selected || "";
      const insert = `${needsLeadingNl}\`\`\`\n${body}\n\`\`\`\n`;
      const cursorPos = sel.from + needsLeadingNl.length + 4 + body.length;
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert },
        selection: EditorSelection.cursor(cursorPos),
        scrollIntoView: true,
      });
      view.focus();
    },
    insertTableTemplate() {
      const sel = view.state.selection.main;
      const line = view.state.doc.lineAt(sel.from);
      const prefix = line.text.trim().length > 0 ? "\n\n" : "";
      const tpl = `${prefix}| Coluna 1 | Coluna 2 |\n| :--- | :--- |\n| Item | Valor |\n`;
      const firstCellOffset = prefix.length + 2;
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert: tpl },
        selection: EditorSelection.range(
          sel.from + firstCellOffset,
          sel.from + firstCellOffset + "Coluna 1".length
        ),
        scrollIntoView: true,
      });
      view.focus();
    },
    insertWikilinkTrigger() {
      const sel = view.state.selection.main;
      const selected = view.state.doc.sliceString(sel.from, sel.to);
      if (selected) {
        const insert = `[[${selected}]]`;
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert },
          selection: EditorSelection.cursor(sel.from + insert.length),
          scrollIntoView: true,
        });
        view.focus();
        return;
      }
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert: "[[" },
        selection: EditorSelection.cursor(sel.from + 2),
        scrollIntoView: true,
      });
      view.focus();
      requestAnimationFrame(() => startCompletion(view));
    },
    insertImageMarkdown(relPath, alt = "") {
      const sel = view.state.selection.main;
      const insert = `![${alt}](${relPath})`;
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert },
        selection: EditorSelection.cursor(sel.from + insert.length),
        scrollIntoView: true,
      });
      view.focus();
    },
    goToLine(lineNumber) {
      const total = view.state.doc.lines;
      const clamped = Math.min(total, Math.max(1, Number(lineNumber) || 1));
      const line = view.state.doc.line(clamped);
      view.dispatch({
        selection: EditorSelection.cursor(line.from),
        effects: EditorView.scrollIntoView(line.from, { y: "center" }),
      });
      view.focus();
    },
    getScroller() {
      return view.scrollDOM;
    },
  };
}
