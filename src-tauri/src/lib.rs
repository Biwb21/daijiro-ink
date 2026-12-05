use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{State, Window};

#[derive(Default)]
struct CliFileState {
    initial_path: Option<String>,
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

#[derive(Debug, Serialize, Deserialize)]
struct VaultNode {
    name: String,
    path: String,
    is_dir: bool,
    children: Vec<VaultNode>,
}

#[derive(Debug, Serialize, Deserialize)]
struct GraphNode {
    id: String,
    label: String,
    path: Option<String>,
    exists: bool,
}

#[derive(Debug, Serialize, Deserialize)]
struct GraphEdge {
    source: String,
    target: String,
}

#[derive(Debug, Serialize, Deserialize)]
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
    Ok(Some(SaveResult {
        path: target.to_string_lossy().to_string(),
        name: file_name_from_path(&target),
    }))
}

#[tauri::command]
fn save_markdown_as(
    content: String,
    suggested_name: Option<String>,
) -> Result<Option<SaveResult>, String> {
    save_markdown_file(None, content, suggested_name)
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

#[tauri::command]
fn pick_vault_folder() -> Result<Option<String>, String> {
    let picked = rfd::FileDialog::new().pick_folder();
    Ok(picked.map(|p| p.to_string_lossy().to_string()))
}

#[tauri::command]
fn list_vault_tree(root_path: String) -> Result<Vec<VaultNode>, String> {
    let root = PathBuf::from(&root_path);
    if !root.is_dir() {
        return Err("Pasta do cofre não encontrada.".to_string());
    }
    Ok(scan_dir_tree(&root, 0))
}

#[tauri::command]
fn create_vault_note(dir_path: String, file_name: String) -> Result<FilePayload, String> {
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
        initial
    };

    Ok(FilePayload {
        path: target.to_string_lossy().to_string(),
        name: file_name_from_path(&target),
        content,
    })
}

#[tauri::command]
fn create_vault_folder(dir_path: String, folder_name: String) -> Result<String, String> {
    let clean = folder_name.trim().replace(['/', '\\'], "-");
    if clean.is_empty() {
        return Err("Nome da pasta inválido.".to_string());
    }
    let mut target = PathBuf::from(&dir_path);
    target.push(&clean);
    fs::create_dir_all(&target).map_err(|e| format!("Erro ao criar pasta: {e}"))?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
fn scan_vault_graph(root_path: String) -> Result<GraphData, String> {
    let root = PathBuf::from(&root_path);
    if !root.is_dir() {
        return Err("Pasta do cofre não encontrada.".to_string());
    }

    let mut files = Vec::new();
    collect_note_files(&root, 0, &mut files);

    let mut nodes: Vec<GraphNode> = Vec::new();
    let mut key_to_id: HashMap<String, String> = HashMap::new();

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
        key_to_id.entry(stem.to_lowercase()).or_insert_with(|| id.clone());

        nodes.push(GraphNode {
            id,
            label: stem,
            path: Some(path.to_string_lossy().to_string()),
            exists: true,
        });
    }

    let mut edges: Vec<GraphEdge> = Vec::new();
    let mut edge_seen: HashSet<(String, String)> = HashSet::new();
    let mut phantom_added: HashSet<String> = HashSet::new();

    for path in &files {
        let source_id = path
            .strip_prefix(&root)
            .unwrap_or(path)
            .with_extension("")
            .to_string_lossy()
            .replace('\\', "/");

        let Ok(content) = fs::read_to_string(path) else {
            continue;
        };

        for raw_target in extract_links(&content) {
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

            if source_id != target_id && edge_seen.insert((source_id.clone(), target_id.clone())) {
                edges.push(GraphEdge {
                    source: source_id.clone(),
                    target: target_id,
                });
            }
        }
    }

    Ok(GraphData { nodes, edges })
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
        .invoke_handler(tauri::generate_handler![
            get_initial_file,
            open_markdown_file,
            read_markdown_path,
            save_markdown_file,
            save_markdown_as,
            export_html_file,
            pick_vault_folder,
            list_vault_tree,
            create_vault_note,
            create_vault_folder,
            scan_vault_graph,
            toggle_fullscreen,
            set_fullscreen,
            load_preferences,
            save_preferences,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Daijiro Ink");
}
