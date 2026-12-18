import "./style.css";
import { DaijiroSound } from "./sound.js";
import { DaijiroCompanion } from "./daijiro.js";
import { DaijiroMarkdown } from "./markdown.js";
import { DaijiroGraph } from "./graph.js";
import { DaijiroPomodoro } from "./pomodoro.js";
import { createEditor } from "./editor.js";
import { parseFrontmatter, serializeFrontmatter } from "./frontmatter.js";
import { createDatabaseEngine } from "./database-engine.js";

(() => {
  const isTauri = Boolean(window.__TAURI__ && window.__TAURI__.core);
  const invoke = isTauri ? window.__TAURI__.core.invoke : null;
  const convertFileSrc = isTauri && window.__TAURI__.core.convertFileSrc
    ? window.__TAURI__.core.convertFileSrc
    : null;

  const FONTS = {
    literata: "Literata",
    inter: "Inter",
    mono: "Mono",
    pixelify: "Pixelify",
    vt323: "VT323",
    dotgothic: "DotGothic",
    jersey: "Jersey 10",
    silkscreen: "Silkscreen",
    pressstart: "Press Start",
  };

  const THEMES = [
    {
      id: "charcoal",
      label: "Carvão (escuro aconchegante)",
      icon: '<path d="M13.5 9.8A5.8 5.8 0 0 1 6.2 2.5a5.8 5.8 0 1 0 7.3 7.3Z"/>',
    },
    {
      id: "paper",
      label: "Papel (claro suave E-Ink)",
      icon: '<circle cx="8" cy="8" r="3"/><path d="M8 1.8v1.4M8 12.8v1.4M1.8 8h1.4M12.8 8h1.4M3.6 3.6l1 1M11.4 11.4l1 1M12.4 3.6l-1 1M4.6 11.4l-1 1"/>',
    },
    {
      id: "midnight",
      label: "Meia-noite (baixo brilho)",
      icon: '<path d="M10.5 2.5a5.5 5.5 0 1 0 3 9.7A4.6 4.6 0 0 1 10.5 2.5Z"/><path d="M12.8 3.2v2M11.8 4.2h2"/>',
    },
  ];
  const THEME_KEY = "daijiro-ink-theme";
  const AUTOSAVE_KEY = "daijiro-ink-autosave";
  const AUTO_SAVE_DELAY_MS = 1500;

  function clearLocalDraft() {
    try {
      localStorage.removeItem(AUTOSAVE_KEY);
    } catch (_) {}
  }

  // DOM Elements
  const editorHost = document.getElementById("editor-host");
  const noteTitleInput = document.getElementById("note-title-input");
  const btnAddFirstProp = document.getElementById("btn-add-first-prop");
  const notePropsPanel = document.getElementById("note-properties-panel");
  const btnPropsToggle = document.getElementById("btn-props-toggle");
  const propsCountBadge = document.getElementById("props-count-badge");
  const propsListEl = document.getElementById("note-props-list");
  const btnPropAdd = document.getElementById("btn-prop-add");
  const selectionMenu = document.getElementById("selection-menu");
  const selectionButtons = Array.from(document.querySelectorAll("#selection-menu .sel-btn"));
  const workspace = document.getElementById("workspace");
  const docTitleEl = document.getElementById("doc-title");
  const docTitleBtn = document.getElementById("doc-title-btn");
  const dirtyDot = document.getElementById("dirty-dot");
  const saveIndicator = document.getElementById("save-indicator");
  const toastEl = document.getElementById("toast");

  const btnSidebar = document.getElementById("btn-sidebar");
  const btnGraph = document.getElementById("btn-graph");
  const btnRawMode = document.getElementById("btn-raw-mode");
  const pomoMenuWrap = document.getElementById("pomo-menu-wrap");
  const btnPomodoro = document.getElementById("btn-pomodoro");
  const pomoPopover = document.getElementById("pomo-popover");
  const editorToolbar = document.getElementById("editor-toolbar");
  const toolbarButtons = Array.from(document.querySelectorAll("#editor-toolbar .tb-btn"));
  const fileMenuWrap = document.getElementById("file-menu-wrap");
  const btnFileMenu = document.getElementById("btn-file-menu");
  const fileDropdown = document.getElementById("file-dropdown");
  const btnQuickSwitcher = document.getElementById("btn-quick-switcher");
  const btnGlobalSearch = document.getElementById("btn-global-search");
  const btnNew = document.getElementById("btn-new");
  const btnOpen = document.getElementById("btn-open");
  const btnSave = document.getElementById("btn-save");
  const btnSaveAs = document.getElementById("btn-save-as");
  const btnExport = document.getElementById("btn-export");
  const btnFocus = document.getElementById("btn-focus");
  const btnExitFocus = document.getElementById("btn-exit-focus");
  const modesMenuWrap = document.getElementById("modes-menu-wrap");
  const btnModesMenu = document.getElementById("btn-modes-menu");
  const modesDropdown = document.getElementById("modes-dropdown");
  const modesActiveDot = document.getElementById("modes-active-dot");
  const btnTypewriter = document.getElementById("btn-typewriter");
  const btnHemingway = document.getElementById("btn-hemingway");
  const btnWidthMode = document.getElementById("btn-width-mode");
  const widthModeBadge = document.getElementById("width-mode-badge");
  const btnToggleToolbar = document.getElementById("btn-toggle-toolbar");
  const btnTogglePomodoro = document.getElementById("btn-toggle-pomodoro");
  const btnFontMenu = document.getElementById("btn-font-menu");
  const fontLabel = document.getElementById("font-label");
  const fontDropdown = document.getElementById("font-dropdown");
  const fontMenuWrap = document.getElementById("font-menu-wrap");
  const fontOptions = Array.from(document.querySelectorAll(".font-option"));
  const btnTheme = document.getElementById("btn-theme");
  const themeIco = document.getElementById("theme-ico");
  const btnSound = document.getElementById("btn-sound");
  const btnFullscreen = document.getElementById("btn-fullscreen");
  const btnFontDec = document.getElementById("btn-font-dec");
  const btnFontInc = document.getElementById("btn-font-inc");
  const statZoom = document.getElementById("stat-zoom");

  // Vault Sidebar & Dockable Layout Elements
  const mainBody = document.getElementById("main-body");
  const vaultSidebar = document.getElementById("vault-sidebar");
  const sidebarResizer = document.getElementById("sidebar-resizer");
  const vaultNameEl = document.getElementById("vault-name");
  const vaultTreeEl = document.getElementById("vault-tree");
  const vaultSearch = document.getElementById("vault-search");
  const btnVaultDock = document.getElementById("btn-vault-dock");
  const btnVaultOpen = document.getElementById("btn-vault-open");
  const btnVaultNewNote = document.getElementById("btn-vault-new-note");
  const btnVaultNewDir = document.getElementById("btn-vault-new-dir");
  const btnVaultRefresh = document.getElementById("btn-vault-refresh");
  const btnVaultTabFiles = document.getElementById("btn-vault-tab-files");
  const btnVaultTabSearch = document.getElementById("btn-vault-tab-search");
  const vaultFilesPanel = document.getElementById("vault-files-panel");
  const vaultSearchPanel = document.getElementById("vault-search-panel");
  const vaultContentSearch = document.getElementById("vault-content-search");
  const vaultSearchResults = document.getElementById("vault-search-results");

  // Quick Switcher, Move Modal & Context Menu
  const quickSwitcherOverlay = document.getElementById("quick-switcher-overlay");
  const qsInput = document.getElementById("qs-input");
  const qsList = document.getElementById("qs-list");
  const moveModalOverlay = document.getElementById("move-modal-overlay");
  const moveModalTitle = document.getElementById("move-modal-title");
  const moveFolderList = document.getElementById("move-folder-list");
  const btnMoveClose = document.getElementById("btn-move-close");
  const vaultContextMenu = document.getElementById("vault-context-menu");

  // Reusable Daijiro Desk Dialog Modal
  const daijiroDialogOverlay = document.getElementById("daijiro-dialog-overlay");
  const daijiroDialogTitle = document.getElementById("daijiro-dialog-title");
  const daijiroDialogMessage = document.getElementById("daijiro-dialog-message");
  const daijiroDialogInput = document.getElementById("daijiro-dialog-input");
  const daijiroDialogCancel = document.getElementById("daijiro-dialog-cancel");
  const daijiroDialogConfirm = document.getElementById("daijiro-dialog-confirm");

  // Graph Overlay Elements
  const graphOverlay = document.getElementById("graph-overlay");
  const graphCanvas = document.getElementById("graph-canvas");
  const graphStats = document.getElementById("graph-stats");
  const btnGraphGlobal = document.getElementById("btn-graph-global");
  const btnGraphLocal = document.getElementById("btn-graph-local");
  const btnGraphDepth = document.getElementById("btn-graph-depth");
  const btnGraphRefresh = document.getElementById("btn-graph-refresh");
  const btnGraphClose = document.getElementById("btn-graph-close");

  // Daijiro Footer & Companion Popover Elements
  const daijiroBtn = document.getElementById("daijiro-btn");
  const daijiroCanvas = document.getElementById("daijiro-canvas");
  const daijiroStageCanvas = document.getElementById("daijiro-stage-canvas");
  const daijiroMood = document.getElementById("daijiro-mood");
  const daijiroCardMood = document.getElementById("daijiro-card-mood");
  const daijiroBubble = document.getElementById("daijiro-bubble");
  const daijiroLiveDot = document.getElementById("daijiro-live-dot");
  const daijiroPetCount = document.getElementById("daijiro-pet-count");
  const btnDaijiroCard = document.getElementById("btn-daijiro-card");
  const daijiroPopover = document.getElementById("daijiro-popover");
  const btnDaijiroClose = document.getElementById("btn-daijiro-close");
  const btnDaijiroPet = document.getElementById("btn-daijiro-pet");
  const btnDaijiroSip = document.getElementById("btn-daijiro-sip");
  const btnDaijiroSnack = document.getElementById("btn-daijiro-snack");
  const browserFileInput = document.getElementById("browser-file-input");

  const pillFocus = document.getElementById("pill-focus");
  const pillTypewriter = document.getElementById("pill-typewriter");
  const pillHemingway = document.getElementById("pill-hemingway");
  const statWords = document.getElementById("stat-words");
  const statChars = document.getElementById("stat-chars");
  const statRead = document.getElementById("stat-read");

  // App State
  const state = {
    path: null,
    name: "Sem título.md",
    dirty: false,
    sound_enabled: true,
    focus_mode: false,
    hemingway_mode: false,
    typewriter_mode: false,
    view_mode: "editor",
    font_size: 19,
    font_family: "literata",
    editor_width: "normal",
    raw_markdown: false,
    show_toolbar: true,
    show_pomodoro: true,
    pomodoro_hide_numbers: false,
    theme: "charcoal",
    fullscreen: false,
    vault_path: null,
    sidebar_open: false,
    vault_tree: [],
    collapsed_dirs: new Set(),
    frontmatter: [],
    properties_collapsed: false,
  };

  let typingZenTimer = null;
  let toastTimer = null;
  let savePrefsTimer = null;
  let autoSaveTimer = null;
  let saveIndicatorTimer = null;
  let enterPulseTimer = null;
  let wheelZoomAccum = 0;
  let lastWordCount = 0;
  let titleCommitInFlight = false;

  // ---------- CodeMirror 6 Instance + Live Preview + [[ Autocomplete ----------
  function resolveImageSrc(src) {
    if (!src) return "";
    if (/^(https?:|data:|blob:|asset:)/i.test(src)) return src;
    if (state.vault_path && convertFileSrc) {
      const base = state.vault_path.replace(/[\\/]+$/, "");
      const rel = src.replace(/^[./]+/, "");
      return convertFileSrc(`${base}/${rel}`);
    }
    return src;
  }

  function getVaultNoteCompletions() {
    if (!state.vault_path) return [];
    const notes = flattenNotes(state.vault_tree);
    return notes.map((n) => {
      const label = n.name.replace(/\.(md|markdown|txt)$/i, "");
      let folder = "";
      if (state.vault_path && n.path.startsWith(state.vault_path)) {
        const rel = n.path.slice(state.vault_path.length).replace(/^[\\/]+/, "");
        const parts = rel.split(/[\\/]/);
        if (parts.length > 1) folder = parts.slice(0, -1).join("/");
      }
      return { label, path: n.path, folder };
    });
  }

  async function fetchLinkPreview(url) {
    let domain = url;
    try {
      domain = new URL(url).hostname.replace(/^www\./, "") || url;
    } catch (_) {}
    if (!invoke) {
      return { url, title: domain, description: "", image: null, domain, video_id: null };
    }
    try {
      return await invoke("fetch_link_preview", { url });
    } catch (_) {
      return { url, title: domain, description: "", image: null, domain, video_id: null };
    }
  }

  async function openExternalUrl(url) {
    if (!url) return;
    if (invoke) {
      try {
        await invoke("open_external_url", { url });
      } catch (err) {
        showToast(String(err));
      }
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function sendTextToDaijiroTasks(rawText) {
    const text = String(rawText || "").trim();
    if (!text) {
      showToast("Selecione um texto ou posicione o cursor em uma tarefa");
      return;
    }
    if (!invoke) {
      showToast("Tarefa enviada para o Daijiro Tasks");
      return;
    }
    try {
      await invoke("send_task_to_daijiro_tasks", {
        text,
        sourceNote: stripNoteExtension(state.name) || "Sem título",
        sourcePath: state.path || null,
      });
      DaijiroSound.playPet();
      showToast("Tarefa enviada para o Daijiro Tasks");
    } catch (err) {
      showToast(String(err));
    }
  }

  function updateFormatActiveStates(activeMap) {
    if (!activeMap) return;
    toolbarButtons.forEach((btn) => {
      const key = btn.dataset.tb;
      if (!key || key === "sendTask" || key === "wikilink" || key === "image") return;
      btn.classList.toggle("active", Boolean(activeMap[key]));
    });
    selectionButtons.forEach((btn) => {
      const key = btn.dataset.sel;
      if (!key || key === "sendTask" || key === "wikilink") return;
      const mappedKey = key === "code" ? "inlineCode" : key;
      btn.classList.toggle("active", Boolean(activeMap[mappedKey]));
    });
  }

  const databaseEngine = createDatabaseEngine({ invoke });

  const cmEditor = createEditor(editorHost, {
    onDocChange(text) {
      state.dirty = true;
      updateTitle();
      updateStats(text);
      enterTypingZen();
      daijiroOnType();
      if (!state.path) {
        try {
          localStorage.setItem(AUTOSAVE_KEY, serializeFrontmatter(state.frontmatter, text));
        } catch (_) {}
      }
      scheduleAutoSave();
    },
    onCursorChange() {
      // Typewriter centering is handled inside editor.js
    },
    onSelectionChange(info) {
      updateSelectionMenu(info);
    },
    onFormatStateChange(activeMap) {
      updateFormatActiveStates(activeMap);
    },
    onSendBlockToTasks(text) {
      sendTextToDaijiroTasks(text);
    },
    onEnter() {
      DaijiroSound.playEnter();
      daijiroOnEnter();
      cmEditor.view.dom.classList.add("enter-pulse");
      clearTimeout(enterPulseTimer);
      enterPulseTimer = setTimeout(() => {
        cmEditor.view.dom.classList.remove("enter-pulse");
      }, 170);
    },
    onBlock() {
      DaijiroSound.playBlock();
      DaijiroCompanion.onBlock();
      pillHemingway.classList.remove("nudge");
      void pillHemingway.offsetWidth;
      pillHemingway.classList.add("nudge");
    },
    onOpenWikilink(target) {
      openOrCreateWikilink(target);
    },
    onToggleTask() {
      DaijiroSound.playPet();
    },
    resolveImageSrc,
    fetchLinkPreview,
    onOpenExternalUrl: openExternalUrl,
    getVaultNoteCompletions,
    onRequestImage() {
      handleToolbarAction("image");
    },
    onRequestDatabase() {
      handleToolbarAction("database");
    },
    onRequestLinkUrl(defaultValue) {
      return showInputDialog({
        title: "Inserir link",
        placeholder: "https://...",
        defaultValue: defaultValue || "https://",
        confirmLabel: "Aplicar",
      });
    },
    databaseEngine,
    getVaultPath: () => state.vault_path,
    getCurrentOpenNotePath: () => state.path,
    onOpenNotePath: (filePath) => openVaultNotePath(filePath),
    async onRenameNotePath(notePath, nextName) {
      if (!invoke || !state.vault_path) return null;
      const clean = sanitizeFileName(nextName);
      if (!clean) return null;
      if (state.dirty && state.path === notePath) {
        await saveDocument(false, true);
      }
      try {
        const res = await invoke("rename_vault_entry", {
          vaultPath: state.vault_path,
          oldPath: notePath,
          newName: clean,
        });
        if (state.path === res.old_path) {
          state.path = res.new_path;
          state.name = res.new_name;
          if (noteTitleInput) noteTitleInput.value = stripNoteExtension(state.name);
          clearLocalDraft();
          updateTitle();
          persistPrefsNow();
        }
        await refreshVault(false);
        return res;
      } catch (err) {
        showToast(String(err));
        return null;
      }
    },
    async onDeleteNotePath(notePath) {
      if (!invoke || !state.vault_path || !notePath) return false;
      try {
        await invoke("delete_vault_entry", {
          vaultPath: state.vault_path,
          targetPath: notePath,
        });
        if (state.path === notePath) {
          state.path = null;
          state.dirty = true;
          updateTitle();
          persistPrefsNow();
        }
        await refreshVault(false);
        showToast("Arquivo .md excluído");
        return true;
      } catch (err) {
        showToast(String(err));
        return false;
      }
    },
    showInputDialog,
    showConfirmDialog,
    showChoiceDialog,
    onVaultChanged: () => refreshVault(false),
    onToast: showToast,
  });

  // ---------- Selection Bubble Menu ----------
  function hideSelectionMenu() {
    if (selectionMenu) selectionMenu.classList.add("hidden");
  }

  function updateSelectionMenu(info) {
    if (!selectionMenu) return;
    if (
      !info ||
      (!info.rect && (!info.start || !info.end)) ||
      (daijiroDialogOverlay && !daijiroDialogOverlay.classList.contains("hidden")) ||
      (quickSwitcherOverlay && !quickSwitcherOverlay.classList.contains("hidden")) ||
      (moveModalOverlay && !moveModalOverlay.classList.contains("hidden")) ||
      (graphOverlay && !graphOverlay.classList.contains("hidden"))
    ) {
      hideSelectionMenu();
      return;
    }

    const selBox = info.rect || {
      top: Math.min(info.start.top, info.end.top),
      bottom: Math.max(info.start.bottom, info.end.bottom),
      left: Math.min(info.start.left, info.end.left),
      right: Math.max(info.start.right, info.end.right),
    };

    selectionMenu.classList.remove("hidden");
    const rect = selectionMenu.getBoundingClientRect();
    const midX = (selBox.left + selBox.right) / 2;

    let left = midX - rect.width / 2;
    left = Math.max(10, Math.min(window.innerWidth - rect.width - 10, left));

    let top = selBox.top - rect.height - 10;
    if (top < 10) {
      top = selBox.bottom + 10;
    }
    top = Math.min(window.innerHeight - rect.height - 10, Math.max(10, top));

    selectionMenu.style.left = `${Math.round(left)}px`;
    selectionMenu.style.top = `${Math.round(top)}px`;
  }

  // ---------- Reusable Daijiro Desk Modals (Zero Native Prompt/Confirm) ----------
  let activeDialogCleanup = null;

  function openDaijiroDialog({
    mode = "confirm",
    title = "",
    message = "",
    placeholder = "",
    defaultValue = "",
    confirmLabel = "Confirmar",
    cancelLabel = "Cancelar",
    danger = false,
  }) {
    if (!daijiroDialogOverlay) {
      return Promise.resolve(mode === "input" ? null : false);
    }
    if (activeDialogCleanup) {
      activeDialogCleanup(mode === "input" ? null : false);
    }
    closeAllMenus();
    hideSelectionMenu();

    return new Promise((resolve) => {
      let settled = false;
      daijiroDialogTitle.textContent = title;

      if (message) {
        daijiroDialogMessage.textContent = message;
        daijiroDialogMessage.classList.remove("hidden");
      } else {
        daijiroDialogMessage.textContent = "";
        daijiroDialogMessage.classList.add("hidden");
      }

      if (mode === "input") {
        daijiroDialogInput.value = defaultValue || "";
        daijiroDialogInput.placeholder = placeholder || "";
        daijiroDialogInput.classList.remove("hidden");
      } else {
        daijiroDialogInput.value = "";
        daijiroDialogInput.classList.add("hidden");
      }

      daijiroDialogCancel.textContent = cancelLabel;
      daijiroDialogConfirm.textContent = confirmLabel;
      daijiroDialogConfirm.classList.toggle("danger", Boolean(danger));
      daijiroDialogConfirm.classList.toggle("primary", !danger);

      const finish = (value) => {
        if (settled) return;
        settled = true;
        activeDialogCleanup = null;
        daijiroDialogOverlay.classList.add("hidden");
        daijiroDialogOverlay.removeEventListener("click", onOverlayClick);
        daijiroDialogCancel.removeEventListener("click", onCancel);
        daijiroDialogConfirm.removeEventListener("click", onConfirm);
        document.removeEventListener("keydown", onKeyDown, true);
        resolve(value);
      };

      const onCancel = () => finish(mode === "input" ? null : false);
      const onConfirm = () => {
        if (mode === "input") {
          finish(daijiroDialogInput.value);
        } else {
          finish(true);
        }
      };
      const onOverlayClick = (e) => {
        if (e.target === daijiroDialogOverlay) onCancel();
      };
      const onKeyDown = (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        } else if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          onConfirm();
        }
      };

      activeDialogCleanup = finish;
      daijiroDialogOverlay.addEventListener("click", onOverlayClick);
      daijiroDialogCancel.addEventListener("click", onCancel);
      daijiroDialogConfirm.addEventListener("click", onConfirm);
      document.addEventListener("keydown", onKeyDown, true);
      daijiroDialogOverlay.classList.remove("hidden");

      requestAnimationFrame(() => {
        if (mode === "input") {
          daijiroDialogInput.focus();
          daijiroDialogInput.select();
        } else {
          daijiroDialogConfirm.focus();
        }
      });
    });
  }

  function showInputDialog(opts) {
    return openDaijiroDialog({ ...opts, mode: "input" });
  }

  function showConfirmDialog(opts) {
    return openDaijiroDialog({ ...opts, mode: "confirm" });
  }

  function showChoiceDialog({ title = "", message = "", choices = [] }) {
    closeAllMenus();
    hideSelectionMenu();
    return new Promise((resolve) => {
      const overlay = document.createElement("div");
      overlay.className = "daijiro-dialog-overlay";
      const card = document.createElement("div");
      card.className = "daijiro-dialog-card";

      const h3 = document.createElement("h3");
      h3.className = "daijiro-dialog-title";
      h3.textContent = title;
      card.appendChild(h3);

      if (message) {
        const p = document.createElement("p");
        p.className = "daijiro-dialog-message";
        p.textContent = message;
        card.appendChild(p);
      }

      const list = document.createElement("div");
      list.className = "db-choice-list";
      const finish = (val) => {
        document.removeEventListener("keydown", onEsc, true);
        overlay.remove();
        resolve(val);
      };
      const onEsc = (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finish(null);
        }
      };

      choices.forEach((ch) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `daijiro-dialog-btn ${ch.danger ? "danger" : "primary"}`;
        b.textContent = ch.label;
        b.addEventListener("click", () => finish(ch.id));
        list.appendChild(b);
      });

      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "daijiro-dialog-btn";
      cancel.textContent = "Cancelar";
      cancel.addEventListener("click", () => finish(null));
      list.appendChild(cancel);

      card.appendChild(list);
      overlay.appendChild(card);
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) finish(null);
      });
      document.addEventListener("keydown", onEsc, true);
      document.body.appendChild(overlay);
    });
  }

  function showDatabaseTemplateDialog() {
    closeAllMenus();
    hideSelectionMenu();
    return new Promise((resolve) => {
      const overlay = document.createElement("div");
      overlay.className = "daijiro-dialog-overlay";
      const card = document.createElement("div");
      card.className = "daijiro-dialog-card db-tpl-card";

      const h3 = document.createElement("h3");
      h3.className = "daijiro-dialog-title";
      h3.textContent = "Novo Banco de Dados";
      card.appendChild(h3);

      const p = document.createElement("p");
      p.className = "daijiro-dialog-message";
      p.textContent = "Escolha um modelo inicial. Você poderá alterar colunas e fontes a qualquer momento.";
      card.appendChild(p);

      const grid = document.createElement("div");
      grid.className = "db-tpl-grid";

      const finish = (tpl) => {
        document.removeEventListener("keydown", onEsc, true);
        overlay.remove();
        resolve(tpl);
      };
      const onEsc = (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finish(null);
        }
      };

      const templates = [
        {
          id: "blank",
          title: "Em branco",
          desc: "Apenas coluna Nome (+ Coluna livre)",
        },
        {
          id: "notes",
          title: "Notas",
          desc: "Nome, Categoria, Tags, Data, Link",
        },
        {
          id: "tasks",
          title: "Tarefas",
          desc: "Nome, Feito, Status, Prazo",
        },
      ];

      templates.forEach((t) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "db-tpl-option";
        const st = document.createElement("strong");
        st.textContent = t.title;
        const sm = document.createElement("span");
        sm.textContent = t.desc;
        btn.appendChild(st);
        btn.appendChild(sm);
        btn.addEventListener("click", () => finish(t.id));
        grid.appendChild(btn);
      });

      const acts = document.createElement("div");
      acts.className = "daijiro-dialog-actions";
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "daijiro-dialog-btn";
      cancel.textContent = "Cancelar";
      cancel.addEventListener("click", () => finish(null));
      acts.appendChild(cancel);

      card.appendChild(grid);
      card.appendChild(acts);
      overlay.appendChild(card);
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) finish(null);
      });
      document.addEventListener("keydown", onEsc, true);
      document.body.appendChild(overlay);
    });
  }

  // ---------- Toast & Save Indicator ----------
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2000);
  }

  function flashSavedIndicator() {
    if (!saveIndicator) return;
    saveIndicator.classList.remove("hidden");
    clearTimeout(saveIndicatorTimer);
    saveIndicatorTimer = setTimeout(() => {
      saveIndicator.classList.add("hidden");
    }, 2400);
  }

  // ---------- Dropdown & Popover Helpers ----------
  function closeAllMenus(except = null) {
    const menus = [
      { panel: fileDropdown, btn: btnFileMenu },
      { panel: modesDropdown, btn: btnModesMenu },
      { panel: fontDropdown, btn: btnFontMenu },
      { panel: pomoPopover, btn: btnPomodoro },
    ];
    for (const m of menus) {
      if (m.panel && m.panel !== except) {
        m.panel.classList.add("hidden");
        if (m.btn) m.btn.setAttribute("aria-expanded", "false");
      }
    }
    if (daijiroPopover && daijiroPopover !== except) {
      daijiroPopover.classList.add("hidden");
      if (btnDaijiroCard) btnDaijiroCard.classList.remove("open");
    }
    if (vaultContextMenu && vaultContextMenu !== except) {
      vaultContextMenu.classList.add("hidden");
    }
    hideSelectionMenu();
  }

  function toggleMenu(panel, btn) {
    if (!panel) return;
    const willOpen = panel.classList.contains("hidden");
    closeAllMenus(willOpen ? panel : null);
    panel.classList.toggle("hidden", !willOpen);
    if (btn) btn.setAttribute("aria-expanded", String(willOpen));
  }

  // ---------- Comfort Theme Switcher ----------
  function loadThemePref() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved && THEMES.some((t) => t.id === saved)) {
        state.theme = saved;
      }
    } catch (_) {}
  }

  function applyTheme(announce = false) {
    THEMES.forEach((t) => document.body.classList.remove(`theme-${t.id}`));
    document.body.classList.add(`theme-${state.theme}`);
    const current = THEMES.find((t) => t.id === state.theme) || THEMES[0];
    if (themeIco) themeIco.innerHTML = current.icon;
    if (btnTheme) btnTheme.title = `Tema atual: ${current.label} (clique para alternar)`;
    DaijiroCompanion.setTheme(state.theme);
    if (announce) {
      scheduleSavePrefs();
      showToast(`Tema: ${current.label}`);
    }
  }

  function cycleTheme() {
    const idx = THEMES.findIndex((t) => t.id === state.theme);
    state.theme = THEMES[(idx + 1) % THEMES.length].id;
    try {
      localStorage.setItem(THEME_KEY, state.theme);
    } catch (_) {}
    applyTheme(true);
  }

  // ---------- Living Daijiro Reactions ----------
  function hopDaijiro() {
    if (!daijiroBtn) return;
    daijiroBtn.classList.remove("hop");
    void daijiroBtn.offsetWidth;
    daijiroBtn.classList.add("hop");
  }

  function daijiroOnType() {
    DaijiroCompanion.onType(lastWordCount);
  }

  function daijiroOnEnter() {
    hopDaijiro();
    DaijiroCompanion.onEnter();
  }

  function daijiroOnPet() {
    hopDaijiro();
    DaijiroCompanion.onPet();
  }

  // ---------- Preferences Persistence ----------
  function buildPrefsPayload() {
    return {
      sound_enabled: state.sound_enabled,
      focus_mode: state.focus_mode,
      hemingway_mode: state.hemingway_mode,
      typewriter_mode: state.typewriter_mode,
      view_mode: state.view_mode,
      font_size: state.font_size,
      font_family: state.font_family,
      editor_width: state.editor_width,
      raw_markdown: state.raw_markdown,
      show_toolbar: state.show_toolbar,
      show_pomodoro: state.show_pomodoro,
      pomodoro_hide_numbers: state.pomodoro_hide_numbers,
      theme: state.theme,
      last_path: state.path,
      vault_path: state.vault_path,
      sidebar_open: state.sidebar_open,
    };
  }

  function persistPrefsNow() {
    clearTimeout(savePrefsTimer);
    savePrefsTimer = null;
    const payload = buildPrefsPayload();
    try {
      localStorage.setItem("daijiro-ink-prefs", JSON.stringify(payload));
    } catch (_) {}
    if (invoke) {
      return invoke("save_preferences", { prefs: payload }).catch(() => {});
    }
    return Promise.resolve();
  }

  function scheduleSavePrefs() {
    clearTimeout(savePrefsTimer);
    savePrefsTimer = setTimeout(() => {
      persistPrefsNow();
    }, 250);
  }

  async function loadInitialPrefs() {
    let prefs = null;
    if (invoke) {
      try {
        prefs = await invoke("load_preferences");
      } catch (_) {}
    }
    if (!prefs) {
      try {
        const raw = localStorage.getItem("daijiro-ink-prefs");
        if (raw) prefs = JSON.parse(raw);
      } catch (_) {}
    }
    if (prefs) {
      state.sound_enabled = prefs.sound_enabled !== false;
      state.focus_mode = Boolean(prefs.focus_mode);
      state.hemingway_mode = Boolean(prefs.hemingway_mode);
      state.typewriter_mode = Boolean(prefs.typewriter_mode);
      state.view_mode = "editor";
      state.font_size = Math.min(36, Math.max(12, Number(prefs.font_size) || 19));
      if (prefs.font_family && FONTS[prefs.font_family]) {
        state.font_family = prefs.font_family;
      }
      state.editor_width = prefs.editor_width === "wide" ? "wide" : "normal";
      state.raw_markdown = Boolean(prefs.raw_markdown);
      state.show_toolbar = prefs.show_toolbar !== false;
      state.show_pomodoro = prefs.show_pomodoro !== false;
      state.pomodoro_hide_numbers = Boolean(prefs.pomodoro_hide_numbers);
      if (prefs.theme && THEMES.some((t) => t.id === prefs.theme)) {
        state.theme = prefs.theme;
      }
      state.vault_path = prefs.vault_path || null;
      state.sidebar_open = Boolean(prefs.sidebar_open);
    }
    applyTheme(false);
    applyUIState();
    return prefs;
  }

  function applyUIState() {
    DaijiroSound.setEnabled(state.sound_enabled);
    btnSound.classList.toggle("active", state.sound_enabled);

    // Focus Mode always ensures the editor is active (never stuck on preview/pomodoro)
    if (state.focus_mode && state.view_mode !== "editor") {
      state.view_mode = "editor";
    }

    cmEditor.setRawMode(state.raw_markdown);
    if (btnRawMode) {
      btnRawMode.classList.toggle("active", state.raw_markdown);
      btnRawMode.title = state.raw_markdown
        ? "Modo Markdown cru ativo (clique para Live Preview)"
        : "Alternar entre Live Preview e Markdown cru (Ctrl+Shift+M)";
    }

    document.body.classList.toggle("focus-mode-on", state.focus_mode);
    btnFocus.classList.toggle("active", state.focus_mode);
    pillFocus.classList.toggle("hidden", !state.focus_mode);

    cmEditor.setTypewriter(state.typewriter_mode);
    btnTypewriter.classList.toggle("active", state.typewriter_mode);
    btnTypewriter.setAttribute("aria-checked", String(state.typewriter_mode));
    pillTypewriter.classList.toggle("hidden", !state.typewriter_mode);

    cmEditor.setHemingway(state.hemingway_mode);
    btnHemingway.classList.toggle("active", state.hemingway_mode);
    btnHemingway.setAttribute("aria-checked", String(state.hemingway_mode));
    pillHemingway.classList.toggle("hidden", !state.hemingway_mode);

    document.body.classList.toggle("width-wide", state.editor_width === "wide");
    if (widthModeBadge) {
      widthModeBadge.textContent = state.editor_width === "wide" ? "Ampla" : "Normal";
    }

    if (editorToolbar) {
      editorToolbar.classList.toggle("hidden", !state.show_toolbar);
    }
    if (btnToggleToolbar) {
      btnToggleToolbar.classList.toggle("active", state.show_toolbar);
      btnToggleToolbar.setAttribute("aria-checked", String(state.show_toolbar));
    }

    if (pomoMenuWrap) {
      pomoMenuWrap.classList.toggle("hidden", !state.show_pomodoro);
    }
    if (btnTogglePomodoro) {
      btnTogglePomodoro.classList.toggle("active", state.show_pomodoro);
      btnTogglePomodoro.setAttribute("aria-checked", String(state.show_pomodoro));
    }

    DaijiroPomodoro.setHideNumbers(state.pomodoro_hide_numbers);

    if (modesActiveDot) {
      modesActiveDot.classList.toggle(
        "hidden",
        !state.typewriter_mode && !state.hemingway_mode && state.editor_width !== "wide"
      );
    }

    btnFullscreen.classList.toggle("active", state.fullscreen);

    btnSidebar.classList.toggle("active", state.sidebar_open);
    vaultSidebar.classList.toggle("hidden", !state.sidebar_open);
    if (sidebarResizer) sidebarResizer.classList.toggle("hidden", !state.sidebar_open);

    Object.keys(FONTS).forEach((k) => document.body.classList.remove(`font-${k}`));
    document.body.classList.add(`font-${state.font_family}`);
    fontLabel.textContent = FONTS[state.font_family] || "Literata";
    fontOptions.forEach((opt) =>
      opt.classList.toggle("active", opt.dataset.font === state.font_family)
    );

    document.documentElement.style.setProperty("--editor-size", `${state.font_size}px`);
    statZoom.textContent = `${state.font_size}px`;

    workspace.classList.remove("view-editor", "view-split", "view-preview", "view-pomodoro");
    workspace.classList.add(`view-${state.view_mode}`);

    DaijiroPomodoro.syncExternalBars();

    updateTitle();
  }

  function stripNoteExtension(name) {
    return String(name || "Sem título").replace(/\.(md|markdown|txt)$/i, "");
  }

  function sanitizeFileName(raw) {
    return String(raw || "")
      .replace(/[/\\:*?"<>|]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function focusNoteTitle() {
    if (!noteTitleInput) {
      cmEditor.focus();
      return;
    }
    requestAnimationFrame(() => {
      noteTitleInput.focus();
      noteTitleInput.select();
    });
  }

  function updateTitle() {
    docTitleEl.textContent = state.name;
    if (noteTitleInput && document.activeElement !== noteTitleInput) {
      noteTitleInput.value = stripNoteExtension(state.name);
    }
    dirtyDot.classList.toggle("visible", state.dirty);
    if (state.dirty && saveIndicator) {
      saveIndicator.classList.add("hidden");
    }
    document.title = `${state.dirty ? "• " : ""}${state.name} — Daijiro Ink`;
  }

  // ---------- Zoom (Keyboard + Mouse Scroll + Touchpad Pinch) ----------
  function setZoom(nextSize, announce = false) {
    const clamped = Math.min(36, Math.max(12, Math.round(nextSize)));
    if (clamped === state.font_size) return;
    state.font_size = clamped;
    applyUIState();
    scheduleSavePrefs();
    if (announce) showToast(`Zoom: ${state.font_size}px`);
  }

  window.addEventListener(
    "wheel",
    (e) => {
      if (!graphOverlay.classList.contains("hidden")) return;
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      wheelZoomAccum += e.deltaY;
      const threshold = Math.abs(e.deltaY) >= 40 ? 40 : 18;
      if (Math.abs(wheelZoomAccum) >= threshold) {
        const step = wheelZoomAccum < 0 ? 1 : -1;
        wheelZoomAccum = 0;
        setZoom(state.font_size + step, true);
      }
    },
    { passive: false }
  );

  // ---------- Fullscreen Mode ----------
  async function toggleFullscreen() {
    if (invoke) {
      try {
        state.fullscreen = await invoke("toggle_fullscreen");
        applyUIState();
        showToast(state.fullscreen ? "Modo tela cheia (F11 para sair)" : "Tela cheia desativada");
      } catch (err) {
        showToast(String(err));
      }
      return;
    }
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen().catch(() => {});
      state.fullscreen = true;
    } else {
      await document.exitFullscreen().catch(() => {});
      state.fullscreen = false;
    }
    applyUIState();
  }

  document.addEventListener("fullscreenchange", () => {
    if (!invoke) {
      state.fullscreen = Boolean(document.fullscreenElement);
      applyUIState();
    }
  });

  // ---------- Stats ----------
  function updateStats(text = cmEditor.getValue()) {
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    lastWordCount = words;
    const chars = text.length;
    const mins = words === 0 ? 0 : Math.max(1, Math.ceil(words / 200));

    statWords.textContent = `${words} ${words === 1 ? "palavra" : "palavras"}`;
    statChars.textContent = `${chars} caract.`;
    statRead.textContent = `${mins} min`;
  }

  // ---------- Vault (Obsidian-style Folders) ----------
  function escapeHtml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function basename(p) {
    if (!p) return "";
    return p.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || p;
  }

  function flattenNotes(nodes, out = []) {
    for (const n of nodes) {
      if (n.is_dir) flattenNotes(n.children || [], out);
      else out.push(n);
    }
    return out;
  }

  function flattenDirs(nodes, out = []) {
    for (const n of nodes) {
      if (n.is_dir) {
        out.push(n);
        flattenDirs(n.children || [], out);
      }
    }
    return out;
  }

  function relativeVaultDir(fullPath) {
    if (!state.vault_path || !fullPath.startsWith(state.vault_path)) return "";
    const rel = fullPath.slice(state.vault_path.length).replace(/^[\\/]+/, "");
    const parts = rel.split(/[\\/]/);
    return parts.length > 1 ? parts.slice(0, -1).join("/") : "";
  }

  function renderVaultTree() {
    if (!state.vault_path) {
      vaultNameEl.textContent = "Sem pasta aberta";
      vaultTreeEl.innerHTML =
        '<div class="vault-empty">Clique em <strong>Abrir pasta</strong> acima para organizar suas notas em pastas estilo Obsidian.</div>';
      return;
    }

    vaultNameEl.textContent = basename(state.vault_path);
    vaultNameEl.title = state.vault_path;

    const query = vaultSearch.value.trim().toLowerCase();
    vaultTreeEl.innerHTML = "";

    if (query) {
      const matches = flattenNotes(state.vault_tree).filter((n) =>
        n.name.toLowerCase().includes(query)
      );
      if (matches.length === 0) {
        vaultTreeEl.innerHTML = '<div class="vault-empty">Nenhuma nota encontrada.</div>';
        return;
      }
      for (const node of matches) {
        vaultTreeEl.appendChild(buildFileRow(node));
      }
      return;
    }

    if (!state.vault_tree.length) {
      vaultTreeEl.innerHTML =
        '<div class="vault-empty">Pasta vazia. Clique em <strong>+ Nota</strong> para criar sua primeira nota.</div>';
      return;
    }

    function appendNodes(list, container) {
      for (const node of list) {
        if (node.is_dir) {
          const isCollapsed = state.collapsed_dirs.has(node.path);
          const row = document.createElement("button");
          row.className = "tree-row dir-row";
          row.innerHTML = `<span class="tree-chevron">${isCollapsed ? "▸" : "▾"}</span><span class="tree-label">${escapeHtml(node.name)}</span>`;
          row.addEventListener("click", () => {
            if (state.collapsed_dirs.has(node.path)) state.collapsed_dirs.delete(node.path);
            else state.collapsed_dirs.add(node.path);
            renderVaultTree();
          });
          row.addEventListener("contextmenu", (e) => {
            e.preventDefault();
            e.stopPropagation();
            openVaultContextMenu(node, e.clientX, e.clientY);
          });
          container.appendChild(row);

          if (!isCollapsed && node.children && node.children.length) {
            const sub = document.createElement("div");
            sub.className = "tree-children";
            appendNodes(node.children, sub);
            container.appendChild(sub);
          }
        } else {
          container.appendChild(buildFileRow(node));
        }
      }
    }

    appendNodes(state.vault_tree, vaultTreeEl);
  }

  function buildFileRow(node) {
    const row = document.createElement("button");
    row.className = "tree-row" + (state.path === node.path ? " active-note" : "");
    row.title = node.path;
    const label = node.name.replace(/\.(md|markdown)$/i, "");
    const noteIcon =
      '<svg class="tree-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 2.5h5L12.5 5.5v8a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1Z"/><path d="M9.5 2.5v3h3"/></svg>';
    row.innerHTML = `${noteIcon}<span class="tree-label">${escapeHtml(label)}</span>`;
    row.addEventListener("click", () => openVaultNotePath(node.path));
    row.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openVaultContextMenu(node, e.clientX, e.clientY);
    });
    return row;
  }

  async function refreshVault(force = false) {
    if (!invoke || !state.vault_path) {
      renderVaultTree();
      return;
    }
    try {
      state.vault_tree = await invoke("list_vault_tree", {
        rootPath: state.vault_path,
        force,
      });
      renderVaultTree();
    } catch (err) {
      showToast(String(err));
    }
  }

  async function pickVaultFolder() {
    if (!invoke) {
      showToast("Abrir pasta requer o app desktop (Tauri)");
      return;
    }
    try {
      const folder = await invoke("pick_vault_folder");
      if (folder) {
        state.vault_path = folder;
        state.sidebar_open = true;
        applyUIState();
        scheduleSavePrefs();
        await refreshVault(true);
        showToast(`Cofre aberto: ${basename(folder)}`);
      }
    } catch (err) {
      showToast(String(err));
    }
  }

  async function openVaultNotePath(filePath, targetLine = null) {
    if (!invoke) return;
    if (state.path === filePath) {
      if (targetLine) cmEditor.goToLine(targetLine);
      else cmEditor.focus();
      return;
    }
    if (state.dirty && state.path) {
      await saveDocument(false, true);
    } else if (state.dirty) {
      const ok = await showConfirmDialog({
        title: "Alterações não salvas",
        message: "Há alterações não salvas neste rascunho. Abrir outra nota mesmo assim?",
        confirmLabel: "Abrir outra nota",
        danger: true,
      });
      if (!ok) return;
    }
    try {
      const res = await invoke("read_markdown_path", { path: filePath });
      if (res) {
        setDocument(res.content, res.name, res.path, false);
        renderVaultTree();
        if (targetLine) cmEditor.goToLine(targetLine);
        else cmEditor.focus();
      }
    } catch (err) {
      showToast(String(err));
    }
  }

  async function createUntitledNote(targetDir = null) {
    if (!invoke || !state.vault_path) {
      showToast("Abra uma pasta no painel Pastas primeiro");
      return;
    }
    if (state.dirty && state.path) {
      await saveDocument(false, true);
    } else if (state.dirty) {
      const ok = await showConfirmDialog({
        title: "Alterações não salvas",
        message: "Há alterações não salvas neste rascunho. Criar nova nota mesmo assim?",
        confirmLabel: "Criar nova nota",
        danger: true,
      });
      if (!ok) return;
    }
    try {
      const res = await invoke("create_untitled_vault_note", {
        dirPath: targetDir || state.vault_path,
      });
      setDocument(res.content, res.name, res.path, false);
      await refreshVault(false);
      focusNoteTitle();
    } catch (err) {
      showToast(String(err));
    }
  }

  async function createVaultNoteByName(noteName, targetDir = null) {
    if (!invoke || !state.vault_path) {
      showToast("Abra uma pasta no painel Pastas primeiro");
      return;
    }
    const clean = sanitizeFileName(noteName);
    if (!clean) return;
    if (state.dirty && state.path) {
      await saveDocument(false, true);
    }
    try {
      const res = await invoke("create_vault_note", {
        dirPath: targetDir || state.vault_path,
        fileName: clean,
      });
      setDocument(res.content, res.name, res.path, false);
      await refreshVault(false);
      cmEditor.focus();
      showToast(`Nota criada: ${res.name}`);
    } catch (err) {
      showToast(String(err));
    }
  }

  async function createVaultFolderPrompt(targetDir = null) {
    if (!invoke || !state.vault_path) {
      showToast("Abra uma pasta no painel Pastas primeiro");
      return;
    }
    const name = await showInputDialog({
      title: "Nova pasta",
      placeholder: "Nome da nova subpasta…",
      confirmLabel: "Criar pasta",
    });
    const clean = sanitizeFileName(name);
    if (!clean) return;
    try {
      await invoke("create_vault_folder", {
        dirPath: targetDir || state.vault_path,
        folderName: clean,
      });
      await refreshVault(false);
      showToast(`Pasta criada: ${clean}`);
    } catch (err) {
      showToast(String(err));
    }
  }

  async function renameVaultEntryPrompt(node) {
    if (!invoke || !state.vault_path) return;
    const currentDisplay = node.is_dir
      ? node.name
      : stripNoteExtension(node.name);
    const nextName = await showInputDialog({
      title: node.is_dir ? "Renomear pasta" : "Renomear nota",
      defaultValue: currentDisplay,
      placeholder: node.is_dir ? "Nome da pasta" : "Nome da nota",
      confirmLabel: "Renomear",
    });
    const clean = sanitizeFileName(nextName);
    if (!clean || clean === currentDisplay) return;

    if (state.dirty && state.path) {
      await saveDocument(false, true);
    }

    try {
      const res = await invoke("rename_vault_entry", {
        vaultPath: state.vault_path,
        oldPath: node.path,
        newName: clean,
      });
      if (state.path === res.old_path) {
        state.path = res.new_path;
        state.name = res.new_name;
        clearLocalDraft();
        updateTitle();
        persistPrefsNow();
      } else if (node.is_dir && state.path && state.path.startsWith(res.old_path + "/")) {
        state.path = res.new_path + state.path.slice(res.old_path.length);
        clearLocalDraft();
        updateTitle();
        persistPrefsNow();
      } else if (state.path && res.updated_links > 0) {
        // Reload current note if wikilinks inside it were updated on disk
        const refreshed = await invoke("read_markdown_path", { path: state.path });
        if (refreshed) {
          setDocument(refreshed.content, refreshed.name, refreshed.path, false);
        }
      }
      await refreshVault(false);
      const linkInfo = res.updated_links > 0
        ? ` · ${res.updated_links} ${res.updated_links === 1 ? "link atualizado" : "links atualizados"}`
        : "";
      showToast(`Renomeado para ${res.new_name}${linkInfo}`);
    } catch (err) {
      showToast(String(err));
    }
  }

  async function deleteVaultEntryPrompt(node) {
    if (!invoke || !state.vault_path) return;
    const label = node.is_dir
      ? `a pasta "${node.name}" e todo o seu conteúdo`
      : `a nota "${node.name}"`;
    const confirmed = await showConfirmDialog({
      title: node.is_dir ? "Excluir pasta?" : "Excluir nota?",
      message: `Excluir permanentemente ${label}? Esta ação não pode ser desfeita.`,
      confirmLabel: "Excluir",
      danger: true,
    });
    if (!confirmed) return;
    try {
      await invoke("delete_vault_entry", {
        vaultPath: state.vault_path,
        targetPath: node.path,
      });
      if (
        state.path === node.path ||
        (node.is_dir && state.path && state.path.startsWith(node.path + "/"))
      ) {
        state.path = null;
        state.dirty = true;
        updateTitle();
        persistPrefsNow();
      }
      await refreshVault(false);
      showToast(`Excluído: ${node.name}`);
    } catch (err) {
      showToast(String(err));
    }
  }

  function closeMoveModal() {
    if (moveModalOverlay) moveModalOverlay.classList.add("hidden");
  }

  function openMoveModal(node) {
    if (!invoke || !state.vault_path || !moveModalOverlay || !moveFolderList) return;
    closeAllMenus();
    moveModalTitle.textContent = `Mover "${node.name}" para…`;
    moveFolderList.innerHTML = "";

    const dirs = [
      { path: state.vault_path, label: `${basename(state.vault_path)} (raiz)` },
      ...flattenDirs(state.vault_tree)
        .filter((d) => d.path !== node.path && !d.path.startsWith(node.path + "/"))
        .map((d) => ({
          path: d.path,
          label: d.path.slice(state.vault_path.length).replace(/^[\\/]+/, ""),
        })),
    ];

    for (const dir of dirs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quick-item";
      btn.innerHTML = `<span class="quick-item-title">📁 ${escapeHtml(dir.label)}</span>`;
      btn.addEventListener("click", async () => {
        closeMoveModal();
        try {
          const res = await invoke("move_vault_entry", {
            vaultPath: state.vault_path,
            sourcePath: node.path,
            targetDir: dir.path,
          });
          if (state.path === res.old_path) {
            state.path = res.new_path;
            state.name = res.new_name;
            clearLocalDraft();
            updateTitle();
            persistPrefsNow();
          }
          await refreshVault(false);
          showToast(`Movido para ${dir.label}`);
        } catch (err) {
          showToast(String(err));
        }
      });
      moveFolderList.appendChild(btn);
    }

    moveModalOverlay.classList.remove("hidden");
  }

  function openVaultContextMenu(node, clientX, clientY) {
    if (!vaultContextMenu) return;
    closeAllMenus(vaultContextMenu);
    vaultContextMenu.innerHTML = "";

    const addItem = (label, onClick, danger = false) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dropdown-item" + (danger ? " context-item-danger" : "");
      btn.setAttribute("role", "menuitem");
      btn.innerHTML = `<span class="dropdown-label">${escapeHtml(label)}</span>`;
      btn.addEventListener("click", () => {
        vaultContextMenu.classList.add("hidden");
        onClick();
      });
      vaultContextMenu.appendChild(btn);
    };

    const addDivider = () => {
      const div = document.createElement("div");
      div.className = "dropdown-divider";
      vaultContextMenu.appendChild(div);
    };

    if (node.is_dir) {
      addItem("Nova nota aqui", () => createUntitledNote(node.path));
      addItem("Nova subpasta", () => createVaultFolderPrompt(node.path));
      addDivider();
      addItem("Renomear pasta", () => renameVaultEntryPrompt(node));
      addItem("Excluir pasta", () => deleteVaultEntryPrompt(node), true);
    } else {
      addItem("Renomear nota", () => renameVaultEntryPrompt(node));
      addItem("Mover para pasta…", () => openMoveModal(node));
      addDivider();
      addItem("Excluir nota", () => deleteVaultEntryPrompt(node), true);
    }

    vaultContextMenu.classList.remove("hidden");
    const rect = vaultContextMenu.getBoundingClientRect();
    const x = Math.min(clientX, window.innerWidth - rect.width - 8);
    const y = Math.min(clientY, window.innerHeight - rect.height - 8);
    vaultContextMenu.style.left = `${Math.max(8, x)}px`;
    vaultContextMenu.style.top = `${Math.max(8, y)}px`;
  }

  // ---------- Sidebar Tabs & Global Content Search (Ctrl+Shift+P) ----------
  let contentSearchTimer = null;

  function setVaultTab(tab) {
    const isSearch = tab === "search";
    if (btnVaultTabFiles) {
      btnVaultTabFiles.classList.toggle("active", !isSearch);
      btnVaultTabFiles.setAttribute("aria-selected", String(!isSearch));
    }
    if (btnVaultTabSearch) {
      btnVaultTabSearch.classList.toggle("active", isSearch);
      btnVaultTabSearch.setAttribute("aria-selected", String(isSearch));
    }
    if (vaultFilesPanel) vaultFilesPanel.classList.toggle("hidden", isSearch);
    if (vaultSearchPanel) vaultSearchPanel.classList.toggle("hidden", !isSearch);
  }

  function highlightSnippet(snippet, query) {
    if (!query) return escapeHtml(snippet);
    const lower = snippet.toLowerCase();
    const qLower = query.toLowerCase();
    const idx = lower.indexOf(qLower);
    if (idx === -1) return escapeHtml(snippet);
    const before = escapeHtml(snippet.slice(0, idx));
    const match = escapeHtml(snippet.slice(idx, idx + query.length));
    const after = escapeHtml(snippet.slice(idx + query.length));
    return `${before}<mark>${match}</mark>${after}`;
  }

  async function runContentSearch(rawQuery) {
    if (!vaultSearchResults) return;
    const query = rawQuery.trim();
    if (!query) {
      vaultSearchResults.innerHTML =
        '<div class="vault-empty">Digite para buscar dentro de todas as notas do cofre (<kbd>Ctrl+Shift+P</kbd>).</div>';
      return;
    }

    let matches = [];
    if (invoke && state.vault_path) {
      try {
        matches = await invoke("search_vault_content", {
          rootPath: state.vault_path,
          query,
        });
      } catch (err) {
        showToast(String(err));
        return;
      }
    } else {
      // Fallback: busca na nota atual
      const qLower = query.toLowerCase();
      cmEditor
        .getValue()
        .split("\n")
        .forEach((line, idx) => {
          if (line.toLowerCase().includes(qLower)) {
            matches.push({
              path: state.path || "",
              name: state.name,
              line_number: idx + 1,
              snippet: line.trim().slice(0, 130),
            });
          }
        });
    }

    vaultSearchResults.innerHTML = "";
    if (!matches.length) {
      vaultSearchResults.innerHTML = '<div class="vault-empty">Nenhum trecho encontrado.</div>';
      return;
    }

    for (const m of matches) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "search-result-item";
      const label = m.name.replace(/\.(md|markdown)$/i, "");
      btn.innerHTML =
        `<div class="search-result-head">` +
        `<span class="search-result-name">${escapeHtml(label)}</span>` +
        `<span class="search-result-line">L${m.line_number}</span>` +
        `</div>` +
        `<div class="search-result-snippet">${highlightSnippet(m.snippet, query)}</div>`;
      btn.addEventListener("click", () => {
        if (m.path && invoke) {
          openVaultNotePath(m.path, m.line_number);
        } else {
          cmEditor.goToLine(m.line_number);
        }
      });
      vaultSearchResults.appendChild(btn);
    }
  }

  function openGlobalSearch() {
    closeAllMenus();
    if (!state.sidebar_open) {
      state.sidebar_open = true;
      applyUIState();
      scheduleSavePrefs();
      if (state.vault_path) refreshVault(false);
    }
    setVaultTab("search");
    if (vaultContentSearch) {
      vaultContentSearch.focus();
      vaultContentSearch.select();
    }
  }

  // ---------- Quick Switcher (Ctrl+K) ----------
  let qsItems = [];
  let qsSelected = 0;

  function fuzzyScore(query, target) {
    if (!query) return 1;
    const q = query.toLowerCase();
    const t = target.toLowerCase();
    if (t === q) return 1000;
    if (t.startsWith(q)) return 750 - t.length;
    const subIdx = t.indexOf(q);
    if (subIdx !== -1) return 500 - subIdx * 2 - t.length * 0.1;

    let qi = 0;
    let score = 0;
    let streak = 0;
    for (let ti = 0; ti < t.length && qi < q.length; ti++) {
      if (t[ti] === q[qi]) {
        qi++;
        streak++;
        score += 12 + streak * 6;
      } else {
        streak = 0;
      }
    }
    return qi === q.length ? score : -1;
  }

  function renderQuickSwitcher() {
    if (!qsList || !qsInput) return;
    const query = qsInput.value.trim();
    const notes = state.vault_path ? flattenNotes(state.vault_tree) : [];

    const scored = [];
    for (const n of notes) {
      const label = n.name.replace(/\.(md|markdown|txt)$/i, "");
      const folder = relativeVaultDir(n.path);
      const sLabel = fuzzyScore(query, label);
      const sFull = folder ? fuzzyScore(query, `${folder}/${label}`) * 0.7 : -1;
      const best = Math.max(sLabel, sFull);
      if (!query || best > 0) {
        scored.push({ type: "open", label, folder, path: n.path, score: best });
      }
    }

    scored.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
    qsItems = scored.slice(0, 24);

    if (
      query &&
      state.vault_path &&
      !qsItems.some((it) => it.label.toLowerCase() === query.toLowerCase())
    ) {
      qsItems.push({ type: "create", label: query, folder: "nova nota", score: 0 });
    }

    if (qsSelected >= qsItems.length) qsSelected = Math.max(0, qsItems.length - 1);
    qsList.innerHTML = "";

    if (!state.vault_path) {
      qsList.innerHTML =
        '<div class="vault-empty">Abra uma pasta em <strong>Pastas</strong> para alternar entre notas rapidamente.</div>';
      return;
    }

    if (!qsItems.length) {
      qsList.innerHTML = '<div class="vault-empty">Nenhuma nota encontrada.</div>';
      return;
    }

    qsItems.forEach((item, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quick-item" + (idx === qsSelected ? " selected" : "");
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", String(idx === qsSelected));
      const titleText = item.type === "create"
        ? `+ Criar nota "${item.label}"`
        : item.label;
      btn.innerHTML =
        `<span class="quick-item-title">${escapeHtml(titleText)}</span>` +
        `<span class="quick-item-meta">${escapeHtml(item.folder || "raiz")}</span>`;
      btn.addEventListener("click", () => activateQuickItem(item));
      qsList.appendChild(btn);
    });
  }

  async function activateQuickItem(item) {
    if (!item) return;
    closeQuickSwitcher();
    if (item.type === "create") {
      await createVaultNoteByName(item.label);
    } else if (item.path) {
      await openVaultNotePath(item.path);
    }
  }

  function openQuickSwitcher() {
    closeAllMenus();
    closeMoveModal();
    if (!quickSwitcherOverlay || !qsInput) return;
    qsSelected = 0;
    qsInput.value = "";
    quickSwitcherOverlay.classList.remove("hidden");
    renderQuickSwitcher();
    qsInput.focus();
  }

  function closeQuickSwitcher() {
    if (quickSwitcherOverlay) quickSwitcherOverlay.classList.add("hidden");
  }

  async function openOrCreateWikilink(targetName) {
    const clean = targetName.split("#")[0].trim();
    if (!clean) return;
    if (!invoke || !state.vault_path) {
      showToast(`Link [[${clean}]] — abra uma pasta em Pastas para navegar`);
      return;
    }
    const notes = flattenNotes(state.vault_tree);
    const match = notes.find(
      (n) => n.name.replace(/\.(md|markdown|txt)$/i, "").toLowerCase() === clean.toLowerCase()
    );
    if (match) {
      await openVaultNotePath(match.path);
    } else {
      const ok = await showConfirmDialog({
        title: "Nota não encontrada",
        message: `A nota "${clean}" ainda não existe no cofre. Criar agora?`,
        confirmLabel: "Criar nota",
      });
      if (ok) {
        await createVaultNoteByName(clean);
      }
    }
  }

  // ---------- Graph View (Global / Local) ----------
  let graphScope = "global"; // "global" | "local"
  let graphLocalDepth = 1; // 1 | 2
  let cachedFullGraphData = null;

  function buildLocalPreviewGraph() {
    const currentLabel = state.name.replace(/\.(md|markdown|txt)$/i, "");
    const nodes = [{ id: "current", label: currentLabel, path: state.path, exists: true }];
    const edges = [];
    const seen = new Set();
    const regex = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
    const text = cmEditor.getValue();
    let m;
    while ((m = regex.exec(text)) !== null) {
      const target = m[1].split("#")[0].trim();
      if (!target || seen.has(target.toLowerCase())) continue;
      seen.add(target.toLowerCase());
      const id = `phantom::${target.toLowerCase()}`;
      nodes.push({ id, label: target, path: null, exists: false });
      edges.push({ source: "current", target: id });
    }
    return { nodes, edges };
  }

  function filterLocalGraph(fullData, activePath, depth = 1) {
    if (!activePath || !fullData || !fullData.nodes.length) return fullData;
    const startNode = fullData.nodes.find((n) => n.path === activePath);
    if (!startNode) return fullData;

    const adj = new Map();
    for (const e of fullData.edges) {
      if (!adj.has(e.source)) adj.set(e.source, []);
      if (!adj.has(e.target)) adj.set(e.target, []);
      adj.get(e.source).push(e.target);
      adj.get(e.target).push(e.source);
    }

    const visited = new Set([startNode.id]);
    const queue = [{ id: startNode.id, dist: 0 }];
    while (queue.length > 0) {
      const cur = queue.shift();
      if (cur.dist >= depth) continue;
      const neighbors = adj.get(cur.id) || [];
      for (const nxt of neighbors) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push({ id: nxt, dist: cur.dist + 1 });
        }
      }
    }

    return {
      nodes: fullData.nodes.filter((n) => visited.has(n.id)),
      edges: fullData.edges.filter((e) => visited.has(e.source) && visited.has(e.target)),
    };
  }

  function syncGraphControls() {
    if (btnGraphGlobal) btnGraphGlobal.classList.toggle("active", graphScope === "global");
    if (btnGraphLocal) btnGraphLocal.classList.toggle("active", graphScope === "local");
    if (btnGraphDepth) {
      btnGraphDepth.classList.toggle("hidden", graphScope !== "local");
      btnGraphDepth.textContent = graphLocalDepth === 1 ? "1 salto" : "2 saltos";
    }
  }

  function renderGraphCanvas() {
    if (!cachedFullGraphData) return;
    syncGraphControls();

    const data =
      graphScope === "local"
        ? filterLocalGraph(cachedFullGraphData, state.path, graphLocalDepth)
        : cachedFullGraphData;

    graphStats.textContent = `${data.nodes.length} ${data.nodes.length === 1 ? "nota" : "notas"} · ${data.edges.length} ${data.edges.length === 1 ? "conexão" : "conexões"}`;

    DaijiroGraph.start(graphCanvas, data, state.path, async (node) => {
      closeGraphView();
      if (node.exists && node.path) {
        await openVaultNotePath(node.path);
      } else if (!node.exists && state.vault_path) {
        const ok = await showConfirmDialog({
          title: "Criar nota?",
          message: `Criar a nota "${node.label}" no cofre?`,
          confirmLabel: "Criar nota",
        });
        if (ok) {
          await createVaultNoteByName(node.label);
        }
      }
    });
  }

  async function openGraphView(force = false) {
    graphOverlay.classList.remove("hidden");
    DaijiroPomodoro.syncExternalBars();
    let data = null;

    if (invoke && state.vault_path) {
      if (state.dirty && state.path) {
        await saveDocument(false, true);
      }
      try {
        data = await invoke("scan_vault_graph", {
          rootPath: state.vault_path,
          force: Boolean(force),
        });
      } catch (err) {
        showToast(String(err));
      }
    }
    if (!data) {
      data = buildLocalPreviewGraph();
    }

    cachedFullGraphData = data;
    renderGraphCanvas();
  }

  function closeGraphView() {
    graphOverlay.classList.add("hidden");
    DaijiroGraph.stop();
    DaijiroPomodoro.syncExternalBars();
  }

  // ---------- Typing Zen Mode ----------
  function enterTypingZen() {
    document.body.classList.add("typing-zen");
    clearTimeout(typingZenTimer);
    typingZenTimer = setTimeout(() => {
      document.body.classList.remove("typing-zen");
    }, 2600);
  }

  document.addEventListener("mousemove", () => {
    if (document.body.classList.contains("typing-zen")) {
      document.body.classList.remove("typing-zen");
    }
  });

  // ---------- File Operations & Auto-save ----------
  function scheduleAutoSave() {
    clearTimeout(autoSaveTimer);
    if (!invoke || !state.path) return;
    autoSaveTimer = setTimeout(() => {
      if (state.dirty && state.path) {
        saveDocument(false, true);
      }
    }, AUTO_SAVE_DELAY_MS);
  }

  // ---------- Note Properties Panel (YAML Frontmatter) ----------
  function getFullDocumentContent() {
    return serializeFrontmatter(state.frontmatter, cmEditor.getValue());
  }

  function persistLocalDraftIfUnsaved() {
    if (!state.path) {
      try {
        localStorage.setItem(AUTOSAVE_KEY, getFullDocumentContent());
      } catch (_) {}
    }
  }

  function renderPropertiesPanel() {
    if (!notePropsPanel || !propsListEl) return;
    const count = state.frontmatter.length;
    notePropsPanel.classList.toggle("hidden", count === 0);
    if (btnAddFirstProp) {
      btnAddFirstProp.classList.toggle("hidden", count > 0);
    }
    if (propsCountBadge) {
      propsCountBadge.textContent = String(count);
    }
    if (btnPropsToggle) {
      const chev = btnPropsToggle.querySelector(".note-props-chevron");
      if (chev) chev.textContent = state.properties_collapsed ? "▸" : "▾";
      btnPropsToggle.setAttribute("aria-expanded", String(!state.properties_collapsed));
    }
    propsListEl.classList.toggle("hidden", state.properties_collapsed);
    propsListEl.innerHTML = "";
    if (!count || state.properties_collapsed) return;

    state.frontmatter.forEach((entry, idx) => {
      const row = document.createElement("div");
      row.className = "note-prop-row";

      const keyInp = document.createElement("input");
      keyInp.type = "text";
      keyInp.className = "note-prop-key";
      keyInp.value = entry.key;
      keyInp.placeholder = "chave";
      keyInp.addEventListener("change", () => {
        const cleanKey = keyInp.value.trim();
        if (!cleanKey) {
          keyInp.value = entry.key;
          return;
        }
        state.frontmatter[idx].key = cleanKey;
        state.dirty = true;
        updateTitle();
        persistLocalDraftIfUnsaved();
        scheduleAutoSave();
      });
      row.appendChild(keyInp);

      const rawVal = String(entry.value ?? "");
      if (rawVal === "true" || rawVal === "false") {
        const cbWrap = document.createElement("label");
        cbWrap.className = "note-prop-check-wrap";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = rawVal === "true";
        const cbLabel = document.createElement("span");
        cbLabel.textContent = cb.checked ? "Sim" : "Não";
        cb.addEventListener("change", () => {
          state.frontmatter[idx].value = cb.checked ? "true" : "false";
          cbLabel.textContent = cb.checked ? "Sim" : "Não";
          state.dirty = true;
          updateTitle();
          persistLocalDraftIfUnsaved();
          scheduleAutoSave();
        });
        cbWrap.appendChild(cb);
        cbWrap.appendChild(cbLabel);
        row.appendChild(cbWrap);
      } else {
        const valInp = document.createElement("input");
        valInp.type = /^\d{4}-\d{2}-\d{2}$/.test(rawVal) ? "date" : "text";
        valInp.className = "note-prop-val";
        valInp.value = rawVal;
        valInp.placeholder = "Valor…";
        valInp.addEventListener("input", () => {
          state.frontmatter[idx].value = valInp.value;
          state.dirty = true;
          updateTitle();
          persistLocalDraftIfUnsaved();
          scheduleAutoSave();
        });
        row.appendChild(valInp);
      }

      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "note-prop-del";
      rmBtn.textContent = "×";
      rmBtn.title = `Remover "${entry.key}"`;
      rmBtn.addEventListener("click", () => {
        state.frontmatter.splice(idx, 1);
        state.dirty = true;
        updateTitle();
        renderPropertiesPanel();
        persistLocalDraftIfUnsaved();
        scheduleAutoSave();
      });
      row.appendChild(rmBtn);

      propsListEl.appendChild(row);
    });
  }

  async function addNotePropertyPrompt() {
    const key = await showInputDialog({
      title: "Nova propriedade",
      placeholder: "Nome (ex: status, data, feito)",
      confirmLabel: "Adicionar",
    });
    if (!key || !key.trim()) return;
    const cleanKey = key.trim();
    const existing = state.frontmatter.find((p) => p.key.toLowerCase() === cleanKey.toLowerCase());
    if (!existing) {
      const defaultVal = cleanKey.toLowerCase() === "feito" ? "false" : "";
      state.frontmatter.push({ key: cleanKey, value: defaultVal });
    }
    state.properties_collapsed = false;
    state.dirty = true;
    updateTitle();
    renderPropertiesPanel();
    persistLocalDraftIfUnsaved();
    scheduleAutoSave();
    requestAnimationFrame(() => {
      const inputs = propsListEl?.querySelectorAll(".note-prop-val");
      const last = inputs && inputs[inputs.length - 1];
      last?.focus();
    });
  }

  if (btnPropsToggle) {
    btnPropsToggle.addEventListener("click", () => {
      state.properties_collapsed = !state.properties_collapsed;
      renderPropertiesPanel();
    });
  }
  if (btnPropAdd) {
    btnPropAdd.addEventListener("click", addNotePropertyPrompt);
  }
  if (btnAddFirstProp) {
    btnAddFirstProp.addEventListener("click", addNotePropertyPrompt);
  }

  function setDocument(content, name, path, dirty = false, moveCursorEnd = false) {
    clearTimeout(autoSaveTimer);
    const parsed = parseFrontmatter(content);
    state.name = name || "Sem título.md";
    state.path = path || null;
    state.dirty = dirty;
    state.frontmatter = parsed.entries;
    if (state.path) {
      clearLocalDraft();
    }
    hideSelectionMenu();
    cmEditor.setValue(parsed.body, moveCursorEnd);
    if (noteTitleInput) {
      noteTitleInput.value = stripNoteExtension(state.name);
    }
    renderPropertiesPanel();
    updateTitle();
    updateStats(parsed.body);
    persistPrefsNow();
  }

  async function newDocument() {
    if (invoke && state.vault_path) {
      await createUntitledNote();
      return;
    }
    if (state.dirty) {
      const ok = await showConfirmDialog({
        title: "Alterações não salvas",
        message: "Há alterações não salvas neste rascunho. Criar um novo documento mesmo assim?",
        confirmLabel: "Novo documento",
        danger: true,
      });
      if (!ok) return;
    }
    clearLocalDraft();
    setDocument("", "Sem título.md", null, false);
    renderVaultTree();
    focusNoteTitle();
    showToast("Novo documento pronto");
  }

  async function openDocument() {
    if (invoke) {
      try {
        const res = await invoke("open_markdown_file");
        if (res) {
          setDocument(res.content, res.name, res.path, false);
          renderVaultTree();
          cmEditor.focus();
          showToast(`Aberto: ${res.name}`);
        }
      } catch (err) {
        showToast(String(err));
      }
      return;
    }
    browserFileInput.click();
  }

  browserFileInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setDocument(String(reader.result || ""), file.name, null, false);
      showToast(`Aberto: ${file.name}`);
    };
    reader.readAsText(file);
    browserFileInput.value = "";
  });

  function downloadBlob(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  }

  async function saveDocument(forceAs = false, silent = false) {
    clearTimeout(autoSaveTimer);
    const content = getFullDocumentContent();
    if (invoke) {
      try {
        const cmd = forceAs ? "save_markdown_as" : "save_markdown_file";
        const args = forceAs
          ? { content, suggestedName: state.name }
          : { path: state.path, content, suggestedName: state.name };
        const res = await invoke(cmd, args);
        if (res) {
          state.path = res.path;
          state.name = res.name;
          state.dirty = false;
          clearLocalDraft();
          updateTitle();
          flashSavedIndicator();
          persistPrefsNow();
          if (!silent) {
            if (state.vault_path) await refreshVault();
            DaijiroSound.playSave();
            DaijiroCompanion.onSave();
            showToast(`Salvo: ${res.name}`);
          }
        }
      } catch (err) {
        if (!silent) showToast(String(err));
      }
      return;
    }
    if (silent) return;
    downloadBlob(state.name, content, "text/markdown;charset=utf-8");
    state.dirty = false;
    updateTitle();
    flashSavedIndicator();
    DaijiroSound.playSave();
    DaijiroCompanion.onSave();
    showToast(`Baixado: ${state.name}`);
  }

  async function exportHtml() {
    const base = state.name.replace(/\.(md|markdown|txt)$/i, "");
    const htmlName = `${base || "documento"}.html`;
    const html = DaijiroMarkdown.buildStandaloneHtml(base || "Daijiro Ink", getFullDocumentContent());

    if (invoke) {
      try {
        const res = await invoke("export_html_file", { html, suggestedName: htmlName });
        if (res) showToast(`HTML exportado: ${res.name}`);
      } catch (err) {
        showToast(String(err));
      }
      return;
    }
    downloadBlob(htmlName, html, "text/html;charset=utf-8");
    showToast(`HTML baixado: ${htmlName}`);
  }

  window.addEventListener("beforeunload", () => {
    if (savePrefsTimer) {
      persistPrefsNow();
    }
    if (invoke && state.dirty && state.path) {
      invoke("save_markdown_file", {
        path: state.path,
        content: getFullDocumentContent(),
        suggestedName: state.name,
      }).catch(() => {});
    }
  });

  // ---------- Global Keyboard Shortcuts ----------
  document.addEventListener("keydown", (e) => {
    if (e.key === "F11") {
      e.preventDefault();
      toggleFullscreen();
      return;
    }

    if (e.key === "Escape") {
      if (daijiroDialogOverlay && !daijiroDialogOverlay.classList.contains("hidden")) {
        return;
      }
      closeAllMenus();
      if (cmEditor.isOverlayMenuOpen()) {
        cmEditor.closeOverlayMenus();
        cmEditor.focus();
        return;
      }
      if (selectionMenu && !selectionMenu.classList.contains("hidden")) {
        hideSelectionMenu();
        cmEditor.focus();
        return;
      }
      if (quickSwitcherOverlay && !quickSwitcherOverlay.classList.contains("hidden")) {
        closeQuickSwitcher();
        cmEditor.focus();
        return;
      }
      if (moveModalOverlay && !moveModalOverlay.classList.contains("hidden")) {
        closeMoveModal();
        return;
      }
      if (!graphOverlay.classList.contains("hidden")) {
        closeGraphView();
        return;
      }
      if (state.focus_mode) {
        state.focus_mode = false;
        applyUIState();
        scheduleSavePrefs();
        cmEditor.focus();
        showToast("Modo Foco desativado");
        return;
      }
      if (state.fullscreen) {
        toggleFullscreen();
      }
      return;
    }

    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const key = e.key.toLowerCase();

    if (key === "k") {
      e.preventDefault();
      if (quickSwitcherOverlay && quickSwitcherOverlay.classList.contains("hidden")) {
        openQuickSwitcher();
      } else {
        closeQuickSwitcher();
      }
    } else if (key === "p" && e.shiftKey) {
      e.preventDefault();
      openGlobalSearch();
    } else if (key === "b") {
      e.preventDefault();
      state.sidebar_open = !state.sidebar_open;
      applyUIState();
      scheduleSavePrefs();
      if (state.sidebar_open && state.vault_path) refreshVault();
    } else if (key === "g") {
      e.preventDefault();
      if (graphOverlay.classList.contains("hidden")) openGraphView();
      else closeGraphView();
    } else if (key === "n") {
      e.preventDefault();
      newDocument();
    } else if (key === "o") {
      e.preventDefault();
      openDocument();
    } else if (key === "s" && e.shiftKey) {
      e.preventDefault();
      saveDocument(true);
    } else if (key === "s") {
      e.preventDefault();
      saveDocument(false);
    } else if (key === "e") {
      e.preventDefault();
      exportHtml();
    } else if (key === "f" && e.shiftKey) {
      e.preventDefault();
      toggleFocusMode();
    } else if (key === "t" && e.shiftKey) {
      e.preventDefault();
      toggleTypewriterMode();
    } else if (key === "h" && e.shiftKey) {
      e.preventDefault();
      toggleHemingwayMode();
    } else if (key === "m" && e.shiftKey) {
      e.preventDefault();
      toggleRawMode();
    } else if (key === "1") {
      e.preventDefault();
      state.view_mode = "editor";
      applyUIState();
      scheduleSavePrefs();
    } else if (key === "4") {
      e.preventDefault();
      if (state.show_pomodoro && pomoPopover && btnPomodoro) {
        toggleMenu(pomoPopover, btnPomodoro);
      }
    } else if (key === "=" || key === "+") {
      e.preventDefault();
      setZoom(state.font_size + 1, true);
    } else if (key === "-") {
      e.preventDefault();
      setZoom(state.font_size - 1, true);
    } else if (key === "0") {
      e.preventDefault();
      setZoom(19, true);
    }
  });

  // ---------- Top Bar Menus (Arquivo, Modos, Fonte, Tema) ----------
  if (btnFileMenu) {
    btnFileMenu.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleMenu(fileDropdown, btnFileMenu);
    });
  }

  if (btnModesMenu) {
    btnModesMenu.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleMenu(modesDropdown, btnModesMenu);
    });
  }

  btnFontMenu.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleMenu(fontDropdown, btnFontMenu);
  });

  if (btnTheme) {
    btnTheme.addEventListener("click", cycleTheme);
  }

  if (docTitleBtn) {
    docTitleBtn.addEventListener("click", () => saveDocument(false));
  }

  fontOptions.forEach((opt) => {
    opt.addEventListener("click", () => {
      const selected = opt.dataset.font;
      if (FONTS[selected]) {
        state.font_family = selected;
        applyUIState();
        scheduleSavePrefs();
        showToast(`Fonte: ${FONTS[selected]}`);
      }
      closeAllMenus();
      cmEditor.focus();
    });
  });

  if (btnPomodoro && pomoPopover) {
    btnPomodoro.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleMenu(pomoPopover, btnPomodoro);
    });
  }

  document.addEventListener("click", (e) => {
    const insideMenu =
      (fileMenuWrap && fileMenuWrap.contains(e.target)) ||
      (modesMenuWrap && modesMenuWrap.contains(e.target)) ||
      (fontMenuWrap && fontMenuWrap.contains(e.target)) ||
      (pomoMenuWrap && pomoMenuWrap.contains(e.target)) ||
      (vaultContextMenu && vaultContextMenu.contains(e.target)) ||
      (daijiroPopover && daijiroPopover.contains(e.target)) ||
      (btnDaijiroCard && btnDaijiroCard.contains(e.target));
    if (!insideMenu) {
      closeAllMenus();
    }
  });

  // ---------- Button Bindings ----------
  btnSidebar.addEventListener("click", () => {
    state.sidebar_open = !state.sidebar_open;
    applyUIState();
    scheduleSavePrefs();
    if (state.sidebar_open && state.vault_path) refreshVault(false);
  });

  btnGraph.addEventListener("click", () => openGraphView(false));
  btnGraphClose.addEventListener("click", closeGraphView);
  btnGraphRefresh.addEventListener("click", () => openGraphView(true));
  if (btnGraphGlobal) {
    btnGraphGlobal.addEventListener("click", () => {
      graphScope = "global";
      renderGraphCanvas();
    });
  }
  if (btnGraphLocal) {
    btnGraphLocal.addEventListener("click", () => {
      if (!state.path) {
        showToast("Abra uma nota do cofre para ver o Grafo Local");
        return;
      }
      graphScope = "local";
      renderGraphCanvas();
    });
  }
  if (btnGraphDepth) {
    btnGraphDepth.addEventListener("click", () => {
      graphLocalDepth = graphLocalDepth === 1 ? 2 : 1;
      renderGraphCanvas();
    });
  }
  graphOverlay.addEventListener("click", (e) => {
    if (e.target === graphOverlay) closeGraphView();
  });

  btnVaultOpen.addEventListener("click", pickVaultFolder);
  btnVaultNewNote.addEventListener("click", () => createUntitledNote());
  btnVaultNewDir.addEventListener("click", () => createVaultFolderPrompt());
  btnVaultRefresh.addEventListener("click", () => refreshVault(true));
  vaultSearch.addEventListener("input", renderVaultTree);

  if (btnVaultTabFiles) btnVaultTabFiles.addEventListener("click", () => setVaultTab("files"));
  if (btnVaultTabSearch) {
    btnVaultTabSearch.addEventListener("click", () => {
      setVaultTab("search");
      if (vaultContentSearch) vaultContentSearch.focus();
    });
  }
  if (vaultContentSearch) {
    vaultContentSearch.addEventListener("input", () => {
      clearTimeout(contentSearchTimer);
      contentSearchTimer = setTimeout(() => {
        runContentSearch(vaultContentSearch.value);
      }, 180);
    });
  }

  if (qsInput) {
    qsInput.addEventListener("input", () => {
      qsSelected = 0;
      renderQuickSwitcher();
    });
    qsInput.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (qsItems.length) {
          qsSelected = (qsSelected + 1) % qsItems.length;
          renderQuickSwitcher();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (qsItems.length) {
          qsSelected = (qsSelected - 1 + qsItems.length) % qsItems.length;
          renderQuickSwitcher();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (qsItems[qsSelected]) {
          activateQuickItem(qsItems[qsSelected]);
        }
      }
    });
  }
  if (quickSwitcherOverlay) {
    quickSwitcherOverlay.addEventListener("click", (e) => {
      if (e.target === quickSwitcherOverlay) closeQuickSwitcher();
    });
  }

  if (btnMoveClose) btnMoveClose.addEventListener("click", closeMoveModal);
  if (moveModalOverlay) {
    moveModalOverlay.addEventListener("click", (e) => {
      if (e.target === moveModalOverlay) closeMoveModal();
    });
  }

  if (btnQuickSwitcher) btnQuickSwitcher.addEventListener("click", openQuickSwitcher);
  if (btnGlobalSearch) btnGlobalSearch.addEventListener("click", openGlobalSearch);

  // ---------- Dockable & Resizable Workspace Layout ----------
  const LAYOUT_KEY = "daijiro-ink-layout";
  const layoutState = {
    dockRight: false,
    sidebarWidth: 264,
  };

  function loadLayoutPrefs() {
    try {
      const raw = localStorage.getItem(LAYOUT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      layoutState.dockRight = Boolean(parsed && parsed.dockRight);
      layoutState.sidebarWidth = Math.min(480, Math.max(180, Number(parsed && parsed.sidebarWidth) || 264));
    } catch (_) {}
  }

  function saveLayoutPrefs() {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(layoutState));
    } catch (_) {}
  }

  function applyLayoutPrefs() {
    if (mainBody) mainBody.classList.toggle("dock-right", layoutState.dockRight);
    document.documentElement.style.setProperty("--sidebar-width", `${layoutState.sidebarWidth}px`);
  }

  function updateCompactMode() {
    if (!workspace) return;
    workspace.classList.toggle("is-compact", workspace.clientWidth > 0 && workspace.clientWidth < 760);
  }

  function bindResizer(handleEl, onDrag, onReset) {
    if (!handleEl) return;
    handleEl.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      handleEl.classList.add("dragging");
      document.body.style.cursor = "col-resize";

      const onMove = (ev) => onDrag(ev);
      const onUp = () => {
        handleEl.classList.remove("dragging");
        document.body.style.cursor = "";
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        saveLayoutPrefs();
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });

    handleEl.addEventListener("dblclick", () => {
      onReset();
      applyLayoutPrefs();
      saveLayoutPrefs();
    });
  }

  if (btnVaultDock) {
    btnVaultDock.addEventListener("click", () => {
      layoutState.dockRight = !layoutState.dockRight;
      applyLayoutPrefs();
      saveLayoutPrefs();
      showToast(layoutState.dockRight ? "Pastas acopladas à direita" : "Pastas acopladas à esquerda");
    });
  }

  bindResizer(
    sidebarResizer,
    (ev) => {
      if (!mainBody) return;
      const rect = mainBody.getBoundingClientRect();
      const raw = layoutState.dockRight ? rect.right - ev.clientX : ev.clientX - rect.left;
      layoutState.sidebarWidth = Math.round(Math.min(480, Math.max(180, raw)));
      applyLayoutPrefs();
      updateCompactMode();
    },
    () => {
      layoutState.sidebarWidth = 264;
    }
  );

  if (typeof ResizeObserver === "function" && workspace) {
    new ResizeObserver(updateCompactMode).observe(workspace);
  }
  window.addEventListener("resize", () => {
    updateCompactMode();
    hideSelectionMenu();
  });

  // ---------- Inline Note Title (Obsidian Style) ----------
  async function commitInlineTitle(moveFocusToEditor = false) {
    if (!noteTitleInput || titleCommitInFlight) return;
    titleCommitInFlight = true;
    try {
      const currentBase = stripNoteExtension(state.name);
      const clean = sanitizeFileName(noteTitleInput.value);

      if (!clean) {
        noteTitleInput.value = currentBase;
      } else if (clean !== currentBase) {
        if (invoke && state.path) {
          if (state.dirty) {
            await saveDocument(false, true);
          }
          const insideVault = Boolean(state.vault_path && state.path.startsWith(state.vault_path));
          const res = await invoke("rename_vault_entry", {
            vaultPath: insideVault ? state.vault_path : null,
            oldPath: state.path,
            newName: clean,
          });
          state.path = res.new_path;
          state.name = res.new_name;
          clearLocalDraft();
          updateTitle();
          persistPrefsNow();
          if (insideVault) {
            await refreshVault(false);
          }
        } else {
          const extMatch = /\.(md|markdown|txt)$/i.exec(state.name);
          const ext = extMatch ? extMatch[0] : ".md";
          state.name = `${clean}${ext}`;
          updateTitle();
          persistPrefsNow();
        }
      }

      if (moveFocusToEditor) {
        DaijiroSound.playEnter();
        cmEditor.focusStart();
      }
    } catch (err) {
      showToast(String(err));
      if (noteTitleInput) {
        noteTitleInput.value = stripNoteExtension(state.name);
      }
    } finally {
      titleCommitInFlight = false;
    }
  }

  if (noteTitleInput) {
    noteTitleInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commitInlineTitle(true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        noteTitleInput.value = stripNoteExtension(state.name);
        cmEditor.focus();
      }
    });
    noteTitleInput.addEventListener("blur", () => {
      commitInlineTitle(false);
    });
  }

  // ---------- Floating Selection Bubble Menu Actions ----------
  if (selectionMenu) {
    selectionMenu.addEventListener("mousedown", (e) => {
      e.preventDefault();
    });
  }

  function handleSelectionAction(action) {
    switch (action) {
      case "bold":
        cmEditor.wrapSelection("**", "**", "negrito");
        break;
      case "italic":
        cmEditor.wrapSelection("*", "*", "itálico");
        break;
      case "strike":
        cmEditor.wrapSelection("~~", "~~", "tachado");
        break;
      case "code":
        cmEditor.wrapSelection("`", "`", "código");
        break;
      case "highlight":
        cmEditor.toggleHighlight();
        break;
      case "wikilink":
        cmEditor.wrapSelection("[[", "]]", "Nota");
        break;
      case "link":
        cmEditor.insertMarkdownLink();
        break;
      case "sendTask": {
        const selected = cmEditor.getSelectedText();
        hideSelectionMenu();
        sendTextToDaijiroTasks(selected);
        break;
      }
    }
  }

  selectionButtons.forEach((btn) => {
    btn.addEventListener("click", () => handleSelectionAction(btn.dataset.sel));
  });

  loadLayoutPrefs();
  applyLayoutPrefs();
  updateCompactMode();

  btnNew.addEventListener("click", () => { closeAllMenus(); newDocument(); });
  btnOpen.addEventListener("click", () => { closeAllMenus(); openDocument(); });
  btnSave.addEventListener("click", () => { closeAllMenus(); saveDocument(false); });
  btnSaveAs.addEventListener("click", () => { closeAllMenus(); saveDocument(true); });
  btnExport.addEventListener("click", () => { closeAllMenus(); exportHtml(); });
  btnFullscreen.addEventListener("click", toggleFullscreen);

  function toggleRawMode() {
    state.raw_markdown = !state.raw_markdown;
    applyUIState();
    scheduleSavePrefs();
    cmEditor.focus();
    showToast(state.raw_markdown ? "Modo Markdown cru" : "Live Preview estilo Obsidian");
  }

  if (btnRawMode) btnRawMode.addEventListener("click", toggleRawMode);

  // ---------- Minimalist Toolbar Actions ----------
  if (editorToolbar) {
    editorToolbar.addEventListener("mousedown", (e) => {
      if (e.target.closest(".tb-btn")) {
        e.preventDefault();
      }
    });
  }

  async function handleToolbarAction(action) {
    switch (action) {
      case "h1":
        cmEditor.toggleLinePrefix("# ");
        break;
      case "h2":
        cmEditor.toggleLinePrefix("## ");
        break;
      case "bold":
        cmEditor.wrapSelection("**", "**", "negrito");
        break;
      case "italic":
        cmEditor.wrapSelection("*", "*", "itálico");
        break;
      case "strike":
        cmEditor.wrapSelection("~~", "~~", "tachado");
        break;
      case "inlineCode":
        cmEditor.wrapSelection("`", "`", "código");
        break;
      case "list":
        cmEditor.toggleLinePrefix("- ");
        break;
      case "orderedList":
        cmEditor.toggleOrderedList();
        break;
      case "task":
        cmEditor.toggleLinePrefix("- [ ] ");
        break;
      case "quote":
        cmEditor.toggleLinePrefix("> ");
        break;
      case "code":
        cmEditor.insertCodeBlock();
        break;
      case "table":
        cmEditor.insertTableTemplate();
        break;
      case "database": {
        if (!invoke || !state.vault_path) {
          showToast("Abra uma pasta do cofre em Pastas para criar um banco de dados");
          return;
        }
        const tpl = await showDatabaseTemplateDialog();
        if (!tpl) return;
        try {
          const createdDb = await databaseEngine.createDatabase(state.vault_path, tpl);
          if (createdDb && createdDb.id) {
            cmEditor.insertDatabaseBlock(createdDb.id);
          }
        } catch (err) {
          showToast(String(err));
        }
        break;
      }
      case "wikilink":
        cmEditor.insertWikilinkTrigger();
        break;
      case "image": {
        if (!invoke || !state.vault_path) {
          showToast("Abra uma pasta em Pastas para importar imagens");
          return;
        }
        try {
          const relPath = await invoke("import_vault_image", { vaultPath: state.vault_path });
          if (relPath) {
            cmEditor.insertImageMarkdown(relPath, "");
            showToast(`Imagem adicionada: ${relPath}`);
          }
        } catch (err) {
          showToast(String(err));
        }
        break;
      }
      case "sendTask":
        await sendTextToDaijiroTasks(cmEditor.getSelectedOrCurrentBlockText());
        break;
    }
  }

  toolbarButtons.forEach((btn) => {
    btn.addEventListener("click", () => handleToolbarAction(btn.dataset.tb));
  });

  if (btnExitFocus) {
    btnExitFocus.addEventListener("click", () => {
      state.focus_mode = false;
      applyUIState();
      scheduleSavePrefs();
      showToast("Modo Foco desativado");
      cmEditor.focus();
    });
  }

  function toggleFocusMode() {
    state.focus_mode = !state.focus_mode;
    if (state.focus_mode) {
      closeAllMenus();
      if (state.view_mode === "preview" || state.view_mode === "pomodoro") {
        state.view_mode = "editor";
      }
    }
    applyUIState();
    scheduleSavePrefs();
    cmEditor.focus();
    showToast(state.focus_mode ? "Modo Foco ativado" : "Modo Foco desativado");
  }

  function toggleTypewriterMode() {
    state.typewriter_mode = !state.typewriter_mode;
    applyUIState();
    scheduleSavePrefs();
    cmEditor.focus();
    showToast(state.typewriter_mode ? "Modo Centro ativado" : "Modo Centro desativado");
  }

  function toggleHemingwayMode() {
    state.hemingway_mode = !state.hemingway_mode;
    applyUIState();
    scheduleSavePrefs();
    cmEditor.focus();
    showToast(state.hemingway_mode ? "Modo Hemingway ativado" : "Modo Hemingway desativado");
  }

  function toggleWidthMode() {
    state.editor_width = state.editor_width === "wide" ? "normal" : "wide";
    applyUIState();
    scheduleSavePrefs();
    showToast(state.editor_width === "wide" ? "Largura: Ampla" : "Largura: Normal (~82ch)");
  }

  function toggleToolbarVisibility() {
    state.show_toolbar = !state.show_toolbar;
    applyUIState();
    scheduleSavePrefs();
    showToast(state.show_toolbar ? "Barra de formatação visível" : "Barra de formatação oculta");
  }

  function togglePomodoroVisibility() {
    state.show_pomodoro = !state.show_pomodoro;
    if (!state.show_pomodoro) closeAllMenus();
    applyUIState();
    scheduleSavePrefs();
    showToast(state.show_pomodoro ? "Pomodoro visível no topo" : "Pomodoro oculto no topo");
  }

  btnFocus.addEventListener("click", toggleFocusMode);
  btnTypewriter.addEventListener("click", toggleTypewriterMode);
  btnHemingway.addEventListener("click", toggleHemingwayMode);
  if (btnWidthMode) btnWidthMode.addEventListener("click", toggleWidthMode);
  if (btnToggleToolbar) btnToggleToolbar.addEventListener("click", toggleToolbarVisibility);
  if (btnTogglePomodoro) btnTogglePomodoro.addEventListener("click", togglePomodoroVisibility);

  pillFocus.addEventListener("click", toggleFocusMode);
  pillTypewriter.addEventListener("click", toggleTypewriterMode);
  pillHemingway.addEventListener("click", toggleHemingwayMode);

  btnSound.addEventListener("click", () => {
    state.sound_enabled = !state.sound_enabled;
    applyUIState();
    scheduleSavePrefs();
    if (state.sound_enabled) DaijiroSound.playEnter();
    showToast(state.sound_enabled ? "Som 8-bit ativado" : "Som 8-bit silenciado");
  });

  btnFontDec.addEventListener("click", () => setZoom(state.font_size - 1, true));
  btnFontInc.addEventListener("click", () => setZoom(state.font_size + 1, true));
  statZoom.addEventListener("click", () => setZoom(19, true));

  daijiroBtn.addEventListener("click", () => {
    DaijiroSound.playPet();
    daijiroOnPet();
  });

  if (daijiroStageCanvas) {
    daijiroStageCanvas.addEventListener("click", () => {
      DaijiroSound.playPet();
      daijiroOnPet();
    });
  }

  if (btnDaijiroCard && daijiroPopover) {
    btnDaijiroCard.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = daijiroPopover.classList.contains("hidden");
      closeAllMenus(willOpen ? daijiroPopover : null);
      daijiroPopover.classList.toggle("hidden", !willOpen);
      btnDaijiroCard.classList.toggle("open", willOpen);
      if (willOpen) {
        DaijiroCompanion.forceRender();
      }
    });
  }

  if (btnDaijiroClose && daijiroPopover) {
    btnDaijiroClose.addEventListener("click", () => closeAllMenus());
  }

  if (btnDaijiroPet) {
    btnDaijiroPet.addEventListener("click", () => {
      DaijiroSound.playPet();
      daijiroOnPet();
    });
  }

  if (btnDaijiroSip) {
    btnDaijiroSip.addEventListener("click", () => {
      DaijiroSound.playSip();
      DaijiroCompanion.doSip(true);
    });
  }

  if (btnDaijiroSnack) {
    btnDaijiroSnack.addEventListener("click", () => {
      DaijiroSound.playSnack();
      DaijiroCompanion.doSnack();
    });
  }

  // ---------- Bootstrap ----------
  async function boot() {
    loadThemePref();
    applyTheme(false);

    DaijiroCompanion.init({
      canvases: [daijiroCanvas, daijiroStageCanvas],
      moodEls: [daijiroMood, daijiroCardMood],
      bubbleEl: daijiroBubble,
      onStats: ({ mode, petCount }) => {
        if (daijiroPetCount) {
          daijiroPetCount.textContent = `${petCount} ${petCount === 1 ? "carinho" : "carinhos"}`;
        }
        if (daijiroLiveDot) {
          daijiroLiveDot.classList.toggle("sleep", mode === "sleep");
          daijiroLiveDot.classList.toggle(
            "focus",
            mode !== "sleep" && DaijiroPomodoro.isActive()
          );
        }
      },
    });
    DaijiroCompanion.setTheme(state.theme);

    DaijiroGraph.bindEvents(graphCanvas);
    DaijiroPomodoro.init({
      getWordCount: () => lastWordCount,
      onHideNumbersChange: (hide) => {
        state.pomodoro_hide_numbers = Boolean(hide);
        scheduleSavePrefs();
      },
      onStart: () => {
        DaijiroSound.playPomodoroStart();
      },
      onStateChange: (phase, running) => {
        DaijiroCompanion.onPomodoroState(phase, running);
      },
      onPhaseComplete: (finishedPhase, durationMins, deltaWords) => {
        DaijiroSound.playPomodoroEnd();
        hopDaijiro();
        DaijiroCompanion.onPomodoroComplete(finishedPhase);
        if (finishedPhase === "focus") {
          const wordNote = deltaWords > 0
            ? `+${deltaWords} ${deltaWords === 1 ? "palavra escrita" : "palavras escritas"}`
            : "hora da pausa!";
          showToast(`${durationMins} min concluídos · ${wordNote}`);
        } else {
          showToast("Pausa concluída! Pronto para o próximo foco.");
        }
      },
    });

    const prefs = await loadInitialPrefs();
    if (state.vault_path) {
      await refreshVault();
    } else {
      renderVaultTree();
    }

    let loaded = false;
    if (invoke) {
      try {
        const cliFile = await invoke("get_initial_file");
        if (cliFile) {
          setDocument(cliFile.content, cliFile.name, cliFile.path, false, true);
          loaded = true;
        }
      } catch (_) {}
    }

    if (!loaded && invoke && prefs && prefs.last_path) {
      try {
        const res = await invoke("read_markdown_path", { path: prefs.last_path });
        if (res) {
          setDocument(res.content, res.name, res.path, false);
          loaded = true;
        }
      } catch (_) {}
    }

    if (!loaded) {
      let draft = null;
      try {
        draft = localStorage.getItem(AUTOSAVE_KEY);
      } catch (_) {}
      if (draft) {
        setDocument(draft, "Sem título.md", null, false, true);
      } else {
        setDocument(
          "# Daijiro Ink\n\nEscreva sem distrações e conecte suas ideias com [[Links entre Notas]].\n\n- [ ] Abrir uma pasta em **Pastas** (`Ctrl+B`)\n- [ ] Visualizar as conexões no **Grafo** (`Ctrl+G`)\n- [ ] Testar o modo **Centro** (`Ctrl+Shift+T`) para manter a linha no meio da tela\n",
          "Sem título.md",
          null,
          false,
          true
        );
      }
    }

    if (state.vault_path) {
      renderVaultTree();
    }

    cmEditor.focus();
  }

  boot();
})();
