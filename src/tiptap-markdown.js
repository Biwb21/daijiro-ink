// Bidirectional Markdown <-> HTML/ProseMirror conversion for Daijiro Ink (TipTap Core v2).
// Normal documents serialize to 100% pure Markdown. Only dynamic columns wrap their
// blocks in <div data-type="column-list"><div data-type="column">...</div></div>.

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/'/g, "&#39;");
}

function normalizeUrl(raw) {
  const s = String(raw || "").trim();
  if (/^(https?:|mailto:|obsidian:|tauri:|asset:|file:|#|\/|\.)/i.test(s)) {
    return s;
  }
  return "";
}

/**
 * Render inline Markdown (bold, italic, strike, code, links, wikilinks, inline images).
 */
export function renderInlineMarkdown(raw, opts = {}) {
  const resolveImageSrc = opts.resolveImageSrc || ((src) => src);
  const tokens = [];
  const stash = (html) => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000DT${idx}\u0000`;
  };

  let src = String(raw || "");

  // 1. Inline code spans first
  src = src.replace(/`([^`\n]+)`/g, (_, code) =>
    stash(`<code>${escapeHtml(code)}</code>`)
  );

  // 2. Inline images ![alt](url)
  src = src.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, alt, url) => {
    const resolved = resolveImageSrc(url) || url;
    return stash(
      `<img src="${escapeAttr(resolved)}" data-md-src="${escapeAttr(url)}" alt="${escapeAttr(alt)}">`
    );
  });

  // 3. Wikilinks [[target]] or [[target|label]]
  src = src.replace(/\[\[([^\]]+)\]\]/g, (_, inner) => {
    const parts = inner.split("|");
    const target = (parts[0] || "").trim();
    const label = (parts[1] || target).trim();
    const display = parts.length > 1 ? label : target;
    return stash(
      `<span data-type="wikilink" class="daijiro-wikilink" data-target="${escapeAttr(target)}" data-label="${escapeAttr(label)}">${escapeHtml(display)}</span>`
    );
  });

  // 4. Markdown links [text](url)
  src = src.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, label, url, title) => {
    const safeHref = normalizeUrl(url) || url;
    const titleAttr = title ? ` title="${escapeAttr(title)}"` : "";
    return stash(
      `<a href="${escapeAttr(safeHref)}"${titleAttr}>${renderInlineMarkdown(label, opts)}</a>`
    );
  });

  // 5. Bare URLs inside inline text
  src = src.replace(/(^|[\s(])(https?:\/\/[^\s<>()]+)/g, (_, prefix, url) => {
    const cleanUrl = url.replace(/[.,;:!?]+$/, "");
    const trailing = url.slice(cleanUrl.length);
    return `${prefix}${stash(`<a href="${escapeAttr(cleanUrl)}">${escapeHtml(cleanUrl)}</a>`)}${trailing}`;
  });

  // Escape remaining raw HTML
  src = escapeHtml(src);

  // 6. Emphasis, highlight & strikethrough
  src = src.replace(/==([^=\n]+)==/g, '<mark class="daijiro-highlight">$1</mark>');
  src = src.replace(/~~([^~\n]+)~~/g, "<s>$1</s>");
  src = src.replace(/\*\*\*([^*\n]+)\*\*\*/g, "<strong><em>$1</em></strong>");
  src = src.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  src = src.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
  src = src.replace(/(^|[^\w\\])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>");
  src = src.replace(/(^|[^\w\\])_([^_\n]+)_(?!\w)/g, "$1<em>$2</em>");

  // Restore stashed HTML tokens
  src = src.replace(/\u0000DT(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] || "");
  return src;
}

/**
 * Find a matching closing </div> tag starting after an opening <div ...>.
 */
function findMatchingDivEnd(text, searchStart) {
  let depth = 1;
  const tagRe = /<\/?div\b[^>]*>/gi;
  tagRe.lastIndex = searchStart;
  let match;
  while ((match = tagRe.exec(text)) !== null) {
    if (match[0].startsWith("</")) {
      depth -= 1;
      if (depth === 0) {
        return { innerEnd: match.index, outerEnd: tagRe.lastIndex };
      }
    } else if (!match[0].endsWith("/>")) {
      depth += 1;
    }
  }
  return null;
}

/**
 * Extract <div data-type="column">...</div> blocks inside a column-list body.
 */
function parseColumnsBlock(innerBody, opts) {
  const columns = [];
  const colOpenRe = /<div\b[^>]*data-type=["']column["'][^>]*>/gi;
  let idx = 0;
  while (idx < innerBody.length) {
    colOpenRe.lastIndex = idx;
    const m = colOpenRe.exec(innerBody);
    if (!m) break;
    const bounds = findMatchingDivEnd(innerBody, colOpenRe.lastIndex);
    if (!bounds) break;
    const colMarkdown = innerBody.slice(colOpenRe.lastIndex, bounds.innerEnd).trim();
    const colHtml = colMarkdown ? markdownToHtml(colMarkdown, opts) : "<p></p>";
    columns.push(`<div data-type="column" class="daijiro-column">${colHtml}</div>`);
    idx = bounds.outerEnd;
  }
  if (!columns.length) return "<p></p>";
  return `<div data-type="column-list" class="daijiro-columns">${columns.join("")}</div>`;
}

function splitTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells = [];
  let current = "";
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === "\\" && trimmed[i + 1] === "|") {
      current += "|";
      i += 1;
    } else if (ch === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function isTableSeparator(line) {
  const trimmed = line.trim();
  if (!trimmed.includes("-") || !trimmed.includes("|")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function parseListBlock(lines, startIndex, opts) {
  const listLineRe = /^(\s*)([-*+]|\d+\.)\s+(.*)$/;
  const firstMatch = listLineRe.exec(lines[startIndex]);
  if (!firstMatch) return { html: "", nextIndex: startIndex };

  const baseIndent = firstMatch[1].length;
  const parseAtIndent = (idx, expectedIndent) => {
    const items = [];
    let listKind = null; // "task" | "bullet" | "ordered"
    let startNum = 1;

    while (idx < lines.length) {
      const line = lines[idx];
      if (!line.trim()) break;
      const m = listLineRe.exec(line);
      if (!m) break;

      const indent = m[1].length;
      if (indent < expectedIndent) break;
      if (indent > expectedIndent) {
        if (items.length === 0) break;
        const sub = parseAtIndent(idx, indent);
        items[items.length - 1].childrenHtml += sub.html;
        idx = sub.nextIndex;
        continue;
      }

      const marker = m[2];
      const body = m[3];
      const taskMatch = /^\[( |x|X)\]\s+(.*)$/.exec(body);
      const itemKind = taskMatch ? "task" : /\d+\./.test(marker) ? "ordered" : "bullet";
      if (!listKind) {
        listKind = itemKind;
        if (itemKind === "ordered") {
          startNum = parseInt(marker, 10) || 1;
        }
      } else if (listKind !== itemKind) {
        break;
      }

      if (taskMatch) {
        const checked = taskMatch[1].toLowerCase() === "x";
        items.push({
          checked,
          html: `<p>${renderInlineMarkdown(taskMatch[2], opts)}</p>`,
          childrenHtml: "",
        });
      } else {
        items.push({
          html: `<p>${renderInlineMarkdown(body, opts)}</p>`,
          childrenHtml: "",
        });
      }
      idx += 1;
    }

    if (!items.length) return { html: "", nextIndex: idx };

    if (listKind === "task") {
      const liHtml = items
        .map(
          (it) =>
            `<li data-type="taskItem" data-checked="${it.checked ? "true" : "false"}">${it.html}${it.childrenHtml}</li>`
        )
        .join("");
      return { html: `<ul data-type="taskList">${liHtml}</ul>`, nextIndex: idx };
    }
    const tag = listKind === "ordered" ? "ol" : "ul";
    const startAttr = listKind === "ordered" && startNum !== 1 ? ` start="${startNum}"` : "";
    const liHtml = items.map((it) => `<li>${it.html}${it.childrenHtml}</li>`).join("");
    return { html: `<${tag}${startAttr}>${liHtml}</${tag}>`, nextIndex: idx };
  };

  return parseAtIndent(startIndex, baseIndent);
}

/**
 * Convert a Daijiro Markdown document (pure Markdown + optional column HTML blocks)
 * into HTML suitable for TipTap's editor schema.
 */
export function markdownToHtml(md, opts = {}) {
  const resolveImageSrc = opts.resolveImageSrc || ((src) => src);
  const raw = String(md || "").replace(/\r\n?/g, "\n");
  if (!raw.trim()) return "<p></p>";

  const lines = raw.split("\n");
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank lines
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // 1. Dynamic Column Block: <div data-type="column-list">...</div>
    if (/^\s*<div\b[^>]*data-type=["']column-list["'][^>]*>/i.test(line)) {
      const restText = lines.slice(i).join("\n");
      const openMatch = /^\s*<div\b[^>]*data-type=["']column-list["'][^>]*>/i.exec(restText);
      const bounds = openMatch ? findMatchingDivEnd(restText, openMatch[0].length) : null;
      if (bounds) {
        const innerBody = restText.slice(openMatch[0].length, bounds.innerEnd);
        out.push(parseColumnsBlock(innerBody, opts));
        const consumedLines = restText.slice(0, bounds.outerEnd).split("\n").length;
        i += consumedLines;
        continue;
      }
    }

    // 2. Fenced Code Block
    const fenceMatch = /^\s*```([^\s`]*)\s*$/.exec(line);
    if (fenceMatch) {
      const lang = fenceMatch[1] || "";
      const codeLines = [];
      i += 1;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      const langAttr = lang ? ` class="language-${escapeAttr(lang)}"` : "";
      out.push(`<pre><code${langAttr}>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
      continue;
    }

    // 3. Heading
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      out.push(`<h${level}>${renderInlineMarkdown(headingMatch[2], opts)}</h${level}>`);
      i += 1;
      continue;
    }

    // 4. Horizontal Rule
    if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
      out.push("<hr>");
      i += 1;
      continue;
    }

    // 5. Callout (> [!tipo] Título) or Standard Blockquote (> ...)
    if (/^\s*>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      const calloutFirst = /^\[!([A-Za-zÀ-ÿ0-9_-]+)\]\s*(.*)$/.exec(quoteLines[0] || "");
      if (calloutFirst) {
        const cType = calloutFirst[1].toLowerCase();
        const cTitle = (calloutFirst[2] || cType).trim();
        const bodyMd = quoteLines.slice(1).join("\n").trim();
        const bodyHtml = bodyMd ? markdownToHtml(bodyMd, opts) : "<p></p>";
        out.push(
          `<div data-type="callout" data-callout-type="${escapeAttr(cType)}" data-callout-title="${escapeAttr(cTitle)}">${bodyHtml}</div>`
        );
      } else {
        const innerMd = quoteLines.join("\n").trim();
        const innerHtml = innerMd ? markdownToHtml(innerMd, opts) : "<p></p>";
        out.push(`<blockquote>${innerHtml}</blockquote>`);
      }
      continue;
    }

    // 6. GFM Table
    if (
      line.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        bodyRows.push(splitTableRow(lines[i]));
        i += 1;
      }
      const ths = headers
        .map((cell) => `<th><p>${renderInlineMarkdown(cell, opts)}</p></th>`)
        .join("");
      const trs = bodyRows
        .map((row) => {
          const tds = headers
            .map((_, colIdx) => `<td><p>${renderInlineMarkdown(row[colIdx] || "", opts)}</p></td>`)
            .join("");
          return `<tr>${tds}</tr>`;
        })
        .join("");
      out.push(`<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`);
      continue;
    }

    // 7. Lists (TaskList, BulletList, OrderedList)
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const parsed = parseListBlock(lines, i, opts);
      if (parsed.html) {
        out.push(parsed.html);
        i = parsed.nextIndex;
        continue;
      }
    }

    // 8. Standalone Image ![alt](src)
    const imgMatch = /^\s*!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\s*$/.exec(line);
    if (imgMatch) {
      const alt = imgMatch[1] || "";
      const rawSrc = imgMatch[2] || "";
      const resolved = resolveImageSrc(rawSrc) || rawSrc;
      out.push(
        `<img src="${escapeAttr(resolved)}" data-md-src="${escapeAttr(rawSrc)}" alt="${escapeAttr(alt)}">`
      );
      i += 1;
      continue;
    }

    // 9. Local-First Database Reference (<div data-type="daijiro-database" data-db-id="..."></div>)
    if (/^\s*<div\b[^>]*data-type=["']daijiro-database["'][^>]*>\s*<\/div>\s*$/i.test(line)) {
      out.push(line.trim());
      i += 1;
      continue;
    }

    // 10. Standalone URL -> Bookmark Link Card
    const urlMatch = /^\s*(https?:\/\/\S+)\s*$/.exec(line);
    if (urlMatch) {
      const url = urlMatch[1];
      out.push(`<div data-type="link-card" data-url="${escapeAttr(url)}"></div>`);
      i += 1;
      continue;
    }

    // 11. Paragraph (collect contiguous plain text lines until blank line or block starter)
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*<div\b[^>]*data-type=["'](?:column-list|daijiro-database)["']/i.test(lines[i]) &&
      !/^\s*```/.test(lines[i]) &&
      !/^#{1,6}\s+/.test(lines[i]) &&
      !/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*([-*+]|\d+\.)\s+/.test(lines[i]) &&
      !/^\s*!\[[^\]]*\]\([^)\s]+(?:\s+"[^"]*")?\)\s*$/.test(lines[i]) &&
      !/^\s*https?:\/\/\S+\s*$/.test(lines[i]) &&
      !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    if (paraLines.length) {
      const joined = paraLines.map((l) => renderInlineMarkdown(l, opts)).join("<br>");
      out.push(`<p>${joined}</p>`);
    } else {
      i += 1;
    }
  }

  return out.length ? out.join("\n") : "<p></p>";
}

// =========================================================================
// ProseMirror Document -> Pure Markdown Serializer
// =========================================================================

function serializeInline(node) {
  if (!node || !node.content) return "";
  let out = "";
  node.content.forEach((child) => {
    if (child.type.name === "text") {
      let text = child.text || "";
      const marks = child.marks || [];
      const hasCode = marks.some((m) => m.type.name === "code");
      const linkMark = marks.find((m) => m.type.name === "link");
      const hasBold = marks.some((m) => m.type.name === "bold");
      const hasItalic = marks.some((m) => m.type.name === "italic");
      const hasStrike = marks.some((m) => m.type.name === "strike");
      const hasHighlight = marks.some((m) => m.type.name === "highlight");

      if (hasCode) {
        text = `\`${text}\``;
      } else {
        if (hasStrike) text = `~~${text}~~`;
        if (hasBold) text = `**${text}**`;
        if (hasItalic) text = `*${text}*`;
        if (hasHighlight) text = `==${text}==`;
      }
      if (linkMark && linkMark.attrs && linkMark.attrs.href) {
        const href = linkMark.attrs.href;
        if (!hasBold && !hasItalic && !hasStrike && !hasHighlight && !hasCode && text.trim() === href) {
          text = href;
        } else {
          text = `[${text}](${href})`;
        }
      }
      out += text;
    } else if (child.type.name === "hardBreak") {
      out += "\n";
    } else if (child.type.name === "wikilink") {
      const target = (child.attrs && child.attrs.target) || "";
      const label = (child.attrs && child.attrs.label) || target;
      out += label && label !== target ? `[[${target}|${label}]]` : `[[${target}]]`;
    } else if (child.type.name === "image") {
      const alt = (child.attrs && child.attrs.alt) || "";
      const rawSrc = (child.attrs && (child.attrs.rawSrc || child.attrs.src)) || "";
      out += `![${alt}](${rawSrc})`;
    }
  });
  return out;
}

function serializeBlocks(parentNode, indent = "") {
  const blocks = [];
  if (!parentNode || !parentNode.content) return blocks;

  parentNode.content.forEach((node) => {
    const type = node.type.name;

    if (type === "paragraph") {
      blocks.push(serializeInline(node));
      return;
    }

    if (type === "heading") {
      const level = Math.min(6, Math.max(1, node.attrs?.level || 1));
      blocks.push(`${"#".repeat(level)} ${serializeInline(node)}`);
      return;
    }

    if (type === "horizontalRule") {
      blocks.push("---");
      return;
    }

    if (type === "codeBlock") {
      const lang = node.attrs?.language || "";
      blocks.push(`\`\`\`${lang}\n${node.textContent || ""}\n\`\`\``);
      return;
    }

    if (type === "image") {
      const alt = node.attrs?.alt || "";
      const rawSrc = node.attrs?.rawSrc || node.attrs?.src || "";
      blocks.push(`![${alt}](${rawSrc})`);
      return;
    }

    if (type === "linkCard") {
      const url = node.attrs?.url || "";
      if (url) blocks.push(url);
      return;
    }

    if (type === "daijiroDatabase") {
      const dbId = (node.attrs && node.attrs.dbId) || "";
      if (dbId) {
        blocks.push(`<div data-type="daijiro-database" data-db-id="${escapeAttr(dbId)}"></div>`);
      }
      return;
    }

    if (type === "blockquote") {
      const inner = serializeBlocks(node).join("\n\n");
      const lines = inner ? inner.split("\n") : [""];
      blocks.push(lines.map((l) => (l ? `> ${l}` : ">")).join("\n"));
      return;
    }

    if (type === "callout") {
      const cType = node.attrs?.calloutType || "nota";
      const cTitle = node.attrs?.calloutTitle || cType;
      const inner = serializeBlocks(node).join("\n\n");
      const bodyLines = inner ? inner.split("\n") : [];
      const allLines = [
        `> [!${cType}] ${cTitle}`.trimEnd(),
        ...bodyLines.map((l) => (l ? `> ${l}` : ">")),
      ];
      blocks.push(allLines.join("\n"));
      return;
    }

    if (type === "bulletList" || type === "orderedList" || type === "taskList") {
      const listLines = serializeListNode(node, indent);
      blocks.push(listLines.join("\n"));
      return;
    }

    if (type === "table") {
      blocks.push(serializeTableNode(node));
      return;
    }

    if (type === "columnList") {
      const colChunks = [];
      node.content.forEach((col) => {
        if (col.type.name === "column") {
          const inner = serializeBlocks(col).join("\n\n").trim();
          colChunks.push(`<div data-type="column">\n\n${inner}\n\n</div>`);
        }
      });
      blocks.push(`<div data-type="column-list">\n${colChunks.join("\n")}\n</div>`);
      return;
    }

    // Fallback for any unknown block
    if (node.textContent) {
      blocks.push(node.textContent);
    }
  });

  return blocks;
}

function serializeListNode(listNode, indent = "") {
  const lines = [];
  const isOrdered = listNode.type.name === "orderedList";
  const isTask = listNode.type.name === "taskList";
  let num = listNode.attrs?.start || 1;

  listNode.content.forEach((item) => {
    const marker = isOrdered
      ? `${num}. `
      : isTask
        ? `- [${item.attrs?.checked ? "x" : " "}] `
        : "- ";
    if (isOrdered) num += 1;

    let firstChildDone = false;
    item.content.forEach((child) => {
      if (!firstChildDone && child.type.name === "paragraph") {
        lines.push(`${indent}${marker}${serializeInline(child)}`);
        firstChildDone = true;
      } else if (
        child.type.name === "bulletList" ||
        child.type.name === "orderedList" ||
        child.type.name === "taskList"
      ) {
        if (!firstChildDone) {
          lines.push(`${indent}${marker}`);
          firstChildDone = true;
        }
        lines.push(...serializeListNode(child, `${indent}  `));
      } else {
        const subBlocks = serializeBlocks({ content: [child] }).join("\n");
        if (!firstChildDone) {
          lines.push(`${indent}${marker}${subBlocks}`);
          firstChildDone = true;
        } else if (subBlocks) {
          subBlocks.split("\n").forEach((l) => lines.push(`${indent}  ${l}`));
        }
      }
    });

    if (!firstChildDone) {
      lines.push(`${indent}${marker}`);
    }
  });

  return lines;
}

function serializeTableNode(tableNode) {
  const rows = [];
  tableNode.content.forEach((row) => {
    if (row.type.name !== "tableRow") return;
    const cells = [];
    row.content.forEach((cell) => {
      const cellText = serializeBlocks(cell)
        .join(" ")
        .replace(/\n+/g, " ")
        .replace(/\|/g, "\\|")
        .trim();
      cells.push(cellText);
    });
    rows.push(cells);
  });

  if (!rows.length) return "";
  const colCount = rows[0].length || 1;
  const formatRow = (cells) => {
    const padded = Array.from({ length: colCount }, (_, idx) => cells[idx] || "");
    return `| ${padded.join(" | ")} |`;
  };
  const sep = `| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`;
  const out = [formatRow(rows[0]), sep];
  for (let i = 1; i < rows.length; i += 1) {
    out.push(formatRow(rows[i]));
  }
  return out.join("\n");
}

/**
 * Serialize a ProseMirror doc into Daijiro Markdown.
 */
export function docToMarkdown(pmDoc) {
  if (!pmDoc) return "";
  const blocks = serializeBlocks(pmDoc);
  // Trim single trailing empty block only if document has just one empty paragraph
  if (blocks.length === 1 && blocks[0] === "") return "";
  return blocks.join("\n\n");
}
