// Parser Markdown leve com suporte a [[Wikilinks]] estilo Obsidian
export const DaijiroMarkdown = (() => {
  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function parseInline(text) {
    let s = escapeHtml(text);
    const codeSlots = [];
    s = s.replace(/`([^`]+)`/g, (_, code) => {
      const idx = codeSlots.length;
      codeSlots.push(`<code>${code}</code>`);
      return `\u0000CODE${idx}\u0000`;
    });

    // Obsidian-style [[Nota]] or [[Nota|Rótulo]]
    s = s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, alias) => {
      const cleanTarget = target.trim();
      const label = (alias || target).trim();
      return `<a class="wikilink" data-target="${cleanTarget}" href="#">${label}</a>`;
    });

    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|#[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    s = s.replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>");
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    s = s.replace(/_([^_]+)_/g, "<em>$1</em>");
    s = s.replace(/~~([^~]+)~~/g, "<del>$1</del>");

    s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codeSlots[Number(i)]);
    return s;
  }

  function render(md) {
    if (!md || !md.trim()) {
      return '<p style="color:#78736b;">Nada escrito ainda. Comece no editor para ver a prévia aqui.</p>';
    }

    const lines = md.replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (/^```/.test(line.trim())) {
        const lang = line.trim().slice(3).trim();
        const codeLines = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i].trim())) {
          codeLines.push(escapeHtml(lines[i]));
          i++;
        }
        i++;
        out.push(`<pre><code class="lang-${escapeHtml(lang)}">${codeLines.join("\n")}</code></pre>`);
        continue;
      }

      if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
        out.push("<hr />");
        i++;
        continue;
      }

      const heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        const lvl = heading[1].length;
        out.push(`<h${lvl}>${parseInline(heading[2].trim())}</h${lvl}>`);
        i++;
        continue;
      }

      if (/^>\s?/.test(line)) {
        const quoteLines = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) {
          quoteLines.push(parseInline(lines[i].replace(/^>\s?/, "")));
          i++;
        }
        out.push(`<blockquote>${quoteLines.join("<br />")}</blockquote>`);
        continue;
      }

      if (line.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
        const splitRow = (r) =>
          r.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
        const headers = splitRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
          rows.push(splitRow(lines[i]));
          i++;
        }
        const thead = "<thead><tr>" + headers.map((h) => `<th>${parseInline(h)}</th>`).join("") + "</tr></thead>";
        const tbody = "<tbody>" + rows.map((r) =>
          "<tr>" + r.map((c) => `<td>${parseInline(c)}</td>`).join("") + "</tr>"
        ).join("") + "</tbody>";
        out.push(`<table>${thead}${tbody}</table>`);
        continue;
      }

      if (/^\s*[-*+]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          const lineIdx = i;
          const body = lines[i].replace(/^\s*[-*+]\s+/, "");
          const task = body.match(/^\[( |x|X)\]\s+(.*)$/);
          if (task) {
            const checked = task[1].toLowerCase() === "x";
            items.push(
              `<li style="list-style:none;margin-left:-1.1em;"><span class="task-box ${checked ? "checked" : ""}" data-line="${lineIdx}" title="Clique para marcar/desmarcar">${checked ? "✓" : ""}</span>${parseInline(task[2])}</li>`
            );
          } else {
            items.push(`<li>${parseInline(body)}</li>`);
          }
          i++;
        }
        out.push(`<ul>${items.join("")}</ul>`);
        continue;
      }

      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(`<li>${parseInline(lines[i].replace(/^\s*\d+\.\s+/, ""))}</li>`);
          i++;
        }
        out.push(`<ol>${items.join("")}</ol>`);
        continue;
      }

      if (line.trim() === "") {
        i++;
        continue;
      }

      const para = [];
      while (
        i < lines.length &&
        lines[i].trim() !== "" &&
        !/^(#{1,6}\s|>|```|\s*[-*+]\s+|\s*\d+\.\s+|\s*([-*_])\1{2,}\s*$)/.test(lines[i])
      ) {
        para.push(parseInline(lines[i]));
        i++;
      }
      out.push(`<p>${para.join("<br />")}</p>`);
    }

    return out.join("\n");
  }

  function buildStandaloneHtml(title, md) {
    const bodyHtml = render(md);
    const safeTitle = escapeHtml(title || "Daijiro Ink");
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    body {
      background: #141416;
      color: #e6dfd1;
      font-family: "Pixelify Sans", "JetBrains Mono", monospace;
      font-size: 18px;
      line-height: 1.75;
      max-width: 720px;
      margin: 48px auto;
      padding: 0 24px 72px;
    }
    h1, h2, h3 { color: #f2ece0; margin-top: 1.5em; }
    h1 { border-bottom: 1px solid #2a2a2f; padding-bottom: 0.35em; }
    blockquote { border-left: 2px solid #b8b0a0; padding-left: 14px; color: #b8b0a0; margin: 1em 0; }
    code { background: #222226; padding: 2px 5px; border-radius: 3px; font-size: 0.88em; }
    pre { background: #1b1b1e; border: 1px solid #2a2a2f; padding: 14px; border-radius: 5px; overflow-x: auto; }
    pre code { background: transparent; padding: 0; }
    table { width: 100%; border-collapse: collapse; margin: 1em 0; }
    th, td { border: 1px solid #2a2a2f; padding: 8px 10px; text-align: left; }
    th { background: #222226; }
    a { color: #f2ece0; }
    hr { border: 0; border-top: 1px solid #2a2a2f; margin: 1.6em 0; }
    .task-box { display:inline-block; width:13px; height:13px; border:1px solid #b8b0a0; margin-right:7px; text-align:center; line-height:11px; font-size:10px; }
    .task-box.checked { background:#e6dfd1; color:#141416; }
  </style>
</head>
<body>
${bodyHtml}
</body>
</html>
`;
  }

  return { render, renderInline: parseInline, buildStandaloneHtml };
})();
