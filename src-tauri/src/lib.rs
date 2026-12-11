use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{State, Window};

#[derive(Default)]
struct CliFileState {
    initial_path: Option<String>,
}

#[derive(Debug, Clone)]
struct IndexedNote {
    path: String,
    name: String,
    content: String,
}

#[derive(Debug, Clone)]
struct VaultIndex {
    root_path: String,
    tree: Vec<VaultNode>,
    notes: Vec<IndexedNote>,
    graph: GraphData,
}

#[derive(Default)]
struct VaultIndexState(Mutex<Option<VaultIndex>>);

#[derive(Debug, Serialize)]
struct SearchMatch {
    path: String,
    name: String,
    line_number: usize,
    snippet: String,
}

#[derive(Debug, Serialize)]
struct RenameMoveResult {
    old_path: String,
    new_path: String,
    new_name: String,
    updated_links: usize,
}

#[derive(Debug, Serialize, Deserialize)]
struct FilePayload {
    path: String,
    name: String,
    content: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct SaveResult {
    path: String,
    name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct VaultNode {
    name: String,
    path: String,
    is_dir: bool,
    children: Vec<VaultNode>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct GraphNode {
    id: String,
    label: String,
    path: Option<String>,
    exists: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct GraphEdge {
    source: String,
    target: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct GraphData {
    nodes: Vec<GraphNode>,
    edges: Vec<GraphEdge>,
}

fn default_true() -> bool {
    true
}
fn default_view_mode() -> String {
    "editor".to_string()
}
fn default_font_size() -> u8 {
    19
}
fn default_font_family() -> String {
    "literata".to_string()
}
fn default_editor_width() -> String {
    "normal".to_string()
}
fn default_theme() -> String {
    "charcoal".to_string()
}

#[derive(Debug, Serialize, Deserialize, Clone)]
struct Preferences {
    #[serde(default = "default_true")]
    sound_enabled: bool,
    #[serde(default)]
    focus_mode: bool,
    #[serde(default)]
    hemingway_mode: bool,
    #[serde(default)]
    typewriter_mode: bool,
    #[serde(default = "default_view_mode")]
    view_mode: String,
    #[serde(default = "default_font_size")]
    font_size: u8,
    #[serde(default = "default_font_family")]
    font_family: String,
    #[serde(default = "default_editor_width")]
    editor_width: String,
    #[serde(default)]
    raw_markdown: bool,
    #[serde(default = "default_true")]
    show_toolbar: bool,
    #[serde(default = "default_true")]
    show_pomodoro: bool,
    #[serde(default)]
    pomodoro_hide_numbers: bool,
    #[serde(default = "default_theme")]
    theme: String,
    #[serde(default)]
    last_path: Option<String>,
    #[serde(default)]
    vault_path: Option<String>,
    #[serde(default)]
    sidebar_open: bool,
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            sound_enabled: true,
            focus_mode: false,
            hemingway_mode: false,
            typewriter_mode: false,
            view_mode: default_view_mode(),
            font_size: default_font_size(),
            font_family: default_font_family(),
            editor_width: default_editor_width(),
            raw_markdown: false,
            show_toolbar: true,
            show_pomodoro: true,
            pomodoro_hide_numbers: false,
            theme: default_theme(),
            last_path: None,
            vault_path: None,
            sidebar_open: false,
        }
    }
}

fn prefs_file_path() -> Option<PathBuf> {
    let mut dir = dirs::data_local_dir()?;
    dir.push("daijiro-ink");
    let _ = fs::create_dir_all(&dir);
    dir.push("preferences.json");
    Some(dir)
}

fn file_name_from_path(path: &Path) -> String {
    path.file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("sem-titulo.md")
        .to_string()
}

fn is_ignored_dir(name: &str) -> bool {
    name.starts_with('.') || name == "node_modules" || name == "target"
}

fn is_note_file(path: &Path) -> bool {
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    matches!(ext.to_lowercase().as_str(), "md" | "markdown" | "txt")
}

fn scan_dir_tree(dir: &Path, depth: usize) -> Vec<VaultNode> {
    if depth > 8 {
        return Vec::new();
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };

    let mut nodes = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let name = file_name_from_path(&path);
        if path.is_dir() {
            if is_ignored_dir(&name) {
                continue;
            }
            let children = scan_dir_tree(&path, depth + 1);
            nodes.push(VaultNode {
                name,
                path: path.to_string_lossy().to_string(),
                is_dir: true,
                children,
            });
        } else if is_note_file(&path) {
            nodes.push(VaultNode {
                name,
                path: path.to_string_lossy().to_string(),
                is_dir: false,
                children: Vec::new(),
            });
        }
    }

    nodes.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    nodes
}

fn collect_note_files(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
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
            if !is_ignored_dir(&name) {
                collect_note_files(&path, depth + 1, out);
            }
        } else if is_note_file(&path) {
            out.push(path);
        }
    }
}

/// Extracts [[Wikilink]] and [label](other.md) targets from Markdown text
fn extract_links(content: &str) -> Vec<String> {
    let mut targets = Vec::new();
    let bytes = content.as_bytes();
    let mut i = 0;

    while i + 1 < bytes.len() {
        // [[wikilink]]
        if bytes[i] == b'[' && bytes[i + 1] == b'[' {
            if let Some(end_rel) = content[i + 2..].find("]]") {
                let raw = content[i + 2..i + 2 + end_rel].trim();
                let before_alias = raw.split('|').next().unwrap_or("").trim();
                let before_heading = before_alias.split('#').next().unwrap_or("").trim();
                let cleaned = before_heading
                    .trim_end_matches(".md")
                    .trim_end_matches(".markdown")
                    .trim();
                if !cleaned.is_empty() && !cleaned.contains('\n') {
                    targets.push(cleaned.to_string());
                }
                i = i + 2 + end_rel + 2;
                continue;
            }
        }

        // [text](target.md)
        if bytes[i] == b']' && bytes[i + 1] == b'(' {
            if let Some(end_rel) = content[i + 2..].find(')') {
                let raw = content[i + 2..i + 2 + end_rel].trim();
                let lower = raw.to_lowercase();
                if !lower.starts_with("http://")
                    && !lower.starts_with("https://")
                    && !lower.starts_with('#')
                    && (lower.ends_with(".md") || lower.ends_with(".markdown"))
                {
                    let stem = Path::new(raw)
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("")
                        .trim();
                    if !stem.is_empty() {
                        targets.push(stem.to_string());
                    }
                }
                i = i + 2 + end_rel + 1;
                continue;
            }
        }

        i += 1;
    }

    targets
}

#[tauri::command]
fn get_initial_file(state: State<'_, CliFileState>) -> Result<Option<FilePayload>, String> {
    let Some(path_str) = &state.initial_path else {
        return Ok(None);
    };
    let path = PathBuf::from(path_str);
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&path).map_err(|e| format!("Erro ao ler arquivo: {e}"))?;
    Ok(Some(FilePayload {
        path: path.to_string_lossy().to_string(),
        name: file_name_from_path(&path),
        content,
    }))
}

#[tauri::command]
fn open_markdown_file() -> Result<Option<FilePayload>, String> {
    let picked = rfd::FileDialog::new()
        .add_filter("Markdown e Texto", &["md", "markdown", "txt"])
        .add_filter("Todos os arquivos", &["*"])
        .pick_file();

    let Some(path) = picked else {
        return Ok(None);
    };

    let content = fs::read_to_string(&path)
        .map_err(|e| format!("Não foi possível abrir o arquivo: {e}"))?;
    Ok(Some(FilePayload {
        path: path.to_string_lossy().to_string(),
        name: file_name_from_path(&path),
        content,
    }))
}

#[tauri::command]
fn read_markdown_path(path: String) -> Result<Option<FilePayload>, String> {
    let pb = PathBuf::from(&path);
    if !pb.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&pb).map_err(|e| format!("Erro ao ler arquivo: {e}"))?;
    Ok(Some(FilePayload {
        path,
        name: file_name_from_path(&pb),
        content,
    }))
}

#[tauri::command]
fn save_markdown_file(
    index_state: State<'_, VaultIndexState>,
    path: Option<String>,
    content: String,
    suggested_name: Option<String>,
) -> Result<Option<SaveResult>, String> {
    let target = match path {
        Some(p) if !p.trim().is_empty() => PathBuf::from(p),
        _ => {
            let default_name = suggested_name.unwrap_or_else(|| "nota.md".to_string());
            let picked = rfd::FileDialog::new()
                .set_file_name(&default_name)
                .add_filter("Markdown", &["md", "markdown"])
                .add_filter("Texto", &["txt"])
                .save_file();
            match picked {
                Some(p) => p,
                None => return Ok(None),
            }
        }
    };

    fs::write(&target, content).map_err(|e| format!("Não foi possível salvar o arquivo: {e}"))?;
    invalidate_vault_index(&index_state);
    Ok(Some(SaveResult {
        path: target.to_string_lossy().to_string(),
        name: file_name_from_path(&target),
    }))
}

#[tauri::command]
fn save_markdown_as(
    index_state: State<'_, VaultIndexState>,
    content: String,
    suggested_name: Option<String>,
) -> Result<Option<SaveResult>, String> {
    save_markdown_file(index_state, None, content, suggested_name)
}

#[tauri::command]
fn export_html_file(
    html: String,
    suggested_name: Option<String>,
) -> Result<Option<SaveResult>, String> {
    let default_name = suggested_name.unwrap_or_else(|| "documento.html".to_string());
    let picked = rfd::FileDialog::new()
        .set_file_name(&default_name)
        .add_filter("Página HTML", &["html", "htm"])
        .save_file();

    let Some(target) = picked else {
        return Ok(None);
    };

    fs::write(&target, html).map_err(|e| format!("Não foi possível exportar o HTML: {e}"))?;
    Ok(Some(SaveResult {
        path: target.to_string_lossy().to_string(),
        name: file_name_from_path(&target),
    }))
}

fn invalidate_vault_index(index_state: &State<'_, VaultIndexState>) {
    if let Ok(mut guard) = index_state.0.lock() {
        *guard = None;
    }
}

fn build_vault_index(root_path: &str) -> Result<VaultIndex, String> {
    let root = PathBuf::from(root_path);
    if !root.is_dir() {
        return Err("Pasta do cofre não encontrada.".to_string());
    }

    let tree = scan_dir_tree(&root, 0);
    let mut files = Vec::new();
    collect_note_files(&root, 0, &mut files);

    let mut notes = Vec::with_capacity(files.len());
    let mut nodes: Vec<GraphNode> = Vec::new();
    let mut key_to_id: HashMap<String, String> = HashMap::new();
    let mut rel_ids: Vec<String> = Vec::with_capacity(files.len());

    for path in &files {
        let stem = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("nota")
            .to_string();
        let rel = path
            .strip_prefix(&root)
            .unwrap_or(path)
            .with_extension("")
            .to_string_lossy()
            .replace('\\', "/");

        let id = rel.clone();
        key_to_id.insert(rel.to_lowercase(), id.clone());
        key_to_id
            .entry(stem.to_lowercase())
            .or_insert_with(|| id.clone());

        nodes.push(GraphNode {
            id: id.clone(),
            label: stem,
            path: Some(path.to_string_lossy().to_string()),
            exists: true,
        });

        let content = fs::read_to_string(path).unwrap_or_default();
        notes.push(IndexedNote {
            path: path.to_string_lossy().to_string(),
            name: file_name_from_path(path),
            content,
        });
        rel_ids.push(id);
    }

    let mut edges: Vec<GraphEdge> = Vec::new();
    let mut edge_seen: HashSet<(String, String)> = HashSet::new();
    let mut phantom_added: HashSet<String> = HashSet::new();

    for (note, source_id) in notes.iter().zip(rel_ids.iter()) {
        for raw_target in extract_links(&note.content) {
            let lookup = raw_target.to_lowercase();
            let target_id = if let Some(found) = key_to_id.get(&lookup) {
                found.clone()
            } else {
                let phantom_id = format!("phantom::{lookup}");
                if !phantom_added.contains(&phantom_id) {
                    phantom_added.insert(phantom_id.clone());
                    nodes.push(GraphNode {
                        id: phantom_id.clone(),
                        label: raw_target.clone(),
                        path: None,
                        exists: false,
                    });
                }
                phantom_id
            };

            if source_id != &target_id && edge_seen.insert((source_id.clone(), target_id.clone())) {
                edges.push(GraphEdge {
                    source: source_id.clone(),
                    target: target_id,
                });
            }
        }
    }

    Ok(VaultIndex {
        root_path: root_path.to_string(),
        tree,
        notes,
        graph: GraphData { nodes, edges },
    })
}

fn with_vault_index<T, F>(
    index_state: &State<'_, VaultIndexState>,
    root_path: &str,
    force: bool,
    f: F,
) -> Result<T, String>
where
    F: FnOnce(&VaultIndex) -> T,
{
    let mut guard = index_state
        .0
        .lock()
        .map_err(|_| "Falha ao acessar índice do cofre.".to_string())?;

    let needs_rebuild = force
        || match guard.as_ref() {
            Some(idx) => idx.root_path != root_path,
            None => true,
        };

    if needs_rebuild {
        let built = build_vault_index(root_path)?;
        *guard = Some(built);
    }

    let idx = guard
        .as_ref()
        .ok_or_else(|| "Índice do cofre indisponível.".to_string())?;
    Ok(f(idx))
}

fn build_snippet(line: &str, query_lower: &str) -> String {
    let trimmed = line.trim();
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 130 {
        return trimmed.to_string();
    }
    let lower_chars: Vec<char> = trimmed.to_lowercase().chars().collect();
    let q_chars: Vec<char> = query_lower.chars().collect();
    let match_pos = lower_chars
        .windows(q_chars.len().max(1))
        .position(|w| w == q_chars.as_slice())
        .unwrap_or(0);

    let start = match_pos.saturating_sub(42);
    let end = (start + 130).min(chars.len());
    let mut out = String::new();
    if start > 0 {
        out.push('…');
    }
    for ch in &chars[start..end] {
        out.push(*ch);
    }
    if end < chars.len() {
        out.push('…');
    }
    out
}

fn rewrite_wikilinks(content: &str, old_stem: &str, new_stem: &str) -> (String, usize) {
    let old_lower = old_stem.to_lowercase();
    let mut out = String::with_capacity(content.len());
    let mut rest = content;
    let mut count = 0;

    while let Some(start) = rest.find("[[") {
        out.push_str(&rest[..start]);
        let after_open = &rest[start + 2..];
        let Some(end) = after_open.find("]]") else {
            out.push_str(&rest[start..]);
            rest = "";
            break;
        };

        let inner = &after_open[..end];
        if inner.contains('\n') {
            out.push_str("[[");
            rest = after_open;
            continue;
        }

        let (before_alias, alias_part) = match inner.find('|') {
            Some(pos) => (&inner[..pos], Some(&inner[pos..])),
            None => (inner, None),
        };
        let (target_part, heading_part) = match before_alias.find('#') {
            Some(pos) => (&before_alias[..pos], Some(&before_alias[pos..])),
            None => (before_alias, None),
        };

        let cleaned = target_part
            .trim()
            .trim_end_matches(".md")
            .trim_end_matches(".markdown")
            .trim();

        if cleaned.to_lowercase() == old_lower {
            out.push_str("[[");
            out.push_str(new_stem);
            if let Some(h) = heading_part {
                out.push_str(h);
            }
            if let Some(a) = alias_part {
                out.push_str(a);
            }
            out.push_str("]]");
            count += 1;
        } else {
            out.push_str("[[");
            out.push_str(inner);
            out.push_str("]]");
        }

        rest = &after_open[end + 2..];
    }

    out.push_str(rest);
    (out, count)
}

#[tauri::command]
fn pick_vault_folder() -> Result<Option<String>, String> {
    let picked = rfd::FileDialog::new().pick_folder();
    Ok(picked.map(|p| p.to_string_lossy().to_string()))
}

#[tauri::command]
fn list_vault_tree(
    index_state: State<'_, VaultIndexState>,
    root_path: String,
    force: Option<bool>,
) -> Result<Vec<VaultNode>, String> {
    with_vault_index(&index_state, &root_path, force.unwrap_or(false), |idx| {
        idx.tree.clone()
    })
}

#[tauri::command]
fn search_vault_content(
    index_state: State<'_, VaultIndexState>,
    root_path: String,
    query: String,
) -> Result<Vec<SearchMatch>, String> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return Ok(Vec::new());
    }

    with_vault_index(&index_state, &root_path, false, |idx| {
        let mut results = Vec::new();
        for note in &idx.notes {
            for (i, line) in note.content.lines().enumerate() {
                if line.to_lowercase().contains(&q) {
                    results.push(SearchMatch {
                        path: note.path.clone(),
                        name: note.name.clone(),
                        line_number: i + 1,
                        snippet: build_snippet(line, &q),
                    });
                    if results.len() >= 120 {
                        return results;
                    }
                }
            }
        }
        results
    })
}

#[tauri::command]
fn create_vault_note(
    index_state: State<'_, VaultIndexState>,
    dir_path: String,
    file_name: String,
) -> Result<FilePayload, String> {
    let clean = file_name.trim().replace(['/', '\\'], "-");
    if clean.is_empty() {
        return Err("Nome da nota inválido.".to_string());
    }
    let final_name = if clean.to_lowercase().ends_with(".md")
        || clean.to_lowercase().ends_with(".txt")
    {
        clean
    } else {
        format!("{clean}.md")
    };
    let mut target = PathBuf::from(&dir_path);
    target.push(&final_name);

    let content = if target.exists() {
        fs::read_to_string(&target).map_err(|e| format!("Erro ao ler nota existente: {e}"))?
    } else {
        let stem = target
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Nova Nota");
        let initial = format!("# {stem}\n\n");
        fs::write(&target, &initial).map_err(|e| format!("Erro ao criar nota: {e}"))?;
        invalidate_vault_index(&index_state);
        initial
    };

    Ok(FilePayload {
        path: target.to_string_lossy().to_string(),
        name: file_name_from_path(&target),
        content,
    })
}

fn sanitize_entry_name(raw: &str) -> String {
    let filtered: String = raw
        .chars()
        .filter(|c| !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect();
    filtered.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[tauri::command]
fn create_untitled_vault_note(
    index_state: State<'_, VaultIndexState>,
    dir_path: String,
) -> Result<FilePayload, String> {
    let dir = PathBuf::from(&dir_path);
    if !dir.is_dir() {
        return Err("Pasta de destino não encontrada.".to_string());
    }

    let mut counter: usize = 1;
    let target = loop {
        let candidate_name = if counter == 1 {
            "Sem título.md".to_string()
        } else {
            format!("Sem título {counter}.md")
        };
        let candidate = dir.join(&candidate_name);
        if !candidate.exists() {
            break candidate;
        }
        counter += 1;
    };

    fs::write(&target, "").map_err(|e| format!("Erro ao criar nota: {e}"))?;
    invalidate_vault_index(&index_state);

    Ok(FilePayload {
        path: target.to_string_lossy().to_string(),
        name: file_name_from_path(&target),
        content: String::new(),
    })
}

#[tauri::command]
fn create_vault_folder(
    index_state: State<'_, VaultIndexState>,
    dir_path: String,
    folder_name: String,
) -> Result<String, String> {
    let clean = folder_name.trim().replace(['/', '\\'], "-");
    if clean.is_empty() {
        return Err("Nome da pasta inválido.".to_string());
    }
    let mut target = PathBuf::from(&dir_path);
    target.push(&clean);
    fs::create_dir_all(&target).map_err(|e| format!("Erro ao criar pasta: {e}"))?;
    invalidate_vault_index(&index_state);
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
fn rename_vault_entry(
    index_state: State<'_, VaultIndexState>,
    vault_path: Option<String>,
    old_path: String,
    new_name: String,
) -> Result<RenameMoveResult, String> {
    let vault_opt = vault_path
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    let old_pb = PathBuf::from(&old_path);
    if !old_pb.exists() {
        return Err("Item inválido para renomear.".to_string());
    }
    if let Some(ref vault) = vault_opt {
        if !old_pb.starts_with(vault) || &old_pb == vault {
            return Err("Item inválido para renomear.".to_string());
        }
    } else if old_pb.is_dir() {
        return Err("Não é possível renomear esta pasta sem cofre.".to_string());
    }

    let clean = sanitize_entry_name(&new_name);
    if clean.is_empty() || clean == "." || clean == ".." {
        return Err("Nome inválido.".to_string());
    }

    let is_dir = old_pb.is_dir();
    let final_name = if is_dir {
        clean
    } else {
        let lower = clean.to_lowercase();
        if lower.ends_with(".md") || lower.ends_with(".markdown") || lower.ends_with(".txt") {
            clean
        } else {
            let ext = old_pb
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("md");
            format!("{clean}.{ext}")
        }
    };

    let parent = old_pb
        .parent()
        .ok_or_else(|| "Pasta pai não encontrada.".to_string())?;
    let new_pb = parent.join(&final_name);

    if old_pb != new_pb && new_pb.exists() {
        return Err(format!("Já existe um item chamado \"{final_name}\"."));
    }

    let old_stem = old_pb
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_string();

    if old_pb != new_pb {
        fs::rename(&old_pb, &new_pb).map_err(|e| format!("Erro ao renomear: {e}"))?;
    }

    let mut updated_links = 0;
    if !is_dir {
        if let Some(ref vault) = vault_opt {
            let new_stem = new_pb
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_string();
            if !old_stem.is_empty()
                && !new_stem.is_empty()
                && old_stem.to_lowercase() != new_stem.to_lowercase()
            {
                let mut files = Vec::new();
                collect_note_files(vault, 0, &mut files);
                for file_path in files {
                    if let Ok(content) = fs::read_to_string(&file_path) {
                        let (rewritten, count) = rewrite_wikilinks(&content, &old_stem, &new_stem);
                        if count > 0 {
                            let _ = fs::write(&file_path, rewritten);
                            updated_links += count;
                        }
                    }
                }
            }
        }
    }

    if vault_opt.is_some() {
        invalidate_vault_index(&index_state);
    }

    Ok(RenameMoveResult {
        old_path,
        new_path: new_pb.to_string_lossy().to_string(),
        new_name: file_name_from_path(&new_pb),
        updated_links,
    })
}

#[tauri::command]
fn move_vault_entry(
    index_state: State<'_, VaultIndexState>,
    vault_path: String,
    source_path: String,
    target_dir: String,
) -> Result<RenameMoveResult, String> {
    let vault = PathBuf::from(&vault_path);
    let src = PathBuf::from(&source_path);
    let dst_dir = PathBuf::from(&target_dir);

    if !src.exists() || !src.starts_with(&vault) || src == vault {
        return Err("Item de origem inválido.".to_string());
    }
    if !dst_dir.is_dir() || !dst_dir.starts_with(&vault) {
        return Err("Pasta de destino inválida.".to_string());
    }
    if dst_dir.starts_with(&src) {
        return Err("Não é possível mover uma pasta para dentro dela mesma.".to_string());
    }

    let file_name = src
        .file_name()
        .ok_or_else(|| "Nome do item inválido.".to_string())?;
    let new_pb = dst_dir.join(file_name);

    if src == new_pb {
        return Ok(RenameMoveResult {
            old_path: source_path.clone(),
            new_path: source_path,
            new_name: file_name_from_path(&new_pb),
            updated_links: 0,
        });
    }
    if new_pb.exists() {
        return Err(format!(
            "Já existe \"{}\" na pasta de destino.",
            file_name_from_path(&new_pb)
        ));
    }

    fs::rename(&src, &new_pb).map_err(|e| format!("Erro ao mover item: {e}"))?;
    invalidate_vault_index(&index_state);

    Ok(RenameMoveResult {
        old_path: source_path,
        new_path: new_pb.to_string_lossy().to_string(),
        new_name: file_name_from_path(&new_pb),
        updated_links: 0,
    })
}

#[tauri::command]
fn delete_vault_entry(
    index_state: State<'_, VaultIndexState>,
    vault_path: String,
    target_path: String,
) -> Result<(), String> {
    let vault = PathBuf::from(&vault_path);
    let target = PathBuf::from(&target_path);

    if !target.exists() || !target.starts_with(&vault) || target == vault {
        return Err("Item inválido para exclusão.".to_string());
    }

    if target.is_dir() {
        fs::remove_dir_all(&target).map_err(|e| format!("Erro ao excluir pasta: {e}"))?;
    } else {
        fs::remove_file(&target).map_err(|e| format!("Erro ao excluir nota: {e}"))?;
    }

    invalidate_vault_index(&index_state);
    Ok(())
}

#[tauri::command]
fn import_vault_image(vault_path: String) -> Result<Option<String>, String> {
    let vault = PathBuf::from(&vault_path);
    if !vault.is_dir() {
        return Err("Pasta do cofre não encontrada.".to_string());
    }

    let picked = rfd::FileDialog::new()
        .add_filter("Imagens", &["png", "jpg", "jpeg", "webp", "gif"])
        .pick_file();

    let Some(src) = picked else {
        return Ok(None);
    };

    let anexos_dir = vault.join("anexos");
    fs::create_dir_all(&anexos_dir)
        .map_err(|e| format!("Erro ao criar pasta anexos: {e}"))?;

    let stem = src
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("imagem")
        .trim()
        .replace(['/', '\\'], "-");
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png");

    let mut dest_name = format!("{stem}.{ext}");
    let mut dest_path = anexos_dir.join(&dest_name);
    let mut counter: u32 = 1;
    while dest_path.exists() {
        dest_name = format!("{stem}-{counter}.{ext}");
        dest_path = anexos_dir.join(&dest_name);
        counter += 1;
    }

    fs::copy(&src, &dest_path).map_err(|e| format!("Erro ao copiar imagem: {e}"))?;
    Ok(Some(format!("anexos/{dest_name}")))
}

#[tauri::command]
fn scan_vault_graph(
    index_state: State<'_, VaultIndexState>,
    root_path: String,
    force: Option<bool>,
) -> Result<GraphData, String> {
    with_vault_index(&index_state, &root_path, force.unwrap_or(false), |idx| {
        idx.graph.clone()
    })
}

#[tauri::command]
fn toggle_fullscreen(window: Window) -> Result<bool, String> {
    let currently = window.is_fullscreen().map_err(|e| e.to_string())?;
    let next = !currently;
    window.set_fullscreen(next).map_err(|e| e.to_string())?;
    Ok(next)
}

#[tauri::command]
fn set_fullscreen(window: Window, fullscreen: bool) -> Result<bool, String> {
    window
        .set_fullscreen(fullscreen)
        .map_err(|e| e.to_string())?;
    Ok(fullscreen)
}

#[tauri::command]
fn load_preferences() -> Preferences {
    let Some(path) = prefs_file_path() else {
        return Preferences::default();
    };
    fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Preferences>(&raw).ok())
        .unwrap_or_default()
}

#[tauri::command]
fn save_preferences(prefs: Preferences) -> Result<(), String> {
    let Some(path) = prefs_file_path() else {
        return Ok(());
    };
    let serialized = serde_json::to_string_pretty(&prefs).map_err(|e| e.to_string())?;
    fs::write(path, serialized).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_path = std::env::args().nth(1);

    tauri::Builder::default()
        .manage(CliFileState { initial_path })
        .manage(VaultIndexState::default())
        .invoke_handler(tauri::generate_handler![
            get_initial_file,
            open_markdown_file,
            read_markdown_path,
            save_markdown_file,
            save_markdown_as,
            export_html_file,
            pick_vault_folder,
            list_vault_tree,
            search_vault_content,
            create_vault_note,
            create_untitled_vault_note,
            create_vault_folder,
            rename_vault_entry,
            move_vault_entry,
            delete_vault_entry,
            import_vault_image,
            scan_vault_graph,
            toggle_fullscreen,
            set_fullscreen,
            load_preferences,
            save_preferences,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Daijiro Ink");
}
