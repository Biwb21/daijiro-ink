// Lightweight YAML Frontmatter helper (--- ... ---) preserving body content 100%.

function unquoteYamlValue(raw) {
  const trimmed = String(raw || "").trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, "\\")
      .replace(/\\n/g, "\n");
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

export function formatYamlValue(val) {
  const str = String(val ?? "");
  const trimmed = str.trim();
  const needsQuotes =
    trimmed.length === 0 ||
    trimmed !== str ||
    trimmed.includes(": ") ||
    trimmed.includes("#") ||
    trimmed.includes("\n") ||
    /^["'\[{-]/.test(trimmed);
  if (!needsQuotes) return trimmed;
  return `"${trimmed.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n")}"`;
}

/**
 * Parse YAML frontmatter from the start of a Markdown document.
 * @returns {{ hasFrontmatter: boolean, entries: Array<{ key: string, value: string }>, body: string }}
 */
export function parseFrontmatter(raw) {
  const input = String(raw ?? "");
  const withoutBom = input.startsWith("\uFEFF") ? input.slice(1) : input;
  const firstNl = withoutBom.indexOf("\n");
  if (firstNl === -1) {
    return { hasFrontmatter: false, entries: [], body: input };
  }
  const firstLine = withoutBom.slice(0, firstNl).replace(/\r$/, "");
  if (firstLine !== "---") {
    return { hasFrontmatter: false, entries: [], body: input };
  }

  let pos = firstNl + 1;
  const entries = [];
  while (pos <= withoutBom.length) {
    const relNl = withoutBom.indexOf("\n", pos);
    const lineEnd = relNl === -1 ? withoutBom.length : relNl;
    const line = withoutBom.slice(pos, lineEnd).replace(/\r$/, "");
    const nextPos = relNl === -1 ? withoutBom.length + 1 : lineEnd + 1;

    if (line === "---" || line === "...") {
      let body = relNl === -1 ? "" : withoutBom.slice(nextPos);
      // Trim single separator blank line added between frontmatter and body
      if (body.startsWith("\r\n")) body = body.slice(2);
      else if (body.startsWith("\n")) body = body.slice(1);
      return { hasFrontmatter: true, entries, body };
    }

    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith("#")) {
      const colonIdx = line.indexOf(":");
      if (colonIdx > 0) {
        const key = line.slice(0, colonIdx).trim();
        const valRaw = line.slice(colonIdx + 1);
        if (key) {
          entries.push({ key, value: unquoteYamlValue(valRaw) });
        }
      }
    }

    pos = nextPos;
  }

  return { hasFrontmatter: false, entries: [], body: input };
}

/**
 * Re-serialize frontmatter entries + untouched Markdown body.
 */
export function serializeFrontmatter(entries, body) {
  const cleanBody = String(body ?? "");
  const valid = Array.isArray(entries)
    ? entries.filter((e) => e && String(e.key || "").trim())
    : [];

  if (!valid.length) {
    return cleanBody;
  }

  const lines = ["---"];
  for (const entry of valid) {
    const key = String(entry.key).trim();
    const val = formatYamlValue(entry.value ?? "");
    lines.push(`${key}: ${val}`);
  }
  lines.push("---");

  if (!cleanBody) {
    return `${lines.join("\n")}\n`;
  }
  return `${lines.join("\n")}\n\n${cleanBody}`;
}
