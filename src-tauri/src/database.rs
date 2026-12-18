use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

use crate::{
    file_name_from_path, invalidate_vault_index, is_ignored_dir, is_note_file, sanitize_entry_name,
    FilePayload, VaultIndexState,
};

#[derive(Default)]
pub struct DatabaseLockState(pub Mutex<()>);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SelectOption {
    pub id: String,
    pub label: String,
    pub color_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseColumn {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub col_type: String,
    #[serde(default)]
    pub width: Option<u32>,
    #[serde(default = "default_true")]
    pub visible: bool,
    #[serde(default)]
    pub options: Vec<SelectOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PropertyFilter {
    pub key: String,
    #[serde(default)]
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseSource {
    #[serde(default = "default_source_mode")]
    pub mode: String,
    #[serde(default = "default_true")]
    pub include_notes: bool,
    #[serde(default = "default_scope")]
    pub scope: String,
    #[serde(default)]
    pub folders: Vec<String>,
    #[serde(default = "default_true")]
    pub include_subfolders: bool,
    #[serde(default)]
    pub tag_filter: String,
    #[serde(default)]
    pub property_filter: Option<PropertyFilter>,
    #[serde(default)]
    pub default_note_folder: String,
    #[serde(default = "default_open_mode")]
    pub open_pure_row_mode: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PureRow {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub values: HashMap<String, serde_json::Value>,
    #[serde(default)]
    pub quick_note: String,
    pub created_at: u64,
    pub updated_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewFilter {
    pub column_id: String,
    pub operator: String,
    #[serde(default)]
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewSort {
    pub column_id: String,
    #[serde(default = "default_asc")]
    pub direction: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseView {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub view_type: String,
    #[serde(default)]
    pub filters: Vec<ViewFilter>,
    #[serde(default)]
    pub sort: Option<ViewSort>,
    #[serde(default)]
    pub group_by_column_id: Option<String>,
    #[serde(default)]
    pub hidden_columns: Vec<String>,
    #[serde(default)]
    pub card_properties: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseFile {
    pub id: String,
    pub title: String,
    #[serde(default = "default_true")]
    pub show_title: bool,
    pub created_at: u64,
    pub updated_at: u64,
    pub columns: Vec<DatabaseColumn>,
    pub source: DatabaseSource,
    #[serde(default)]
    pub pure_rows: Vec<PureRow>,
    #[serde(default)]
    pub views: Vec<DatabaseView>,
    #[serde(default)]
    pub active_view_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MergedDatabaseRow {
    pub row_kind: String, // "pure" | "note"
    pub id: String,
    pub note_path: Option<String>,
    pub title: String,
    pub icon: Option<String>,
    pub origin: String,
    pub values: HashMap<String, serde_json::Value>,
    pub quick_note: Option<String>,
    pub tags: Vec<String>,
    pub created_at: u64,
    pub updated_at: u64,
}

fn default_true() -> bool {
    true
}
fn default_source_mode() -> String {
    "hybrid".to_string()
}
fn default_scope() -> String {
    "vault".to_string()
}
fn default_open_mode() -> String {
    "side_peek".to_string()
}
fn default_asc() -> String {
    "asc".to_string()
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn now_nanos() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0)
}

pub fn validate_db_id(raw: &str) -> Result<String, String> {
    let id = raw.trim();
    if id.is_empty()
        || id.len() > 64
        || !id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
    {
        return Err("ID de banco de dados inválido.".to_string());
    }
    Ok(id.to_string())
}

fn canonical_vault_root(vault_path: &str) -> Result<PathBuf, String> {
    let trimmed = vault_path.trim();
    if trimmed.is_empty() {
        return Err("Nenhum cofre aberto.".to_string());
    }
    let pb = PathBuf::from(trimmed);
    if !pb.is_dir() {
        return Err("Pasta do cofre não encontrada.".to_string());
    }
    fs::canonicalize(&pb).map_err(|e| format!("Falha ao resolver caminho do cofre: {e}"))
}

/// Resolves a relative vault subpath safely (rejects `..`, root prefixes, or escapes via symlinks).
pub fn resolve_relative_subpath_in_vault(
    canonical_vault: &Path,
    rel_subpath: &str,
) -> Result<PathBuf, String> {
    let trimmed = rel_subpath.trim().replace('\\', "/");
    if trimmed.is_empty() || trimmed == "." || trimmed == "/" {
        return Ok(canonical_vault.to_path_buf());
    }
    if trimmed.contains('\0') {
        return Err("Caminho inválido.".to_string());
    }
    let rel = Path::new(&trimmed);
    let mut joined = canonical_vault.to_path_buf();
    for comp in rel.components() {
        match comp {
            Component::Normal(seg) => {
                let s = seg.to_string_lossy();
                if s == ".daijiro" || s.starts_with('.') {
                    return Err("Acesso a pastas ocultas não permitido.".to_string());
                }
                joined.push(seg);
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err("Caminho fora do cofre não permitido.".to_string());
            }
        }
    }

    // Verify nearest existing ancestor is inside canonical_vault (blocks symlink traversal)
    let mut probe = joined.as_path();
    while !probe.exists() {
        match probe.parent() {
            Some(p) => probe = p,
            None => return Err("Caminho inválido dentro do cofre.".to_string()),
        }
    }
    let canon_ancestor =
        fs::canonicalize(probe).map_err(|e| format!("Falha ao validar caminho: {e}"))?;
    if !canon_ancestor.starts_with(canonical_vault) {
        return Err("Tentativa de acesso fora do cofre bloqueada.".to_string());
    }

    Ok(joined)
}

/// Validates an existing file path lies strictly inside the opened vault (never inside `.daijiro`).
pub fn resolve_existing_note_in_vault(
    canonical_vault: &Path,
    note_path: &str,
) -> Result<PathBuf, String> {
    let trimmed = note_path.trim();
    if trimmed.is_empty() {
        return Err("Caminho da nota vazio.".to_string());
    }
    let canon_note =
        fs::canonicalize(trimmed).map_err(|_| "Arquivo da nota não encontrado.".to_string())?;
    if !canon_note.starts_with(canonical_vault) || !canon_note.is_file() {
        return Err("A nota deve estar dentro do cofre aberto.".to_string());
    }
    let rel = canon_note
        .strip_prefix(canonical_vault)
        .map_err(|_| "Caminho inválido.".to_string())?;
    for comp in rel.components() {
        if let Component::Normal(seg) = comp {
            if seg.to_string_lossy().starts_with('.') {
                return Err("Arquivos ocultos não podem ser alterados por bancos.".to_string());
            }
        }
    }
    Ok(canon_note)
}

fn database_dir(canonical_vault: &Path) -> PathBuf {
    canonical_vault.join(".daijiro").join("databases")
}

fn database_file_path(canonical_vault: &Path, db_id: &str) -> Result<PathBuf, String> {
    let valid_id = validate_db_id(db_id)?;
    let dir = database_dir(canonical_vault);
    let candidate = dir.join(format!("{valid_id}.json"));
    // Verify ancestor inside vault
    let mut probe = dir.as_path();
    while !probe.exists() {
        match probe.parent() {
            Some(p) => probe = p,
            None => return Err("Caminho de banco inválido.".to_string()),
        }
    }
    let canon_anc = fs::canonicalize(probe).map_err(|e| format!("Falha ao validar pasta: {e}"))?;
    if !canon_anc.starts_with(canonical_vault) {
        return Err("Caminho do banco fora do cofre.".to_string());
    }
    Ok(candidate)
}

fn write_file_atomic(target: &Path, content: &str) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Falha ao criar diretório: {e}"))?;
    }
    let file_name = target
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("data");
    let tmp_path = target.with_file_name(format!(".{file_name}.{}.tmp", now_nanos()));
    fs::write(&tmp_path, content).map_err(|e| format!("Falha ao gravar arquivo temporário: {e}"))?;
    fs::rename(&tmp_path, target).map_err(|e| format!("Falha ao salvar arquivo: {e}"))?;
    Ok(())
}

// =========================================================================
// YAML Frontmatter Rich Reader & Line-Preserving Updater
// =========================================================================

fn parse_inline_yaml_scalar(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.len() >= 2 && trimmed.starts_with('"') && trimmed.ends_with('"') {
        return trimmed[1..trimmed.len() - 1]
            .replace("\\\"", "\"")
            .replace("\\\\", "\\")
            .replace("\\n", "\n");
    }
    if trimmed.len() >= 2 && trimmed.starts_with('\'') && trimmed.ends_with('\'') {
        return trimmed[1..trimmed.len() - 1].replace("''", "'");
    }
    trimmed.to_string()
}

fn parse_yaml_array_inner(inner: &str) -> Vec<String> {
    let mut items = Vec::new();
    let mut cur = String::new();
    let mut quote: Option<char> = None;
    let mut escaped = false;

    for ch in inner.chars() {
        if escaped {
            cur.push(ch);
            escaped = false;
            continue;
        }
        if ch == '\\' && quote == Some('"') {
            cur.push(ch);
            escaped = true;
            continue;
        }
        if let Some(q) = quote {
            if ch == q {
                quote = None;
            }
            cur.push(ch);
            continue;
        }
        if ch == '"' || ch == '\'' {
            quote = Some(ch);
            cur.push(ch);
            continue;
        }
        if ch == ',' {
            let s = parse_inline_yaml_scalar(&cur);
            if !s.is_empty() {
                items.push(s);
            }
            cur.clear();
        } else {
            cur.push(ch);
        }
    }
    let last = parse_inline_yaml_scalar(&cur);
    if !last.is_empty() {
        items.push(last);
    }
    items
}

fn yaml_scalar_to_json(raw_val: &str) -> serde_json::Value {
    let t = raw_val.trim();
    if t.starts_with('[') && t.ends_with(']') {
        let arr = parse_yaml_array_inner(&t[1..t.len() - 1])
            .into_iter()
            .map(serde_json::Value::String)
            .collect();
        return serde_json::Value::Array(arr);
    }
    if t.eq_ignore_ascii_case("true") {
        return serde_json::Value::Bool(true);
    }
    if t.eq_ignore_ascii_case("false") {
        return serde_json::Value::Bool(false);
    }
    if !t.starts_with('"') && !t.starts_with('\'') && !t.is_empty() {
        if let Ok(n) = t.parse::<i64>() {
            return serde_json::Value::Number(n.into());
        }
        if let Ok(f) = t.parse::<f64>() {
            if let Some(num) = serde_json::Number::from_f64(f) {
                return serde_json::Value::Number(num);
            }
        }
    }
    serde_json::Value::String(parse_inline_yaml_scalar(t))
}

fn format_yaml_scalar(val: &str) -> String {
    let trimmed = val.trim();
    let needs_quotes = trimmed.is_empty()
        || trimmed != val
        || trimmed.contains(": ")
        || trimmed.contains('#')
        || trimmed.contains(',')
        || trimmed.contains('\n')
        || trimmed.starts_with('"')
        || trimmed.starts_with('\'')
        || trimmed.starts_with('[')
        || trimmed.starts_with('{')
        || trimmed.starts_with('-');
    if !needs_quotes {
        return trimmed.to_string();
    }
    let escaped = trimmed
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace('\n', "\\n");
    format!("\"{escaped}\"")
}

fn format_json_value_for_yaml(val: &serde_json::Value) -> Option<String> {
    match val {
        serde_json::Value::Null => None,
        serde_json::Value::Bool(b) => Some(if *b { "true" } else { "false" }.to_string()),
        serde_json::Value::Number(n) => Some(n.to_string()),
        serde_json::Value::String(s) => {
            let trimmed = s.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(format_yaml_scalar(trimmed))
            }
        }
        serde_json::Value::Array(arr) => {
            let parts: Vec<String> = arr
                .iter()
                .filter_map(|item| match item {
                    serde_json::Value::String(s) => {
                        let t = s.trim();
                        if t.is_empty() {
                            None
                        } else {
                            Some(format_yaml_scalar(t))
                        }
                    }
                    serde_json::Value::Number(n) => Some(n.to_string()),
                    _ => None,
                })
                .collect();
            if parts.is_empty() {
                None
            } else {
                Some(format!("[{}]", parts.join(", ")))
            }
        }
        serde_json::Value::Object(_) => None,
    }
}

/// Splits raw Markdown into `(has_frontmatter, frontmatter_lines, body_str)` keeping exact body intact.
fn split_raw_frontmatter_lines(raw: &str) -> (bool, Vec<String>, &str) {
    let s = raw.strip_prefix('\u{feff}').unwrap_or(raw);
    let Some(first_nl) = s.find('\n') else {
        return (false, Vec::new(), raw);
    };
    if s[..first_nl].trim_end_matches('\r') != "---" {
        return (false, Vec::new(), raw);
    }

    let mut pos = first_nl + 1;
    let mut fm_lines = Vec::new();
    while pos <= s.len() {
        let rel_nl = s[pos..].find('\n');
        let line_end = rel_nl.map(|off| pos + off).unwrap_or(s.len());
        let line = s[pos..line_end].trim_end_matches('\r');
        let next_pos = if rel_nl.is_some() { line_end + 1 } else { s.len() + 1 };

        if line == "---" || line == "..." {
            let body = if rel_nl.is_some() { &s[next_pos..] } else { "" };
            return (true, fm_lines, body);
        }
        fm_lines.push(line.to_string());
        pos = next_pos;
    }

    (false, Vec::new(), raw)
}

/// Parses frontmatter lines into `(key -> serde_json::Value)`, supporting scalars and YAML lists.
pub fn parse_frontmatter_map(raw: &str) -> (HashMap<String, serde_json::Value>, &str) {
    let (has_fm, lines, body) = split_raw_frontmatter_lines(raw);
    let mut map = HashMap::new();
    if !has_fm {
        return (map, body);
    }

    let mut i = 0;
    while i < lines.len() {
        let line = &lines[i];
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') || line.starts_with([' ', '\t', '-']) {
            i += 1;
            continue;
        }
        if let Some(colon) = line.find(':') {
            let key = line[..colon].trim().to_string();
            let rest = line[colon + 1..].trim();
            if !key.is_empty() {
                if rest.is_empty() {
                    // Check indented `- item` YAML list lines following `key:`
                    let mut arr_items = Vec::new();
                    let mut j = i + 1;
                    while j < lines.len() {
                        let sub = lines[j].trim();
                        if sub.is_empty() {
                            j += 1;
                            continue;
                        }
                        if (lines[j].starts_with(' ') || lines[j].starts_with('\t'))
                            && sub.starts_with("- ")
                        {
                            let val_str = parse_inline_yaml_scalar(&sub[2..]);
                            if !val_str.is_empty() {
                                arr_items.push(serde_json::Value::String(val_str));
                            }
                            j += 1;
                        } else {
                            break;
                        }
                    }
                    if !arr_items.is_empty() {
                        map.insert(key, serde_json::Value::Array(arr_items));
                        i = j;
                        continue;
                    }
                    map.insert(key, serde_json::Value::String(String::new()));
                } else {
                    map.insert(key, yaml_scalar_to_json(rest));
                }
            }
        }
        i += 1;
    }

    (map, body)
}

/// Updates or removes a single YAML key in frontmatter, preserving ALL unrelated keys and the body 100%.
pub fn upsert_frontmatter_property(
    raw: &str,
    key: &str,
    value: Option<&serde_json::Value>,
) -> String {
    let clean_key = key.trim();
    if clean_key.is_empty() {
        return raw.to_string();
    }

    let formatted_opt = value.and_then(format_json_value_for_yaml);
    let (has_fm, lines, body) = split_raw_frontmatter_lines(raw);

    if !has_fm {
        let Some(formatted_val) = formatted_opt else {
            return raw.to_string();
        };
        let mut out = format!("---\n{clean_key}: {formatted_val}\n---\n");
        if !body.is_empty() {
            if !body.starts_with('\n') && !body.starts_with("\r\n") {
                out.push('\n');
            }
            out.push_str(body);
        }
        return out;
    }

    let mut out_lines: Vec<String> = Vec::new();
    let mut replaced = false;
    let mut i = 0;

    while i < lines.len() {
        let line = &lines[i];
        let is_top_kv = !line.trim().is_empty()
            && !line.trim().starts_with('#')
            && !line.starts_with([' ', '\t', '-']);

        if is_top_kv {
            if let Some(colon) = line.find(':') {
                let k = line[..colon].trim();
                if k == clean_key {
                    replaced = true;
                    // Skip any indented list lines belonging to this key
                    let mut j = i + 1;
                    if line[colon + 1..].trim().is_empty() {
                        while j < lines.len() {
                            let sub = lines[j].trim();
                            if (lines[j].starts_with(' ') || lines[j].starts_with('\t'))
                                && sub.starts_with("- ")
                            {
                                j += 1;
                            } else {
                                break;
                            }
                        }
                    }
                    if let Some(ref formatted_val) = formatted_opt {
                        out_lines.push(format!("{clean_key}: {formatted_val}"));
                    }
                    i = j;
                    continue;
                }
            }
        }

        out_lines.push(line.clone());
        i += 1;
    }

    if !replaced {
        if let Some(ref formatted_val) = formatted_opt {
            out_lines.push(format!("{clean_key}: {formatted_val}"));
        }
    }

    let has_any_kv = out_lines
        .iter()
        .any(|l| !l.trim().is_empty() && !l.trim().starts_with('#'));
    if !has_any_kv {
        return body.trim_start_matches(['\r', '\n']).to_string();
    }

    let mut out = String::from("---\n");
    for l in &out_lines {
        out.push_str(l);
        out.push('\n');
    }
    out.push_str("---\n");
    if !body.is_empty() {
        if !body.starts_with('\n') && !body.starts_with("\r\n") {
            out.push('\n');
        }
        out.push_str(body);
    }
    out
}

fn extract_inline_tags(body: &str) -> Vec<String> {
    let mut tags = Vec::new();
    let mut seen = HashSet::new();
    let mut in_fence = false;

    for line in body.lines() {
        if line.trim_start().starts_with("```") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            continue;
        }
        let bytes = line.as_bytes();
        let mut i = 0;
        while i < bytes.len() {
            if bytes[i] == b'#' {
                let prev_ok = i == 0 || bytes[i - 1].is_ascii_whitespace() || bytes[i - 1] == b'(';
                if prev_ok && i + 1 < bytes.len() && !bytes[i + 1].is_ascii_whitespace() && bytes[i + 1] != b'#' {
                    let start = i + 1;
                    let mut end = start;
                    while end < bytes.len() {
                        let c = bytes[end];
                        if c.is_ascii_alphanumeric() || c == b'_' || c == b'-' || c == b'/' || c >= 0x80 {
                            end += 1;
                        } else {
                            break;
                        }
                    }
                    if end > start {
                        let tag = String::from_utf8_lossy(&bytes[start..end]).to_string();
                        let lower = tag.to_lowercase();
                        if seen.insert(lower) {
                            tags.push(tag);
                        }
                    }
                    i = end;
                    continue;
                }
            }
            i += 1;
        }
    }
    tags
}

fn collect_note_tags(fm: &HashMap<String, serde_json::Value>, body: &str) -> Vec<String> {
    let mut tags = Vec::new();
    let mut seen = HashSet::new();

    for key in ["tags", "tag"] {
        if let Some(val) = lookup_frontmatter_ci(fm, key) {
            match val {
                serde_json::Value::Array(arr) => {
                    for item in arr {
                        if let Some(s) = item.as_str() {
                            let clean = s.trim().trim_start_matches('#').to_string();
                            if !clean.is_empty() && seen.insert(clean.to_lowercase()) {
                                tags.push(clean);
                            }
                        }
                    }
                }
                serde_json::Value::String(s) => {
                    for part in s.split(',') {
                        let clean = part.trim().trim_start_matches('#').to_string();
                        if !clean.is_empty() && seen.insert(clean.to_lowercase()) {
                            tags.push(clean);
                        }
                    }
                }
                _ => {}
            }
        }
    }

    for t in extract_inline_tags(body) {
        if seen.insert(t.to_lowercase()) {
            tags.push(t);
        }
    }

    tags
}

fn lookup_frontmatter_ci<'a>(
    fm: &'a HashMap<String, serde_json::Value>,
    key: &str,
) -> Option<&'a serde_json::Value> {
    if let Some(v) = fm.get(key) {
        return Some(v);
    }
    let lower = key.to_lowercase();
    fm.iter()
        .find(|(k, _)| k.to_lowercase() == lower)
        .map(|(_, v)| v)
}

fn json_value_to_string(v: &serde_json::Value) -> String {
    match v {
        serde_json::Value::Null => String::new(),
        serde_json::Value::Bool(b) => if *b { "true" } else { "false" }.to_string(),
        serde_json::Value::Number(n) => n.to_string(),
        serde_json::Value::String(s) => s.clone(),
        serde_json::Value::Array(arr) => arr
            .iter()
            .filter_map(|x| x.as_str().map(str::trim))
            .filter(|s| !s.is_empty())
            .collect::<Vec<_>>()
            .join(", "),
        serde_json::Value::Object(_) => String::new(),
    }
}

// =========================================================================
// Templates
// =========================================================================

fn make_default_view() -> DatabaseView {
    DatabaseView {
        id: "view_table".to_string(),
        name: "Tabela".to_string(),
        view_type: "table".to_string(),
        filters: Vec::new(),
        sort: None,
        group_by_column_id: None,
        hidden_columns: Vec::new(),
        card_properties: Vec::new(),
    }
}

fn opt(id: &str, label: &str, color_key: &str) -> SelectOption {
    SelectOption {
        id: id.to_string(),
        label: label.to_string(),
        color_key: color_key.to_string(),
    }
}

fn col(
    id: &str,
    name: &str,
    col_type: &str,
    options: Vec<SelectOption>,
) -> DatabaseColumn {
    DatabaseColumn {
        id: id.to_string(),
        name: name.to_string(),
        col_type: col_type.to_string(),
        width: None,
        visible: true,
        options,
    }
}

fn build_template_database(id: String, template: &str, custom_title: Option<String>) -> DatabaseFile {
    let ts = now_secs();
    let default_title = match template {
        "notes" => "Notas",
        "tasks" => "Tarefas",
        _ => "Banco de dados",
    };
    let title = custom_title
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| default_title.to_string());

    let columns = match template {
        "notes" => vec![
            col("title", "Nome", "title", vec![]),
            col(
                "categoria",
                "Categoria",
                "select",
                vec![
                    opt("cat_ideia", "Ideia", "blue"),
                    opt("cat_ref", "Referência", "purple"),
                    opt("cat_rasc", "Rascunho", "orange"),
                    opt("cat_ever", "Evergreen", "green"),
                ],
            ),
            col(
                "tags",
                "Tags",
                "multi_select",
                vec![
                    opt("tag_estudo", "estudo", "blue"),
                    opt("tag_projeto", "projeto", "green"),
                    opt("tag_pessoal", "pessoal", "brown"),
                ],
            ),
            col("data", "Data", "date", vec![]),
            col("link", "Link", "url", vec![]),
        ],
        "tasks" => vec![
            col("title", "Nome", "title", vec![]),
            col("feito", "Feito", "checkbox", vec![]),
            col(
                "status",
                "Status",
                "select",
                vec![
                    opt("st_todo", "A fazer", "gray"),
                    opt("st_doing", "Em andamento", "yellow"),
                    opt("st_done", "Concluído", "green"),
                ],
            ),
            col("prazo", "Prazo", "date", vec![]),
        ],
        _ => vec![col("title", "Nome", "title", vec![])],
    };

    let default_card_props: Vec<String> = columns
        .iter()
        .filter(|c| c.col_type != "title")
        .take(3)
        .map(|c| c.id.clone())
        .collect();
    let mut initial_view = make_default_view();
    initial_view.card_properties = default_card_props;

    DatabaseFile {
        id,
        title,
        show_title: true,
        created_at: ts,
        updated_at: ts,
        columns,
        source: DatabaseSource {
            mode: "hybrid".to_string(),
            include_notes: true,
            scope: "vault".to_string(),
            folders: Vec::new(),
            include_subfolders: true,
            tag_filter: String::new(),
            property_filter: None,
            default_note_folder: String::new(),
            open_pure_row_mode: "side_peek".to_string(),
        },
        pure_rows: Vec::new(),
        views: vec![initial_view],
        active_view_id: Some("view_table".to_string()),
    }
}

// =========================================================================
// Querying & Filtering Merged Rows
// =========================================================================

fn scan_folder_notes(dir: &Path, recursive: bool, depth: usize, out: &mut Vec<PathBuf>) {
    if depth > 8 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = file_name_from_path(&path);
        if path.is_dir() {
            if recursive && !is_ignored_dir(&name) && !name.eq_ignore_ascii_case("anexos") {
                scan_folder_notes(&path, true, depth + 1, out);
            }
        } else if !name.starts_with('.') && is_note_file(&path) {
            out.push(path);
        }
    }
}

fn note_matches_source(
    source: &DatabaseSource,
    fm: &HashMap<String, serde_json::Value>,
    tags: &[String],
) -> bool {
    let tag_filter = source.tag_filter.trim().trim_start_matches('#').to_lowercase();
    if !tag_filter.is_empty() && !tags.iter().any(|t| t.to_lowercase() == tag_filter) {
        return false;
    }

    if let Some(ref pf) = source.property_filter {
        let pk = pf.key.trim();
        let pv = pf.value.trim().to_lowercase();
        if !pk.is_empty() {
            let Some(val) = lookup_frontmatter_ci(fm, pk) else {
                return false;
            };
            if !pv.is_empty() {
                let matched = match val {
                    serde_json::Value::Array(arr) => arr
                        .iter()
                        .any(|el| json_value_to_string(el).trim().to_lowercase() == pv),
                    _ => json_value_to_string(val).trim().to_lowercase() == pv,
                };
                if !matched {
                    return false;
                }
            }
        }
    }
    true
}

fn row_cell_value<'a>(row: &'a MergedDatabaseRow, col_id: &str) -> serde_json::Value {
    match col_id {
        "title" => serde_json::Value::String(row.title.clone()),
        "origin" => serde_json::Value::String(row.origin.clone()),
        _ => row
            .values
            .get(col_id)
            .cloned()
            .unwrap_or(serde_json::Value::Null),
    }
}

fn row_matches_view_filters(row: &MergedDatabaseRow, filters: &[ViewFilter]) -> bool {
    for f in filters {
        let val = row_cell_value(row, &f.column_id);
        let s = json_value_to_string(&val).trim().to_lowercase();
        let target = f.value.trim().to_lowercase();

        let pass = match f.operator.as_str() {
            "equals" => match &val {
                serde_json::Value::Array(arr) => arr
                    .iter()
                    .any(|el| json_value_to_string(el).trim().to_lowercase() == target),
                _ => s == target,
            },
            "not_equals" => s != target,
            "contains" => s.contains(&target),
            "is_empty" => s.is_empty(),
            "not_empty" => !s.is_empty(),
            "checked" => matches!(val, serde_json::Value::Bool(true)) || s == "true",
            "unchecked" => !matches!(val, serde_json::Value::Bool(true)) && s != "true",
            _ => true,
        };
        if !pass {
            return false;
        }
    }
    true
}

fn compute_origin(canonical_vault: &Path, note_path: &Path) -> String {
    let Ok(canon_note) = fs::canonicalize(note_path) else {
        return "Raiz".to_string();
    };
    let Ok(rel) = canon_note.strip_prefix(canonical_vault) else {
        return "Raiz".to_string();
    };
    match rel.parent() {
        Some(p) if !p.as_os_str().is_empty() => p.to_string_lossy().replace('\\', "/"),
        _ => "Raiz".to_string(),
    }
}

fn read_db_file_internal(canonical_vault: &Path, db_id: &str) -> Result<DatabaseFile, String> {
    let path = database_file_path(canonical_vault, db_id)?;
    if !path.is_file() {
        return Err("Banco de dados não encontrado no cofre.".to_string());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Falha ao ler banco: {e}"))?;
    let mut db: DatabaseFile =
        serde_json::from_str(&raw).map_err(|e| format!("Banco de dados corrompido: {e}"))?;
    if db.views.is_empty() {
        db.views.push(make_default_view());
    }
    Ok(db)
}

pub fn create_database_in_vault(
    vault_path: &str,
    template: &str,
    title: Option<String>,
) -> Result<DatabaseFile, String> {
    let canon_vault = canonical_vault_root(vault_path)?;
    let id = format!("db_{}", now_nanos());
    let db = build_template_database(id.clone(), template, title);
    let path = database_file_path(&canon_vault, &id)?;
    let json =
        serde_json::to_string_pretty(&db).map_err(|e| format!("Falha ao serializar banco: {e}"))?;
    write_file_atomic(&path, &json)?;
    Ok(db)
}

pub fn save_database_in_vault(
    vault_path: &str,
    mut database: DatabaseFile,
) -> Result<DatabaseFile, String> {
    let canon_vault = canonical_vault_root(vault_path)?;
    let valid_id = validate_db_id(&database.id)?;
    database.id = valid_id.clone();
    database.updated_at = now_secs();
    if database.views.is_empty() {
        database.views.push(make_default_view());
    }
    let path = database_file_path(&canon_vault, &valid_id)?;
    let json = serde_json::to_string_pretty(&database)
        .map_err(|e| format!("Falha ao serializar banco: {e}"))?;
    write_file_atomic(&path, &json)?;
    Ok(database)
}

pub fn list_rows_in_vault(
    vault_path: &str,
    db_id: &str,
    search_query: Option<String>,
    view_id: Option<String>,
) -> Result<Vec<MergedDatabaseRow>, String> {
    let canon_vault = canonical_vault_root(vault_path)?;
    let db = read_db_file_internal(&canon_vault, db_id)?;
    let mut rows: Vec<MergedDatabaseRow> = Vec::new();

    // 1. Pure rows
    for pr in &db.pure_rows {
        rows.push(MergedDatabaseRow {
            row_kind: "pure".to_string(),
            id: pr.id.clone(),
            note_path: None,
            title: pr.title.clone(),
            icon: pr.icon.clone(),
            origin: "Registro local".to_string(),
            values: pr.values.clone(),
            quick_note: Some(pr.quick_note.clone()),
            tags: Vec::new(),
            created_at: pr.created_at,
            updated_at: pr.updated_at,
        });
    }

    // 2. Dynamic .md notes matching source
    if db.source.include_notes && db.source.mode != "pure_only" {
        let mut raw_paths: Vec<PathBuf> = Vec::new();
        if db.source.scope == "folders" && !db.source.folders.is_empty() {
            for rel_folder in &db.source.folders {
                if let Ok(folder_pb) = resolve_relative_subpath_in_vault(&canon_vault, rel_folder) {
                    if folder_pb.is_dir() {
                        scan_folder_notes(&folder_pb, db.source.include_subfolders, 0, &mut raw_paths);
                    }
                }
            }
        } else {
            scan_folder_notes(&canon_vault, true, 0, &mut raw_paths);
        }

        let mut seen_canon = HashSet::new();
        for np in raw_paths {
            let Ok(canon_np) = fs::canonicalize(&np) else {
                continue;
            };
            if !canon_np.starts_with(&canon_vault) || !seen_canon.insert(canon_np.clone()) {
                continue;
            }
            let content = fs::read_to_string(&canon_np).unwrap_or_default();
            let (fm, body) = parse_frontmatter_map(&content);
            let tags = collect_note_tags(&fm, body);

            if !note_matches_source(&db.source, &fm, &tags) {
                continue;
            }

            let title = canon_np
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("Sem título")
                .to_string();

            let mut values = HashMap::new();
            for col in &db.columns {
                if col.col_type == "title" || col.col_type == "origin" {
                    continue;
                }
                if let Some(v) = lookup_frontmatter_ci(&fm, &col.id)
                    .or_else(|| lookup_frontmatter_ci(&fm, &col.name))
                {
                    values.insert(col.id.clone(), v.clone());
                }
            }

            let meta = fs::metadata(&canon_np).ok();
            let updated_at = meta
                .as_ref()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let created_at = meta
                .as_ref()
                .and_then(|m| m.created().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(updated_at);

            let path_str = canon_np.to_string_lossy().to_string();
            rows.push(MergedDatabaseRow {
                row_kind: "note".to_string(),
                id: path_str.clone(),
                note_path: Some(path_str),
                title,
                icon: lookup_frontmatter_ci(&fm, "icon")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                origin: compute_origin(&canon_vault, &canon_np),
                values,
                quick_note: None,
                tags,
                created_at,
                updated_at,
            });
        }
    }

    // 3. View filters & text search
    let active_view = view_id
        .as_deref()
        .and_then(|vid| db.views.iter().find(|v| v.id == vid))
        .or_else(|| db.views.first());

    if let Some(view) = active_view {
        if !view.filters.is_empty() {
            rows.retain(|r| row_matches_view_filters(r, &view.filters));
        }
    }

    let q = search_query.unwrap_or_default().trim().to_lowercase();
    if !q.is_empty() {
        rows.retain(|r| {
            if r.title.to_lowercase().contains(&q) || r.origin.to_lowercase().contains(&q) {
                return true;
            }
            r.values
                .values()
                .any(|v| json_value_to_string(v).to_lowercase().contains(&q))
        });
    }

    // 4. Sort
    if let Some(sort) = active_view.and_then(|v| v.sort.as_ref()) {
        let desc = sort.direction.eq_ignore_ascii_case("desc");
        let sort_col_id = sort.column_id.as_str();
        let col_type = db
            .columns
            .iter()
            .find(|c| c.id == sort_col_id)
            .map(|c| c.col_type.as_str())
            .unwrap_or("text");

        rows.sort_by(|a, b| {
            let va = row_cell_value(a, sort_col_id);
            let vb = row_cell_value(b, sort_col_id);
            let ord = if col_type == "number" {
                let na = va.as_f64().or_else(|| json_value_to_string(&va).parse::<f64>().ok());
                let nb = vb.as_f64().or_else(|| json_value_to_string(&vb).parse::<f64>().ok());
                match (na, nb) {
                    (Some(x), Some(y)) => x.partial_cmp(&y).unwrap_or(std::cmp::Ordering::Equal),
                    (Some(_), None) => std::cmp::Ordering::Less,
                    (None, Some(_)) => std::cmp::Ordering::Greater,
                    (None, None) => a.title.to_lowercase().cmp(&b.title.to_lowercase()),
                }
            } else {
                let sa = json_value_to_string(&va).to_lowercase();
                let sb = json_value_to_string(&vb).to_lowercase();
                sa.cmp(&sb)
                    .then_with(|| a.title.to_lowercase().cmp(&b.title.to_lowercase()))
            };
            if desc {
                ord.reverse()
            } else {
                ord
            }
        });
    } else {
        rows.sort_by(|a, b| {
            b.updated_at
                .cmp(&a.updated_at)
                .then_with(|| a.title.to_lowercase().cmp(&b.title.to_lowercase()))
        });
    }

    Ok(rows)
}

fn find_non_colliding_note_path(folder: &Path, title: &str) -> PathBuf {
    let clean = sanitize_entry_name(title);
    let base = if clean.is_empty() {
        "Nova nota".to_string()
    } else {
        clean
    };
    let mut counter = 1usize;
    loop {
        let name = if counter == 1 {
            format!("{base}.md")
        } else {
            format!("{base} {counter}.md")
        };
        let candidate = folder.join(name);
        if !candidate.exists() {
            return candidate;
        }
        counter += 1;
    }
}

fn write_new_note_from_row(
    canonical_vault: &Path,
    db: &DatabaseFile,
    title: &str,
    values: &HashMap<String, serde_json::Value>,
    quick_note: &str,
) -> Result<FilePayload, String> {
    let target_dir =
        resolve_relative_subpath_in_vault(canonical_vault, &db.source.default_note_folder)?;
    if !target_dir.exists() {
        fs::create_dir_all(&target_dir)
            .map_err(|e| format!("Falha ao criar pasta padrão de notas: {e}"))?;
    }
    let canon_dir = fs::canonicalize(&target_dir)
        .map_err(|e| format!("Falha ao validar pasta padrão: {e}"))?;
    if !canon_dir.starts_with(canonical_vault) {
        return Err("Pasta padrão fora do cofre.".to_string());
    }

    let target = find_non_colliding_note_path(&canon_dir, title);
    let stem = target
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("Nova nota")
        .to_string();

    // Build frontmatter starting from row values + enforcing active DB source filters so it stays visible
    let mut props: Vec<(String, serde_json::Value)> = Vec::new();
    let mut seen_keys = HashSet::new();

    for col in &db.columns {
        if col.col_type == "title" || col.col_type == "origin" {
            continue;
        }
        if let Some(v) = values.get(&col.id) {
            if format_json_value_for_yaml(v).is_some() {
                seen_keys.insert(col.id.to_lowercase());
                props.push((col.id.clone(), v.clone()));
            }
        }
    }
    // Preserve any extra keys from initial values map
    for (k, v) in values {
        if k == "title" || k == "origin" || seen_keys.contains(&k.to_lowercase()) {
            continue;
        }
        if format_json_value_for_yaml(v).is_some() {
            seen_keys.insert(k.to_lowercase());
            props.push((k.clone(), v.clone()));
        }
    }

    // Ensure source propertyFilter is satisfied
    if let Some(ref pf) = db.source.property_filter {
        let pk = pf.key.trim();
        let pv = pf.value.trim();
        if !pk.is_empty() && !pv.is_empty() && !seen_keys.contains(&pk.to_lowercase()) {
            seen_keys.insert(pk.to_lowercase());
            props.push((pk.to_string(), serde_json::Value::String(pv.to_string())));
        }
    }

    // Ensure source tagFilter is satisfied
    let tf = db.source.tag_filter.trim().trim_start_matches('#');
    if !tf.is_empty() {
        if let Some((_, existing_tags)) = props.iter_mut().find(|(k, _)| k.eq_ignore_ascii_case("tags")) {
            match existing_tags {
                serde_json::Value::Array(arr) => {
                    if !arr.iter().any(|x| json_value_to_string(x).eq_ignore_ascii_case(tf)) {
                        arr.push(serde_json::Value::String(tf.to_string()));
                    }
                }
                serde_json::Value::String(s) => {
                    if !s.split(',').any(|p| p.trim().eq_ignore_ascii_case(tf)) {
                        *existing_tags = serde_json::Value::Array(vec![
                            serde_json::Value::String(s.clone()),
                            serde_json::Value::String(tf.to_string()),
                        ]);
                    }
                }
                _ => {}
            }
        } else {
            props.push((
                "tags".to_string(),
                serde_json::Value::Array(vec![serde_json::Value::String(tf.to_string())]),
            ));
        }
    }

    let mut content = String::new();
    if !props.is_empty() {
        content.push_str("---\n");
        for (k, v) in &props {
            if let Some(formatted) = format_json_value_for_yaml(v) {
                content.push_str(k);
                content.push_str(": ");
                content.push_str(&formatted);
                content.push('\n');
            }
        }
        content.push_str("---\n\n");
    }

    let clean_body = quick_note.trim();
    if clean_body.is_empty() {
        content.push_str(&format!("# {stem}\n\n"));
    } else if clean_body.starts_with("# ") {
        content.push_str(clean_body);
        content.push('\n');
    } else {
        content.push_str(&format!("# {stem}\n\n{clean_body}\n"));
    }

    write_file_atomic(&target, &content)?;
    Ok(FilePayload {
        path: target.to_string_lossy().to_string(),
        name: file_name_from_path(&target),
        content,
    })
}

// =========================================================================
// Tauri Commands
// =========================================================================

#[tauri::command]
pub fn db_create(
    db_lock: State<'_, DatabaseLockState>,
    vault_path: String,
    template: String,
    title: Option<String>,
) -> Result<DatabaseFile, String> {
    let _guard = db_lock
        .0
        .lock()
        .map_err(|_| "Falha ao adquirir trava do banco.".to_string())?;
    create_database_in_vault(&vault_path, &template, title)
}

#[tauri::command]
pub fn db_load(vault_path: String, db_id: String) -> Result<DatabaseFile, String> {
    let canon_vault = canonical_vault_root(&vault_path)?;
    read_db_file_internal(&canon_vault, &db_id)
}

#[tauri::command]
pub fn db_save(
    db_lock: State<'_, DatabaseLockState>,
    vault_path: String,
    database: DatabaseFile,
) -> Result<DatabaseFile, String> {
    let _guard = db_lock
        .0
        .lock()
        .map_err(|_| "Falha ao adquirir trava do banco.".to_string())?;
    save_database_in_vault(&vault_path, database)
}

#[tauri::command]
pub fn db_list_rows(
    vault_path: String,
    db_id: String,
    search_query: Option<String>,
    view_id: Option<String>,
) -> Result<Vec<MergedDatabaseRow>, String> {
    list_rows_in_vault(&vault_path, &db_id, search_query, view_id)
}

#[tauri::command]
pub fn db_update_note_property(
    index_state: State<'_, VaultIndexState>,
    vault_path: String,
    note_path: String,
    key: String,
    value: Option<serde_json::Value>,
) -> Result<(), String> {
    let canon_vault = canonical_vault_root(&vault_path)?;
    let target = resolve_existing_note_in_vault(&canon_vault, &note_path)?;
    let current =
        fs::read_to_string(&target).map_err(|e| format!("Falha ao ler nota: {e}"))?;
    let updated = upsert_frontmatter_property(&current, &key, value.as_ref());
    write_file_atomic(&target, &updated)?;
    invalidate_vault_index(&index_state);
    Ok(())
}

#[tauri::command]
pub fn db_create_note_row(
    index_state: State<'_, VaultIndexState>,
    vault_path: String,
    db_id: String,
    title: String,
    initial_values: HashMap<String, serde_json::Value>,
) -> Result<FilePayload, String> {
    let canon_vault = canonical_vault_root(&vault_path)?;
    let db = read_db_file_internal(&canon_vault, &db_id)?;
    let payload = write_new_note_from_row(&canon_vault, &db, &title, &initial_values, "")?;
    invalidate_vault_index(&index_state);
    Ok(payload)
}

#[tauri::command]
pub fn db_convert_pure_row_to_note(
    index_state: State<'_, VaultIndexState>,
    db_lock: State<'_, DatabaseLockState>,
    vault_path: String,
    db_id: String,
    row_id: String,
) -> Result<FilePayload, String> {
    let _guard = db_lock
        .0
        .lock()
        .map_err(|_| "Falha ao adquirir trava do banco.".to_string())?;
    let canon_vault = canonical_vault_root(&vault_path)?;
    let mut db = read_db_file_internal(&canon_vault, &db_id)?;

    let idx = db
        .pure_rows
        .iter()
        .position(|r| r.id == row_id)
        .ok_or_else(|| "Linha local não encontrada.".to_string())?;
    let pure = db.pure_rows[idx].clone();

    let mut values = pure.values.clone();
    if let Some(ref ic) = pure.icon {
        if !ic.trim().is_empty() {
            values.insert("icon".to_string(), serde_json::Value::String(ic.clone()));
        }
    }

    // Step 1: Write .md safely BEFORE removing pureRow
    let payload =
        write_new_note_from_row(&canon_vault, &db, &pure.title, &values, &pure.quick_note)?;

    // Step 2: Remove from pureRows & persist DB JSON atomically
    db.pure_rows.remove(idx);
    db.updated_at = now_secs();
    let db_path = database_file_path(&canon_vault, &db.id)?;
    let json =
        serde_json::to_string_pretty(&db).map_err(|e| format!("Falha ao serializar banco: {e}"))?;
    write_file_atomic(&db_path, &json)?;
    invalidate_vault_index(&index_state);

    Ok(payload)
}

#[tauri::command]
pub fn db_unlink_note_row(
    index_state: State<'_, VaultIndexState>,
    vault_path: String,
    db_id: String,
    note_path: String,
) -> Result<(), String> {
    let canon_vault = canonical_vault_root(&vault_path)?;
    let db = read_db_file_internal(&canon_vault, &db_id)?;
    let target = resolve_existing_note_in_vault(&canon_vault, &note_path)?;
    let mut content =
        fs::read_to_string(&target).map_err(|e| format!("Falha ao ler nota: {e}"))?;

    let mut changed = false;
    if let Some(ref pf) = db.source.property_filter {
        let pk = pf.key.trim();
        if !pk.is_empty() {
            content = upsert_frontmatter_property(&content, pk, None);
            changed = true;
        }
    }
    let tf = db.source.tag_filter.trim().trim_start_matches('#');
    if !tf.is_empty() {
        let (fm, _) = parse_frontmatter_map(&content);
        if let Some(existing) = lookup_frontmatter_ci(&fm, "tags") {
            let filtered: Vec<serde_json::Value> = match existing {
                serde_json::Value::Array(arr) => arr
                    .iter()
                    .filter(|v| !json_value_to_string(v).trim().eq_ignore_ascii_case(tf))
                    .cloned()
                    .collect(),
                serde_json::Value::String(s) => s
                    .split(',')
                    .map(|p| p.trim())
                    .filter(|p| !p.is_empty() && !p.eq_ignore_ascii_case(tf))
                    .map(|p| serde_json::Value::String(p.to_string()))
                    .collect(),
                _ => Vec::new(),
            };
            let next_val = if filtered.is_empty() {
                None
            } else {
                Some(serde_json::Value::Array(filtered))
            };
            content = upsert_frontmatter_property(&content, "tags", next_val.as_ref());
            changed = true;
        }
    }

    if !changed {
        return Err("Este banco inclui todas as notas da pasta sem filtro de tag/propriedade.".to_string());
    }

    write_file_atomic(&target, &content)?;
    invalidate_vault_index(&index_state);
    Ok(())
}

pub fn read_note_body_in_vault(vault_path: &str, note_path: &str) -> Result<String, String> {
    let vault = canonical_vault_root(vault_path)?;
    let target = resolve_existing_note_in_vault(&vault, note_path)?;
    let raw = fs::read_to_string(&target).map_err(|e| format!("Erro ao ler nota: {e}"))?;
    let (has_fm, _, body) = split_raw_frontmatter_lines(&raw);
    if !has_fm {
        return Ok(raw);
    }
    let clean = body
        .strip_prefix("\r\n")
        .or_else(|| body.strip_prefix('\n'))
        .unwrap_or(body);
    Ok(clean.to_string())
}

pub fn write_note_body_in_vault(
    vault_path: &str,
    note_path: &str,
    body: &str,
) -> Result<(), String> {
    let vault = canonical_vault_root(vault_path)?;
    let target = resolve_existing_note_in_vault(&vault, note_path)?;
    let raw = fs::read_to_string(&target).map_err(|e| format!("Erro ao ler nota: {e}"))?;
    let (has_fm, fm_lines, _) = split_raw_frontmatter_lines(&raw);

    let next_raw = if has_fm {
        let fm_block = fm_lines.join("\n");
        let open_close = if fm_block.is_empty() {
            "---\n---".to_string()
        } else {
            format!("---\n{fm_block}\n---")
        };
        if body.is_empty() {
            format!("{open_close}\n")
        } else {
            format!("{open_close}\n\n{body}")
        }
    } else {
        body.to_string()
    };

    write_file_atomic(&target, &next_raw)
}

#[tauri::command]
pub fn db_read_note_body(vault_path: String, note_path: String) -> Result<String, String> {
    read_note_body_in_vault(&vault_path, &note_path)
}

#[tauri::command]
pub fn db_write_note_body(
    vault_path: String,
    note_path: String,
    body: String,
    index_state: State<'_, VaultIndexState>,
) -> Result<(), String> {
    write_note_body_in_vault(&vault_path, &note_path, &body)?;
    invalidate_vault_index(&index_state);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_vault(name: &str) -> PathBuf {
        let mut dir = std::env::temp_dir();
        dir.push(format!("daijiro_db_test_{name}_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn path_traversal_and_invalid_ids_are_blocked() {
        let vault = temp_vault("security");
        let canon = canonical_vault_root(&vault.to_string_lossy()).unwrap();

        assert!(validate_db_id("../evil").is_err());
        assert!(validate_db_id("ok_id-1").is_ok());
        assert!(resolve_relative_subpath_in_vault(&canon, "../../etc").is_err());
        assert!(resolve_relative_subpath_in_vault(&canon, "/etc/passwd").is_err());
        assert!(resolve_relative_subpath_in_vault(&canon, ".daijiro/databases").is_err());
        assert!(resolve_relative_subpath_in_vault(&canon, "Diario/2026").is_ok());

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn yaml_update_preserves_unrelated_keys_and_body_bytes() {
        let raw = "---\nauthor: Marques\ntags: [ideia, roteiro]\n# keep comment\nmeta:\n  - um\n  - dois\n---\n\n# Meu Título\n\nParágrafo **exato**\n\n- item\n";
        let updated = upsert_frontmatter_property(
            raw,
            "status",
            Some(&serde_json::Value::String("Em andamento".to_string())),
        );
        let (fm, body) = parse_frontmatter_map(&updated);
        assert_eq!(fm.get("author").and_then(|v| v.as_str()), Some("Marques"));
        assert_eq!(fm.get("status").and_then(|v| v.as_str()), Some("Em andamento"));
        assert!(updated.contains("# keep comment"));
        assert!(body.ends_with("Parágrafo **exato**\n\n- item\n"));

        let multi = upsert_frontmatter_property(
            &updated,
            "tags",
            Some(&serde_json::json!(["estudo", "canal"])),
        );
        let (fm2, _) = parse_frontmatter_map(&multi);
        assert_eq!(fm2.get("tags"), Some(&serde_json::json!(["estudo", "canal"])));
    }

    #[test]
    fn merged_query_and_pure_row_conversion_with_collision() {
        let vault = temp_vault("merged");
        let vault_str = vault.to_string_lossy().to_string();
        fs::create_dir_all(vault.join("Diario")).unwrap();
        fs::write(
            vault.join("Diario/Roteiro 1.md"),
            "---\ntipo: roteiro\ntags: [canal]\nstatus: A fazer\n---\n\n# Roteiro 1\n",
        )
        .unwrap();
        fs::write(
            vault.join("Diario/Outra.md"),
            "---\ntipo: diario\n---\n\n# Outra\n",
        )
        .unwrap();

        let mut db = create_database_in_vault(&vault_str, "tasks", Some("Meu Banco".into())).unwrap();
        db.source.scope = "folders".to_string();
        db.source.folders = vec!["Diario".to_string()];
        db.source.default_note_folder = "Diario".to_string();
        db.source.property_filter = Some(PropertyFilter {
            key: "tipo".to_string(),
            value: "roteiro".to_string(),
        });
        db.pure_rows.push(PureRow {
            id: "row_1".to_string(),
            title: "Roteiro 1".to_string(),
            icon: None,
            values: HashMap::from([(
                "status".to_string(),
                serde_json::Value::String("Em andamento".to_string()),
            )]),
            quick_note: "Ideia de abertura do vídeo.".to_string(),
            created_at: 10,
            updated_at: 20,
        });
        let db = save_database_in_vault(&vault_str, db).unwrap();

        let rows = list_rows_in_vault(&vault_str, &db.id, None, None).unwrap();
        assert_eq!(rows.len(), 2);
        assert!(rows.iter().any(|r| r.row_kind == "pure" && r.origin == "Registro local"));
        assert!(rows.iter().any(|r| r.row_kind == "note" && r.origin == "Diario"));

        // Simulate converting pure row "Roteiro 1" when "Diario/Roteiro 1.md" already exists
        let canon = canonical_vault_root(&vault_str).unwrap();
        let payload = write_new_note_from_row(
            &canon,
            &db,
            &db.pure_rows[0].title,
            &db.pure_rows[0].values,
            &db.pure_rows[0].quick_note,
        )
        .unwrap();
        assert_eq!(payload.name, "Roteiro 1 2.md");
        assert!(payload.content.contains("tipo: roteiro"));
        assert!(payload.content.contains("status: Em andamento"));
        assert!(payload.content.contains("Ideia de abertura do vídeo."));

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn note_icon_yaml_roundtrip_preserves_body() {
        let vault = temp_vault("icon_yaml");
        let vault_str = vault.to_string_lossy().to_string();
        let note_path = vault.join("Estudo.md");
        let initial = "---\ntags: [rust]\n---\n\n# Estudo\n\nConteúdo preservado.\n";
        fs::write(&note_path, initial).unwrap();

        let with_icon = upsert_frontmatter_property(
            initial,
            "icon",
            Some(&serde_json::Value::String("📘".to_string())),
        );
        fs::write(&note_path, &with_icon).unwrap();

        let db = create_database_in_vault(&vault_str, "blank", None).unwrap();
        assert!(db.show_title);
        let rows = list_rows_in_vault(&vault_str, &db.id, None, None).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].icon.as_deref(), Some("📘"));

        let cleared = upsert_frontmatter_property(&with_icon, "icon", None);
        let (fm, body) = parse_frontmatter_map(&cleared);
        assert!(!fm.contains_key("icon"));
        assert_eq!(fm.get("tags"), Some(&serde_json::json!(["rust"])));
        assert!(body.contains("Conteúdo preservado."));

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn note_body_read_write_preserves_frontmatter_verbatim() {
        let vault = temp_vault("note_body_rw");
        let vault_str = vault.to_string_lossy().to_string();
        let note_path = vault.join("Diario.md");
        let initial = "---\ntitle: Dia 1\n# keep comment\ntags: [estudo, rust]\ncustom:\n  - a\n  - b\n---\n\n# Título original\n\nTexto antigo.\n";
        fs::write(&note_path, initial).unwrap();

        let note_str = note_path.to_string_lossy().to_string();
        let body = read_note_body_in_vault(&vault_str, &note_str).unwrap();
        assert_eq!(body, "# Título original\n\nTexto antigo.\n");

        let next_body = "# Título editado\n\nConteúdo atualizado no Side Peek.\n";
        write_note_body_in_vault(&vault_str, &note_str, next_body).unwrap();

        let saved = fs::read_to_string(&note_path).unwrap();
        assert!(saved.contains("# keep comment"));
        assert!(saved.contains("custom:\n  - a\n  - b"));
        assert!(saved.ends_with("\n---\n\n# Título editado\n\nConteúdo atualizado no Side Peek.\n"));

        let _ = fs::remove_dir_all(&vault);
    }

    #[test]
    fn legacy_database_json_without_phase3_fields_deserializes_cleanly() {
        let legacy_json = r#"{
            "id": "db_legacy",
            "title": "Legado",
            "createdAt": 1700000000,
            "updatedAt": 1700000000,
            "columns": [
                { "id": "title", "name": "Nome", "type": "title", "visible": true, "options": [] }
            ],
            "source": { "mode": "hybrid", "includeNotes": true, "scope": "vault" },
            "pureRows": [],
            "views": [
                { "id": "view_table", "name": "Tabela", "type": "table", "filters": [], "hiddenColumns": [] }
            ]
        }"#;
        let parsed: DatabaseFile = serde_json::from_str(legacy_json).unwrap();
        assert!(parsed.show_title);
        assert_eq!(parsed.active_view_id, None);
        assert_eq!(parsed.views.len(), 1);
        assert!(parsed.views[0].card_properties.is_empty());
    }
}
