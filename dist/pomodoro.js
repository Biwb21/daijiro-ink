// Timer Pomodoro integrado + barra de progressão azul discreta + lista de blocos editável
window.DaijiroPomodoro = (() => {
  const STORAGE_KEY = "daijiro-ink-pomodoro";
  const RING_CIRCUMFERENCE = 2 * Math.PI * 88; // r = 88 -> ~552.92

  const PHASES = {
    focus: {
      label: "Foco",
      shortTag: "FOCO",
      doneText: "Foco concluído! Hora de fazer uma pausa.",
      min: 1,
      max: 120,
      defaultMinutes: 25,
    },
    short: {
      label: "Pausa curta",
      shortTag: "PAUSA CURTA",
      doneText: "Pausa curta concluída! De volta ao foco.",
      min: 1,
      max: 60,
      defaultMinutes: 5,
    },
    long: {
      label: "Pausa longa",
      shortTag: "PAUSA LONGA",
      doneText: "Pausa longa concluída! Pronto para o próximo ciclo.",
      min: 1,
      max: 90,
      defaultMinutes: 15,
    },
  };

  function createDefaultBlocks() {
    return [
      { id: "ex-1", title: "Definir objetivo e tópicos da nota", minutes: 15, done: false },
      { id: "ex-2", title: "Escrever rascunho sem interrupções", minutes: 25, done: false },
      { id: "ex-3", title: "Aprofundar argumentos e exemplos", minutes: 25, done: false },
      { id: "ex-4", title: "Revisar texto e ligar [[notas]]", minutes: 15, done: false },
    ];
  }

  const state = {
    phase: "focus",
    status: "idle", // "idle" | "running" | "paused"
    durations: {
      focus: 25,
      short: 5,
      long: 15,
    },
    task: "",
    autoStart: false,
    completedCycles: 0,
    totalMs: 25 * 60 * 1000,
    remainingMs: 25 * 60 * 1000,
    endAt: 0,
    blocks: createDefaultBlocks(),
    activeBlockId: null,
  };

  let tickTimer = null;
  let hooks = {
    getContext: () => ({ viewMode: "editor", focusMode: false, graphOpen: false }),
    onOpenTab: () => {},
    onStart: () => {},
    onStateChange: () => {},
    onPhaseComplete: () => {},
  };

  // DOM refs
  let cardEl = null;
  let displayEl = null;
  let ringPhaseEl = null;
  let ringFillEl = null;
  let subtitleEl = null;
  let statusBadgeEl = null;
  let cyclesEl = null;
  let cycleDots = [];
  let taskInputEl = null;
  let toggleBtn = null;
  let resetBtn = null;
  let skipBtn = null;
  let autoStartInput = null;
  let phaseButtons = [];
  let stepButtons = [];
  let durationInputs = {};
  let viewPomodoroBtn = null;
  let externalBars = [];

  // Planner DOM refs
  let taskListEl = null;
  let listSummaryEl = null;
  let listProgressEl = null;
  let listRemainingEl = null;
  let listSampleBtn = null;
  let listClearDoneBtn = null;
  let addFormEl = null;
  let newTitleInput = null;
  let newMinsInput = null;

  function clampMinutes(phase, value) {
    const cfg = PHASES[phase];
    const num = Math.round(Number(value));
    if (!Number.isFinite(num)) return cfg.defaultMinutes;
    return Math.min(cfg.max, Math.max(cfg.min, num));
  }

  function clampBlockMinutes(value) {
    const num = Math.round(Number(value));
    if (!Number.isFinite(num)) return 25;
    return Math.min(180, Math.max(1, num));
  }

  function formatMs(ms) {
    const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function formatClockEnd(timestamp) {
    const d = new Date(timestamp);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function getProgressPct() {
    if (state.totalMs <= 0) return 0;
    const elapsed = state.totalMs - state.remainingMs;
    return Math.min(100, Math.max(0, (elapsed / state.totalMs) * 100));
  }

  function isActive() {
    return state.status === "running" || state.status === "paused";
  }

  function saveConfig() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          durations: state.durations,
          task: state.task,
          autoStart: state.autoStart,
          completedCycles: state.completedCycles,
          blocks: state.blocks,
          activeBlockId: state.activeBlockId,
        })
      );
    } catch (_) {}
  }

  function loadConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.durations) {
        state.durations.focus = clampMinutes("focus", parsed.durations.focus);
        state.durations.short = clampMinutes("short", parsed.durations.short);
        state.durations.long = clampMinutes("long", parsed.durations.long);
      }
      state.task = typeof (parsed && parsed.task) === "string" ? parsed.task : "";
      state.autoStart = Boolean(parsed && parsed.autoStart);
      state.completedCycles = Math.max(0, Number(parsed && parsed.completedCycles) || 0);
      if (parsed && Array.isArray(parsed.blocks)) {
        state.blocks = parsed.blocks.map((b, idx) => ({
          id: typeof b.id === "string" ? b.id : `blk-${Date.now()}-${idx}`,
          title: typeof b.title === "string" ? b.title : "",
          minutes: clampBlockMinutes(b.minutes),
          done: Boolean(b.done),
        }));
      }
      state.activeBlockId =
        parsed && typeof parsed.activeBlockId === "string" ? parsed.activeBlockId : null;
    } catch (_) {}
  }

  function stopInterval() {
    if (tickTimer !== null) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  }

  function startInterval() {
    stopInterval();
    tickTimer = setInterval(tick, 200);
  }

  function setPhase(nextPhase, autoRun = false) {
    if (!PHASES[nextPhase]) return;
    stopInterval();
    state.phase = nextPhase;
    state.totalMs = state.durations[nextPhase] * 60 * 1000;
    state.remainingMs = state.totalMs;
    state.status = autoRun ? "running" : "idle";
    if (autoRun) {
      state.endAt = Date.now() + state.remainingMs;
      startInterval();
      hooks.onStart(nextPhase);
    }
    hooks.onStateChange(state.phase, state.status === "running");
    render();
  }

  function startOrPause() {
    if (state.status === "running") {
      state.remainingMs = Math.max(0, state.endAt - Date.now());
      state.status = "paused";
      stopInterval();
      hooks.onStateChange(state.phase, false);
      render();
      return;
    }

    if (state.status === "idle") {
      state.totalMs = state.durations[state.phase] * 60 * 1000;
      state.remainingMs = state.totalMs;
    }
    state.status = "running";
    state.endAt = Date.now() + state.remainingMs;
    startInterval();
    hooks.onStart(state.phase);
    hooks.onStateChange(state.phase, true);
    render();
  }

  function reset() {
    stopInterval();
    state.status = "idle";
    state.totalMs = state.durations[state.phase] * 60 * 1000;
    state.remainingMs = state.totalMs;
    hooks.onStateChange(state.phase, false);
    render();
  }

  function completeCurrentPhase(skipped = false) {
    stopInterval();
    const finishedPhase = state.phase;

    if (!skipped && finishedPhase === "focus") {
      state.completedCycles += 1;
      saveConfig();
    }

    let nextPhase = "focus";
    if (finishedPhase === "focus") {
      nextPhase = state.completedCycles > 0 && state.completedCycles % 4 === 0 ? "long" : "short";
    }

    if (!skipped) {
      hooks.onPhaseComplete(finishedPhase, PHASES[finishedPhase].doneText);
    }

    setPhase(nextPhase, !skipped && state.autoStart);
  }

  function tick() {
    if (state.status !== "running") return;
    state.remainingMs = Math.max(0, state.endAt - Date.now());
    if (state.remainingMs <= 0) {
      completeCurrentPhase(false);
      return;
    }
    render();
  }

  function updateDuration(phase, rawMinutes) {
    const clamped = clampMinutes(phase, rawMinutes);
    if (durationInputs[phase]) {
      durationInputs[phase].value = String(clamped);
    }
    state.durations[phase] = clamped;
    saveConfig();
    if (state.phase === phase && state.status === "idle") {
      state.totalMs = clamped * 60 * 1000;
      state.remainingMs = state.totalMs;
      render();
    }
  }

  function syncPlannerSummary() {
    const count = state.blocks.length;
    const totalMins = state.blocks.reduce((sum, b) => sum + b.minutes, 0);
    const doneCount = state.blocks.filter((b) => b.done).length;
    const remainingMins = state.blocks
      .filter((b) => !b.done)
      .reduce((sum, b) => sum + b.minutes, 0);

    if (listSummaryEl) {
      listSummaryEl.textContent = `${count} ${count === 1 ? "bloco" : "blocos"} · ${totalMins} min`;
    }
    if (listProgressEl) {
      listProgressEl.textContent = `${doneCount}/${count} ${doneCount === 1 ? "concluído" : "concluídos"}`;
    }
    if (listRemainingEl) {
      listRemainingEl.textContent = `${remainingMins} min restantes`;
    }

    if (taskListEl) {
      let cursor = 0;
      const rows = taskListEl.querySelectorAll(".pomo-block-row");
      rows.forEach((row, idx) => {
        const blk = state.blocks[idx];
        if (!blk) return;
        const start = cursor;
        cursor += blk.minutes;
        const sliceEl = row.querySelector(".pomo-block-slice");
        if (sliceEl) {
          const prefix = blk.id === state.activeBlockId ? "▶ Em foco · " : "";
          sliceEl.textContent = `${prefix}${start}–${cursor} min (${blk.minutes}m)`;
        }
      });
    }
  }

  function focusBlock(blockId) {
    const blk = state.blocks.find((b) => b.id === blockId);
    if (!blk) return;
    state.activeBlockId = blk.id;
    state.task = blk.title;
    if (taskInputEl) taskInputEl.value = blk.title;

    const focusMins = clampMinutes("focus", blk.minutes);
    updateDuration("focus", focusMins);
    setPhase("focus", false);
    saveConfig();
    renderBlocks();
  }

  function renderBlocks() {
    if (!taskListEl) return;
    taskListEl.innerHTML = "";

    if (state.blocks.length === 0) {
      const empty = document.createElement("div");
      empty.className = "pomo-list-empty";
      empty.textContent = 'Nenhum bloco ainda. Adicione uma etapa abaixo ou clique em "Exemplo".';
      taskListEl.appendChild(empty);
      syncPlannerSummary();
      return;
    }

    let cursor = 0;
    state.blocks.forEach((blk) => {
      const start = cursor;
      cursor += blk.minutes;

      const row = document.createElement("div");
      row.className =
        "pomo-block-row" +
        (blk.done ? " done" : "") +
        (blk.id === state.activeBlockId ? " active-block" : "");
      row.setAttribute("role", "listitem");

      const check = document.createElement("input");
      check.type = "checkbox";
      check.className = "pomo-block-check";
      check.checked = blk.done;
      check.title = "Marcar etapa como concluída";
      check.addEventListener("change", () => {
        blk.done = Boolean(check.checked);
        row.classList.toggle("done", blk.done);
        if (blk.done && window.DaijiroSound) window.DaijiroSound.playPet();
        saveConfig();
        syncPlannerSummary();
      });

      const main = document.createElement("div");
      main.className = "pomo-block-main";

      const titleInput = document.createElement("input");
      titleInput.type = "text";
      titleInput.maxLength = 80;
      titleInput.className = "pomo-block-title";
      titleInput.value = blk.title;
      titleInput.placeholder = "Descreva a etapa...";
      titleInput.addEventListener("input", () => {
        blk.title = titleInput.value;
        if (blk.id === state.activeBlockId) {
          state.task = blk.title;
          if (taskInputEl) taskInputEl.value = blk.title;
          syncExternalBars();
        }
        saveConfig();
      });

      const sliceEl = document.createElement("span");
      sliceEl.className = "pomo-block-slice";
      const prefix = blk.id === state.activeBlockId ? "▶ Em foco · " : "";
      sliceEl.textContent = `${prefix}${start}–${cursor} min (${blk.minutes}m)`;

      main.appendChild(titleInput);
      main.appendChild(sliceEl);

      const minsWrap = document.createElement("div");
      minsWrap.className = "pomo-block-mins-wrap";
      minsWrap.title = "Tempo deste bloco em minutos";

      const minsInput = document.createElement("input");
      minsInput.type = "number";
      minsInput.min = "1";
      minsInput.max = "180";
      minsInput.className = "pomo-block-mins";
      minsInput.value = String(blk.minutes);
      minsInput.addEventListener("input", () => {
        const val = parseInt(minsInput.value, 10);
        if (Number.isFinite(val) && val >= 1 && val <= 180) {
          blk.minutes = val;
          saveConfig();
          syncPlannerSummary();
        }
      });
      minsInput.addEventListener("change", () => {
        blk.minutes = clampBlockMinutes(minsInput.value);
        minsInput.value = String(blk.minutes);
        saveConfig();
        syncPlannerSummary();
      });

      const unit = document.createElement("span");
      unit.className = "pomo-unit";
      unit.textContent = "m";

      minsWrap.appendChild(minsInput);
      minsWrap.appendChild(unit);

      const focusBtn = document.createElement("button");
      focusBtn.type = "button";
      focusBtn.className = "pomo-block-btn focus-btn";
      focusBtn.textContent = "▶";
      focusBtn.title = "Carregar este bloco e tempo no timer Pomodoro";
      focusBtn.addEventListener("click", () => focusBlock(blk.id));

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "pomo-block-btn del-btn";
      delBtn.textContent = "✕";
      delBtn.title = "Remover bloco";
      delBtn.addEventListener("click", () => {
        state.blocks = state.blocks.filter((b) => b.id !== blk.id);
        if (state.activeBlockId === blk.id) state.activeBlockId = null;
        saveConfig();
        renderBlocks();
      });

      row.appendChild(check);
      row.appendChild(main);
      row.appendChild(minsWrap);
      row.appendChild(focusBtn);
      row.appendChild(delBtn);

      taskListEl.appendChild(row);
    });

    syncPlannerSummary();
  }

  function syncExternalBars() {
    const ctx = hooks.getContext();
    const active = isActive();
    const pct = getProgressPct();
    const pctStr = `${pct.toFixed(2)}%`;
    const timeStr = formatMs(state.remainingMs);
    const cfg = PHASES[state.phase];
    const pausedSuffix = state.status === "paused" ? " (PAUSADO)" : "";
    const trimmedTask = state.task.trim();

    const showWorkspaceBar = active && (ctx.viewMode !== "pomodoro" || ctx.focusMode);
    const showGraphBar = active && ctx.graphOpen;

    externalBars.forEach((bar) => {
      const visible = bar.type === "graph" ? showGraphBar : showWorkspaceBar;
      bar.root.classList.toggle("hidden", !visible);
      bar.root.classList.toggle("paused", state.status === "paused");
      bar.root.setAttribute("aria-valuenow", String(Math.round(pct)));
      bar.fill.style.width = pctStr;
      bar.phase.textContent = `${cfg.shortTag}${pausedSuffix}`;
      bar.time.textContent = timeStr;
      if (bar.task) {
        bar.task.textContent = trimmedTask ? `— ${trimmedTask}` : "";
        bar.task.classList.toggle("hidden", !trimmedTask);
      }
    });

    if (viewPomodoroBtn) {
      viewPomodoroBtn.classList.toggle("pomo-active-dot", active && ctx.viewMode !== "pomodoro");
    }
  }

  function render() {
    if (!displayEl) return;
    const cfg = PHASES[state.phase];
    const pct = getProgressPct();
    const timeStr = formatMs(state.remainingMs);

    displayEl.textContent = timeStr;
    if (ringPhaseEl) ringPhaseEl.textContent = cfg.shortTag;

    if (ringFillEl) {
      const offset = RING_CIRCUMFERENCE * (1 - pct / 100);
      ringFillEl.style.strokeDasharray = RING_CIRCUMFERENCE.toFixed(2);
      ringFillEl.style.strokeDashoffset = offset.toFixed(2);
    }

    if (cardEl) {
      cardEl.classList.toggle("running", state.status === "running");
      cardEl.classList.toggle("paused", state.status === "paused");
    }

    if (state.status === "running") {
      subtitleEl.textContent = `termina às ${formatClockEnd(state.endAt)}`;
      statusBadgeEl.textContent = "Ativo";
      statusBadgeEl.className = "pomo-status-badge running";
      toggleBtn.textContent = "⏸ Pausar";
    } else if (state.status === "paused") {
      subtitleEl.textContent = "pausado";
      statusBadgeEl.textContent = "Pausado";
      statusBadgeEl.className = "pomo-status-badge paused";
      toggleBtn.textContent = "▶ Retomar";
    } else {
      subtitleEl.textContent = `${state.durations[state.phase]} min · pronto`;
      statusBadgeEl.textContent = "Pronto";
      statusBadgeEl.className = "pomo-status-badge";
      toggleBtn.textContent = "▶ Iniciar";
    }

    const filledInRound =
      state.completedCycles > 0 && state.completedCycles % 4 === 0 && state.phase === "long"
        ? 4
        : state.completedCycles % 4;
    cycleDots.forEach((dot, idx) => {
      dot.classList.toggle("filled", idx < filledInRound);
    });
    cyclesEl.textContent = `${state.completedCycles} ${state.completedCycles === 1 ? "ciclo" : "ciclos"}`;

    phaseButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.phase === state.phase);
    });

    syncExternalBars();
  }

  function bindDurationInput(phase, inputEl) {
    if (!inputEl) return;
    inputEl.value = String(state.durations[phase]);
    inputEl.addEventListener("change", () => {
      updateDuration(phase, inputEl.value);
    });
  }

  function init(options = {}) {
    hooks = { ...hooks, ...options };
    loadConfig();

    state.totalMs = state.durations[state.phase] * 60 * 1000;
    state.remainingMs = state.totalMs;

    cardEl = document.getElementById("pomo-card");
    displayEl = document.getElementById("pomo-display");
    ringPhaseEl = document.getElementById("pomo-ring-phase");
    ringFillEl = document.getElementById("pomo-ring-fill");
    subtitleEl = document.getElementById("pomo-subtitle");
    statusBadgeEl = document.getElementById("pomo-status-badge");
    cyclesEl = document.getElementById("pomo-cycles");
    cycleDots = Array.from(document.querySelectorAll("#pomo-cycle-dots .pomo-dot"));
    taskInputEl = document.getElementById("pomo-task-input");
    toggleBtn = document.getElementById("pomo-toggle");
    resetBtn = document.getElementById("pomo-reset");
    skipBtn = document.getElementById("pomo-skip");
    autoStartInput = document.getElementById("pomo-auto-start");
    phaseButtons = Array.from(document.querySelectorAll(".pomo-phase-btn"));
    stepButtons = Array.from(document.querySelectorAll(".pomo-step-btn"));
    viewPomodoroBtn = document.getElementById("view-pomodoro");

    taskListEl = document.getElementById("pomo-task-list");
    listSummaryEl = document.getElementById("pomo-list-summary");
    listProgressEl = document.getElementById("pomo-list-progress");
    listRemainingEl = document.getElementById("pomo-list-remaining");
    listSampleBtn = document.getElementById("pomo-list-sample");
    listClearDoneBtn = document.getElementById("pomo-list-clear-done");
    addFormEl = document.getElementById("pomo-add-form");
    newTitleInput = document.getElementById("pomo-new-title");
    newMinsInput = document.getElementById("pomo-new-mins");

    durationInputs = {
      focus: document.getElementById("pomo-input-focus"),
      short: document.getElementById("pomo-input-short"),
      long: document.getElementById("pomo-input-long"),
    };

    externalBars = [
      {
        type: "workspace",
        root: document.getElementById("pomodoro-global-bar"),
        fill: document.getElementById("pomodoro-global-fill"),
        phase: document.getElementById("pomodoro-global-phase"),
        time: document.getElementById("pomodoro-global-time"),
        task: document.getElementById("pomodoro-global-task"),
      },
      {
        type: "graph",
        root: document.getElementById("graph-pomodoro-bar"),
        fill: document.getElementById("graph-pomodoro-fill"),
        phase: document.getElementById("graph-pomodoro-phase"),
        time: document.getElementById("graph-pomodoro-time"),
        task: document.getElementById("graph-pomodoro-task"),
      },
    ].filter((b) => b.root && b.fill && b.phase && b.time);

    externalBars.forEach((bar) => {
      bar.root.addEventListener("click", () => hooks.onOpenTab());
    });

    if (taskInputEl) {
      taskInputEl.value = state.task;
      taskInputEl.addEventListener("input", () => {
        state.task = taskInputEl.value;
        saveConfig();
        syncExternalBars();
      });
    }

    phaseButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        setPhase(btn.dataset.phase, false);
      });
    });

    stepButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const phase = btn.dataset.stepPhase;
        const delta = Number(btn.dataset.step) || 0;
        if (!PHASES[phase]) return;
        updateDuration(phase, state.durations[phase] + delta);
      });
    });

    if (toggleBtn) toggleBtn.addEventListener("click", startOrPause);
    if (resetBtn) resetBtn.addEventListener("click", reset);
    if (skipBtn) skipBtn.addEventListener("click", () => completeCurrentPhase(true));

    if (autoStartInput) {
      autoStartInput.checked = state.autoStart;
      autoStartInput.addEventListener("change", () => {
        state.autoStart = Boolean(autoStartInput.checked);
        saveConfig();
      });
    }

    if (addFormEl) {
      addFormEl.addEventListener("submit", (e) => {
        e.preventDefault();
        const title = newTitleInput ? newTitleInput.value.trim() : "";
        if (!title) {
          if (newTitleInput) newTitleInput.focus();
          return;
        }
        const mins = clampBlockMinutes(newMinsInput ? newMinsInput.value : 25);
        state.blocks.push({
          id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title,
          minutes: mins,
          done: false,
        });
        if (newTitleInput) newTitleInput.value = "";
        if (newMinsInput) newMinsInput.value = String(mins);
        saveConfig();
        renderBlocks();
      });
    }

    if (listSampleBtn) {
      listSampleBtn.addEventListener("click", () => {
        state.blocks = createDefaultBlocks();
        state.activeBlockId = null;
        saveConfig();
        renderBlocks();
      });
    }

    if (listClearDoneBtn) {
      listClearDoneBtn.addEventListener("click", () => {
        state.blocks = state.blocks.filter((b) => !b.done);
        if (state.activeBlockId && !state.blocks.some((b) => b.id === state.activeBlockId)) {
          state.activeBlockId = null;
        }
        saveConfig();
        renderBlocks();
      });
    }

    bindDurationInput("focus", durationInputs.focus);
    bindDurationInput("short", durationInputs.short);
    bindDurationInput("long", durationInputs.long);

    render();
    renderBlocks();
  }

  return {
    init,
    isActive,
    toggle: startOrPause,
    syncExternalBars,
  };
})();
