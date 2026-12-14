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
  let isPointerSelecting = false;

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
      isPointerSelecting = true;
      if (callbacks.onSelectionChange) {
        callbacks.onSelectionChange(null);
      }
      if (e.target === v.scrollDOM) {
        requestAnimationFrame(() => v.focus());
      }
    },
  });

  function emitSelection(forceHide = false) {
    if (!callbacks.onSelectionChange) return;
    if (forceHide || isPointerSelecting || !view.hasFocus) {
      callbacks.onSelectionChange(null);
      return;
    }
    const sel = view.state.selection.main;
    if (sel.empty) {
      callbacks.onSelectionChange(null);
      return;
    }
    const start = view.coordsAtPos(sel.from);
    const end = view.coordsAtPos(sel.to);
    if (!start || !end) {
      callbacks.onSelectionChange(null);
      return;
    }
    callbacks.onSelectionChange({ from: sel.from, to: sel.to, start, end });
  }

  const updateListener = EditorView.updateListener.of((update) => {
    if (update.focusChanged) {
      if (callbacks.onFocusChange) {
        callbacks.onFocusChange(update.view.hasFocus);
      }
      if (!update.view.hasFocus && callbacks.onSelectionChange) {
        callbacks.onSelectionChange(null);
      }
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

    const isUserEdit = update.docChanged && update.transactions.some(
      (tr) => tr.isUserEvent("input") || tr.isUserEvent("delete")
    );

    if (isUserEdit && !suppressDocChange) {
      emitSelection(true);
    } else if ((update.selectionSet || update.docChanged) && !suppressDocChange) {
      emitSelection(false);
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

  window.addEventListener("mouseup", () => {
    if (!isPointerSelecting) return;
    isPointerSelecting = false;
    requestAnimationFrame(() => emitSelection(false));
  });

  view.scrollDOM.addEventListener(
    "scroll",
    () => {
      if (callbacks.onSelectionChange) {
        callbacks.onSelectionChange(null);
      }
    },
    { passive: true }
  );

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
    focusStart() {
      view.dispatch({
        selection: EditorSelection.cursor(0),
        effects: EditorView.scrollIntoView(0, { y: "nearest" }),
      });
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
      const line = view.state.doc.lineAt(sel.from);
      if (line.text.startsWith(prefix)) {
        const delta = -prefix.length;
        const nextAnchor = Math.max(line.from, sel.anchor + delta);
        const nextHead = Math.max(line.from, sel.head + delta);
        view.dispatch({
          changes: { from: line.from, to: line.from + prefix.length, insert: "" },
          selection: EditorSelection.range(nextAnchor, nextHead),
          scrollIntoView: true,
        });
      } else {
        // Strip existing heading prefix if toggling between H1/H2
        const headingStrip = /^#{1,6}\s+/.exec(line.text);
        const stripLen = /^#{1,6}\s+$/.test(prefix) && headingStrip ? headingStrip[0].length : 0;
        const delta = prefix.length - stripLen;
        const nextAnchor = Math.max(line.from + prefix.length, sel.anchor + delta);
        const nextHead = Math.max(line.from + prefix.length, sel.head + delta);
        view.dispatch({
          changes: { from: line.from, to: line.from + stripLen, insert: prefix },
          selection: EditorSelection.range(nextAnchor, nextHead),
          scrollIntoView: true,
        });
      }
      view.focus();
    },
    cycleHeading() {
      const sel = view.state.selection.main;
      const line = view.state.doc.lineAt(sel.from);
      const match = /^(#{1,6})\s+/.exec(line.text);
      let stripLen = 0;
      let nextPrefix = "# ";
      if (match) {
        stripLen = match[0].length;
        nextPrefix = match[1].length === 1 ? "## " : "";
      }
      const delta = nextPrefix.length - stripLen;
      const minPos = line.from + nextPrefix.length;
      const nextAnchor = Math.max(minPos, sel.anchor + delta);
      const nextHead = Math.max(minPos, sel.head + delta);
      view.dispatch({
        changes: { from: line.from, to: line.from + stripLen, insert: nextPrefix },
        selection: EditorSelection.range(nextAnchor, nextHead),
        scrollIntoView: true,
      });
      view.focus();
    },
    wrapSelection(before, after = before, fallback = "texto") {
      const sel = view.state.selection.main;
      const doc = view.state.doc;
      const selected = doc.sliceString(sel.from, sel.to);
      const bLen = before.length;
      const aLen = after.length;

      // Disambiguate *italic* vs **bold** when marker is single "*"
      const isSingleStar = before === "*" && after === "*";
      let hasOuter = false;
      if (sel.from >= bLen && sel.to + aLen <= doc.length) {
        const outerLeft = doc.sliceString(sel.from - bLen, sel.from);
        const outerRight = doc.sliceString(sel.to, sel.to + aLen);
        if (outerLeft === before && outerRight === after) {
          if (isSingleStar) {
            let ls = 0;
            while (sel.from - ls - 1 >= 0 && doc.sliceString(sel.from - ls - 1, sel.from - ls) === "*") ls++;
            let rs = 0;
            while (sel.to + rs + 1 <= doc.length && doc.sliceString(sel.to + rs, sel.to + rs + 1) === "*") rs++;
            hasOuter = ls % 2 === 1 && rs % 2 === 1;
          } else {
            hasOuter = true;
          }
        }
      }

      if (hasOuter) {
        view.dispatch({
          changes: [
            { from: sel.from - bLen, to: sel.from, insert: "" },
            { from: sel.to, to: sel.to + aLen, insert: "" },
          ],
          selection: EditorSelection.range(sel.from - bLen, sel.to - bLen),
          scrollIntoView: true,
        });
        view.focus();
        return;
      }

      let hasInner = false;
      if (selected.length >= bLen + aLen && selected.startsWith(before) && selected.endsWith(after)) {
        if (isSingleStar) {
          const lead = (/^\*+/.exec(selected) || [""])[0].length;
          const trail = (/\*+$/.exec(selected) || [""])[0].length;
          hasInner = lead % 2 === 1 && trail % 2 === 1 && lead + trail < selected.length;
        } else {
          hasInner = true;
        }
      }

      if (hasInner) {
        const inner = selected.slice(bLen, selected.length - aLen);
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: inner },
          selection: EditorSelection.range(sel.from, sel.from + inner.length),
          scrollIntoView: true,
        });
        view.focus();
        return;
      }

      const content = selected || fallback;
      const insert = `${before}${content}${after}`;
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert },
        selection: EditorSelection.range(sel.from + bLen, sel.from + bLen + content.length),
        scrollIntoView: true,
      });
      view.focus();
    },
    insertMarkdownLink() {
      const sel = view.state.selection.main;
      const selected = view.state.doc.sliceString(sel.from, sel.to) || "texto";
      const insert = `[${selected}]()`;
      const urlCursorPos = sel.from + 1 + selected.length + 2;
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert },
        selection: EditorSelection.cursor(urlCursorPos),
        scrollIntoView: true,
      });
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
    insertColumnsTemplate(count = 2) {
      const sel = view.state.selection.main;
      const line = view.state.doc.lineAt(sel.from);
      const prefix = line.text.trim().length > 0 ? "\n\n" : "";
      const cols = count === 3
        ? ":::columns\n### Coluna 1\nConteúdo da primeira coluna...\n:::\n### Coluna 2\nConteúdo da segunda coluna...\n:::\n### Coluna 3\nConteúdo da terceira coluna...\n:::end\n"
        : ":::columns\n### Coluna 1\nConteúdo da esquerda...\n:::\n### Coluna 2\nConteúdo da direita...\n:::end\n";
      const tpl = `${prefix}${cols}`;
      const titleOffset = prefix.length + ":::columns\n### ".length;
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert: tpl },
        selection: EditorSelection.range(
          sel.from + titleOffset,
          sel.from + titleOffset + "Coluna 1".length
        ),
        scrollIntoView: true,
      });
      view.focus();
    },
    insertCalloutTemplate(type = "nota", title = "Nota") {
      const sel = view.state.selection.main;
      const line = view.state.doc.lineAt(sel.from);
      const prefix = line.text.trim().length > 0 ? "\n\n" : "";
      const bodyPlaceholder = "Destaque sua ideia aqui.";
      const tpl = `${prefix}> [!${type}] ${title}\n> ${bodyPlaceholder}\n`;
      const bodyOffset = prefix.length + `> [!${type}] ${title}\n> `.length;
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert: tpl },
        selection: EditorSelection.range(
          sel.from + bodyOffset,
          sel.from + bodyOffset + bodyPlaceholder.length
        ),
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
