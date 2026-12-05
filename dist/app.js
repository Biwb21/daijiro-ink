(() => {
  const isTauri = Boolean(window.__TAURI__ && window.__TAURI__.core);
  const invoke = isTauri ? window.__TAURI__.core.invoke : null;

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

  // DOM Elements
  const editor = document.getElementById("editor");
  const editorScroll = document.getElementById("editor-scroll");
  const editorStage = document.getElementById("editor-stage");
  const focusBackdrop = document.getElementById("focus-backdrop");
  const smoothCaret = document.getElementById("smooth-caret");
  const previewContent = document.getElementById("preview-content");
  const workspace = document.getElementById("workspace");
  const docTitleEl = document.getElementById("doc-title");
  const docTitleBtn = document.getElementById("doc-title-btn");
  const dirtyDot = document.getElementById("dirty-dot");
  const toastEl = document.getElementById("toast");

  const btnSidebar = document.getElementById("btn-sidebar");
  const btnGraph = document.getElementById("btn-graph");
  const fileMenuWrap = document.getElementById("file-menu-wrap");
  const btnFileMenu = document.getElementById("btn-file-menu");
  const fileDropdown = document.getElementById("file-dropdown");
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
  const splitResizer = document.getElementById("split-resizer");
  const pomoLayout = document.getElementById("pomo-layout");
  const pomoResizer = document.getElementById("pomo-resizer");
  const vaultNameEl = document.getElementById("vault-name");
  const vaultTreeEl = document.getElementById("vault-tree");
  const vaultSearch = document.getElementById("vault-search");
  const btnVaultDock = document.getElementById("btn-vault-dock");
  const btnVaultOpen = document.getElementById("btn-vault-open");
  const btnVaultNewNote = document.getElementById("btn-vault-new-note");
  const btnVaultNewDir = document.getElementById("btn-vault-new-dir");
  const btnVaultRefresh = document.getElementById("btn-vault-refresh");

  // Graph Overlay Elements
  const graphOverlay = document.getElementById("graph-overlay");
  const graphCanvas = document.getElementById("graph-canvas");
  const graphStats = document.getElementById("graph-stats");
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
  const viewButtons = Array.from(document.querySelectorAll(".seg-btn"));

  // App State
  const state = {
    path: null,
    name: "sem-titulo.md",
    dirty: false,
    sound_enabled: true,
    focus_mode: false,
    hemingway_mode: false,
    typewriter_mode: false,
    view_mode: "editor",
    font_size: 19,
    font_family: "literata",
    theme: "charcoal",
    fullscreen: false,
    vault_path: null,
    sidebar_open: false,
    vault_tree: [],
    collapsed_dirs: new Set(),
  };

  let typingZenTimer = null;
  let caretIdleTimer = null;
  let toastTimer = null;
  let savePrefsTimer = null;
  let wheelZoomAccum = 0;
  let lastWordCount = 0;

  // ---------- Toast ----------
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2000);
  }

  // ---------- Dropdown & Popover Helpers ----------
  function closeAllMenus(except = null) {
    const menus = [
      { panel: fileDropdown, btn: btnFileMenu },
      { panel: modesDropdown, btn: btnModesMenu },
      { panel: fontDropdown, btn: btnFontMenu },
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
    if (window.DaijiroCompanion) {
      window.DaijiroCompanion.setTheme(state.theme);
    }
    if (announce) showToast(`Tema: ${current.label}`);
  }

  function cycleTheme() {
    const idx = THEMES.findIndex((t) => t.id === state.theme);
    state.theme = THEMES[(idx + 1) % THEMES.length].id;
    try {
      localStorage.setItem(THEME_KEY, state.theme);
    } catch (_) {}
    applyTheme(true);
  }

  // ---------- Living Daijiro Footer Reactions ----------
  function hopDaijiro() {
    if (!daijiroBtn) return;
    daijiroBtn.classList.remove("hop");
    void daijiroBtn.offsetWidth;
    daijiroBtn.classList.add("hop");
  }

  function daijiroOnType() {
    if (window.DaijiroCompanion) {
      window.DaijiroCompanion.onType(lastWordCount);
    }
  }

  function daijiroOnEnter() {
    hopDaijiro();
    if (window.DaijiroCompanion) {
      window.DaijiroCompanion.onEnter();
    }
  }

  function daijiroOnPet() {
    hopDaijiro();
    if (window.DaijiroCompanion) {
      window.DaijiroCompanion.onPet();
    }
  }

  // ---------- Preferences Persistence ----------
  function scheduleSavePrefs() {
    clearTimeout(savePrefsTimer);
    savePrefsTimer = setTimeout(() => {
      const payload = {
        sound_enabled: state.sound_enabled,
        focus_mode: state.focus_mode,
        hemingway_mode: state.hemingway_mode,
        typewriter_mode: state.typewriter_mode,
        view_mode: state.view_mode,
        font_size: state.font_size,
        font_family: state.font_family,
        last_path: state.path,
        vault_path: state.vault_path,
        sidebar_open: state.sidebar_open,
      };
      try {
        localStorage.setItem("daijiro-ink-prefs", JSON.stringify(payload));
      } catch (_) {}
      if (invoke) {
        invoke("save_preferences", { prefs: payload }).catch(() => {});
      }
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
      state.view_mode = ["editor", "split", "preview", "pomodoro"].includes(prefs.view_mode)
        ? prefs.view_mode
        : "editor";
      state.font_size = Math.min(36, Math.max(12, Number(prefs.font_size) || 19));
      if (prefs.font_family && FONTS[prefs.font_family]) {
        state.font_family = prefs.font_family;
      }
      state.vault_path = prefs.vault_path || null;
      state.sidebar_open = Boolean(prefs.sidebar_open);
    }
    applyUIState();
  }

  function applyUIState() {
    window.DaijiroSound.setEnabled(state.sound_enabled);
    btnSound.classList.toggle("active", state.sound_enabled);

    document.body.classList.toggle("focus-mode-on", state.focus_mode);
    btnFocus.classList.toggle("active", state.focus_mode);
    pillFocus.classList.toggle("hidden", !state.focus_mode);

    btnTypewriter.classList.toggle("active", state.typewriter_mode);
    btnTypewriter.setAttribute("aria-checked", String(state.typewriter_mode));
    pillTypewriter.classList.toggle("hidden", !state.typewriter_mode);

    btnHemingway.classList.toggle("active", state.hemingway_mode);
    btnHemingway.setAttribute("aria-checked", String(state.hemingway_mode));
    pillHemingway.classList.toggle("hidden", !state.hemingway_mode);

    if (modesActiveDot) {
      modesActiveDot.classList.toggle("hidden", !state.typewriter_mode && !state.hemingway_mode);
    }

    btnFullscreen.classList.toggle("active", state.fullscreen);

    btnSidebar.classList.toggle("active", state.sidebar_open);
    vaultSidebar.classList.toggle("hidden", !state.sidebar_open);
    if (sidebarResizer) sidebarResizer.classList.toggle("hidden", !state.sidebar_open);

    Object.keys(FONTS).forEach((k) => document.body.classList.remove(`font-${k}`));
    document.body.classList.add(`font-${state.font_family}`);
    fontLabel.textContent = FONTS[state.font_family] || "Pixelify";
    fontOptions.forEach((opt) =>
      opt.classList.toggle("active", opt.dataset.font === state.font_family)
    );

    document.documentElement.style.setProperty("--editor-size", `${state.font_size}px`);
    statZoom.textContent = `${state.font_size}px`;

    workspace.classList.remove("view-editor", "view-split", "view-preview", "view-pomodoro");
    workspace.classList.add(`view-${state.view_mode}`);
    viewButtons.forEach((b) => b.classList.toggle("active", b.dataset.view === state.view_mode));

    if (window.DaijiroPomodoro) {
      window.DaijiroPomodoro.syncExternalBars();
    }

    updateTitle();
    renderFocusBackdrop();
    syncTextareaHeight();
    renderPreview();
    requestAnimationFrame(() => updateSmoothCaret(false));
  }

  function updateTitle() {
    docTitleEl.textContent = state.name;
    dirtyDot.classList.toggle("visible", state.dirty);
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

  // ---------- Auto-grow Textarea (FIX: preserves scrollTop so page NEVER jumps!) ----------
  function syncTextareaHeight() {
    const prevScrollTop = editorScroll.scrollTop;
    editor.style.height = "auto";
    focusBackdrop.style.height = "auto";
    const h = Math.max(editor.scrollHeight, focusBackdrop.scrollHeight, window.innerHeight * 0.72);
    editor.style.height = `${h}px`;
    focusBackdrop.style.height = `${h}px`;
    editorScroll.scrollTop = prevScrollTop;
  }

  // ---------- Optional Typewriter Centering ----------
  function centerActiveLineIfNeeded(caretY) {
    if (!state.typewriter_mode) return;
    const stageOffsetTop = 46; // matches .editor-scroll padding-top
    const targetTop = Math.max(0, stageOffsetTop + caretY - editorScroll.clientHeight * 0.45);
    editorScroll.scrollTo({ top: targetTop, behavior: "smooth" });
  }

  // ---------- Stats ----------
  function updateStats() {
    const text = editor.value;
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    lastWordCount = words;
    const chars = text.length;
    const mins = words === 0 ? 0 : Math.max(1, Math.ceil(words / 200));

    statWords.textContent = `${words} ${words === 1 ? "palavra" : "palavras"}`;
    statChars.textContent = `${chars} caract.`;
    statRead.textContent = `${mins} min`;
  }

  // ---------- Markdown Preview + Checkboxes + [[Wikilinks]] ----------
  function renderPreview() {
    if (state.view_mode === "editor") return;
    previewContent.innerHTML = window.DaijiroMarkdown.render(editor.value);
  }

  previewContent.addEventListener("click", async (e) => {
    const box = e.target.closest(".task-box[data-line]");
    if (box) {
      const lineIdx = Number(box.dataset.line);
      const lines = editor.value.split("\n");
      if (lineIdx < 0 || lineIdx >= lines.length) return;
      lines[lineIdx] = lines[lineIdx].replace(
        /^(\s*[-*+]\s+\[)( |x|X)(\])/,
        (_, pre, mark, post) => `${pre}${mark.toLowerCase() === "x" ? " " : "x"}${post}`
      );
      editor.value = lines.join("\n");
      state.dirty = true;
      updateTitle();
      updateStats();
      renderFocusBackdrop();
      renderPreview();
      window.DaijiroSound.playPet();
      try {
        localStorage.setItem("daijiro-ink-autosave", editor.value);
      } catch (_) {}
      return;
    }

    const wiki = e.target.closest("a.wikilink[data-target]");
    if (wiki) {
      e.preventDefault();
      await openOrCreateWikilink(wiki.dataset.target);
    }
  });

  // ---------- Unified Visible Text Surface & Single-Source-of-Truth Smooth Caret ----------
  function escapeHtml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  let caretAnchorEl = null;

  function getCaretPos() {
    return editor.selectionDirection === "backward"
      ? editor.selectionStart || 0
      : editor.selectionEnd || 0;
  }

  function renderFocusBackdrop() {
    const text = editor.value;
    const pos = Math.min(text.length, Math.max(0, getCaretPos()));

    const anchor = document.createElement("span");
    anchor.className = "caret-anchor";
    anchor.textContent = "\ufeff";
    caretAnchorEl = anchor;

    focusBackdrop.textContent = "";

    if (!state.focus_mode) {
      const before = text.slice(0, pos);
      const after = text.slice(pos);
      if (before) focusBackdrop.appendChild(document.createTextNode(before));
      focusBackdrop.appendChild(anchor);
      if (after) focusBackdrop.appendChild(document.createTextNode(after));
      // Preserve trailing empty line height when text ends with newline
      if (after.endsWith("\n")) {
        focusBackdrop.appendChild(document.createTextNode("\u200b"));
      }
      return;
    }

    let start = text.lastIndexOf("\n", pos - 1);
    start = start === -1 ? 0 : start + 1;
    let end = text.indexOf("\n", pos);
    if (end === -1) end = text.length;

    const beforePara = text.slice(0, start);
    const activeBefore = text.slice(start, pos);
    const activeAfter = text.slice(pos, end);
    const afterPara = text.slice(end);

    if (beforePara) {
      const dimBefore = document.createElement("span");
      dimBefore.className = "focus-dim";
      dimBefore.textContent = beforePara;
      focusBackdrop.appendChild(dimBefore);
    }

    const activeSpan = document.createElement("span");
    activeSpan.className = "focus-active";
    if (activeBefore) activeSpan.appendChild(document.createTextNode(activeBefore));
    activeSpan.appendChild(anchor);
    if (activeAfter) activeSpan.appendChild(document.createTextNode(activeAfter));
    focusBackdrop.appendChild(activeSpan);

    const dimAfter = document.createElement("span");
    dimAfter.className = "focus-dim";
    dimAfter.textContent = afterPara + "\u200b";
    focusBackdrop.appendChild(dimAfter);
  }

  function getCaretCoordinates() {
    if (!caretAnchorEl || !caretAnchorEl.isConnected) {
      renderFocusBackdrop();
    }
    const cs = window.getComputedStyle(focusBackdrop);
    const stageRect = editorStage.getBoundingClientRect();
    const anchorRect = caretAnchorEl.getBoundingClientRect();

    const fontPx = parseFloat(cs.fontSize) || state.font_size;
    const caretH = Math.max(10, Math.round(fontPx * 0.94));
    const anchorH = anchorRect.height || fontPx;

    const rawX = anchorRect.left - stageRect.left;
    const x = Math.min(Math.max(0, rawX), Math.max(0, stageRect.width - 2));
    const y = anchorRect.top - stageRect.top + Math.round((anchorH - caretH) / 2);

    return { x, y, height: caretH };
  }

  function updateSmoothCaret(isActivelyTyping = false) {
    renderFocusBackdrop();

    if (
      state.view_mode === "preview" ||
      state.view_mode === "pomodoro" ||
      document.activeElement !== editor ||
      editor.selectionStart !== editor.selectionEnd
    ) {
      smoothCaret.classList.remove("visible", "idle");
      return;
    }

    const { x, y, height } = getCaretCoordinates();
    smoothCaret.style.height = `${height}px`;
    smoothCaret.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    smoothCaret.classList.add("visible");

    if (isActivelyTyping) {
      centerActiveLineIfNeeded(y);
      smoothCaret.classList.remove("idle");
      clearTimeout(caretIdleTimer);
      caretIdleTimer = setTimeout(() => {
        if (document.activeElement === editor) {
          smoothCaret.classList.add("idle");
        }
      }, 480);
    } else if (!smoothCaret.classList.contains("idle")) {
      smoothCaret.classList.add("idle");
    }
  }

  // ---------- Smart Auto-List Continuation on Enter & Tab ----------
  function replaceRange(start, end, insertion) {
    const prevScrollTop = editorScroll.scrollTop;
    editor.value = editor.value.slice(0, start) + insertion + editor.value.slice(end);
    const nextPos = start + insertion.length;
    editor.selectionStart = editor.selectionEnd = nextPos;
    editorScroll.scrollTop = prevScrollTop;
    editor.dispatchEvent(new Event("input"));
  }

  function handleSmartListEnter() {
    if (editor.selectionStart !== editor.selectionEnd) return false;
    const pos = editor.selectionStart;
    const text = editor.value;
    const lineStart = text.lastIndexOf("\n", pos - 1) + 1;
    const lineBeforeCaret = text.slice(lineStart, pos);
    const nextNl = text.indexOf("\n", pos);
    const restOfLine = text.slice(pos, nextNl === -1 ? text.length : nextNl);

    const taskMatch = lineBeforeCaret.match(/^(\s*)([-*+])\s+\[( |x|X)\]\s+(.*)$/);
    if (taskMatch) {
      const [, indent, bullet, , content] = taskMatch;
      if (content.trim() === "" && restOfLine.trim() === "") {
        replaceRange(lineStart, pos, "");
      } else {
        replaceRange(pos, pos, `\n${indent}${bullet} [ ] `);
      }
      return true;
    }

    const bulletMatch = lineBeforeCaret.match(/^(\s*)([-*+])\s+(.*)$/);
    if (bulletMatch) {
      const [, indent, bullet, content] = bulletMatch;
      if (content.trim() === "" && restOfLine.trim() === "") {
        replaceRange(lineStart, pos, "");
      } else {
        replaceRange(pos, pos, `\n${indent}${bullet} `);
      }
      return true;
    }

    const orderedMatch = lineBeforeCaret.match(/^(\s*)(\d+)([.)])\s+(.*)$/);
    if (orderedMatch) {
      const [, indent, numStr, punct, content] = orderedMatch;
      if (content.trim() === "" && restOfLine.trim() === "") {
        replaceRange(lineStart, pos, "");
      } else {
        const nextNum = parseInt(numStr, 10) + 1;
        replaceRange(pos, pos, `\n${indent}${nextNum}${punct} `);
      }
      return true;
    }

    const quoteMatch = lineBeforeCaret.match(/^(\s*>\s?)(.*)$/);
    if (quoteMatch) {
      const [, prefix, content] = quoteMatch;
      if (content.trim() === "" && restOfLine.trim() === "") {
        replaceRange(lineStart, pos, "");
      } else {
        replaceRange(pos, pos, `\n${prefix}`);
      }
      return true;
    }

    return false;
  }

  function handleSmartTab(isShift) {
    const pos = editor.selectionStart;
    const end = editor.selectionEnd;
    const text = editor.value;
    const lineStart = text.lastIndexOf("\n", pos - 1) + 1;
    const lineEndIdx = text.indexOf("\n", pos);
    const lineEnd = lineEndIdx === -1 ? text.length : lineEndIdx;
    const currentLine = text.slice(lineStart, lineEnd);

    const isListLine = /^\s*([-*+]\s+|\d+[.)]\s+)/.test(currentLine);
    if (isListLine) {
      const prevScrollTop = editorScroll.scrollTop;
      if (isShift) {
        if (currentLine.startsWith("  ")) {
          editor.value = text.slice(0, lineStart) + currentLine.slice(2) + text.slice(lineEnd);
          editor.selectionStart = Math.max(lineStart, pos - 2);
          editor.selectionEnd = Math.max(lineStart, end - 2);
          editorScroll.scrollTop = prevScrollTop;
          editor.dispatchEvent(new Event("input"));
        }
      } else {
        editor.value = text.slice(0, lineStart) + "  " + currentLine + text.slice(lineEnd);
        editor.selectionStart = pos + 2;
        editor.selectionEnd = end + 2;
        editorScroll.scrollTop = prevScrollTop;
        editor.dispatchEvent(new Event("input"));
      }
      return;
    }

    if (!isShift) {
      replaceRange(pos, end, "  ");
    }
  }

  // ---------- Vault (Obsidian-style Folders) ----------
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

  function renderVaultTree() {
    if (!state.vault_path) {
      vaultNameEl.textContent = "Sem pasta aberta";
      vaultTreeEl.innerHTML =
        '<div class="vault-empty">Clique em <strong>Pasta</strong> acima para abrir uma pasta de notas estilo Obsidian.</div>';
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
        '<div class="vault-empty">Pasta vazia. Clique em <strong>+Nota</strong> para criar sua primeira nota.</div>';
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
    return row;
  }

  async function refreshVault() {
    if (!invoke || !state.vault_path) {
      renderVaultTree();
      return;
    }
    try {
      state.vault_tree = await invoke("list_vault_tree", { rootPath: state.vault_path });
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
        await refreshVault();
        showToast(`Cofre aberto: ${basename(folder)}`);
      }
    } catch (err) {
      showToast(String(err));
    }
  }

  async function openVaultNotePath(filePath) {
    if (!invoke) return;
    if (state.dirty && state.path) {
      await saveDocument(false);
    } else if (state.dirty && !confirm("Há alterações não salvas. Abrir outra nota mesmo assim?")) {
      return;
    }
    try {
      const res = await invoke("read_markdown_path", { path: filePath });
      if (res) {
        setDocument(res.content, res.name, res.path, false);
        renderVaultTree();
        editor.focus();
      }
    } catch (err) {
      showToast(String(err));
    }
  }

  async function createVaultNotePrompt(defaultName = "") {
    if (!invoke || !state.vault_path) {
      showToast("Abra uma pasta no painel Pastas primeiro");
      return;
    }
    const name = defaultName || prompt("Nome da nova nota (ex.: Ideias de Física):");
    if (!name || !name.trim()) return;
    try {
      const res = await invoke("create_vault_note", {
        dirPath: state.vault_path,
        fileName: name.trim(),
      });
      setDocument(res.content, res.name, res.path, false);
      await refreshVault();
      editor.focus();
      showToast(`Nota criada: ${res.name}`);
    } catch (err) {
      showToast(String(err));
    }
  }

  async function createVaultFolderPrompt() {
    if (!invoke || !state.vault_path) {
      showToast("Abra uma pasta no painel Pastas primeiro");
      return;
    }
    const name = prompt("Nome da nova subpasta:");
    if (!name || !name.trim()) return;
    try {
      await invoke("create_vault_folder", {
        dirPath: state.vault_path,
        folderName: name.trim(),
      });
      await refreshVault();
      showToast(`Pasta criada: ${name.trim()}`);
    } catch (err) {
      showToast(String(err));
    }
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
    } else if (confirm(`A nota "${clean}" ainda não existe no cofre. Criar agora?`)) {
      await createVaultNotePrompt(clean);
    }
  }

  // ---------- Graph View ----------
  function buildLocalPreviewGraph() {
    const currentLabel = state.name.replace(/\.(md|markdown|txt)$/i, "");
    const nodes = [{ id: "current", label: currentLabel, path: state.path, exists: true }];
    const edges = [];
    const seen = new Set();
    const regex = /\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g;
    let m;
    while ((m = regex.exec(editor.value)) !== null) {
      const target = m[1].split("#")[0].trim();
      if (!target || seen.has(target.toLowerCase())) continue;
      seen.add(target.toLowerCase());
      const id = `phantom::${target.toLowerCase()}`;
      nodes.push({ id, label: target, path: null, exists: false });
      edges.push({ source: "current", target: id });
    }
    return { nodes, edges };
  }

  async function openGraphView() {
    graphOverlay.classList.remove("hidden");
    if (window.DaijiroPomodoro) window.DaijiroPomodoro.syncExternalBars();
    let data = null;

    if (invoke && state.vault_path) {
      if (state.dirty && state.path) {
        await saveDocument(false);
      }
      try {
        data = await invoke("scan_vault_graph", { rootPath: state.vault_path });
      } catch (err) {
        showToast(String(err));
      }
    }
    if (!data) {
      data = buildLocalPreviewGraph();
    }

    graphStats.textContent = `${data.nodes.length} ${data.nodes.length === 1 ? "nota" : "notas"} · ${data.edges.length} ${data.edges.length === 1 ? "conexão" : "conexões"}`;

    window.DaijiroGraph.start(graphCanvas, data, state.path, async (node) => {
      closeGraphView();
      if (node.exists && node.path) {
        await openVaultNotePath(node.path);
      } else if (!node.exists && state.vault_path) {
        if (confirm(`Criar a nota "${node.label}" no cofre?`)) {
          await createVaultNotePrompt(node.label);
        }
      }
    });
  }

  function closeGraphView() {
    graphOverlay.classList.add("hidden");
    window.DaijiroGraph.stop();
    if (window.DaijiroPomodoro) window.DaijiroPomodoro.syncExternalBars();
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

  // ---------- File Operations ----------
  function setDocument(content, name, path, dirty = false) {
    editor.value = content;
    state.name = name || "sem-titulo.md";
    state.path = path || null;
    state.dirty = dirty;
    updateTitle();
    syncTextareaHeight();
    updateStats();
    renderFocusBackdrop();
    renderPreview();
    scheduleSavePrefs();
    requestAnimationFrame(() => updateSmoothCaret(false));
  }

  function newDocument() {
    if (state.dirty && !confirm("Há alterações não salvas. Criar um novo documento mesmo assim?")) {
      return;
    }
    setDocument("", "sem-titulo.md", null, false);
    renderVaultTree();
    editor.focus();
    showToast("Novo documento pronto");
  }

  async function openDocument() {
    if (invoke) {
      try {
        const res = await invoke("open_markdown_file");
        if (res) {
          setDocument(res.content, res.name, res.path, false);
          renderVaultTree();
          editor.focus();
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

  async function saveDocument(forceAs = false) {
    if (invoke) {
      try {
        const cmd = forceAs ? "save_markdown_as" : "save_markdown_file";
        const args = forceAs
          ? { content: editor.value, suggestedName: state.name }
          : { path: state.path, content: editor.value, suggestedName: state.name };
        const res = await invoke(cmd, args);
        if (res) {
          state.path = res.path;
          state.name = res.name;
          state.dirty = false;
          updateTitle();
          scheduleSavePrefs();
          if (state.vault_path) await refreshVault();
          if (window.DaijiroSound && window.DaijiroSound.playSave) window.DaijiroSound.playSave();
          if (window.DaijiroCompanion) window.DaijiroCompanion.onSave();
          showToast(`Salvo: ${res.name}`);
        }
      } catch (err) {
        showToast(String(err));
      }
      return;
    }
    downloadBlob(state.name, editor.value, "text/markdown;charset=utf-8");
    state.dirty = false;
    updateTitle();
    if (window.DaijiroSound && window.DaijiroSound.playSave) window.DaijiroSound.playSave();
    if (window.DaijiroCompanion) window.DaijiroCompanion.onSave();
    showToast(`Baixado: ${state.name}`);
  }

  async function exportHtml() {
    const base = state.name.replace(/\.(md|markdown|txt)$/i, "");
    const htmlName = `${base || "documento"}.html`;
    const html = window.DaijiroMarkdown.buildStandaloneHtml(base || "Daijiro Ink", editor.value);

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

  // ---------- Editor Events ----------
  editor.addEventListener("keydown", (e) => {
    if (state.hemingway_mode) {
      const isCut = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "x";
      if (e.key === "Backspace" || e.key === "Delete" || isCut) {
        e.preventDefault();
        window.DaijiroSound.playBlock();
        if (window.DaijiroCompanion) window.DaijiroCompanion.onBlock();
        pillHemingway.classList.remove("nudge");
        void pillHemingway.offsetWidth;
        pillHemingway.classList.add("nudge");
        return;
      }
    }

    if (e.key === "Tab") {
      e.preventDefault();
      handleSmartTab(e.shiftKey);
      return;
    }

    if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      window.DaijiroSound.playEnter();
      daijiroOnEnter();
      smoothCaret.classList.add("enter-pulse");
      setTimeout(() => smoothCaret.classList.remove("enter-pulse"), 170);

      if (!e.shiftKey && handleSmartListEnter()) {
        e.preventDefault();
      }
    }
  });

  editor.addEventListener("input", () => {
    state.dirty = true;
    updateTitle();
    renderFocusBackdrop();
    syncTextareaHeight();
    updateStats();
    renderPreview();
    enterTypingZen();
    daijiroOnType();
    try {
      localStorage.setItem("daijiro-ink-autosave", editor.value);
    } catch (_) {}
    requestAnimationFrame(() => updateSmoothCaret(true));
  });

  ["click", "keyup", "focus", "select", "mouseup", "compositionupdate", "compositionend"].forEach((ev) => {
    editor.addEventListener(ev, () => {
      renderFocusBackdrop();
      requestAnimationFrame(() => updateSmoothCaret(ev === "keyup" || ev === "compositionupdate"));
    });
  });

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      renderFocusBackdrop();
      syncTextareaHeight();
      requestAnimationFrame(() => updateSmoothCaret(false));
    });
  }

  editor.addEventListener("blur", () => {
    clearTimeout(caretIdleTimer);
    smoothCaret.classList.remove("visible", "idle");
  });

  editorScroll.addEventListener("click", (e) => {
    if (e.target === editorScroll) {
      editor.focus();
      requestAnimationFrame(() => updateSmoothCaret(false));
    }
  });

  window.addEventListener("resize", () => {
    syncTextareaHeight();
    requestAnimationFrame(() => updateSmoothCaret(false));
  });

  // ---------- Global Keyboard Shortcuts ----------
  document.addEventListener("keydown", (e) => {
    if (e.key === "F11") {
      e.preventDefault();
      toggleFullscreen();
      return;
    }

    if (e.key === "Escape") {
      closeAllMenus();
      if (!graphOverlay.classList.contains("hidden")) {
        closeGraphView();
        return;
      }
      if (state.focus_mode) {
        state.focus_mode = false;
        applyUIState();
        scheduleSavePrefs();
        showToast("Modo Foco desativado");
        return;
      }
      if (state.fullscreen) {
        toggleFullscreen();
      }
      return;
    }

    if (
      e.code === "Space" &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      state.view_mode === "pomodoro" &&
      !state.focus_mode &&
      graphOverlay.classList.contains("hidden")
    ) {
      const tag = document.activeElement ? document.activeElement.tagName : "";
      if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "BUTTON") {
        e.preventDefault();
        if (window.DaijiroPomodoro) window.DaijiroPomodoro.toggle();
        return;
      }
    }

    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const key = e.key.toLowerCase();

    if (key === "b") {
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
      state.focus_mode = !state.focus_mode;
      applyUIState();
      scheduleSavePrefs();
      showToast(state.focus_mode ? "Modo Foco ativado" : "Modo Foco desativado");
    } else if (key === "t" && e.shiftKey) {
      e.preventDefault();
      state.typewriter_mode = !state.typewriter_mode;
      applyUIState();
      scheduleSavePrefs();
      showToast(state.typewriter_mode ? "Modo Centro ativado" : "Modo Centro desativado");
    } else if (key === "h" && e.shiftKey) {
      e.preventDefault();
      state.hemingway_mode = !state.hemingway_mode;
      applyUIState();
      scheduleSavePrefs();
      showToast(state.hemingway_mode ? "Modo Hemingway ativado" : "Modo Hemingway desativado");
    } else if (key === "1") {
      e.preventDefault();
      state.view_mode = "editor";
      applyUIState();
      scheduleSavePrefs();
    } else if (key === "2") {
      e.preventDefault();
      state.view_mode = "split";
      applyUIState();
      scheduleSavePrefs();
    } else if (key === "3") {
      e.preventDefault();
      state.view_mode = "preview";
      applyUIState();
      scheduleSavePrefs();
    } else if (key === "4") {
      e.preventDefault();
      state.view_mode = "pomodoro";
      applyUIState();
      scheduleSavePrefs();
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
      editor.focus();
    });
  });

  document.addEventListener("click", (e) => {
    const insideMenu =
      (fileMenuWrap && fileMenuWrap.contains(e.target)) ||
      (modesMenuWrap && modesMenuWrap.contains(e.target)) ||
      (fontMenuWrap && fontMenuWrap.contains(e.target)) ||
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
    if (state.sidebar_open && state.vault_path) refreshVault();
  });

  btnGraph.addEventListener("click", openGraphView);
  btnGraphClose.addEventListener("click", closeGraphView);
  btnGraphRefresh.addEventListener("click", openGraphView);
  graphOverlay.addEventListener("click", (e) => {
    if (e.target === graphOverlay) closeGraphView();
  });

  btnVaultOpen.addEventListener("click", pickVaultFolder);
  btnVaultNewNote.addEventListener("click", () => createVaultNotePrompt());
  btnVaultNewDir.addEventListener("click", createVaultFolderPrompt);
  btnVaultRefresh.addEventListener("click", refreshVault);
  vaultSearch.addEventListener("input", renderVaultTree);

  // ---------- Dockable & Resizable Workspace Layout ----------
  const LAYOUT_KEY = "daijiro-ink-layout";
  const layoutState = {
    dockRight: false,
    sidebarWidth: 264,
    splitRatio: 50,
    pomoRatio: 50,
  };

  function loadLayoutPrefs() {
    try {
      const raw = localStorage.getItem(LAYOUT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      layoutState.dockRight = Boolean(parsed && parsed.dockRight);
      layoutState.sidebarWidth = Math.min(480, Math.max(180, Number(parsed && parsed.sidebarWidth) || 264));
      layoutState.splitRatio = Math.min(75, Math.max(25, Number(parsed && parsed.splitRatio) || 50));
      layoutState.pomoRatio = Math.min(68, Math.max(32, Number(parsed && parsed.pomoRatio) || 50));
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
    document.documentElement.style.setProperty("--split-left", `${layoutState.splitRatio}fr`);
    document.documentElement.style.setProperty("--split-right", `${100 - layoutState.splitRatio}fr`);
    document.documentElement.style.setProperty("--pomo-left", `${layoutState.pomoRatio}fr`);
    document.documentElement.style.setProperty("--pomo-right", `${100 - layoutState.pomoRatio}fr`);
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
      document.body.style.cursor = workspace.classList.contains("is-compact") && handleEl === splitResizer
        ? "row-resize"
        : "col-resize";

      const onMove = (ev) => onDrag(ev);
      const onUp = () => {
        handleEl.classList.remove("dragging");
        document.body.style.cursor = "";
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        saveLayoutPrefs();
        requestAnimationFrame(() => updateSmoothCaret(false));
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });

    handleEl.addEventListener("dblclick", () => {
      onReset();
      applyLayoutPrefs();
      saveLayoutPrefs();
      requestAnimationFrame(() => updateSmoothCaret(false));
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

  bindResizer(
    splitResizer,
    (ev) => {
      const panes = workspace.querySelector(".workspace-panes");
      if (!panes) return;
      const rect = panes.getBoundingClientRect();
      if (workspace.classList.contains("is-compact")) {
        const pct = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100;
        layoutState.splitRatio = Math.round(Math.min(75, Math.max(25, pct)));
      } else {
        const pct = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100;
        layoutState.splitRatio = Math.round(Math.min(75, Math.max(25, pct)));
      }
      applyLayoutPrefs();
    },
    () => {
      layoutState.splitRatio = 50;
    }
  );

  bindResizer(
    pomoResizer,
    (ev) => {
      if (!pomoLayout) return;
      const rect = pomoLayout.getBoundingClientRect();
      const pct = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      layoutState.pomoRatio = Math.round(Math.min(68, Math.max(32, pct)));
      applyLayoutPrefs();
    },
    () => {
      layoutState.pomoRatio = 50;
    }
  );

  if (typeof ResizeObserver === "function" && workspace) {
    new ResizeObserver(updateCompactMode).observe(workspace);
  }
  window.addEventListener("resize", updateCompactMode);

  loadLayoutPrefs();
  applyLayoutPrefs();
  updateCompactMode();

  btnNew.addEventListener("click", () => { closeAllMenus(); newDocument(); });
  btnOpen.addEventListener("click", () => { closeAllMenus(); openDocument(); });
  btnSave.addEventListener("click", () => { closeAllMenus(); saveDocument(false); });
  btnSaveAs.addEventListener("click", () => { closeAllMenus(); saveDocument(true); });
  btnExport.addEventListener("click", () => { closeAllMenus(); exportHtml(); });
  btnFullscreen.addEventListener("click", toggleFullscreen);

  viewButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.view_mode = btn.dataset.view;
      applyUIState();
      scheduleSavePrefs();
    });
  });

  if (btnExitFocus) {
    btnExitFocus.addEventListener("click", () => {
      state.focus_mode = false;
      applyUIState();
      scheduleSavePrefs();
      showToast("Modo Foco desativado");
      editor.focus();
    });
  }

  function toggleFocusMode() {
    state.focus_mode = !state.focus_mode;
    if (state.focus_mode) closeAllMenus();
    applyUIState();
    scheduleSavePrefs();
    showToast(state.focus_mode ? "Modo Foco ativado" : "Modo Foco desativado");
  }

  function toggleTypewriterMode() {
    state.typewriter_mode = !state.typewriter_mode;
    applyUIState();
    scheduleSavePrefs();
    showToast(state.typewriter_mode ? "Modo Centro ativado" : "Modo Centro desativado");
  }

  function toggleHemingwayMode() {
    state.hemingway_mode = !state.hemingway_mode;
    applyUIState();
    scheduleSavePrefs();
    showToast(state.hemingway_mode ? "Modo Hemingway ativado" : "Modo Hemingway desativado");
  }

  btnFocus.addEventListener("click", toggleFocusMode);
  btnTypewriter.addEventListener("click", toggleTypewriterMode);
  btnHemingway.addEventListener("click", toggleHemingwayMode);

  pillFocus.addEventListener("click", toggleFocusMode);
  pillTypewriter.addEventListener("click", toggleTypewriterMode);
  pillHemingway.addEventListener("click", toggleHemingwayMode);

  btnSound.addEventListener("click", () => {
    state.sound_enabled = !state.sound_enabled;
    applyUIState();
    scheduleSavePrefs();
    if (state.sound_enabled) window.DaijiroSound.playEnter();
    showToast(state.sound_enabled ? "Som 8-bit ativado" : "Som 8-bit silenciado");
  });

  btnFontDec.addEventListener("click", () => setZoom(state.font_size - 1, true));
  btnFontInc.addEventListener("click", () => setZoom(state.font_size + 1, true));
  statZoom.addEventListener("click", () => setZoom(19, true));

  daijiroBtn.addEventListener("click", () => {
    window.DaijiroSound.playPet();
    daijiroOnPet();
  });

  if (daijiroStageCanvas) {
    daijiroStageCanvas.addEventListener("click", () => {
      window.DaijiroSound.playPet();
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
      if (willOpen && window.DaijiroCompanion) {
        window.DaijiroCompanion.forceRender();
      }
    });
  }

  if (btnDaijiroClose && daijiroPopover) {
    btnDaijiroClose.addEventListener("click", () => closeAllMenus());
  }

  if (btnDaijiroPet) {
    btnDaijiroPet.addEventListener("click", () => {
      window.DaijiroSound.playPet();
      daijiroOnPet();
    });
  }

  if (btnDaijiroSip) {
    btnDaijiroSip.addEventListener("click", () => {
      if (window.DaijiroSound && window.DaijiroSound.playSip) window.DaijiroSound.playSip();
      if (window.DaijiroCompanion) window.DaijiroCompanion.doSip(true);
    });
  }

  if (btnDaijiroSnack) {
    btnDaijiroSnack.addEventListener("click", () => {
      if (window.DaijiroSound && window.DaijiroSound.playSnack) window.DaijiroSound.playSnack();
      if (window.DaijiroCompanion) window.DaijiroCompanion.doSnack();
    });
  }

  // ---------- Bootstrap ----------
  async function boot() {
    loadThemePref();
    applyTheme(false);

    if (window.DaijiroCompanion) {
      window.DaijiroCompanion.init({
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
              mode !== "sleep" &&
                window.DaijiroPomodoro &&
                window.DaijiroPomodoro.isActive()
            );
          }
        },
      });
      window.DaijiroCompanion.setTheme(state.theme);
    }

    window.DaijiroGraph.bindEvents(graphCanvas);
    if (window.DaijiroPomodoro) {
      window.DaijiroPomodoro.init({
        getContext: () => ({
          viewMode: state.view_mode,
          focusMode: state.focus_mode,
          graphOpen: !graphOverlay.classList.contains("hidden"),
        }),
        onOpenTab: () => {
          if (!graphOverlay.classList.contains("hidden")) {
            closeGraphView();
          }
          if (state.focus_mode) {
            state.focus_mode = false;
          }
          state.view_mode = "pomodoro";
          applyUIState();
          scheduleSavePrefs();
        },
        onStart: () => {
          window.DaijiroSound.playPomodoroStart();
        },
        onStateChange: (phase, running) => {
          if (window.DaijiroCompanion) {
            window.DaijiroCompanion.onPomodoroState(phase, running);
          }
        },
        onPhaseComplete: (finishedPhase, message) => {
          window.DaijiroSound.playPomodoroEnd();
          hopDaijiro();
          if (window.DaijiroCompanion) {
            window.DaijiroCompanion.onPomodoroComplete(finishedPhase);
          }
          showToast(message);
        },
      });
    }
    await loadInitialPrefs();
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
          setDocument(cliFile.content, cliFile.name, cliFile.path, false);
          loaded = true;
        }
      } catch (_) {}
    }

    if (!loaded) {
      const draft = localStorage.getItem("daijiro-ink-autosave");
      if (draft) {
        setDocument(draft, "sem-titulo.md", null, false);
      } else {
        setDocument(
          "# Daijiro Ink\n\nEscreva sem distrações e conecte suas ideias com [[Links entre Notas]].\n\n- [ ] Abrir uma pasta em **Pastas** (`Ctrl+B`)\n- [ ] Visualizar as conexões no **Grafo** (`Ctrl+G`)\n- [ ] Testar o modo **Centro** (`Ctrl+Shift+T`) para manter a linha no meio da tela\n",
          "sem-titulo.md",
          null,
          false
        );
      }
    }

    editor.focus();
    editor.selectionStart = editor.selectionEnd = editor.value.length;
    requestAnimationFrame(() => updateSmoothCaret(false));
  }

  boot();
})();
