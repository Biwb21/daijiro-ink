import { Extension, InputRule, Mark, Node, mergeAttributes } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

// =========================================================================
// 1. Dynamic Notion-style Columns (ColumnList + Column)
// =========================================================================

export const Column = Node.create({
  name: "column",
  content: "block+",
  isolating: true,
  defining: true,

  parseHTML() {
    return [{ tag: 'div[data-type="column"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-type": "column",
        class: "daijiro-column",
      }),
      0,
    ];
  },
});

const columnCleanupKey = new PluginKey("daijiroColumnCleanup");

export const ColumnList = Node.create({
  name: "columnList",
  group: "block",
  content: "column+",
  isolating: true,
  defining: true,

  parseHTML() {
    return [{ tag: 'div[data-type="column-list"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const cols = Math.max(1, Math.min(3, node.childCount || 2));
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-type": "column-list",
        class: "daijiro-columns",
        style: `--daijiro-cols: ${cols}`,
      }),
      0,
    ];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: columnCleanupKey,
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((tr) => tr.docChanged)) return null;

          // Collect columnLists needing normalization (reverse order keeps positions valid)
          const fixes = [];
          newState.doc.forEach((node, offset) => {
            if (node.type.name !== "columnList") return;
            if (node.childCount <= 1) {
              fixes.push({ pos: offset, node });
            }
          });

          if (!fixes.length) return null;

          let tr = newState.tr;
          for (let i = fixes.length - 1; i >= 0; i -= 1) {
            const { pos, node } = fixes[i];
            const mappedPos = tr.mapping.map(pos);
            const current = tr.doc.nodeAt(mappedPos);
            if (!current || current.type.name !== "columnList") continue;

            if (current.childCount === 0) {
              tr = tr.delete(mappedPos, mappedPos + current.nodeSize);
            } else if (current.childCount === 1) {
              const soleColumn = current.firstChild;
              if (soleColumn && soleColumn.childCount > 0) {
                tr = tr.replaceWith(
                  mappedPos,
                  mappedPos + current.nodeSize,
                  soleColumn.content
                );
              } else {
                tr = tr.delete(mappedPos, mappedPos + current.nodeSize);
              }
            }
          }
          return tr.docChanged ? tr : null;
        },
      }),
    ];
  },
});

// =========================================================================
// 2. Callout Block (> [!tipo] Título)
// =========================================================================

const CALLOUT_META = {
  nota: { icon: "◈", cls: "is-note", label: "Nota" },
  note: { icon: "◈", cls: "is-note", label: "Nota" },
  dica: { icon: "✦", cls: "is-tip", label: "Dica" },
  tip: { icon: "✦", cls: "is-tip", label: "Dica" },
  aviso: { icon: "⚑", cls: "is-warning", label: "Aviso" },
  warning: { icon: "⚑", cls: "is-warning", label: "Aviso" },
  alerta: { icon: "⚑", cls: "is-warning", label: "Alerta" },
  importante: { icon: "★", cls: "is-tip", label: "Importante" },
  important: { icon: "★", cls: "is-tip", label: "Importante" },
};

export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,

  addAttributes() {
    return {
      calloutType: {
        default: "nota",
        parseHTML: (el) => (el.getAttribute("data-callout-type") || "nota").toLowerCase(),
        renderHTML: (attrs) => ({ "data-callout-type": attrs.calloutType || "nota" }),
      },
      calloutTitle: {
        default: "Nota",
        parseHTML: (el) => el.getAttribute("data-callout-title") || "Nota",
        renderHTML: (attrs) => ({ "data-callout-title": attrs.calloutTitle || "Nota" }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const type = (node.attrs.calloutType || "nota").toLowerCase();
    const meta = CALLOUT_META[type] || CALLOUT_META.nota;
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-type": "callout",
        class: `daijiro-callout ${meta.cls}`,
      }),
      0,
    ];
  },

  addNodeView() {
    return ({ node }) => {
      let currentNode = node;
      const dom = document.createElement("div");
      const head = document.createElement("div");
      head.className = "daijiro-callout-head";
      head.contentEditable = "false";

      const ico = document.createElement("span");
      ico.className = "daijiro-callout-ico";
      const titleEl = document.createElement("span");
      titleEl.className = "daijiro-callout-title";

      head.appendChild(ico);
      head.appendChild(titleEl);

      const contentDOM = document.createElement("div");
      contentDOM.className = "daijiro-callout-body";

      dom.appendChild(head);
      dom.appendChild(contentDOM);

      const applyAttrs = (n) => {
        const t = (n.attrs.calloutType || "nota").toLowerCase();
        const meta = CALLOUT_META[t] || CALLOUT_META.nota;
        dom.className = `daijiro-callout ${meta.cls}`;
        dom.setAttribute("data-type", "callout");
        dom.setAttribute("data-callout-type", t);
        dom.setAttribute("data-callout-title", n.attrs.calloutTitle || meta.label);
        ico.textContent = meta.icon;
        titleEl.textContent = n.attrs.calloutTitle || meta.label;
      };
      applyAttrs(currentNode);

      return {
        dom,
        contentDOM,
        update(updatedNode) {
          if (updatedNode.type.name !== "callout") return false;
          currentNode = updatedNode;
          applyAttrs(currentNode);
          return true;
        },
      };
    };
  },
});

// =========================================================================
// 3. Wikilink Inline Node ([[target]] or [[target|label]])
// =========================================================================

export const Wikilink = Node.create({
  name: "wikilink",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return {
      onOpenWikilink: null,
    };
  },

  addAttributes() {
    return {
      target: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-target") || el.textContent || "",
      },
      label: {
        default: "",
        parseHTML: (el) =>
          el.getAttribute("data-label") || el.getAttribute("data-target") || el.textContent || "",
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="wikilink"]' }];
  },

  renderHTML({ node }) {
    const target = node.attrs.target || "";
    const label = node.attrs.label || target;
    return [
      "span",
      {
        "data-type": "wikilink",
        class: "daijiro-wikilink",
        "data-target": target,
        "data-label": label,
      },
      label || target,
    ];
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("span");
      dom.className = "daijiro-wikilink";
      dom.setAttribute("data-type", "wikilink");
      dom.setAttribute("data-target", node.attrs.target || "");
      dom.setAttribute("data-label", node.attrs.label || node.attrs.target || "");
      dom.textContent = node.attrs.label || node.attrs.target || "";
      dom.title = `Abrir nota "${node.attrs.target || ""}"`;

      const onClick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this.options.onOpenWikilink && node.attrs.target) {
          this.options.onOpenWikilink(node.attrs.target);
        }
      };
      dom.addEventListener("click", onClick);

      return {
        dom,
        destroy() {
          dom.removeEventListener("click", onClick);
        },
      };
    };
  },

  addInputRules() {
    return [
      new InputRule({
        find: /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/,
        handler: ({ state, range, match }) => {
          const target = (match[1] || "").trim();
          const label = (match[2] || target).trim();
          if (!target) return null;
          state.tr.replaceWith(
            range.from,
            range.to,
            this.type.create({ target, label })
          );
        },
      }),
    ];
  },
});

// =========================================================================
// 4. Vault-aware Image Node (preserves raw relative markdown path)
// =========================================================================

export const DaijiroImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      rawSrc: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-md-src") || el.getAttribute("src"),
        renderHTML: (attrs) =>
          attrs.rawSrc ? { "data-md-src": attrs.rawSrc } : {},
      },
    };
  },
});

// =========================================================================
// 5. Bookmark Link Card (Card / Link toggle, NO iframe)
// =========================================================================

const LINK_MODES_STORAGE_KEY = "daijiro-ink-link-modes";
const linkPreviewCache = new Map();
const linkPreviewInflight = new Map();

function loadLinkViewModes() {
  try {
    const raw = localStorage.getItem(LINK_MODES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (_) {
    return {};
  }
}

function getLinkViewMode(url) {
  const modes = loadLinkViewModes();
  const mode = modes[url];
  // Legacy "embed" entries fall back to "card"
  if (mode === "link") return "link";
  return "card";
}

function setLinkViewMode(url, mode) {
  try {
    const modes = loadLinkViewModes();
    if (mode === "card") {
      delete modes[url];
    } else {
      modes[url] = "link";
    }
    localStorage.setItem(LINK_MODES_STORAGE_KEY, JSON.stringify(modes));
  } catch (_) {}
}

function extractDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch (_) {
    return url;
  }
}

function isYoutubeUrl(url) {
  return /(?:youtu\.be\/|youtube\.com\/(?:watch|shorts|live))/i.test(url || "");
}

export const LinkCard = Node.create({
  name: "linkCard",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addOptions() {
    return {
      fetchLinkPreview: null,
      onOpenExternalUrl: null,
    };
  },

  addAttributes() {
    return {
      url: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-url") || "",
        renderHTML: (attrs) => ({ "data-url": attrs.url || "" }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="link-card"]' }];
  },

  renderHTML({ node }) {
    return [
      "div",
      {
        "data-type": "link-card",
        "data-url": node.attrs.url || "",
        class: "daijiro-link-card-wrap",
      },
    ];
  },

  addNodeView() {
    return ({ node, editor, getPos }) => {
      const url = node.attrs.url || "";
      const domain = extractDomain(url);
      let destroyed = false;

      const wrap = document.createElement("div");
      wrap.className = "daijiro-link-card-wrap";
      wrap.setAttribute("data-type", "link-card");
      wrap.setAttribute("data-url", url);
      wrap.contentEditable = "false";

      const convertToRawUrlParagraph = () => {
        const pos = typeof getPos === "function" ? getPos() : null;
        if (typeof pos !== "number") return;
        const { state, dispatch } = editor.view;
        const para = state.schema.nodes.paragraph.create(
          null,
          url ? [state.schema.text(url)] : []
        );
        const tr = state.tr.replaceWith(pos, pos + node.nodeSize, para);
        tr.setSelection(TextSelection.create(tr.doc, Math.min(pos + 1 + url.length, tr.doc.content.size)));
        dispatch(tr);
        editor.view.focus();
      };

      const render = () => {
        if (destroyed) return;
        wrap.innerHTML = "";
        const viewMode = getLinkViewMode(url);
        const preview = linkPreviewCache.get(url);

        const buildActions = (isInline) => {
          const actions = document.createElement("div");
          actions.className = `daijiro-lc-actions${isInline ? " is-inline" : ""}`;

          const mkBtn = (label, title, modeVal) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = `daijiro-lc-act-btn${viewMode === modeVal ? " active" : ""}`;
            b.textContent = label;
            b.title = title;
            b.addEventListener("click", (e) => {
              e.preventDefault();
              e.stopPropagation();
              setLinkViewMode(url, modeVal);
              render();
            });
            return b;
          };

          actions.appendChild(mkBtn("Card", "Mostrar miniatura (Bookmark)", "card"));
          actions.appendChild(mkBtn("Link", "Mostrar apenas link simples", "link"));

          const editBtn = document.createElement("button");
          editBtn.type = "button";
          editBtn.className = "daijiro-lc-act-btn daijiro-lc-act-edit";
          editBtn.textContent = "✎";
          editBtn.title = "Editar URL";
          editBtn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            convertToRawUrlParagraph();
          });
          actions.appendChild(editBtn);
          return actions;
        };

        if (viewMode === "link") {
          const inlineWrap = document.createElement("span");
          inlineWrap.className = "daijiro-link-inline-wrap";

          const a = document.createElement("a");
          a.className = "daijiro-link-inline";
          a.href = url;
          a.textContent = preview?.title && preview.title !== domain ? `${preview.title} (${domain})` : url;
          a.title = `Abrir ${url} no navegador`;
          a.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.options.onOpenExternalUrl?.(url);
          });

          inlineWrap.appendChild(a);
          inlineWrap.appendChild(buildActions(true));
          wrap.appendChild(inlineWrap);
          return;
        }

        const card = document.createElement("div");
        card.className = `daijiro-link-card${isYoutubeUrl(url) ? " is-video" : ""}`;
        card.title = `Abrir ${url} no navegador`;
        card.addEventListener("click", (e) => {
          if (e.target.closest(".daijiro-lc-actions")) return;
          e.preventDefault();
          e.stopPropagation();
          this.options.onOpenExternalUrl?.(url);
        });

        if (!preview) {
          card.classList.add("is-loading");
          const body = document.createElement("div");
          body.className = "daijiro-lc-body";

          const skTitle = document.createElement("div");
          skTitle.className = "daijiro-lc-skel daijiro-lc-skel-title";
          const skDesc = document.createElement("div");
          skDesc.className = "daijiro-lc-skel daijiro-lc-skel-desc";
          const domEl = document.createElement("div");
          domEl.className = "daijiro-lc-domain";
          domEl.textContent = domain;

          body.appendChild(skTitle);
          body.appendChild(skDesc);
          body.appendChild(domEl);
          card.appendChild(body);
        } else {
          const body = document.createElement("div");
          body.className = "daijiro-lc-body";

          const titleEl = document.createElement("div");
          titleEl.className = "daijiro-lc-title";
          titleEl.textContent = preview.title || domain;
          body.appendChild(titleEl);

          if (preview.description) {
            const descEl = document.createElement("div");
            descEl.className = "daijiro-lc-desc";
            descEl.textContent = preview.description;
            body.appendChild(descEl);
          }

          const domEl = document.createElement("div");
          domEl.className = "daijiro-lc-domain";
          domEl.textContent = preview.domain || domain;
          body.appendChild(domEl);
          card.appendChild(body);

          if (preview.image) {
            const thumbWrap = document.createElement("div");
            thumbWrap.className = "daijiro-lc-thumb-wrap";
            const img = document.createElement("img");
            img.className = "daijiro-lc-thumb";
            img.src = preview.image;
            img.alt = preview.title || domain;
            img.loading = "lazy";
            img.addEventListener("error", () => thumbWrap.remove());
            thumbWrap.appendChild(img);
            card.appendChild(thumbWrap);
          }
        }

        card.appendChild(buildActions(false));
        wrap.appendChild(card);
      };

      render();

      if (!linkPreviewCache.has(url) && this.options.fetchLinkPreview && url) {
        let req = linkPreviewInflight.get(url);
        if (!req) {
          req = Promise.resolve(this.options.fetchLinkPreview(url))
            .then((data) => {
              const normalized = data || { url, title: domain, description: "", image: null, domain };
              linkPreviewCache.set(url, normalized);
              return normalized;
            })
            .catch(() => {
              const fallback = { url, title: domain, description: "", image: null, domain };
              linkPreviewCache.set(url, fallback);
              return fallback;
            })
            .finally(() => {
              linkPreviewInflight.delete(url);
            });
          linkPreviewInflight.set(url, req);
        }
        req.then(() => {
          if (!destroyed) render();
        });
      }

      return {
        dom: wrap,
        ignoreMutation: () => true,
        stopEvent: (e) => Boolean(e.target.closest(".daijiro-lc-actions")),
        destroy() {
          destroyed = true;
        },
      };
    };
  },
});

// =========================================================================
// 6. Daijiro Behavior Extension (Active Block Class, Hemingway Mode, Enter)
// =========================================================================

const daijiroBehaviorKey = new PluginKey("daijiroBehavior");

export const DaijiroBehavior = Extension.create({
  name: "daijiroBehavior",

  addOptions() {
    return {
      isHemingway: () => false,
      onBlock: null,
      onEnter: null,
      isMenuOpen: () => false,
    };
  },

  addProseMirrorPlugins() {
    const opts = this.options;
    return [
      new Plugin({
        key: daijiroBehaviorKey,
        props: {
          decorations(state) {
            const { $from } = state.selection;
            if ($from.depth < 1) return DecorationSet.empty;
            const decos = [];
            const topStart = $from.before(1);
            const topNode = state.doc.nodeAt(topStart);
            if (topNode) {
              decos.push(
                Decoration.node(topStart, topStart + topNode.nodeSize, {
                  class: "is-active-block",
                })
              );
            }
            // If cursor is inside a column, also mark the focused inner block active
            if ($from.depth >= 3 && state.doc.resolve(topStart + 1).parent.type.name === "columnList") {
              const innerStart = $from.before(3);
              const innerNode = state.doc.nodeAt(innerStart);
              if (innerNode) {
                decos.push(
                  Decoration.node(innerStart, innerStart + innerNode.nodeSize, {
                    class: "is-active-inner-block",
                  })
                );
              }
            }
            return DecorationSet.create(state.doc, decos);
          },

          handleKeyDown(view, event) {
            if (opts.isMenuOpen && opts.isMenuOpen()) {
              return false;
            }

            if (opts.isHemingway && opts.isHemingway()) {
              const key = event.key;
              if (key === "Backspace" || key === "Delete") {
                event.preventDefault();
                opts.onBlock?.();
                return true;
              }
              if ((event.ctrlKey || event.metaKey) && (key.toLowerCase() === "x" || key.toLowerCase() === "z")) {
                event.preventDefault();
                opts.onBlock?.();
                return true;
              }
            }

            if (event.key === "Enter" && !event.isComposing) {
              // Standalone URL on current paragraph -> turn into LinkCard on Enter
              const { $from, empty } = view.state.selection;
              if (
                empty &&
                $from.parent.type.name === "paragraph" &&
                $from.parentOffset === $from.parent.content.size
              ) {
                const rawText = $from.parent.textContent.trim();
                if (/^https?:\/\/\S+$/.test(rawText) && view.state.schema.nodes.linkCard) {
                  const paraPos = $from.before();
                  const cardNode = view.state.schema.nodes.linkCard.create({ url: rawText });
                  const emptyPara = view.state.schema.nodes.paragraph.create();
                  let tr = view.state.tr.replaceWith(
                    paraPos,
                    paraPos + $from.parent.nodeSize,
                    [cardNode, emptyPara]
                  );
                  const cursorPos = Math.min(paraPos + cardNode.nodeSize + 1, tr.doc.content.size);
                  tr = tr.setSelection(TextSelection.create(tr.doc, cursorPos));
                  view.dispatch(tr);
                  opts.onEnter?.();
                  return true;
                }
              }
              opts.onEnter?.();
            }

            return false;
          },
        },
      }),
    ];
  },
});

// =========================================================================
// 7. Highlight Mark (==destaque== / <mark class="daijiro-highlight">)
// =========================================================================

export const Highlight = Mark.create({
  name: "highlight",

  parseHTML() {
    return [{ tag: "mark" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "mark",
      mergeAttributes(HTMLAttributes, { class: "daijiro-highlight" }),
      0,
    ];
  },

  addCommands() {
    return {
      toggleHighlight:
        () =>
        ({ commands }) => {
          return commands.toggleMark(this.name);
        },
    };
  },
});
