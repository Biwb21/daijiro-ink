import { StateField, StateEffect, EditorSelection } from "@codemirror/state";
import { EditorView, ViewPlugin, Decoration, WidgetType } from "@codemirror/view";
import { autocompletion } from "@codemirror/autocomplete";
import { DaijiroMarkdown } from "./markdown.js";

class CheckboxWidget extends WidgetType {
  constructor(checked, fromPos, toPos, onToggle) {
    super();
    this.checked = checked;
    this.fromPos = fromPos;
    this.toPos = toPos;
    this.onToggle = onToggle;
  }

  eq(other) {
    return (
      other.checked === this.checked &&
      other.fromPos === this.fromPos &&
      other.toPos === this.toPos
    );
  }

  toDOM(view) {
    const span = document.createElement("button");
    span.type = "button";
    span.className = "cm-lp-checkbox" + (this.checked ? " checked" : "");
    span.setAttribute("aria-label", this.checked ? "Desmarcar tarefa" : "Marcar tarefa");
    span.textContent = this.checked ? "✓" : "";
    span.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const next = this.checked ? "[ ]" : "[x]";
      view.dispatch({
        changes: { from: this.fromPos, to: this.toPos, insert: next },
      });
      if (this.onToggle) this.onToggle(!this.checked);
    });
    return span;
  }

  ignoreEvent() {
    return true;
  }
}

class BulletWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const span = document.createElement("span");
    span.className = "cm-lp-bullet";
    span.textContent = "•";
    span.setAttribute("aria-hidden", "true");
    return span;
  }
}

class HrWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const wrap = document.createElement("span");
    wrap.className = "cm-lp-hr-wrap";
    const hr = document.createElement("span");
    hr.className = "cm-lp-hr";
    wrap.appendChild(hr);
    return wrap;
  }
}

class WikilinkWidget extends WidgetType {
  constructor(target, label, onOpen) {
    super();
    this.target = target;
    this.label = label;
    this.onOpen = onOpen;
  }

  eq(other) {
    return other.target === this.target && other.label === this.label;
  }

  toDOM() {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cm-lp-wikilink";
    btn.textContent = this.label;
    btn.title = `Abrir nota [[${this.target}]]`;
    btn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.onOpen) this.onOpen(this.target);
    });
    return btn;
  }

  ignoreEvent() {
    return true;
  }
}

class ExternalLinkWidget extends WidgetType {
  constructor(label, url, onOpenUrl = null) {
    super();
    this.label = label;
    this.url = url;
    this.onOpenUrl = onOpenUrl;
  }

  eq(other) {
    return other.label === this.label && other.url === this.url;
  }

  toDOM() {
    const a = document.createElement("a");
    a.className = "cm-lp-link";
    a.textContent = this.label;
    a.href = this.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.addEventListener("mousedown", (e) => {
      e.stopPropagation();
    });
    a.addEventListener("click", (e) => {
      if (this.onOpenUrl) {
        e.preventDefault();
        e.stopPropagation();
        this.onOpenUrl(this.url);
      }
    });
    return a;
  }

  ignoreEvent() {
    return true;
  }
}

function extractDomainSafe(rawUrl) {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "") || rawUrl;
  } catch (_) {
    return rawUrl;
  }
}

function extractYoutubeVideoId(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const validId = (id) => Boolean(id && /^[A-Za-z0-9_-]{6,20}$/.test(id));

    if (host === "youtu.be") {
      const seg = parsed.pathname.split("/").filter(Boolean)[0];
      return validId(seg) ? seg : null;
    }
    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      if (parsed.pathname === "/watch" || parsed.pathname === "/watch/") {
        const v = parsed.searchParams.get("v");
        return validId(v) ? v : null;
      }
      const segs = parsed.pathname.split("/").filter(Boolean);
      if (
        segs.length >= 2 &&
        (segs[0] === "shorts" || segs[0] === "embed" || segs[0] === "live" || segs[0] === "v") &&
        validId(segs[1])
      ) {
        return segs[1];
      }
    }
  } catch (_) {}
  return null;
}

const LINK_MODES_STORAGE_KEY = "daijiro-ink-link-modes";

function loadSavedLinkModes() {
  const map = new Map();
  try {
    const raw = localStorage.getItem(LINK_MODES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        for (const [k, v] of Object.entries(parsed)) {
          map.set(k, v === "link" ? "link" : "card");
        }
      }
    }
  } catch (_) {}
  return map;
}

function persistSavedLinkModes(modeMap) {
  try {
    const entries = Array.from(modeMap.entries()).slice(-500);
    localStorage.setItem(LINK_MODES_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch (_) {}
}

export const linkPreviewLoadedEffect = StateEffect.define();
export const linkViewModeChangedEffect = StateEffect.define();

class LinkCardWidget extends WidgetType {
  constructor(url, lineFrom, status, preview, viewMode, onOpenUrl, onSetViewMode) {
    super();
    this.url = url;
    this.lineFrom = lineFrom;
    this.status = status; // "loading" | "ready"
    this.preview = preview || null;
    this.videoId = (preview && preview.video_id) || extractYoutubeVideoId(url);
    this.viewMode = viewMode === "link" ? "link" : "card";
    this.onOpenUrl = onOpenUrl;
    this.onSetViewMode = onSetViewMode;
    this.signature = preview
      ? `${this.viewMode}|${status}|${lineFrom}|${url}|${preview.title || ""}|${preview.description || ""}|${preview.image || ""}|${preview.domain || ""}|${this.videoId || ""}`
      : `${this.viewMode}|${status}|${lineFrom}|${url}|${this.videoId || ""}`;
  }

  eq(other) {
    return other.signature === this.signature;
  }

  buildActionBar(view, compactLink = false) {
    const bar = document.createElement("div");
    bar.className = "cm-lp-lc-actions" + (compactLink ? " is-inline" : "");

    const addModeBtn = (mode, label, title) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cm-lp-lc-act-btn" + (this.viewMode === mode ? " active" : "");
      btn.textContent = label;
      btn.title = title;
      btn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this.onSetViewMode && this.viewMode !== mode) {
          this.onSetViewMode(this.url, mode);
        }
      });
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      bar.appendChild(btn);
    };

    addModeBtn("card", "Card", "Visualizar como miniatura (card)");
    addModeBtn("link", "Link", "Visualizar apenas como link em texto");

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "cm-lp-lc-act-btn cm-lp-lc-act-edit";
    editBtn.title = "Editar URL em Markdown";
    editBtn.setAttribute("aria-label", "Editar URL");
    editBtn.textContent = "✎";
    editBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      view.dispatch({
        selection: EditorSelection.cursor(this.lineFrom),
      });
      view.focus();
    });
    editBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    bar.appendChild(editBtn);

    return bar;
  }

  toDOM(view) {
    const isLoading = this.status === "loading";
    const preview = this.preview || {};
    const domain = preview.domain || extractDomainSafe(this.url);
    const thumbUrl =
      preview.image ||
      (this.videoId ? `https://i.ytimg.com/vi/${this.videoId}/hqdefault.jpg` : null);

    // 1. Clean Text Link Mode
    if (this.viewMode === "link") {
      const wrap = document.createElement("span");
      wrap.className = "cm-lp-link-inline-wrap";

      const a = document.createElement("a");
      a.className = "cm-lp-link cm-lp-link-inline";
      a.href = this.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.title = this.url;
      a.textContent =
        preview.title && preview.title !== domain ? preview.title : this.url;
      a.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      a.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this.onOpenUrl) this.onOpenUrl(this.url);
      });

      wrap.appendChild(a);
      wrap.appendChild(this.buildActionBar(view, true));
      return wrap;
    }

    // 2. Default Horizontal Notion-style Bookmark Card Mode
    const hasImage = !isLoading && Boolean(thumbUrl);

    const card = document.createElement("div");
    card.className =
      "cm-lp-link-card" +
      (isLoading ? " is-loading" : "") +
      (this.videoId ? " is-video" : "") +
      (!isLoading && !hasImage ? " no-image" : "");
    card.setAttribute("role", "link");
    card.tabIndex = 0;
    card.title = this.url;

    const body = document.createElement("div");
    body.className = "cm-lp-lc-body";

    if (isLoading) {
      const skelTitle = document.createElement("div");
      skelTitle.className = "cm-lp-lc-skel cm-lp-lc-skel-title";
      const skelDesc = document.createElement("div");
      skelDesc.className = "cm-lp-lc-skel cm-lp-lc-skel-desc";
      const domEl = document.createElement("div");
      domEl.className = "cm-lp-lc-domain";
      domEl.textContent = domain;
      body.append(skelTitle, skelDesc, domEl);
    } else {
      const titleEl = document.createElement("div");
      titleEl.className = "cm-lp-lc-title";
      titleEl.textContent = preview.title || domain;
      body.appendChild(titleEl);

      if (preview.description) {
        const descEl = document.createElement("div");
        descEl.className = "cm-lp-lc-desc";
        descEl.textContent = preview.description;
        body.appendChild(descEl);
      }

      const domEl = document.createElement("div");
      domEl.className = "cm-lp-lc-domain";
      domEl.textContent = preview.site_name && preview.site_name !== domain
        ? `${preview.site_name} · ${domain}`
        : domain;
      body.appendChild(domEl);
    }

    card.appendChild(body);

    if (isLoading) {
      const thumbWrap = document.createElement("div");
      thumbWrap.className = "cm-lp-lc-thumb-wrap";
      const skelThumb = document.createElement("div");
      skelThumb.className = "cm-lp-lc-skel cm-lp-lc-skel-thumb";
      thumbWrap.appendChild(skelThumb);
      card.appendChild(thumbWrap);
    } else if (hasImage) {
      const thumbWrap = document.createElement("div");
      thumbWrap.className = "cm-lp-lc-thumb-wrap";
      const img = document.createElement("img");
      img.className = "cm-lp-lc-thumb";
      img.src = thumbUrl;
      img.alt = "";
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.addEventListener("error", () => {
        thumbWrap.remove();
        card.classList.add("no-image");
      });
      thumbWrap.appendChild(img);
      card.appendChild(thumbWrap);
    }

    card.appendChild(this.buildActionBar(view, false));

    card.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    card.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.onOpenUrl) this.onOpenUrl(this.url);
    });
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        if (this.onOpenUrl) this.onOpenUrl(this.url);
      }
    });

    return card;
  }

  ignoreEvent() {
    return true;
  }
}

class ImageWidget extends WidgetType {
  constructor(alt, src, resolveSrc) {
    super();
    this.alt = alt;
    this.src = src;
    this.resolveSrc = resolveSrc;
  }

  eq(other) {
    return other.alt === this.alt && other.src === this.src;
  }

  toDOM() {
    const wrap = document.createElement("span");
    wrap.className = "cm-lp-image-wrap";
    const img = document.createElement("img");
    img.className = "cm-lp-image";
    img.alt = this.alt || "Imagem";
    img.src = this.resolveSrc ? this.resolveSrc(this.src) : this.src;
    img.loading = "lazy";
    img.addEventListener("error", () => {
      wrap.classList.add("broken");
      wrap.textContent = `[Imagem não encontrada: ${this.src}]`;
    });
    wrap.appendChild(img);
    if (this.alt) {
      const cap = document.createElement("span");
      cap.className = "cm-lp-image-cap";
      cap.textContent = this.alt;
      wrap.appendChild(cap);
    }
    return wrap;
  }

  ignoreEvent() {
    return true;
  }
}

class TableWidget extends WidgetType {
  constructor(headers, rows, blockFrom) {
    super();
    this.headers = headers;
    this.rows = rows;
    this.blockFrom = blockFrom;
    this.signature = JSON.stringify({ headers, rows, blockFrom });
  }

  eq(other) {
    return other.signature === this.signature;
  }

  toDOM(view) {
    const wrap = document.createElement("div");
    wrap.className = "cm-lp-table-wrap";
    wrap.title = "Clique para editar a tabela em Markdown";

    const table = document.createElement("table");
    table.className = "cm-lp-table";

    const thead = document.createElement("thead");
    const trHead = document.createElement("tr");
    for (const h of this.headers) {
      const th = document.createElement("th");
      th.innerHTML = DaijiroMarkdown.renderInline(h);
      trHead.appendChild(th);
    }
    thead.appendChild(trHead);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (const r of this.rows) {
      const tr = document.createElement("tr");
      for (let c = 0; c < this.headers.length; c++) {
        const td = document.createElement("td");
        td.innerHTML = DaijiroMarkdown.renderInline(r[c] || "");
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);

    wrap.addEventListener("mousedown", (e) => {
      e.preventDefault();
      view.dispatch({
        selection: EditorSelection.cursor(this.blockFrom),
      });
      view.focus();
    });

    return wrap;
  }

  ignoreEvent() {
    return false;
  }
}

function hydrateRenderedMarkdown(container, view, baseLineNum, callbacks = {}) {
  const boxes = container.querySelectorAll(".task-box[data-line]");
  for (const box of boxes) {
    box.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const relIdx = Number(box.dataset.line);
      const lineNum = baseLineNum + relIdx;
      if (lineNum < 1 || lineNum > view.state.doc.lines) return;
      const line = view.state.doc.line(lineNum);
      const m = /^(\s*[-*+]\s+\[)( |x|X)(\])/.exec(line.text);
      if (!m) return;
      const boxStart = line.from + m[1].length;
      const isChecked = m[2].toLowerCase() === "x";
      view.dispatch({
        changes: { from: boxStart, to: boxStart + 1, insert: isChecked ? " " : "x" },
      });
      if (callbacks.onToggleTask) callbacks.onToggleTask(!isChecked);
    });
  }

  const wikilinks = container.querySelectorAll("a.wikilink[data-target]");
  for (const a of wikilinks) {
    a.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (callbacks.onOpenWikilink) callbacks.onOpenWikilink(a.dataset.target);
    });
    a.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
  }

  const extLinks = container.querySelectorAll("a[href]");
  for (const a of extLinks) {
    if (a.classList.contains("wikilink")) continue;
    a.addEventListener("mousedown", (e) => {
      e.stopPropagation();
    });
    a.addEventListener("click", (e) => {
      const href = a.getAttribute("href") || "";
      if (/^https?:\/\//i.test(href) && callbacks.onOpenExternalUrl) {
        e.preventDefault();
        e.stopPropagation();
        callbacks.onOpenExternalUrl(href);
      }
    });
  }
}

class ColumnsWidget extends WidgetType {
  constructor(columns, blockFrom, callbacks) {
    super();
    this.columns = columns;
    this.blockFrom = blockFrom;
    this.callbacks = callbacks;
    this.signature = JSON.stringify({ columns, blockFrom });
  }

  eq(other) {
    return other.signature === this.signature;
  }

  toDOM(view) {
    const wrap = document.createElement("div");
    wrap.className = "cm-lp-columns-wrap";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "cm-lp-block-edit";
    editBtn.title = "Editar colunas em Markdown";
    editBtn.setAttribute("aria-label", "Editar colunas");
    editBtn.textContent = "✎";
    editBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      view.dispatch({ selection: EditorSelection.cursor(this.blockFrom) });
      view.focus();
    });
    editBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    wrap.appendChild(editBtn);

    const grid = document.createElement("div");
    grid.className = "cm-lp-columns-grid";
    grid.style.setProperty("--col-count", String(Math.max(1, Math.min(4, this.columns.length))));

    for (const col of this.columns) {
      const card = document.createElement("div");
      card.className = "cm-lp-column-card";
      card.title = "Clique para editar esta coluna";
      if (col.content.trim()) {
        card.innerHTML = DaijiroMarkdown.render(col.content);
        hydrateRenderedMarkdown(card, view, col.startLineNum, this.callbacks);
      } else {
        card.innerHTML = '<p class="cm-lp-column-empty">Coluna vazia</p>';
      }
      card.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        view.dispatch({ selection: EditorSelection.cursor(col.startPos) });
        view.focus();
      });
      grid.appendChild(card);
    }

    wrap.appendChild(grid);
    return wrap;
  }

  ignoreEvent() {
    return true;
  }
}

const CALLOUT_META = {
  nota: { icon: "◈", label: "Nota", variant: "note" },
  note: { icon: "◈", label: "Nota", variant: "note" },
  info: { icon: "◈", label: "Info", variant: "note" },
  dica: { icon: "✦", label: "Dica", variant: "tip" },
  tip: { icon: "✦", label: "Dica", variant: "tip" },
  aviso: { icon: "▲", label: "Aviso", variant: "warning" },
  warning: { icon: "▲", label: "Aviso", variant: "warning" },
  atencao: { icon: "▲", label: "Atenção", variant: "warning" },
  atenção: { icon: "▲", label: "Atenção", variant: "warning" },
  alerta: { icon: "▲", label: "Alerta", variant: "warning" },
  importante: { icon: "!", label: "Importante", variant: "important" },
  important: { icon: "!", label: "Importante", variant: "important" },
};

class CalloutWidget extends WidgetType {
  constructor(calloutType, title, bodyContent, bodyStartLineNum, blockFrom, callbacks) {
    super();
    this.calloutType = calloutType;
    this.title = title;
    this.bodyContent = bodyContent;
    this.bodyStartLineNum = bodyStartLineNum;
    this.blockFrom = blockFrom;
    this.callbacks = callbacks;
    this.signature = JSON.stringify({ calloutType, title, bodyContent, blockFrom });
  }

  eq(other) {
    return other.signature === this.signature;
  }

  toDOM(view) {
    const meta = CALLOUT_META[this.calloutType] || {
      icon: "◈",
      label: this.calloutType.charAt(0).toUpperCase() + this.calloutType.slice(1),
      variant: "note",
    };

    const box = document.createElement("div");
    box.className = `cm-lp-callout is-${meta.variant}`;
    box.title = "Clique para editar o bloco de destaque";

    const head = document.createElement("div");
    head.className = "cm-lp-callout-head";
    const ico = document.createElement("span");
    ico.className = "cm-lp-callout-ico";
    ico.setAttribute("aria-hidden", "true");
    ico.textContent = meta.icon;
    const titleEl = document.createElement("span");
    titleEl.className = "cm-lp-callout-title";
    titleEl.textContent = this.title || meta.label;
    head.append(ico, titleEl);
    box.appendChild(head);

    if (this.bodyContent.trim()) {
      const body = document.createElement("div");
      body.className = "cm-lp-callout-body";
      body.innerHTML = DaijiroMarkdown.render(this.bodyContent);
      hydrateRenderedMarkdown(body, view, this.bodyStartLineNum, this.callbacks);
      box.appendChild(body);
    }

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "cm-lp-block-edit";
    editBtn.title = "Editar bloco em Markdown";
    editBtn.setAttribute("aria-label", "Editar bloco");
    editBtn.textContent = "✎";
    editBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      view.dispatch({ selection: EditorSelection.cursor(this.blockFrom) });
      view.focus();
    });
    editBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    box.appendChild(editBtn);

    box.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      view.dispatch({ selection: EditorSelection.cursor(this.blockFrom) });
      view.focus();
    });

    return box;
  }

  ignoreEvent() {
    return true;
  }
}

function getActiveLineNumbers(state) {
  const active = new Set();
  for (const r of state.selection.ranges) {
    const startLine = state.doc.lineAt(r.from).number;
    const endLine = state.doc.lineAt(r.to).number;
    for (let n = startLine; n <= endLine; n++) {
      active.add(n);
    }
  }
  return active;
}

function findColumnBlocks(doc) {
  const blocks = [];
  const total = doc.lines;
  let inCodeFence = false;
  let i = 1;

  while (i <= total) {
    const line = doc.line(i);
    if (/^\s*```/.test(line.text)) {
      inCodeFence = !inCodeFence;
      i++;
      continue;
    }
    if (inCodeFence) {
      i++;
      continue;
    }

    if (/^\s*:::columns\s*$/i.test(line.text)) {
      const columns = [];
      let curLines = [];
      let curStartLine = i + 1;
      let j = i + 1;
      let closedAt = null;
      let innerFence = false;

      while (j <= total) {
        const curLine = doc.line(j);
        if (/^\s*```/.test(curLine.text)) {
          innerFence = !innerFence;
          curLines.push(curLine.text);
          j++;
          continue;
        }
        if (!innerFence && /^\s*:::end\s*$/i.test(curLine.text)) {
          columns.push({
            content: curLines.join("\n"),
            startLineNum: Math.min(curStartLine, j),
            startPos: doc.line(Math.min(curStartLine, j)).from,
          });
          closedAt = j;
          break;
        }
        if (!innerFence && /^\s*:::\s*$/.test(curLine.text)) {
          columns.push({
            content: curLines.join("\n"),
            startLineNum: Math.min(curStartLine, j),
            startPos: doc.line(Math.min(curStartLine, j)).from,
          });
          curLines = [];
          curStartLine = j + 1;
          j++;
          continue;
        }
        curLines.push(curLine.text);
        j++;
      }

      if (closedAt !== null && columns.length >= 1) {
        blocks.push({
          kind: "columns",
          from: line.from,
          to: doc.line(closedAt).to,
          startLine: i,
          endLine: closedAt,
          columns,
        });
        i = closedAt + 1;
        continue;
      }
    }

    i++;
  }

  return blocks;
}

function findCalloutBlocks(doc, occupiedLines) {
  const blocks = [];
  const total = doc.lines;
  let inCodeFence = false;
  let i = 1;

  while (i <= total) {
    const line = doc.line(i);
    if (/^\s*```/.test(line.text)) {
      inCodeFence = !inCodeFence;
      i++;
      continue;
    }
    if (inCodeFence || occupiedLines.has(i)) {
      i++;
      continue;
    }

    const headMatch = line.text.match(/^\s*>\s*\[!([^\]\s]+)\](?:\s+(.*))?$/);
    if (headMatch) {
      const calloutType = headMatch[1].trim().toLowerCase();
      const title = (headMatch[2] || "").trim();
      const bodyLines = [];
      let endLineNum = i;
      let j = i + 1;

      while (j <= total && !occupiedLines.has(j)) {
        const nextLine = doc.line(j);
        if (!/^\s*>\s?/.test(nextLine.text)) break;
        bodyLines.push(nextLine.text.replace(/^\s*>\s?/, ""));
        endLineNum = j;
        j++;
      }

      blocks.push({
        kind: "callout",
        from: line.from,
        to: doc.line(endLineNum).to,
        startLine: i,
        endLine: endLineNum,
        calloutType,
        title,
        bodyContent: bodyLines.join("\n"),
        bodyStartLineNum: Math.min(i + 1, endLineNum),
      });
      i = endLineNum + 1;
      continue;
    }

    i++;
  }

  return blocks;
}

function splitTableRow(raw) {
  return raw
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

function isTableSeparator(raw) {
  return /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(raw);
}

function findTableBlocks(doc, occupiedLines = null) {
  const blocks = [];
  const total = doc.lines;
  let inCodeFence = false;
  let i = 1;

  while (i <= total) {
    const line = doc.line(i);
    if (/^\s*```/.test(line.text)) {
      inCodeFence = !inCodeFence;
      i++;
      continue;
    }
    if (inCodeFence || (occupiedLines && occupiedLines.has(i))) {
      i++;
      continue;
    }

    if (
      i + 1 <= total &&
      (!occupiedLines || !occupiedLines.has(i + 1)) &&
      line.text.includes("|") &&
      isTableSeparator(doc.line(i + 1).text)
    ) {
      const headers = splitTableRow(line.text);
      const rows = [];
      let endLineNum = i + 1;
      let j = i + 2;
      while (j <= total && (!occupiedLines || !occupiedLines.has(j))) {
        const rowLine = doc.line(j);
        if (!rowLine.text.includes("|") || rowLine.text.trim() === "") break;
        rows.push(splitTableRow(rowLine.text));
        endLineNum = j;
        j++;
      }
      blocks.push({
        kind: "table",
        from: line.from,
        to: doc.line(endLineNum).to,
        startLine: i,
        endLine: endLineNum,
        headers,
        rows,
      });
      i = endLineNum + 1;
      continue;
    }
    i++;
  }

  return blocks;
}

function collectAllBlocks(doc) {
  const occupied = new Set();
  const columnBlocks = findColumnBlocks(doc);
  for (const blk of columnBlocks) {
    for (let ln = blk.startLine; ln <= blk.endLine; ln++) occupied.add(ln);
  }

  const calloutBlocks = findCalloutBlocks(doc, occupied);
  for (const blk of calloutBlocks) {
    for (let ln = blk.startLine; ln <= blk.endLine; ln++) occupied.add(ln);
  }

  const tableBlocks = findTableBlocks(doc, occupied);
  for (const blk of tableBlocks) {
    for (let ln = blk.startLine; ln <= blk.endLine; ln++) occupied.add(ln);
  }

  const all = [...columnBlocks, ...calloutBlocks, ...tableBlocks].sort((a, b) => a.from - b.from);
  return { all, blockLines: occupied };
}

// Multi-line block decorations (Columns, Callouts, Tables) MUST live in a StateField per CM6 rules
function createBlockField(callbacks) {
  const buildBlockDecorations = (state) => {
    const { all } = collectAllBlocks(state.doc);
    if (all.length === 0) return Decoration.none;

    const ranges = [];
    for (const blk of all) {
      const overlapsSelection = state.selection.ranges.some(
        (r) => r.from <= blk.to && r.to >= blk.from
      );
      if (overlapsSelection) continue;

      let widget = null;
      if (blk.kind === "columns") {
        widget = new ColumnsWidget(blk.columns, blk.from, callbacks);
      } else if (blk.kind === "callout") {
        widget = new CalloutWidget(
          blk.calloutType,
          blk.title,
          blk.bodyContent,
          blk.bodyStartLineNum,
          blk.from,
          callbacks
        );
      } else if (blk.kind === "table") {
        widget = new TableWidget(blk.headers, blk.rows, blk.from);
      }
      if (widget) {
        ranges.push(
          Decoration.replace({ widget, block: true }).range(blk.from, blk.to)
        );
      }
    }
    return Decoration.set(ranges, true);
  };

  return StateField.define({
    create(state) {
      return buildBlockDecorations(state);
    },
    update(decos, tr) {
      if (tr.docChanged || tr.selection) {
        return buildBlockDecorations(tr.state);
      }
      return decos;
    },
    provide: (f) => EditorView.decorations.from(f),
  });
}

function overlapsAny(occupied, from, to) {
  for (const seg of occupied) {
    if (from < seg.to && to > seg.from) return true;
  }
  return false;
}

export function createLivePreviewExtension(options = {}) {
  const {
    onOpenWikilink,
    onToggleTask,
    resolveImageSrc,
    fetchLinkPreview,
    onOpenExternalUrl,
  } = options;

  const blockField = createBlockField({
    onOpenWikilink,
    onToggleTask,
    onOpenExternalUrl,
  });

  const previewCache = new Map();
  const linkViewModes = loadSavedLinkModes();

  const inlinePlugin = ViewPlugin.fromClass(
    class {
      constructor(view) {
        this.decorations = this.build(view);
      }

      update(update) {
        const previewOrModeChanged = update.transactions.some((tr) =>
          tr.effects.some(
            (ef) => ef.is(linkPreviewLoadedEffect) || ef.is(linkViewModeChangedEffect)
          )
        );
        if (
          update.docChanged ||
          update.selectionSet ||
          update.viewportChanged ||
          previewOrModeChanged
        ) {
          this.decorations = this.build(update.view);
        }
      }

      build(view) {
        const doc = view.state.doc;
        const activeLines = getActiveLineNumbers(view.state);
        const items = [];
        const { blockLines } = collectAllBlocks(doc);

        // Track fenced code blocks accurately up to the max visible line
        let maxVisibleLine = 1;
        for (const r of view.visibleRanges) {
          maxVisibleLine = Math.max(maxVisibleLine, doc.lineAt(r.to).number);
        }

        const codeLines = new Set();
        let inFence = false;
        for (let ln = 1; ln <= maxVisibleLine; ln++) {
          const text = doc.line(ln).text;
          if (/^\s*```/.test(text)) {
            codeLines.add(ln);
            inFence = !inFence;
          } else if (inFence) {
            codeLines.add(ln);
          }
        }

        const seenLines = new Set();
        for (const { from, to } of view.visibleRanges) {
          let pos = from;
          while (pos <= to) {
            const line = doc.lineAt(pos);
            if (!seenLines.has(line.number)) {
              seenLines.add(line.number);
              const isActive = activeLines.has(line.number);
              const text = line.text;

              if (codeLines.has(line.number)) {
                items.push({
                  from: line.from,
                  to: line.from,
                  deco: Decoration.line({ class: "cm-lp-codeblock" }),
                });
                pos = line.to + 1;
                continue;
              }

              if (blockLines.has(line.number)) {
                pos = line.to + 1;
                continue;
              }

              // Standalone URL line -> Notion-style Bookmark Card / Link
              const urlOnlyMatch = !isActive && text.match(/^\s*(https?:\/\/\S+)\s*$/);
              if (urlOnlyMatch) {
                const rawUrl = urlOnlyMatch[1];
                const viewMode = linkViewModes.get(rawUrl) === "link" ? "link" : "card";
                const cached = previewCache.get(rawUrl);
                let status = "loading";
                let data = null;

                if (cached && cached !== "loading") {
                  status = "ready";
                  data = cached;
                } else if (!cached) {
                  previewCache.set(rawUrl, "loading");
                  const fallbackDomain = extractDomainSafe(rawUrl);
                  const ytId = extractYoutubeVideoId(rawUrl);
                  Promise.resolve(
                    fetchLinkPreview
                      ? fetchLinkPreview(rawUrl)
                      : {
                          url: rawUrl,
                          title: fallbackDomain,
                          description: ytId ? "YouTube" : "",
                          image: ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : null,
                          domain: fallbackDomain,
                          video_id: ytId,
                        }
                  )
                    .then((res) => {
                      previewCache.set(
                        rawUrl,
                        res && typeof res === "object"
                          ? res
                          : {
                              url: rawUrl,
                              title: fallbackDomain,
                              description: ytId ? "YouTube" : "",
                              image: ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : null,
                              domain: fallbackDomain,
                              video_id: ytId,
                            }
                      );
                    })
                    .catch(() => {
                      previewCache.set(rawUrl, {
                        url: rawUrl,
                        title: fallbackDomain,
                        description: ytId ? "YouTube" : "",
                        image: ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : null,
                        domain: fallbackDomain,
                        video_id: ytId,
                      });
                    })
                    .finally(() => {
                      if (view.dom && view.dom.isConnected) {
                        view.dispatch({ effects: linkPreviewLoadedEffect.of(rawUrl) });
                      }
                    });
                }

                const onSetViewMode = (targetUrl, nextMode) => {
                  const normalized = nextMode === "link" ? "link" : "card";
                  linkViewModes.set(targetUrl, normalized);
                  persistSavedLinkModes(linkViewModes);
                  view.dispatch({ effects: linkViewModeChangedEffect.of({ url: targetUrl, mode: normalized }) });
                };

                items.push({
                  from: line.from,
                  to: line.to,
                  deco: Decoration.replace({
                    widget: new LinkCardWidget(
                      rawUrl,
                      line.from,
                      status,
                      data,
                      viewMode,
                      onOpenExternalUrl,
                      onSetViewMode
                    ),
                  }),
                });
                pos = line.to + 1;
                continue;
              }

              // Headings
              const headingMatch = text.match(/^(#{1,6})(\s+)/);
              if (headingMatch) {
                const level = headingMatch[1].length;
                items.push({
                  from: line.from,
                  to: line.from,
                  deco: Decoration.line({ class: `cm-lp-heading cm-lp-h${level}` }),
                });
                if (!isActive) {
                  items.push({
                    from: line.from,
                    to: line.from + headingMatch[0].length,
                    deco: Decoration.replace({}),
                  });
                }
              }

              // Horizontal rule
              if (!isActive && /^\s*([-*_])\1{2,}\s*$/.test(text) && text.trim().length >= 3) {
                items.push({
                  from: line.from,
                  to: line.to,
                  deco: Decoration.replace({ widget: new HrWidget() }),
                });
                pos = line.to + 1;
                continue;
              }

              // Blockquote
              const quoteMatch = text.match(/^(\s*>\s?)/);
              if (quoteMatch) {
                items.push({
                  from: line.from,
                  to: line.from,
                  deco: Decoration.line({ class: "cm-lp-quote" }),
                });
                if (!isActive) {
                  items.push({
                    from: line.from,
                    to: line.from + quoteMatch[1].length,
                    deco: Decoration.replace({}),
                  });
                }
              }

              // Task checkbox
              const taskMatch = text.match(/^(\s*)([-*+]\s+)(\[( |x|X)\])(\s+)/);
              if (taskMatch) {
                const checked = taskMatch[4].toLowerCase() === "x";
                if (checked) {
                  items.push({
                    from: line.from,
                    to: line.from,
                    deco: Decoration.line({ class: "cm-lp-task-done" }),
                  });
                }
                if (!isActive) {
                  const replaceFrom = line.from + taskMatch[1].length;
                  const bracketFrom = replaceFrom + taskMatch[2].length;
                  const bracketTo = bracketFrom + taskMatch[3].length;
                  const replaceTo = bracketTo;
                  items.push({
                    from: replaceFrom,
                    to: replaceTo,
                    deco: Decoration.replace({
                      widget: new CheckboxWidget(checked, bracketFrom, bracketTo, onToggleTask),
                    }),
                  });
                }
              } else {
                // Bullet list
                const bulletMatch = text.match(/^(\s*)([-*+])(\s+)/);
                if (bulletMatch && !isActive) {
                  const mFrom = line.from + bulletMatch[1].length;
                  const mTo = mFrom + bulletMatch[2].length;
                  items.push({
                    from: mFrom,
                    to: mTo,
                    deco: Decoration.replace({ widget: new BulletWidget() }),
                  });
                }
              }

              // Inline decorations (only when cursor is NOT on this line)
              if (!isActive) {
                const occupied = [];

                // 1. Inline code `...`
                const codeRe = /`([^`\n]+)`/g;
                let m;
                while ((m = codeRe.exec(text)) !== null) {
                  const mFrom = line.from + m.index;
                  const mTo = mFrom + m[0].length;
                  occupied.push({ from: mFrom, to: mTo });
                  items.push({ from: mFrom, to: mFrom + 1, deco: Decoration.replace({}) });
                  items.push({
                    from: mFrom + 1,
                    to: mTo - 1,
                    deco: Decoration.mark({ class: "cm-lp-code" }),
                  });
                  items.push({ from: mTo - 1, to: mTo, deco: Decoration.replace({}) });
                }

                // 2. Images ![alt](src)
                const imgRe = /!\[([^\]\n]*)\]\(([^)\s\n]+)\)/g;
                while ((m = imgRe.exec(text)) !== null) {
                  const mFrom = line.from + m.index;
                  const mTo = mFrom + m[0].length;
                  if (overlapsAny(occupied, mFrom, mTo)) continue;
                  occupied.push({ from: mFrom, to: mTo });
                  items.push({
                    from: mFrom,
                    to: mTo,
                    deco: Decoration.replace({
                      widget: new ImageWidget(m[1], m[2], resolveImageSrc),
                    }),
                  });
                }

                // 3. Wikilinks [[target]] or [[target|label]]
                const wikiRe = /\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g;
                while ((m = wikiRe.exec(text)) !== null) {
                  const mFrom = line.from + m.index;
                  const mTo = mFrom + m[0].length;
                  if (overlapsAny(occupied, mFrom, mTo)) continue;
                  occupied.push({ from: mFrom, to: mTo });
                  const target = m[1].trim();
                  const label = (m[2] || m[1]).trim();
                  items.push({
                    from: mFrom,
                    to: mTo,
                    deco: Decoration.replace({
                      widget: new WikilinkWidget(target, label, onOpenWikilink),
                    }),
                  });
                }

                // 4. External links [label](https://...)
                const linkRe = /\[([^\]\n]+)\]\((https?:\/\/[^\s)\n]+)\)/g;
                while ((m = linkRe.exec(text)) !== null) {
                  const mFrom = line.from + m.index;
                  const mTo = mFrom + m[0].length;
                  if (overlapsAny(occupied, mFrom, mTo)) continue;
                  occupied.push({ from: mFrom, to: mTo });
                  items.push({
                    from: mFrom,
                    to: mTo,
                    deco: Decoration.replace({
                      widget: new ExternalLinkWidget(m[1], m[2], onOpenExternalUrl),
                    }),
                  });
                }

                // 5. Bold + Italic ***...***
                const biRe = /\*\*\*([^*\n]+)\*\*\*/g;
                while ((m = biRe.exec(text)) !== null) {
                  const mFrom = line.from + m.index;
                  const mTo = mFrom + m[0].length;
                  if (overlapsAny(occupied, mFrom, mTo)) continue;
                  occupied.push({ from: mFrom, to: mTo });
                  items.push({ from: mFrom, to: mFrom + 3, deco: Decoration.replace({}) });
                  items.push({
                    from: mFrom + 3,
                    to: mTo - 3,
                    deco: Decoration.mark({ class: "cm-lp-strong cm-lp-em" }),
                  });
                  items.push({ from: mTo - 3, to: mTo, deco: Decoration.replace({}) });
                }

                // 6. Bold **...** or __...__
                const boldRe = /\*\*([^*\n]+)\*\*|__([^_\n]+)__/g;
                while ((m = boldRe.exec(text)) !== null) {
                  const mFrom = line.from + m.index;
                  const mTo = mFrom + m[0].length;
                  if (overlapsAny(occupied, mFrom, mTo)) continue;
                  occupied.push({ from: mFrom, to: mTo });
                  items.push({ from: mFrom, to: mFrom + 2, deco: Decoration.replace({}) });
                  items.push({
                    from: mFrom + 2,
                    to: mTo - 2,
                    deco: Decoration.mark({ class: "cm-lp-strong" }),
                  });
                  items.push({ from: mTo - 2, to: mTo, deco: Decoration.replace({}) });
                }

                // 7. Italic *...*
                const italicRe = /\*([^*\n]+)\*/g;
                while ((m = italicRe.exec(text)) !== null) {
                  const mFrom = line.from + m.index;
                  const mTo = mFrom + m[0].length;
                  if (overlapsAny(occupied, mFrom, mTo)) continue;
                  occupied.push({ from: mFrom, to: mTo });
                  items.push({ from: mFrom, to: mFrom + 1, deco: Decoration.replace({}) });
                  items.push({
                    from: mFrom + 1,
                    to: mTo - 1,
                    deco: Decoration.mark({ class: "cm-lp-em" }),
                  });
                  items.push({ from: mTo - 1, to: mTo, deco: Decoration.replace({}) });
                }

                // 8. Strikethrough ~~...~~
                const strikeRe = /~~([^~\n]+)~~/g;
                while ((m = strikeRe.exec(text)) !== null) {
                  const mFrom = line.from + m.index;
                  const mTo = mFrom + m[0].length;
                  if (overlapsAny(occupied, mFrom, mTo)) continue;
                  occupied.push({ from: mFrom, to: mTo });
                  items.push({ from: mFrom, to: mFrom + 2, deco: Decoration.replace({}) });
                  items.push({
                    from: mFrom + 2,
                    to: mTo - 2,
                    deco: Decoration.mark({ class: "cm-lp-strike" }),
                  });
                  items.push({ from: mTo - 2, to: mTo, deco: Decoration.replace({}) });
                }
              }
            }
            pos = line.to + 1;
          }
        }

        items.sort((a, b) => {
          if (a.from !== b.from) return a.from - b.from;
          if (a.deco.startSide !== b.deco.startSide) return a.deco.startSide - b.deco.startSide;
          return a.to - b.to;
        });

        return Decoration.set(
          items.map((it) => it.deco.range(it.from, it.to)),
          true
        );
      }
    },
    {
      decorations: (v) => v.decorations,
    }
  );

  return [blockField, inlinePlugin];
}

export function createWikilinkAutocomplete(getNotes, slashHandlers = {}) {
  function wikilinkSource(context) {
    const match = context.matchBefore(/\[\[([^\]\n]*)$/);
    if (!match) return null;

    const notes = typeof getNotes === "function" ? getNotes() : [];
    const options = notes.map((note) => ({
      label: note.label,
      detail: note.folder || "",
      type: "text",
      apply(view, _completion, from, to) {
        const after = view.state.doc.sliceString(to, to + 2);
        const close = after === "]]" ? "" : "]]";
        const insert = note.label + close;
        view.dispatch({
          changes: { from, to, insert },
          selection: EditorSelection.cursor(from + note.label.length + 2),
        });
      },
    }));

    return {
      from: match.from + 2,
      options,
      validFor: /^[^\]\n]*$/,
    };
  }

  const slashItems = [
    {
      label: "2 Colunas",
      detail: ":::columns (2)",
      apply(view, _c, from, to) {
        const replaceFrom = Math.max(0, from - 1);
        const tpl =
          ":::columns\n### Coluna 1\nConteúdo da esquerda...\n:::\n### Coluna 2\nConteúdo da direita...\n:::end\n";
        const start = replaceFrom + ":::columns\n### ".length;
        view.dispatch({
          changes: { from: replaceFrom, to, insert: tpl },
          selection: EditorSelection.range(start, start + "Coluna 1".length),
        });
      },
    },
    {
      label: "3 Colunas",
      detail: ":::columns (3)",
      apply(view, _c, from, to) {
        const replaceFrom = Math.max(0, from - 1);
        const tpl =
          ":::columns\n### Coluna 1\nConteúdo 1...\n:::\n### Coluna 2\nConteúdo 2...\n:::\n### Coluna 3\nConteúdo 3...\n:::end\n";
        const start = replaceFrom + ":::columns\n### ".length;
        view.dispatch({
          changes: { from: replaceFrom, to, insert: tpl },
          selection: EditorSelection.range(start, start + "Coluna 1".length),
        });
      },
    },
    {
      label: "Bloco de Destaque",
      detail: "> [!nota]",
      apply(view, _c, from, to) {
        const replaceFrom = Math.max(0, from - 1);
        const tpl = "> [!nota] Nota\n> Destaque sua ideia aqui.\n";
        const start = replaceFrom + "> [!nota] Nota\n> ".length;
        view.dispatch({
          changes: { from: replaceFrom, to, insert: tpl },
          selection: EditorSelection.range(start, start + "Destaque sua ideia aqui.".length),
        });
      },
    },
    {
      label: "Checklist",
      detail: "- [ ] tarefa",
      apply(view, _c, from, to) {
        const replaceFrom = Math.max(0, from - 1);
        const tpl = "- [ ] ";
        view.dispatch({
          changes: { from: replaceFrom, to, insert: tpl },
          selection: EditorSelection.cursor(replaceFrom + tpl.length),
        });
      },
    },
    {
      label: "Tabela",
      detail: "Tabela 2×2",
      apply(view, _c, from, to) {
        const replaceFrom = Math.max(0, from - 1);
        const tpl = "| Coluna 1 | Coluna 2 |\n| :--- | :--- |\n| Item | Valor |\n";
        const start = replaceFrom + 2;
        view.dispatch({
          changes: { from: replaceFrom, to, insert: tpl },
          selection: EditorSelection.range(start, start + "Coluna 1".length),
        });
      },
    },
    {
      label: "Bloco de Código",
      detail: "```código```",
      apply(view, _c, from, to) {
        const replaceFrom = Math.max(0, from - 1);
        const tpl = "```\n\n```\n";
        view.dispatch({
          changes: { from: replaceFrom, to, insert: tpl },
          selection: EditorSelection.cursor(replaceFrom + 4),
        });
      },
    },
    {
      label: "Imagem",
      detail: "Importar para o cofre",
      apply(view, _c, from, to) {
        const replaceFrom = Math.max(0, from - 1);
        view.dispatch({
          changes: { from: replaceFrom, to, insert: "" },
          selection: EditorSelection.cursor(replaceFrom),
        });
        if (slashHandlers && slashHandlers.onInsertImage) {
          requestAnimationFrame(() => slashHandlers.onInsertImage());
        }
      },
    },
  ];

  function slashCommandSource(context) {
    const line = context.state.doc.lineAt(context.pos);
    const before = line.text.slice(0, context.pos - line.from);
    const match = /^(\s*)\/([^\s/]*)$/.exec(before);
    if (!match) return null;

    return {
      from: line.from + match[1].length + 1,
      options: slashItems.map((it) => ({ ...it, type: "keyword" })),
      filter: true,
      validFor: /^[^\s/]*$/,
    };
  }

  return autocompletion({
    override: [wikilinkSource, slashCommandSource],
    icons: false,
    activateOnTyping: true,
    maxRenderedOptions: 14,
  });
}
