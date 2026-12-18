use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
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

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
struct LinkPreview {
    url: String,
    title: String,
    description: String,
    image: Option<String>,
    #[serde(default)]
    site_name: Option<String>,
    domain: String,
    #[serde(default)]
    video_id: Option<String>,
}

#[derive(Debug, Deserialize)]
struct YoutubeOembed {
    title: Option<String>,
    author_name: Option<String>,
    thumbnail_url: Option<String>,
}

#[derive(Default)]
struct LinkCacheState(Mutex<HashMap<String, LinkPreview>>);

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
struct DatabaseRow {
    path: String,
    name: String,
    title: String,
    properties: HashMap<String, String>,
    modified_at: u64,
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

fn link_cache_file_path() -> Option<PathBuf> {
    let mut dir = dirs::data_local_dir()?;
    dir.push("daijiro-ink");
    let _ = fs::create_dir_all(&dir);
    dir.push("link-cache.json");
    Some(dir)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct DaijiroSyncedTask {
    id: String,
    text: String,
    source_note: String,
    source_path: Option<String>,
    created_at: String,
    status: String,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct DaijiroTasksSyncFile {
    tasks: Vec<DaijiroSyncedTask>,
}

fn daijiro_tasks_sync_file_path() -> Option<PathBuf> {
    let mut dir = dirs::data_local_dir()?;
    dir.push("daijiro");
    let _ = fs::create_dir_all(&dir);
    dir.push("daijiro_ink_sync.json");
    Some(dir)
}

fn append_task_to_sync_path(
    sync_path: &Path,
    text: &str,
    source_note: &str,
    source_path: Option<String>,
) -> Result<(), String> {
    let trimmed = text.trim();
    if trimmed.is_empty() {
        return Err("Texto da tarefa vazio.".to_string());
    }

    if let Some(parent) = sync_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Falha ao criar pasta de sync: {e}"))?;
    }

    let mut data: DaijiroTasksSyncFile = match fs::read_to_string(sync_path) {
        Ok(raw) if !raw.trim().is_empty() => serde_json::from_str(&raw).unwrap_or_default(),
        _ => DaijiroTasksSyncFile::default(),
    };

    let dur = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let id = format!("ink-{}-{}", dur.as_nanos(), data.tasks.len() + 1);
    let created_at = dur.as_secs().to_string();

    data.tasks.push(DaijiroSyncedTask {
        id,
        text: trimmed.to_string(),
        source_note: source_note.trim().to_string(),
        source_path,
        created_at,
        status: "pending".to_string(),
    });

    let serialized =
        serde_json::to_string_pretty(&data).map_err(|e| format!("Falha ao serializar JSON: {e}"))?;
    let tmp_path = sync_path.with_extension("json.tmp");
    fs::write(&tmp_path, serialized)
        .map_err(|e| format!("Falha ao escrever arquivo temporário: {e}"))?;
    fs::rename(&tmp_path, sync_path)
        .map_err(|e| format!("Falha ao atualizar daijiro_ink_sync.json: {e}"))?;
    Ok(())
}

#[tauri::command]
fn send_task_to_daijiro_tasks(
    text: String,
    source_note: String,
    source_path: Option<String>,
) -> Result<(), String> {
    let sync_path = daijiro_tasks_sync_file_path()
        .ok_or_else(|| "Diretório de dados local não encontrado.".to_string())?;
    append_task_to_sync_path(&sync_path, &text, &source_note, source_path)
}

fn is_fallback_preview(p: &LinkPreview) -> bool {
    let empty_or_domain = p.title.trim().is_empty()
        || p.title.eq_ignore_ascii_case(&p.domain)
        || p.title == p.url;
    p.image.is_none() && empty_or_domain
}

fn is_valid_youtube_id(raw: &str) -> bool {
    let len = raw.len();
    (6..=20).contains(&len)
        && raw
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn extract_youtube_video_id(parsed: &url::Url) -> Option<String> {
    let host = parsed.host_str()?.to_ascii_lowercase();
    let host = host.strip_prefix("www.").unwrap_or(&host);

    if host == "youtu.be" {
        let seg = parsed.path_segments()?.find(|s| !s.is_empty())?;
        if is_valid_youtube_id(seg) {
            return Some(seg.to_string());
        }
        return None;
    }

    let is_yt_host = matches!(
        host,
        "youtube.com" | "m.youtube.com" | "music.youtube.com" | "youtube-nocookie.com"
    );
    if !is_yt_host {
        return None;
    }

    let path = parsed.path();
    if path == "/watch" || path == "/watch/" {
        for (k, v) in parsed.query_pairs() {
            if k == "v" && is_valid_youtube_id(&v) {
                return Some(v.into_owned());
            }
        }
    }

    let mut segs = parsed.path_segments()?.filter(|s| !s.is_empty());
    if let (Some(kind), Some(id)) = (segs.next(), segs.next()) {
        if matches!(kind, "shorts" | "embed" | "live" | "v") && is_valid_youtube_id(id) {
            return Some(id.to_string());
        }
    }

    None
}

fn youtube_fallback_thumbnail(video_id: &str) -> String {
    format!("https://i.ytimg.com/vi/{video_id}/hqdefault.jpg")
}

fn parse_youtube_oembed(
    url_str: &str,
    domain: String,
    video_id: &str,
    json_body: &str,
) -> Option<LinkPreview> {
    let parsed_oembed: YoutubeOembed = serde_json::from_str(json_body).ok()?;
    let title_raw = parsed_oembed.title?.trim().to_string();
    if title_raw.is_empty() {
        return None;
    }

    let author_clean = parsed_oembed
        .author_name
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let description = match author_clean {
        Some(author) => format!("YouTube · {author}"),
        None => "YouTube".to_string(),
    };

    let image = parsed_oembed
        .thumbnail_url
        .map(|s| s.trim().to_string())
        .filter(|s| s.starts_with("https://") || s.starts_with("http://"))
        .or_else(|| Some(youtube_fallback_thumbnail(video_id)));

    Some(LinkPreview {
        url: url_str.to_string(),
        title: truncate_clean(&title_raw, 160),
        description: truncate_clean(&description, 280),
        image,
        site_name: Some("YouTube".to_string()),
        domain,
        video_id: Some(video_id.to_string()),
    })
}

fn load_link_cache_from_path(path: &Path) -> HashMap<String, LinkPreview> {
    let raw_map: HashMap<String, LinkPreview> = fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<HashMap<String, LinkPreview>>(&raw).ok())
        .unwrap_or_default();

    raw_map
        .into_iter()
        .filter(|(k, v)| {
            if is_fallback_preview(v) {
                return false;
            }
            if let Ok(parsed) = url::Url::parse(k) {
                if extract_youtube_video_id(&parsed).is_some() && v.video_id.is_none() {
                    return false;
                }
            }
            true
        })
        .collect()
}

fn load_link_cache() -> HashMap<String, LinkPreview> {
    let Some(path) = link_cache_file_path() else {
        return HashMap::new();
    };
    load_link_cache_from_path(&path)
}

fn save_link_cache_to_path(path: &Path, cache: &HashMap<String, LinkPreview>) {
    if let Ok(serialized) = serde_json::to_string_pretty(cache) {
        let _ = fs::write(path, serialized);
    }
}

fn save_link_cache(cache: &HashMap<String, LinkPreview>) {
    let Some(path) = link_cache_file_path() else {
        return;
    };
    save_link_cache_to_path(&path, cache);
}

fn extract_domain(parsed: &url::Url) -> String {
    parsed
        .host_str()
        .unwrap_or("")
        .strip_prefix("www.")
        .unwrap_or_else(|| parsed.host_str().unwrap_or(""))
        .to_string()
}

fn truncate_clean(input: &str, max_chars: usize) -> String {
    let mut out = String::new();
    for (idx, ch) in input.chars().enumerate() {
        if idx >= max_chars {
            out.push('…');
            break;
        }
        out.push(ch);
    }
    out
}

fn decode_html_entities(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;

    while let Some(amp_idx) = rest.find('&') {
        out.push_str(&rest[..amp_idx]);
        let after_amp = &rest[amp_idx + 1..];
        if let Some(semi_idx) = after_amp.find(';').filter(|&pos| pos <= 12) {
            let entity = &after_amp[..semi_idx];
            let decoded_char = match entity {
                "amp" => Some('&'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "nbsp" => Some(' '),
                _ if entity.starts_with("#x") || entity.starts_with("#X") => {
                    u32::from_str_radix(&entity[2..], 16)
                        .ok()
                        .and_then(char::from_u32)
                }
                _ if entity.starts_with('#') => {
                    entity[1..].parse::<u32>().ok().and_then(char::from_u32)
                }
                _ => None,
            };

            if let Some(ch) = decoded_char {
                out.push(ch);
                rest = &after_amp[semi_idx + 1..];
                continue;
            }
        }
        out.push('&');
        rest = after_amp;
    }
    out.push_str(rest);
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn find_ascii_ci(haystack: &str, needle_lower: &str) -> Option<usize> {
    let h = haystack.as_bytes();
    let n = needle_lower.as_bytes();
    if n.is_empty() || h.len() < n.len() {
        return None;
    }
    h.windows(n.len())
        .position(|w| w.eq_ignore_ascii_case(n))
}

fn extract_meta_attr(tag: &str, attr_name: &str) -> Option<String> {
    let bytes = tag.as_bytes();
    let needle = attr_name.as_bytes();
    let mut i = 0;

    while i + needle.len() < bytes.len() {
        let prev_ok = i == 0 || bytes[i - 1].is_ascii_whitespace();
        if prev_ok && bytes[i..i + needle.len()].eq_ignore_ascii_case(needle) {
            let mut j = i + needle.len();
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            if j < bytes.len() && bytes[j] == b'=' {
                j += 1;
                while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                    j += 1;
                }
                if j >= bytes.len() {
                    return None;
                }
                let quote = bytes[j];
                if quote == b'"' || quote == b'\'' {
                    let val_start = j + 1;
                    if let Some(rel_end) = tag[val_start..].find(quote as char) {
                        return Some(tag[val_start..val_start + rel_end].to_string());
                    }
                    return None;
                } else {
                    let val_start = j;
                    let mut val_end = j;
                    while val_end < bytes.len()
                        && !bytes[val_end].is_ascii_whitespace()
                        && bytes[val_end] != b'>'
                    {
                        val_end += 1;
                    }
                    return Some(tag[val_start..val_end].to_string());
                }
            }
        }
        i += 1;
    }
    None
}

fn extract_title_tag(html: &str) -> Option<String> {
    let open_start = find_ascii_ci(html, "<title")?;
    let after_open = &html[open_start..];
    let gt_rel = after_open.find('>')?;
    let content_start = open_start + gt_rel + 1;
    let close_rel = find_ascii_ci(&html[content_start..], "</title>")?;
    let raw = html[content_start..content_start + close_rel].trim();
    if raw.is_empty() {
        None
    } else {
        Some(decode_html_entities(raw))
    }
}

fn fallback_link_preview(
    url_str: &str,
    domain: String,
    video_id: Option<String>,
) -> LinkPreview {
    let title = if domain.is_empty() {
        url_str.to_string()
    } else {
        domain.clone()
    };
    let image = video_id.as_deref().map(youtube_fallback_thumbnail);
    let description = if video_id.is_some() {
        "YouTube".to_string()
    } else {
        String::new()
    };
    let site_name = if video_id.is_some() {
        Some("YouTube".to_string())
    } else {
        None
    };
    LinkPreview {
        url: url_str.to_string(),
        title,
        description,
        image,
        site_name,
        domain,
        video_id,
    }
}

fn parse_html_preview(url_str: &str, parsed_url: &url::Url, html: &str) -> LinkPreview {
    let domain = extract_domain(parsed_url);

    let mut og_title: Option<String> = None;
    let mut twitter_title: Option<String> = None;
    let mut og_desc: Option<String> = None;
    let mut twitter_desc: Option<String> = None;
    let mut meta_desc: Option<String> = None;
    let mut og_image: Option<String> = None;
    let mut twitter_image: Option<String> = None;
    let mut site_name: Option<String> = None;

    let mut search_from = 0;
    while let Some(rel_start) = find_ascii_ci(&html[search_from..], "<meta") {
        let abs_start = search_from + rel_start;
        let next_after = abs_start + 5;
        let after_meta = &html[next_after..];
        let after_ok = after_meta
            .as_bytes()
            .first()
            .is_some_and(|b| b.is_ascii_whitespace() || *b == b'/');
        if !after_ok {
            search_from = next_after;
            continue;
        }
        let Some(rel_end) = html[abs_start..].find('>') else {
            break;
        };
        let tag = &html[abs_start..abs_start + rel_end + 1];
        search_from = abs_start + rel_end + 1;

        let key = extract_meta_attr(tag, "property")
            .or_else(|| extract_meta_attr(tag, "name"))
            .unwrap_or_default()
            .trim()
            .to_ascii_lowercase();
        let Some(raw_content) = extract_meta_attr(tag, "content") else {
            continue;
        };
        let cleaned = decode_html_entities(raw_content.trim());
        if cleaned.is_empty() {
            continue;
        }

        match key.as_str() {
            "og:title" if og_title.is_none() => og_title = Some(cleaned),
            "twitter:title" if twitter_title.is_none() => twitter_title = Some(cleaned),
            "og:description" if og_desc.is_none() => og_desc = Some(cleaned),
            "twitter:description" if twitter_desc.is_none() => twitter_desc = Some(cleaned),
            "description" if meta_desc.is_none() => meta_desc = Some(cleaned),
            "og:image" | "og:image:url" | "og:image:secure_url" if og_image.is_none() => {
                og_image = Some(raw_content.trim().to_string());
            }
            "twitter:image" | "twitter:image:src" if twitter_image.is_none() => {
                twitter_image = Some(raw_content.trim().to_string());
            }
            "og:site_name" if site_name.is_none() => site_name = Some(cleaned),
            _ => {}
        }
    }

    let raw_title = og_title
        .or(twitter_title)
        .or_else(|| extract_title_tag(html))
        .unwrap_or_else(|| {
            if domain.is_empty() {
                url_str.to_string()
            } else {
                domain.clone()
            }
        });

    let raw_desc = og_desc.or(twitter_desc).or(meta_desc).unwrap_or_default();

    let resolved_image = og_image.or(twitter_image).and_then(|img_raw| {
        parsed_url.join(&img_raw).ok().and_then(|resolved| {
            let scheme = resolved.scheme();
            if scheme == "http" || scheme == "https" {
                Some(resolved.to_string())
            } else {
                None
            }
        })
    });

    LinkPreview {
        url: url_str.to_string(),
        title: truncate_clean(&raw_title, 160),
        description: truncate_clean(&raw_desc, 280),
        image: resolved_image,
        site_name: site_name.map(|s| truncate_clean(&s, 80)),
        domain,
        video_id: None,
    }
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

#[tauri::command]
async fn fetch_link_preview(
    cache_state: State<'_, LinkCacheState>,
    url: String,
) -> Result<LinkPreview, String> {
    let trimmed = url.trim().to_string();
    let parsed = url::Url::parse(&trimmed).map_err(|_| "URL inválida.".to_string())?;
    let scheme = parsed.scheme();
    if scheme != "http" && scheme != "https" {
        return Err("Apenas links http:// ou https:// são suportados.".to_string());
    }
    let domain = extract_domain(&parsed);
    let yt_video_id = extract_youtube_video_id(&parsed);

    {
        let guard = cache_state
            .0
            .lock()
            .map_err(|_| "Falha ao acessar cache de links.".to_string())?;
        if let Some(cached) = guard.get(&trimmed) {
            let stale_yt = yt_video_id.is_some() && cached.video_id.is_none();
            if !is_fallback_preview(cached) && !stale_yt {
                return Ok(cached.clone());
            }
        }
    }

    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .redirect(reqwest::redirect::Policy::limited(5))
        .user_agent("Mozilla/5.0 (X11; Linux x86_64) DaijiroInk/0.10 LinkPreview")
        .build()
    {
        Ok(c) => c,
        Err(_) => return Ok(fallback_link_preview(&trimmed, domain, yt_video_id)),
    };

    if let Some(video_id) = yt_video_id.clone() {
        let canonical = format!("https://www.youtube.com/watch?v={video_id}");
        if let Ok(oembed_url) = url::Url::parse_with_params(
            "https://www.youtube.com/oembed",
            &[("url", canonical.as_str()), ("format", "json")],
        ) {
            if let Ok(resp) = client.get(oembed_url).send().await {
                if resp.status().is_success() {
                    if let Ok(body) = resp.text().await {
                        if let Some(preview) =
                            parse_youtube_oembed(&trimmed, domain.clone(), &video_id, &body)
                        {
                            if let Ok(mut guard) = cache_state.0.lock() {
                                if guard.len() >= 500 {
                                    if let Some(first_key) = guard.keys().next().cloned() {
                                        guard.remove(&first_key);
                                    }
                                }
                                guard.insert(trimmed, preview.clone());
                                save_link_cache(&guard);
                            }
                            return Ok(preview);
                        }
                    }
                }
            }
        }
        // Fallback clean YouTube preview (not saved to link-cache.json so next online run re-fetches oEmbed)
        return Ok(fallback_link_preview(&trimmed, domain, Some(video_id)));
    }

    let mut resp = match client.get(&trimmed).send().await {
        Ok(r) if r.status().is_success() => r,
        _ => return Ok(fallback_link_preview(&trimmed, domain, None)),
    };

    const MAX_HTML_BYTES: usize = 262_144;
    let mut buf: Vec<u8> = Vec::with_capacity(32_768);
    while buf.len() < MAX_HTML_BYTES {
        match resp.chunk().await {
            Ok(Some(chunk)) => {
                let remaining = MAX_HTML_BYTES - buf.len();
                let take = chunk.len().min(remaining);
                buf.extend_from_slice(&chunk[..take]);
                if take < chunk.len() {
                    break;
                }
            }
            Ok(None) => break,
            Err(_) => {
                if buf.is_empty() {
                    return Ok(fallback_link_preview(&trimmed, domain, None));
                }
                break;
            }
        }
    }

    let html = String::from_utf8_lossy(&buf);
    let preview = parse_html_preview(&trimmed, &parsed, &html);

    if !is_fallback_preview(&preview) {
        if let Ok(mut guard) = cache_state.0.lock() {
            if guard.len() >= 500 {
                if let Some(first_key) = guard.keys().next().cloned() {
                    guard.remove(&first_key);
                }
            }
            guard.insert(trimmed, preview.clone());
            save_link_cache(&guard);
        }
    }

    Ok(preview)
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    let parsed = url::Url::parse(trimmed).map_err(|_| "URL inválida.".to_string())?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("Apenas links http:// ou https:// são permitidos.".to_string());
    }

    #[cfg(target_os = "linux")]
    let spawn_res = Command::new("xdg-open").arg(trimmed).spawn();

    #[cfg(target_os = "macos")]
    let spawn_res = Command::new("open").arg(trimmed).spawn();

    #[cfg(target_os = "windows")]
    let spawn_res = Command::new("cmd").args(["/C", "start", "", trimmed]).spawn();

    spawn_res
        .map(|_| ())
        .map_err(|e| format!("Não foi possível abrir o navegador: {e}"))
}

// =========================================================================
// YAML Frontmatter Parser / Writer & Folder Database Commands
// =========================================================================

fn unquote_yaml_value(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.len() >= 2 && trimmed.starts_with('"') && trimmed.ends_with('"') {
        let inner = &trimmed[1..trimmed.len() - 1];
        return inner
            .replace("\\\"", "\"")
            .replace("\\\\", "\\")
            .replace("\\n", "\n");
    }
    if trimmed.len() >= 2 && trimmed.starts_with('\'') && trimmed.ends_with('\'') {
        let inner = &trimmed[1..trimmed.len() - 1];
        return inner.replace("''", "'");
    }
    trimmed.to_string()
}

fn format_yaml_value(val: &str) -> String {
    let trimmed = val.trim();
    let needs_quotes = trimmed.is_empty()
        || trimmed != val
        || trimmed.contains(": ")
        || trimmed.contains('#')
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

/// Splits leading YAML frontmatter (`--- ... ---`) from the untouched Markdown body.
fn split_frontmatter(raw: &str) -> (bool, Vec<(String, String)>, &str) {
    let s = raw.strip_prefix('\u{feff}').unwrap_or(raw);
    let first_nl = match s.find('\n') {
        Some(idx) => idx,
        None => return (false, Vec::new(), raw),
    };
    let first_line = s[..first_nl].trim_end_matches('\r');
    if first_line != "---" {
        return (false, Vec::new(), raw);
    }

    let mut pos = first_nl + 1;
    let mut entries: Vec<(String, String)> = Vec::new();
    while pos <= s.len() {
        let rel_nl = s[pos..].find('\n');
        let line_end = match rel_nl {
            Some(off) => pos + off,
            None => s.len(),
        };
        let line = s[pos..line_end].trim_end_matches('\r');
        let next_pos = if rel_nl.is_some() { line_end + 1 } else { s.len() + 1 };

        if line == "---" || line == "..." {
            let body = if rel_nl.is_some() { &s[next_pos..] } else { "" };
            return (true, entries, body);
        }

        let trimmed = line.trim();
        if !trimmed.is_empty() && !trimmed.starts_with('#') {
            if let Some(colon_idx) = line.find(':') {
                let key = line[..colon_idx].trim().to_string();
                let val_raw = &line[colon_idx + 1..];
                if !key.is_empty() {
                    entries.push((key, unquote_yaml_value(val_raw)));
                }
            }
        }

        pos = next_pos;
    }

    (false, Vec::new(), raw)
}

fn upsert_frontmatter_key_in_content(raw: &str, key: &str, value: Option<&str>) -> String {
    let clean_key = key.trim();
    if clean_key.is_empty() {
        return raw.to_string();
    }

    let (had_fm, mut entries, body) = split_frontmatter(raw);
    let next_val = value.map(|v| v.trim()).filter(|v| !v.is_empty());

    let existing_idx = entries.iter().position(|(k, _)| k == clean_key);
    match (existing_idx, next_val) {
        (Some(idx), Some(v)) => {
            entries[idx].1 = v.to_string();
        }
        (Some(idx), None) => {
            entries.remove(idx);
        }
        (None, Some(v)) => {
            entries.push((clean_key.to_string(), v.to_string()));
        }
        (None, None) => {
            return raw.to_string();
        }
    }

    if entries.is_empty() {
        return if had_fm {
            body.trim_start_matches(['\r', '\n']).to_string()
        } else {
            raw.to_string()
        };
    }

    let mut out = String::from("---\n");
    for (k, v) in &entries {
        out.push_str(k);
        out.push_str(": ");
        out.push_str(&format_yaml_value(v));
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

fn is_markdown_file_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".md") || lower.ends_with(".markdown")
}

fn collect_vault_folders_recursive(dir: &Path, out: &mut Vec<String>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut subdirs: Vec<PathBuf> = entries
        .filter_map(|e| e.ok())
        .filter_map(|entry| {
            let p = entry.path();
            if !p.is_dir() {
                return None;
            }
            let name = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
            if name.starts_with('.') || name.eq_ignore_ascii_case("anexos") {
                return None;
            }
            Some(p)
        })
        .collect();
    subdirs.sort();
    for sub in subdirs {
        out.push(sub.to_string_lossy().to_string());
        collect_vault_folders_recursive(&sub, out);
    }
}

#[tauri::command]
fn list_vault_folders(root_path: String) -> Result<Vec<String>, String> {
    let root = PathBuf::from(root_path.trim());
    if !root.is_dir() {
        return Err("Pasta do cofre não encontrada.".to_string());
    }
    let mut folders = vec![root.to_string_lossy().to_string()];
    collect_vault_folders_recursive(&root, &mut folders);
    Ok(folders)
}

#[tauri::command]
fn query_folder_database(folder_path: String) -> Result<Vec<DatabaseRow>, String> {
    let dir = PathBuf::from(folder_path.trim());
    if !dir.is_dir() {
        return Err("Pasta selecionada não encontrada.".to_string());
    }

    let entries = fs::read_dir(&dir).map_err(|e| format!("Falha ao ler pasta: {e}"))?;
    let mut rows = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let name = path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_string();
        if name.starts_with('.') || !is_markdown_file_name(&name) {
            continue;
        }

        let content = fs::read_to_string(&path).unwrap_or_default();
        let (_, fm_entries, _) = split_frontmatter(&content);
        let mut properties: HashMap<String, String> = HashMap::new();
        for (k, v) in fm_entries {
            properties.insert(k, v);
        }

        let title = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or(&name)
            .to_string();

        let modified_at = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);

        rows.push(DatabaseRow {
            path: path.to_string_lossy().to_string(),
            name,
            title,
            properties,
            modified_at,
        });
    }

    rows.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));
    Ok(rows)
}

#[tauri::command]
fn update_note_frontmatter(
    index_state: State<'_, VaultIndexState>,
    file_path: String,
    key: String,
    value: Option<String>,
) -> Result<(), String> {
    let target = PathBuf::from(file_path.trim());
    if !target.is_file() {
        return Err("Arquivo da nota não encontrado.".to_string());
    }
    let current = fs::read_to_string(&target)
        .map_err(|e| format!("Falha ao ler nota: {e}"))?;
    let updated = upsert_frontmatter_key_in_content(&current, &key, value.as_deref());

    let tmp_name = format!(
        ".{}.tmp",
        target
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("note")
    );
    let tmp_path = target.with_file_name(tmp_name);
    fs::write(&tmp_path, updated).map_err(|e| format!("Falha ao gravar arquivo temporário: {e}"))?;
    fs::rename(&tmp_path, &target).map_err(|e| format!("Falha ao salvar frontmatter: {e}"))?;
    invalidate_vault_index(&index_state);
    Ok(())
}

#[tauri::command]
fn create_database_note(
    index_state: State<'_, VaultIndexState>,
    folder_path: String,
    title: String,
    initial_props: HashMap<String, String>,
) -> Result<FilePayload, String> {
    let dir = PathBuf::from(folder_path.trim());
    if !dir.is_dir() {
        return Err("Pasta do banco de dados não encontrada.".to_string());
    }

    let clean_title = sanitize_entry_name(&title);
    let base_title = if clean_title.is_empty() {
        "Nova nota".to_string()
    } else {
        clean_title
    };

    let mut counter: usize = 1;
    let target = loop {
        let candidate_name = if counter == 1 {
            format!("{base_title}.md")
        } else {
            format!("{base_title} {counter}.md")
        };
        let candidate = dir.join(&candidate_name);
        if !candidate.exists() {
            break candidate;
        }
        counter += 1;
    };

    let stem = target
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(&base_title)
        .to_string();

    let mut prop_pairs: Vec<(String, String)> = initial_props
        .into_iter()
        .map(|(k, v)| (k.trim().to_string(), v.trim().to_string()))
        .filter(|(k, v)| !k.is_empty() && !v.is_empty())
        .collect();
    prop_pairs.sort_by(|a, b| a.0.cmp(&b.0));

    let mut content = String::new();
    if !prop_pairs.is_empty() {
        content.push_str("---\n");
        for (k, v) in &prop_pairs {
            content.push_str(k);
            content.push_str(": ");
            content.push_str(&format_yaml_value(v));
            content.push('\n');
        }
        content.push_str("---\n\n");
    }
    content.push_str(&format!("# {stem}\n\n"));

    fs::write(&target, &content).map_err(|e| format!("Erro ao criar nota do banco: {e}"))?;
    invalidate_vault_index(&index_state);

    Ok(FilePayload {
        path: target.to_string_lossy().to_string(),
        name: file_name_from_path(&target),
        content,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_path = std::env::args().nth(1);

    tauri::Builder::default()
        .manage(CliFileState { initial_path })
        .manage(VaultIndexState::default())
        .manage(LinkCacheState(Mutex::new(load_link_cache())))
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
            fetch_link_preview,
            open_external_url,
            send_task_to_daijiro_tasks,
            query_folder_database,
            update_note_frontmatter,
            create_database_note,
            list_vault_folders,
            toggle_fullscreen,
            set_fullscreen,
            load_preferences,
            save_preferences,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Daijiro Ink");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_html_with_og_and_relative_image() {
        let base = url::Url::parse("https://www.example.com/posts/hello").unwrap();
        let html = r#"
          <html><head>
            <meta property="og:title" content="Guia &amp; Referência" />
            <meta property="og:description" content="Resumo &#39;completo&#39; do artigo." />
            <meta property="og:image" content="/assets/cover.png" />
            <meta property="og:site_name" content="Example Blog" />
            <title>Fallback Title</title>
          </head><body></body></html>
        "#;

        let p = parse_html_preview(base.as_str(), &base, html);
        assert_eq!(p.title, "Guia & Referência");
        assert_eq!(p.description, "Resumo 'completo' do artigo.");
        assert_eq!(p.image.as_deref(), Some("https://www.example.com/assets/cover.png"));
        assert_eq!(p.site_name.as_deref(), Some("Example Blog"));
        assert_eq!(p.domain, "example.com");
    }

    #[test]
    fn parse_html_without_image_falls_back_to_title_and_meta_desc() {
        let base = url::Url::parse("https://rust-lang.org/tools").unwrap();
        let html = r#"
          <html><head>
            <title>Ferramentas   Rust</title>
            <meta name='description' content='Documentação oficial sem imagem.' />
          </head></html>
        "#;

        let p = parse_html_preview(base.as_str(), &base, html);
        assert_eq!(p.title, "Ferramentas Rust");
        assert_eq!(p.description, "Documentação oficial sem imagem.");
        assert_eq!(p.image, None);
        assert_eq!(p.domain, "rust-lang.org");
    }

    #[test]
    fn link_cache_roundtrip_on_disk() {
        let mut dir = std::env::temp_dir();
        dir.push(format!("daijiro-ink-cache-test-{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let file = dir.join("link-cache.json");

        let mut map = HashMap::new();
        map.insert(
            "https://example.org".to_string(),
            LinkPreview {
                url: "https://example.org".to_string(),
                title: "Example".to_string(),
                description: "Cached".to_string(),
                image: Some("https://example.org/img.png".to_string()),
                site_name: None,
                domain: "example.org".to_string(),
                video_id: None,
            },
        );
        // Stale fallback and old YouTube entry without video_id must be purged on load
        map.insert(
            "https://broken.example".to_string(),
            LinkPreview {
                url: "https://broken.example".to_string(),
                title: "broken.example".to_string(),
                description: String::new(),
                image: None,
                site_name: None,
                domain: "broken.example".to_string(),
                video_id: None,
            },
        );
        map.insert(
            "https://youtu.be/dQw4w9WgXcQ".to_string(),
            LinkPreview {
                url: "https://youtu.be/dQw4w9WgXcQ".to_string(),
                title: "YouTube".to_string(),
                description: String::new(),
                image: None,
                site_name: None,
                domain: "youtu.be".to_string(),
                video_id: None,
            },
        );
        save_link_cache_to_path(&file, &map);
        let loaded = load_link_cache_from_path(&file);
        assert_eq!(loaded.len(), 1);
        assert!(loaded.contains_key("https://example.org"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn youtube_id_extraction_variants() {
        assert_eq!(
            extract_youtube_video_id(&url::Url::parse("https://youtu.be/dQw4w9WgXcQ?t=12").unwrap()).as_deref(),
            Some("dQw4w9WgXcQ")
        );
        assert_eq!(
            extract_youtube_video_id(&url::Url::parse("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1").unwrap()).as_deref(),
            Some("dQw4w9WgXcQ")
        );
        assert_eq!(
            extract_youtube_video_id(&url::Url::parse("https://youtube.com/shorts/AbCdEf12345").unwrap()).as_deref(),
            Some("AbCdEf12345")
        );
        assert_eq!(
            extract_youtube_video_id(&url::Url::parse("https://example.com/watch?v=dQw4w9WgXcQ").unwrap()),
            None
        );
    }

    #[test]
    fn youtube_oembed_parsing_with_fallback_thumb() {
        let json = r#"{"title":"Lo-fi Study Beats","author_name":"Daijiro Radio","thumbnail_url":null}"#;
        let p = parse_youtube_oembed("https://youtu.be/dQw4w9WgXcQ", "youtu.be".to_string(), "dQw4w9WgXcQ", json).unwrap();
        assert_eq!(p.title, "Lo-fi Study Beats");
        assert_eq!(p.description, "YouTube · Daijiro Radio");
        assert_eq!(p.image.as_deref(), Some("https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"));
        assert_eq!(p.video_id.as_deref(), Some("dQw4w9WgXcQ"));
    }

    #[test]
    fn sync_task_appends_and_persists_atomically() {
        let mut dir = std::env::temp_dir();
        dir.push(format!("daijiro_ink_sync_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let file = dir.join("daijiro_ink_sync.json");

        append_task_to_sync_path(
            &file,
            "  Revisar capítulo 2  ",
            "Rascunho",
            Some("/tmp/Rascunho.md".to_string()),
        )
        .unwrap();
        append_task_to_sync_path(&file, "Enviar rascunho", "Projeto", None).unwrap();

        let raw = fs::read_to_string(&file).unwrap();
        let parsed: DaijiroTasksSyncFile = serde_json::from_str(&raw).unwrap();
        assert_eq!(parsed.tasks.len(), 2);
        assert_eq!(parsed.tasks[0].text, "Revisar capítulo 2");
        assert_eq!(parsed.tasks[0].source_note, "Rascunho");
        assert_eq!(parsed.tasks[0].status, "pending");
        assert_eq!(parsed.tasks[1].text, "Enviar rascunho");
        assert!(parsed.tasks[1].source_path.is_none());
        assert!(!file.with_extension("json.tmp").exists());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn frontmatter_upsert_preserves_body_and_handles_remove() {
        let plain = "# Título\n\nCorpo com **Markdown** intacto.\n";
        let with_fm = upsert_frontmatter_key_in_content(plain, "status", Some("Em andamento"));
        assert!(with_fm.starts_with("---\nstatus: Em andamento\n---\n\n# Título"));

        let with_two = upsert_frontmatter_key_in_content(&with_fm, "data", Some("2026-12-18"));
        let updated = upsert_frontmatter_key_in_content(&with_two, "status", Some("Concluído: ok"));
        let (has_fm, entries, body) = split_frontmatter(&updated);
        assert!(has_fm);
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0], ("status".to_string(), "Concluído: ok".to_string()));
        assert_eq!(entries[1], ("data".to_string(), "2026-12-18".to_string()));
        assert_eq!(body.trim_start_matches('\n'), plain.trim_start_matches('\n'));

        let removed_one = upsert_frontmatter_key_in_content(&updated, "status", None);
        let removed_all = upsert_frontmatter_key_in_content(&removed_one, "data", Some(""));
        assert_eq!(removed_all, plain);
    }

    #[test]
    fn query_folder_database_reads_notes_and_ignores_hidden_or_anexos() {
        let mut dir = std::env::temp_dir();
        dir.push(format!("daijiro_ink_db_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("anexos")).unwrap();
        fs::create_dir_all(dir.join(".obsidian")).unwrap();

        fs::write(
            dir.join("Nota A.md"),
            "---\nstatus: Ideia\nfeito: false\n---\n\n# Nota A\n",
        )
        .unwrap();
        fs::write(dir.join("Nota B.md"), "# Sem frontmatter\n").unwrap();
        fs::write(dir.join(".oculta.md"), "---\nstatus: Oculto\n---\n").unwrap();

        let rows = query_folder_database(dir.to_string_lossy().to_string()).unwrap();
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].title, "Nota A");
        assert_eq!(rows[0].properties.get("status").map(String::as_str), Some("Ideia"));
        assert_eq!(rows[0].properties.get("feito").map(String::as_str), Some("false"));
        assert_eq!(rows[1].title, "Nota B");
        assert!(rows[1].properties.is_empty());

        let folders = list_vault_folders(dir.to_string_lossy().to_string()).unwrap();
        assert_eq!(folders.len(), 1);

        let _ = fs::remove_dir_all(&dir);
    }
}
