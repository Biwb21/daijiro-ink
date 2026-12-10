// Pomodoro compacto estilo Daijiro Desk: popover discreto + linha fina de 2px + saldo de escrita
export const DaijiroPomodoro = (() => {
  const STORAGE_KEY = "daijiro-ink-pomodoro-v2";

  const PHASES = {
    focus: { label: "Foco", min: 1, max: 120, defaultMinutes: 25 },
    break: { label: "Pausa", min: 1, max: 60, defaultMinutes: 5 },
  };

  const state = {
    phase: "focus",
    status: "idle", // "idle" | "running" | "paused"
    durations: {
      focus: 25,
      break: 5,
    },
    hideNumbers: false,
    totalMs: 25 * 60 * 1000,
    remainingMs: 25 * 60 * 1000,
    endAt: 0,
    sessionStartWords: 0,
    settingsOpen: false,
  };

  let tickTimer = null;
  let hooks = {
    getWordCount: () => 0,
    onHideNumbersChange: () => {},
    onStart: () => {},
    onStateChange: () => {},
    onPhaseComplete: () => {},
  };

  // DOM refs
  let topBtn = null;
  let topBtnLabel = null;
  let topBtnDot = null;
  let popoverEl = null;
  let phaseLabelEl = null;
  let statusBadgeEl = null;
  let timeDisplayEl = null;
  let toggleBtn = null;
  let stopBtn = null;
  let toggleSettingsBtn = null;
  let settingsPanel = null;
  let focusInput = null;
  let breakInput = null;
  let hideNumbersCheck = null;
  let stepButtons = [];

  // Thin 2px line refs
  let thinBarEl = null;
  let thinFillEl = null;
  let thinTipEl = null;

  function clampMinutes(phase, val) {
    const cfg = PHASES[phase];
    const n = Math.round(Number(val));
    if (!Number.isFinite(n)) return cfg.defaultMinutes;
    return Math.min(cfg.max, Math.max(cfg.min, n));
  }

  function formatMs(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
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
          hideNumbers: state.hideNumbers,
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
        state.durations.break = clampMinutes("break", parsed.durations.break);
      }
      if (typeof (parsed && parsed.hideNumbers) === "boolean") {
        state.hideNumbers = parsed.hideNumbers;
      }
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
    tickTimer = setInterval(tick, 250);
  }

  function startOrPause() {
    if (state.status === "running") {
      state.remainingMs = Math.max(0, state.endAt - Date.now());
      state.status = "paused";
      stopInterval();
      hooks.onStateChange(state.phase === "focus" ? "focus" : "short", false);
      render();
      return;
    }

    if (state.status === "idle") {
      state.totalMs = state.durations[state.phase] * 60 * 1000;
      state.remainingMs = state.totalMs;
      if (state.phase === "focus") {
        state.sessionStartWords = hooks.getWordCount();
      }
    }

    state.status = "running";
    state.endAt = Date.now() + state.remainingMs;
    startInterval();
    hooks.onStart(state.phase);
    hooks.onStateChange(state.phase === "focus" ? "focus" : "short", true);
    render();
  }

  function stopSession() {
    stopInterval();
    state.phase = "focus";
    state.status = "idle";
    state.totalMs = state.durations.focus * 60 * 1000;
    state.remainingMs = state.totalMs;
    hooks.onStateChange("focus", false);
    render();
  }

  function completePhase() {
    stopInterval();
    const finishedPhase = state.phase;
    const durationMins = state.durations[finishedPhase];

    if (finishedPhase === "focus") {
      const wordsNow = hooks.getWordCount();
      const deltaWords = Math.max(0, wordsNow - state.sessionStartWords);
      hooks.onPhaseComplete("focus", durationMins, deltaWords);

      // Enter break automatically
      state.phase = "break";
      state.totalMs = state.durations.break * 60 * 1000;
      state.remainingMs = state.totalMs;
      state.status = "running";
      state.endAt = Date.now() + state.remainingMs;
      startInterval();
      hooks.onStateChange("short", true);
      render();
      return;
    }

    // Break finished -> ready for next focus
    hooks.onPhaseComplete("short", durationMins, 0);
    state.phase = "focus";
    state.status = "idle";
    state.totalMs = state.durations.focus * 60 * 1000;
    state.remainingMs = state.totalMs;
    hooks.onStateChange("focus", false);
    render();
  }

  function tick() {
    if (state.status !== "running") return;
    state.remainingMs = Math.max(0, state.endAt - Date.now());
    if (state.remainingMs <= 0) {
      completePhase();
      return;
    }
    render();
  }

  function updateDuration(phase, rawVal) {
    const clamped = clampMinutes(phase, rawVal);
    state.durations[phase] = clamped;
    if (phase === "focus" && focusInput) focusInput.value = String(clamped);
    if (phase === "break" && breakInput) breakInput.value = String(clamped);
    saveConfig();

    if (state.status === "idle" && state.phase === phase) {
      state.totalMs = clamped * 60 * 1000;
      state.remainingMs = state.totalMs;
    }
    render();
  }

  function setHideNumbers(hide) {
    state.hideNumbers = Boolean(hide);
    if (hideNumbersCheck) hideNumbersCheck.checked = state.hideNumbers;
    saveConfig();
    render();
  }

  function render() {
    const active = isActive();
    const pct = getProgressPct();
    const timeStr = formatMs(state.remainingMs);
    const phaseLabel = PHASES[state.phase].label;

    if (topBtnDot) {
      topBtnDot.classList.toggle("hidden", !active);
    }
    if (topBtnLabel) {
      if (!active) {
        topBtnLabel.textContent = "Pomodoro";
      } else if (state.hideNumbers) {
        topBtnLabel.textContent = phaseLabel;
      } else {
        topBtnLabel.textContent = timeStr;
      }
    }
    if (topBtn) {
      topBtn.classList.toggle("pomo-running", state.status === "running");
    }

    if (phaseLabelEl) phaseLabelEl.textContent = phaseLabel;
    if (statusBadgeEl) {
      if (state.status === "running") {
        statusBadgeEl.textContent = "Ativo";
        statusBadgeEl.className = "pomo-pop-badge running";
      } else if (state.status === "paused") {
        statusBadgeEl.textContent = "Pausado";
        statusBadgeEl.className = "pomo-pop-badge paused";
      } else {
        statusBadgeEl.textContent = "Pronto";
        statusBadgeEl.className = "pomo-pop-badge";
      }
    }

    if (timeDisplayEl) {
      timeDisplayEl.classList.toggle("hidden", state.hideNumbers);
      timeDisplayEl.textContent = timeStr;
    }

    if (toggleBtn) {
      if (state.status === "running") toggleBtn.textContent = "Pausar";
      else if (state.status === "paused") toggleBtn.textContent = "Retomar";
      else toggleBtn.textContent = "Começar";
    }

    if (stopBtn) {
      stopBtn.disabled = !active && state.phase === "focus";
    }

    // Thin 2px line above editor (visible even in Focus Mode)
    if (thinBarEl && thinFillEl) {
      thinBarEl.classList.toggle("hidden", !active);
      thinBarEl.classList.toggle("paused", state.status === "paused");
      thinBarEl.classList.toggle("is-break", state.phase === "break");
      thinFillEl.style.width = `${pct.toFixed(2)}%`;
      thinBarEl.setAttribute("aria-valuenow", String(Math.round(pct)));
      if (thinTipEl) {
        const pausedTag = state.status === "paused" ? " (pausado)" : "";
        thinTipEl.textContent = state.hideNumbers
          ? `${phaseLabel}${pausedTag}`
          : `${phaseLabel}${pausedTag} · ${timeStr}`;
      }
    }
  }

  function init(options = {}) {
    hooks = { ...hooks, ...options };
    loadConfig();
    state.totalMs = state.durations.focus * 60 * 1000;
    state.remainingMs = state.totalMs;

    topBtn = document.getElementById("btn-pomodoro");
    topBtnLabel = document.getElementById("pomodoro-btn-label");
    topBtnDot = document.getElementById("pomodoro-btn-dot");
    popoverEl = document.getElementById("pomo-popover");
    phaseLabelEl = document.getElementById("pomo-pop-phase");
    statusBadgeEl = document.getElementById("pomo-pop-badge");
    timeDisplayEl = document.getElementById("pomo-pop-time");
    toggleBtn = document.getElementById("pomo-toggle");
    stopBtn = document.getElementById("pomo-stop");
    toggleSettingsBtn = document.getElementById("pomo-settings-toggle");
    settingsPanel = document.getElementById("pomo-settings-panel");
    focusInput = document.getElementById("pomo-input-focus");
    breakInput = document.getElementById("pomo-input-break");
    hideNumbersCheck = document.getElementById("pomo-hide-numbers");
    stepButtons = Array.from(document.querySelectorAll(".pomo-step-btn"));

    thinBarEl = document.getElementById("pomodoro-thin-bar");
    thinFillEl = document.getElementById("pomodoro-thin-fill");
    thinTipEl = document.getElementById("pomodoro-thin-tip");

    if (focusInput) {
      focusInput.value = String(state.durations.focus);
      focusInput.addEventListener("change", () => updateDuration("focus", focusInput.value));
    }
    if (breakInput) {
      breakInput.value = String(state.durations.break);
      breakInput.addEventListener("change", () => updateDuration("break", breakInput.value));
    }

    stepButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const phase = btn.dataset.stepPhase;
        const step = Number(btn.dataset.step) || 0;
        if (!PHASES[phase]) return;
        updateDuration(phase, state.durations[phase] + step);
      });
    });

    if (toggleSettingsBtn && settingsPanel) {
      toggleSettingsBtn.addEventListener("click", () => {
        state.settingsOpen = !state.settingsOpen;
        settingsPanel.classList.toggle("hidden", !state.settingsOpen);
        toggleSettingsBtn.textContent = state.settingsOpen ? "Ocultar tempos ▴" : "Ajustar tempos ▾";
      });
    }

    if (hideNumbersCheck) {
      hideNumbersCheck.checked = state.hideNumbers;
      hideNumbersCheck.addEventListener("change", () => {
        setHideNumbers(hideNumbersCheck.checked);
        hooks.onHideNumbersChange(state.hideNumbers);
      });
    }

    if (toggleBtn) toggleBtn.addEventListener("click", startOrPause);
    if (stopBtn) stopBtn.addEventListener("click", stopSession);

    render();
  }

  return {
    init,
    isActive,
    toggle: startOrPause,
    stop: stopSession,
    setHideNumbers,
    syncExternalBars: render,
  };
})();
