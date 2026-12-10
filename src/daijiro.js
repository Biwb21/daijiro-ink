import { DaijiroSound } from "./sound.js";

// Daijiro — Companheiro vivo em pixel-art 32x32 fiel ao gatinho frajola do Daijiro Ink
export const DaijiroCompanion = (() => {
  const GRID = 32;

  const PALETTE = {
    K: "#1e2026", // pelagem preta / contorno
    g: "#44464e", // cinza grafite (bigodes, sombra, pernas da mesa, brilho na testa)
    W: "#f4f2ec", // branco creme (focinho, peito, patinhas, ponta do rabo, caneca, tampo)
    s: "#bebcb4", // cinza claro (orelha interna, sombreado suave, vapor)
    m: "#82827e", // borda da mesa / vapor mais denso
    P: "#e5989b", // bochecha rosada / coração
    C: "#c48f65", // café quente
    F: "#7da6c4", // peixinho petisco
    f: "#b8d4e8", // brilho do peixinho
    B: "#3b82f6", // faixa de foco Pomodoro
    b: "#93c5fd", // detalhe claro da faixa
    Y: "#e8c872", // estrelinha / faísca dourada
    Z: "#6c7086", // Zzz de cochilo
  };

  // Estado interno do gatinho
  const state = {
    mode: "idle", // idle | writing | spark | pet | sip | snack | sleep | focus | break | celebrate | block | saved
    subMode: null,
    moodText: "Daijiro na escrivaninha",
    typingSpeed: 0,
    lastActivityAt: Date.now(),
    lastBlinkAt: Date.now(),
    blinking: false,
    earTwitch: null, // null | "left" | "right"
    eyeLook: "center", // center | left | right | up
    pawStep: 0,
    breathPhase: 0,
    tailTick: 0,
    steamTick: 0,
    snackFrame: 0,
    petCount: 0,
    petStreak: 0,
    lastPetAt: 0,
    pomodoroPhase: null, // null | "focus" | "short" | "long"
    pomodoroRunning: false,
    wordsMilestoneHit: new Set(),
    particles: [],
    bubbleText: "",
    bubbleTimer: null,
  };

  let canvases = [];
  let moodEls = [];
  let bubbleEl = null;
  let statsCallback = null;

  let modeResetTimer = null;
  let idleResetTimer = null;
  let animTimer = null;
  let autonomousTimer = null;
  let isDarkTheme = true;

  // Helpers de desenho no grid 32x32
  function createGrid() {
    return Array.from({ length: GRID }, () => Array(GRID).fill(null));
  }

  function put(g, x, y, ch) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix >= 0 && ix < GRID && iy >= 0 && iy < GRID) {
      g[iy][ix] = ch;
    }
  }

  function hline(g, x0, y, len, ch) {
    for (let i = 0; i < len; i++) put(g, x0 + i, y, ch);
  }

  function rect(g, x0, y0, w, h, ch) {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        put(g, x0 + dx, y0 + dy, ch);
      }
    }
  }

  function stamp(g, x0, y0, rows) {
    for (let dy = 0; dy < rows.length; dy++) {
      const r = rows[dy];
      for (let dx = 0; dx < r.length; dx++) {
        const ch = r[dx];
        if (ch !== "." && ch !== " ") {
          put(g, x0 + dx, y0 + dy, ch);
        }
      }
    }
  }

  function spawnParticle(kind, x, y, vx = 0, vy = -0.35, life = 18) {
    state.particles.push({ kind, x, y, vx, vy, life, maxLife: life });
    if (state.particles.length > 12) {
      state.particles.shift();
    }
  }

  function drawParticle(g, p) {
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    if (p.kind === "heart") {
      stamp(g, x, y, [
        "P.P",
        "PPP",
        ".P.",
      ]);
    } else if (p.kind === "spark") {
      stamp(g, x, y, [
        ".Y.",
        "YWY",
        ".Y.",
      ]);
    } else if (p.kind === "zzz") {
      stamp(g, x, y, [
        "ZZZ",
        "..Z",
        "Z..",
        "ZZZ",
      ]);
    } else if (p.kind === "note") {
      stamp(g, x, y, [
        ".BB",
        ".B.",
        "BB.",
      ]);
    } else if (p.kind === "bang") {
      stamp(g, x, y, [
        "Y",
        "Y",
        ".",
        "Y",
      ]);
    }
  }

  // Constrói o frame atual do Daijiro fiel ao daijiro-icon.png
  function buildCurrentFrame() {
    const g = createGrid();

    const isSleep = state.mode === "sleep";
    const isWriting = state.mode === "writing";
    const isPet = state.mode === "pet";
    const isSpark = state.mode === "spark" || state.mode === "celebrate";
    const isSip = state.mode === "sip";
    const isSnack = state.mode === "snack";
    const isBlock = state.mode === "block";
    const isSaved = state.mode === "saved";
    const isFocusBand = state.pomodoroRunning && state.pomodoroPhase === "focus";

    // Pequeno movimento vertical de respiração / pulinho / cochilo
    let headDy = 0;
    if (isSleep) {
      headDy = state.breathPhase % 2 === 0 ? 1 : 2;
    } else if (isSpark) {
      headDy = -1;
    } else if (isPet) {
      headDy = state.breathPhase % 2 === 0 ? 0 : 1;
    } else if (isWriting) {
      headDy = state.pawStep % 2 === 0 ? 0 : 0;
    } else if (state.breathPhase % 4 === 2) {
      headDy = 0;
    }

    // ---------- 1. RABO COM PONTA BRANCA (lado direito, balança organicamente) ----------
    const tailWave = isSleep
      ? 2
      : isPet || isSpark || isSnack
        ? (state.tailTick % 2 === 0 ? 0 : 1)
        : state.tailTick % 4;

    if (tailWave === 0) {
      // Rabo clássico do ícone (ereto curvado)
      stamp(g, 21, 14, [
        "...K..",
        "..WK..",
        "...KK.",
        "...KK.",
        "...KK.",
        "...KK.",
        "..KK..",
        ".KK...",
        "KK....",
      ]);
    } else if (tailWave === 1) {
      // Rabo levemente inclinado à direita
      stamp(g, 21, 14, [
        "....K.",
        "...WK.",
        "....KK",
        "....KK",
        "...KK.",
        "...KK.",
        "..KK..",
        ".KK...",
        "KK....",
      ]);
    } else if (tailWave === 2) {
      // Rabo mais recolhido (calmo / cochilo)
      stamp(g, 21, 15, [
        "..WK..",
        "..KK..",
        "...KK.",
        "...KK.",
        "..KK..",
        "..KK..",
        ".KK...",
        "KK....",
      ]);
    } else {
      // Retorno suave
      stamp(g, 21, 14, [
        "...K..",
        "..WK..",
        "...KK.",
        "...KK.",
        "...KK.",
        "..KK..",
        "..KK..",
        ".KK...",
        "KK....",
      ]);
    }

    // ---------- 2. CORPO FRAJOLA (peito branco, mangas pretas com detalhe grafite) ----------
    const bodyY = 16 + (isSleep ? 1 : 0);
    if (headDy < 0) {
      // Conecta pescoço suavemente durante o pulinho de animação
      hline(g, 11, 15, 10, "K");
    }
    stamp(g, 10, bodyY, [
      ".KKKKKKKKKK.",
      "KKKKWssWKKKK",
      "KgKKWWWWKKgK",
      "KgKWWWWWWKgK",
      "KKKKWWWWKKKK",
      "KKKKWWWWKKKK",
      "KKKKWWWWKKKK",
    ]);

    // ---------- 3. CABEÇA & ORELHAS ----------
    const hy = 4 + headDy;

    // Orelha esquerda
    if (state.earTwitch === "left") {
      stamp(g, 9, hy + 1, [
        "KK..",
        "KsK.",
        "KsKK",
      ]);
    } else if (isSleep) {
      stamp(g, 10, hy + 1, [
        ".KK.",
        "KsKK",
        "KsKK",
      ]);
    } else {
      stamp(g, 10, hy, [
        ".K..",
        "KKK.",
        "KsKK",
        "KsKK",
      ]);
    }

    // Orelha direita
    if (state.earTwitch === "right") {
      stamp(g, 19, hy + 1, [
        "..KK",
        ".KsK",
        "KKsK",
      ]);
    } else if (isSleep) {
      stamp(g, 18, hy + 1, [
        ".KK.",
        "KKsK",
        "KKsK",
      ]);
    } else {
      stamp(g, 18, hy, [
        "..K.",
        ".KKK",
        "KKsK",
        "KKsK",
      ]);
    }

    // Base da cabeça (12px: x = 10..21) fiel ao daijiro-icon.png
    stamp(g, 10, hy + 3, [
      "KsKKKKKKKKsK",
      "KKKggggggKKK",
      "KKKKKKKKKKKK",
      "KKKKKWWKKKKK",
      "KKKKKKKKKKKK",
      "KKKKKKKKKKKK",
      "KWWWWggWWWWK",
      "KWWWgKKgWWWK",
      "KWWWWWWWWWWK",
    ]);

    // Boquinha feliz/comendo
    if (isSnack && state.snackFrame % 2 === 1) {
      put(g, 15, hy + 11, "P");
      put(g, 16, hy + 11, "P");
    } else if (isPet || isSpark || isSaved) {
      put(g, 15, hy + 11, "g");
      put(g, 16, hy + 11, "g");
    }

    // Faixa azul de foco quando Pomodoro Foco está rodando
    if (isFocusBand) {
      hline(g, 11, hy + 4, 10, "B");
      put(g, 15, hy + 4, "b");
      put(g, 16, hy + 4, "b");
    }

    // Bigodes simétricos saindo das bochechas (balançam sutilmente no carinho/petisco)
    const whiskerDy = isPet || isSnack ? -1 : 0;
    put(g, 8, hy + 9 + whiskerDy, "g");
    put(g, 9, hy + 9, "K");
    put(g, 8, hy + 11, "g");
    put(g, 9, hy + 11, "K");

    put(g, 22, hy + 9, "K");
    put(g, 23, hy + 9 + whiskerDy, "g");
    put(g, 22, hy + 11, "K");
    put(g, 23, hy + 11, "g");

    // ---------- 4. OLHOS EXPRESSIVOS ----------
    const eyeY = hy + 7;
    // Faixa branca central entre os olhos (blaze)
    put(g, 15, eyeY - 1, "W");
    put(g, 16, eyeY - 1, "W");
    put(g, 15, eyeY, "W");
    put(g, 16, eyeY, "W");
    put(g, 15, eyeY + 1, "W");
    put(g, 16, eyeY + 1, "W");

    if (isPet || isSaved || isSnack) {
      // Olhinhos felizes ^ ^ + bochechinhas rosadas!
      // Esquerdo
      put(g, 11, eyeY + 1, "W");
      put(g, 12, eyeY, "W");
      put(g, 13, eyeY, "W");
      put(g, 14, eyeY + 1, "W");
      // Direito
      put(g, 17, eyeY + 1, "W");
      put(g, 18, eyeY, "W");
      put(g, 19, eyeY, "W");
      put(g, 20, eyeY + 1, "W");
      // Bochechas rosadas
      put(g, 12, hy + 10, "P");
      put(g, 19, hy + 10, "P");
    } else if (isSleep || state.blinking) {
      // Olhos fechados tranquilos (- -)
      put(g, 11, eyeY, "g");
      put(g, 12, eyeY, "W");
      put(g, 13, eyeY, "W");
      put(g, 14, eyeY, "g");
      put(g, 17, eyeY, "g");
      put(g, 18, eyeY, "W");
      put(g, 19, eyeY, "W");
      put(g, 20, eyeY, "g");
    } else if (isBlock) {
      // Olhar determinado (Hemingway!)
      hline(g, 11, eyeY, 3, "g");
      put(g, 12, eyeY + 1, "W");
      put(g, 13, eyeY + 1, "K");
      hline(g, 18, eyeY, 3, "g");
      put(g, 18, eyeY + 1, "K");
      put(g, 19, eyeY + 1, "W");
    } else if (isSpark) {
      // Olhos brilhantes arregalados
      rect(g, 11, eyeY, 3, 2, "W");
      put(g, 12, eyeY + 1, "K");
      rect(g, 18, eyeY, 3, 2, "W");
      put(g, 19, eyeY + 1, "K");
    } else {
      // Olhos icônicos do Daijiro com direção do olhar
      if (state.eyeLook === "left") {
        put(g, 11, eyeY, "K"); put(g, 12, eyeY, "W"); put(g, 13, eyeY, "W");
        put(g, 11, eyeY + 1, "K"); put(g, 12, eyeY + 1, "K"); put(g, 13, eyeY + 1, "W");
        put(g, 18, eyeY, "K"); put(g, 19, eyeY, "W"); put(g, 20, eyeY, "W");
        put(g, 18, eyeY + 1, "K"); put(g, 19, eyeY + 1, "K"); put(g, 20, eyeY + 1, "W");
      } else if (state.eyeLook === "up") {
        put(g, 11, eyeY, "W"); put(g, 12, eyeY, "K"); put(g, 13, eyeY, "W");
        put(g, 11, eyeY + 1, "W"); put(g, 12, eyeY + 1, "W"); put(g, 13, eyeY + 1, "W");
        put(g, 18, eyeY, "W"); put(g, 19, eyeY, "K"); put(g, 20, eyeY, "W");
        put(g, 18, eyeY + 1, "W"); put(g, 19, eyeY + 1, "W"); put(g, 20, eyeY + 1, "W");
      } else {
        // Olhar clássico simétrico fiel ao daijiro-icon.png
        put(g, 11, eyeY, "W"); put(g, 12, eyeY, "W"); put(g, 13, eyeY, "K");
        put(g, 11, eyeY + 1, "W"); put(g, 12, eyeY + 1, "K"); put(g, 13, eyeY + 1, "K");
        put(g, 18, eyeY, "W"); put(g, 19, eyeY, "W"); put(g, 20, eyeY, "K");
        put(g, 18, eyeY + 1, "W"); put(g, 19, eyeY + 1, "K"); put(g, 20, eyeY + 1, "K");
      }
    }

    // ---------- 5. CANECA DE CAFÉ & VAPOR (lado esquerdo da mesa, apoiada sobre y=23) ----------
    const mugY = isSip ? 17 : 19;
    const mugX = isSip ? 6 : 4;
    stamp(g, mugX, mugY, [
      "KKKK.",
      "KWWKK",
      "KWsKK",
      "KKKK.",
    ]);
    if (isSip) {
      // Café visível na borda durante o gole
      put(g, mugX + 1, mugY, "C");
      put(g, mugX + 2, mugY, "C");
    }

    // Vapor subindo continuamente da caneca
    const sPhase = state.steamTick % 4;
    const steamX = mugX + 1;
    if (sPhase === 0) {
      put(g, steamX, mugY - 2, "m");
      put(g, steamX + 1, mugY - 4, "s");
    } else if (sPhase === 1) {
      put(g, steamX + 1, mugY - 2, "m");
      put(g, steamX, mugY - 4, "s");
      put(g, steamX + 1, mugY - 5, "s");
    } else if (sPhase === 2) {
      put(g, steamX, mugY - 3, "m");
      put(g, steamX + 1, mugY - 5, "s");
    } else {
      put(g, steamX + 1, mugY - 3, "s");
      put(g, steamX, mugY - 2, "m");
    }

    // ---------- 6. PATINHAS NA MESA (reagem à escrita, gole e petisco) ----------
    if (isWriting) {
      if (state.pawStep % 2 === 0) {
        // Patinha esquerda erguida digitando, direita apoiada
        stamp(g, 10, 21, ["KWWW"]);
        stamp(g, 10, 22, ["KKKK"]);
        stamp(g, 17, 22, ["KWWWK"]);
      } else {
        // Patinha direita erguida digitando, esquerda apoiada
        stamp(g, 10, 22, ["KWWWK"]);
        stamp(g, 17, 21, ["WWWK"]);
        stamp(g, 17, 22, ["KKKK"]);
      }
      // Pequeno caderninho / teclado sutil no meio
      hline(g, 14, 22, 4, "s");
    } else if (isSip) {
      // Patinha esquerda segurando a caneca
      stamp(g, 9, 19, ["WW"]);
      stamp(g, 17, 22, ["KWWWK"]);
    } else if (isSnack) {
      // Patinhas perto do peixinho petisco
      stamp(g, 10, 22, ["KWWWK"]);
      stamp(g, 17, 22, ["KWWWK"]);
      if (state.snackFrame < 6) {
        // Peixinho pixelado na mesa!
        stamp(g, 13, 21, [
          ".FF.F",
          "FfFFF",
        ]);
      }
    } else {
      // Patinhas clássicas apoiadas na mesa
      stamp(g, 10, 22, ["KWWWKWWKWWWK"]);
    }

    // ---------- 7. ESCRIVANINHA (idêntica ao ícone) ----------
    hline(g, 2, 23, 28, "K");
    put(g, 2, 24, "K");
    hline(g, 3, 24, 26, "W");
    put(g, 29, 24, "K");
    put(g, 2, 25, "K");
    hline(g, 3, 25, 26, "m");
    put(g, 29, 25, "K");
    hline(g, 2, 26, 28, "K");

    // Sombra sob o tampo e pernas da escrivaninha
    hline(g, 4, 27, 24, "g");
    for (let y = 27; y <= 31; y++) {
      put(g, 4, y, "K");
      put(g, 5, y, "g");
      put(g, 6, y, "K");
      put(g, 25, y, "K");
      put(g, 26, y, "g");
      put(g, 27, y, "K");
    }

    // ---------- 8. PARTÍCULAS PIXELADAS ----------
    for (const p of state.particles) {
      drawParticle(g, p);
    }

    return g;
  }

  function renderToAllCanvases() {
    if (canvases.length === 0) return;
    const grid = buildCurrentFrame();

    const bgColor = isDarkTheme ? "#d4d1c8" : "#e7e1d5";
    const borderColor = isDarkTheme ? "#1e2026" : "#2f2c28";

    for (const c of canvases) {
      if (!c || !c.ctx) continue;
      // Pula canvas oculto (ex: popover fechado) para economizar CPU
      if (c.el.offsetParent === null) continue;

      const ctx = c.ctx;
      ctx.clearRect(0, 0, GRID, GRID);

      // Fundo quente estilo e-ink
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, GRID, GRID);

      // Borda discreta estilo moldura pixelada no topo/lados
      ctx.fillStyle = borderColor;
      ctx.fillRect(0, 0, GRID, 1);
      ctx.fillRect(0, GRID - 1, GRID, 1);
      ctx.fillRect(0, 0, 1, GRID);
      ctx.fillRect(GRID - 1, 0, 1, GRID);

      for (let y = 0; y < GRID; y++) {
        for (let x = 0; x < GRID; x++) {
          const ch = grid[y][x];
          if (!ch) continue;
          const col = PALETTE[ch];
          if (col) {
            ctx.fillStyle = col;
            ctx.fillRect(x, y, 1, 1);
          }
        }
      }
    }
  }

  function setMood(text) {
    state.moodText = text;
    for (const el of moodEls) {
      if (el) el.textContent = text;
    }
  }

  function showBubble(text, duration = 2600) {
    if (!bubbleEl) return;
    state.bubbleText = text;
    bubbleEl.textContent = text;
    bubbleEl.classList.add("show");
    clearTimeout(state.bubbleTimer);
    state.bubbleTimer = setTimeout(() => {
      bubbleEl.classList.remove("show");
    }, duration);
  }

  function notifyStats() {
    if (typeof statsCallback === "function") {
      statsCallback({
        mood: state.moodText,
        mode: state.mode,
        petCount: state.petCount,
      });
    }
  }

  function getRestMood() {
    if (state.pomodoroRunning) {
      if (state.pomodoroPhase === "focus") return "Daijiro focado no Pomodoro";
      return "Daijiro curtindo a pausa";
    }
    return "Daijiro na escrivaninha";
  }

  function returnToRest() {
    state.mode = "idle";
    state.eyeLook = "center";
    setMood(getRestMood());
    notifyStats();
    renderToAllCanvases();
  }

  // Loop de animação principal (~6 fps: super leve, zero impacto na escrita, estética pixel-art autêntica)
  function stepAnimation() {
    state.steamTick += 1;

    if (state.steamTick % 2 === 0) {
      state.tailTick += 1;
    }
    if (state.steamTick % 3 === 0) {
      state.breathPhase += 1;
    }

    if (state.mode === "snack") {
      state.snackFrame += 1;
      if (state.snackFrame === 3 || state.snackFrame === 6) {
        spawnParticle("heart", 14 + Math.random() * 6, 6, 0, -0.35, 12);
      }
    }

    if (state.mode === "sleep" && state.steamTick % 8 === 0) {
      spawnParticle("zzz", 23, 8, 0.14, -0.32, 16);
    }

    // Atualiza partículas
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 1;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
      }
    }

    renderToAllCanvases();
  }

  // Comportamentos autônomos orgânicos (piscar, mexer orelha, olhar em volta, tomar café, cochilar)
  function stepAutonomous() {
    const now = Date.now();
    const idleFor = now - state.lastActivityAt;

    // Entra em cochilo tranquilo após 50s sem atividade (exceto durante Pomodoro Foco)
    if (
      state.mode === "idle" &&
      idleFor > 50000 &&
      !(state.pomodoroRunning && state.pomodoroPhase === "focus")
    ) {
      state.mode = "sleep";
      setMood("Daijiro cochilando... zzz");
      notifyStats();
      renderToAllCanvases();
      return;
    }

    if (state.mode !== "idle") return;

    const roll = Math.random();

    // Piscar natural
    if (now - state.lastBlinkAt > 3200 && roll < 0.45) {
      state.blinking = true;
      state.lastBlinkAt = now;
      renderToAllCanvases();
      setTimeout(() => {
        state.blinking = false;
        renderToAllCanvases();
        // Ocasional piscada dupla fofa
        if (Math.random() < 0.24 && state.mode === "idle") {
          setTimeout(() => {
            if (state.mode !== "idle") return;
            state.blinking = true;
            renderToAllCanvases();
            setTimeout(() => {
              state.blinking = false;
              renderToAllCanvases();
            }, 120);
          }, 180);
        }
      }, 150);
      return;
    }

    // Mexer orelhinha
    if (roll >= 0.45 && roll < 0.62) {
      state.earTwitch = Math.random() < 0.5 ? "left" : "right";
      renderToAllCanvases();
      setTimeout(() => {
        state.earTwitch = null;
        renderToAllCanvases();
      }, 220);
      return;
    }

    // Olhar curioso para o texto ou para o café
    if (roll >= 0.62 && roll < 0.80) {
      const dirs = ["left", "up", "center", "center"];
      state.eyeLook = dirs[Math.floor(Math.random() * dirs.length)];
      renderToAllCanvases();
      setTimeout(() => {
        if (state.mode === "idle") {
          state.eyeLook = "center";
          renderToAllCanvases();
        }
      }, 1600);
      return;
    }

    // Gole autônomo de café quentinho
    if (roll >= 0.90 && idleFor > 10000) {
      doSip(false);
    }
  }

  function wakeIfSleeping() {
    if (state.mode === "sleep") {
      state.earTwitch = "left";
      setTimeout(() => {
        state.earTwitch = null;
      }, 220);
    }
    state.lastActivityAt = Date.now();
  }

  function doSip(fromUser = true) {
    wakeIfSleeping();
    state.mode = "sip";
    setMood("tomando um cafezinho...");
    if (fromUser) {
      showBubble("Café quentinho! ☕", 2200);
      spawnParticle("heart", 7, 10, 0, -0.32, 14);
    }
    notifyStats();
    renderToAllCanvases();
    clearTimeout(modeResetTimer);
    modeResetTimer = setTimeout(returnToRest, 2200);
  }

  function doSnack() {
    wakeIfSleeping();
    state.mode = "snack";
    state.snackFrame = 0;
    setMood("nham nham! adorou o petisco");
    showBubble("Peixinho! Obrigado~ 🐟", 2400);
    spawnParticle("spark", 13, 6, -0.1, -0.35, 14);
    spawnParticle("heart", 19, 7, 0.1, -0.35, 15);
    notifyStats();
    renderToAllCanvases();
    clearTimeout(modeResetTimer);
    modeResetTimer = setTimeout(returnToRest, 2400);
  }

  function onPet() {
    wakeIfSleeping();
    const now = Date.now();
    if (now - state.lastPetAt < 3500) {
      state.petStreak += 1;
    } else {
      state.petStreak = 1;
    }
    state.lastPetAt = now;
    state.petCount += 1;

    try {
      localStorage.setItem("daijiro-pet-count", String(state.petCount));
    } catch (_) {}

    state.mode = "pet";
    spawnParticle("heart", 10 + Math.random() * 10, 6, (Math.random() - 0.5) * 0.25, -0.38, 16);
    if (state.petStreak >= 2) {
      spawnParticle("heart", 14 + Math.random() * 8, 5, 0.15, -0.42, 16);
    }

    const messages = [
      "Daijiro ronronando ♡",
      "miau~ adorou o carinho!",
      "ronronando bem forte ♡",
      "Daijiro super feliz!",
    ];
    const msg = messages[Math.min(messages.length - 1, state.petStreak - 1)];
    setMood(msg);
    if (state.petStreak === 3) {
      showBubble("Prrr~ ♡", 2000);
    } else if (state.petStreak === 5) {
      showBubble("Melhor companhia de escrita! ♡", 2500);
    }

    notifyStats();
    renderToAllCanvases();

    clearTimeout(modeResetTimer);
    modeResetTimer = setTimeout(returnToRest, 1800);
  }

  function onType(wordCount = 0) {
    wakeIfSleeping();
    if (state.mode === "pet" || state.mode === "snack") return;

    state.mode = "writing";
    state.pawStep += 1;
    state.eyeLook = state.pawStep % 6 < 3 ? "up" : "center";
    setMood(state.pomodoroRunning && state.pomodoroPhase === "focus"
      ? "focado escrevendo junto..."
      : "Daijiro anotando junto..."
    );
    renderToAllCanvases();

    // Celebra marcos de palavras sem interromper o fluxo
    const milestones = [100, 250, 500, 1000, 2000];
    for (const m of milestones) {
      if (wordCount >= m && !state.wordsMilestoneHit.has(m)) {
        state.wordsMilestoneHit.add(m);
        spawnParticle("spark", 10, 6, -0.15, -0.35, 16);
        spawnParticle("spark", 20, 6, 0.15, -0.35, 16);
        showBubble(`${m} palavras! Bom ritmo ✦`, 3000);
        if (DaijiroSound && DaijiroSound.playMilestone) {
          DaijiroSound.playMilestone();
        }
        break;
      }
    }

    clearTimeout(idleResetTimer);
    idleResetTimer = setTimeout(() => {
      if (state.mode === "writing") {
        returnToRest();
      }
    }, 1700);
  }

  function onEnter() {
    wakeIfSleeping();
    state.mode = "spark";
    spawnParticle("spark", 15, 5, 0, -0.38, 12);
    setMood("nova linha! ✦");
    renderToAllCanvases();

    clearTimeout(modeResetTimer);
    modeResetTimer = setTimeout(() => {
      if (state.mode === "spark") {
        state.mode = "writing";
        setMood("Daijiro anotando junto...");
        renderToAllCanvases();
      }
    }, 340);

    clearTimeout(idleResetTimer);
    idleResetTimer = setTimeout(() => {
      if (state.mode === "writing" || state.mode === "spark") {
        returnToRest();
      }
    }, 1800);
  }

  function onSave() {
    wakeIfSleeping();
    state.mode = "saved";
    spawnParticle("spark", 14, 6, 0, -0.34, 15);
    setMood("nota guardadinha!");
    showBubble("Salvo com segurança ✦", 2000);
    renderToAllCanvases();
    clearTimeout(modeResetTimer);
    modeResetTimer = setTimeout(returnToRest, 1700);
  }

  function onBlock() {
    wakeIfSleeping();
    state.mode = "block";
    spawnParticle("bang", 22, 5, 0, -0.25, 11);
    setMood("sem voltar atrás!");
    renderToAllCanvases();
    clearTimeout(modeResetTimer);
    modeResetTimer = setTimeout(returnToRest, 1100);
  }

  function onPomodoroState(phase, running) {
    state.pomodoroPhase = phase;
    state.pomodoroRunning = Boolean(running);
    if (running && state.mode === "sleep") {
      wakeIfSleeping();
      state.mode = "idle";
    }
    if (running && phase === "focus") {
      spawnParticle("note", 21, 7, 0.1, -0.3, 14);
      setMood("Daijiro focado no Pomodoro");
      showBubble("Bora focar juntos!", 2400);
    } else if (running && (phase === "short" || phase === "long")) {
      doSip(false);
      showBubble("Hora da pausa e do café ☕", 2600);
    } else if (state.mode === "idle") {
      setMood(getRestMood());
    }
    notifyStats();
    renderToAllCanvases();
  }

  function onPomodoroComplete(finishedPhase) {
    wakeIfSleeping();
    state.mode = "celebrate";
    spawnParticle("spark", 9, 7, -0.15, -0.38, 18);
    spawnParticle("heart", 15, 5, 0, -0.38, 18);
    spawnParticle("spark", 21, 7, 0.15, -0.38, 18);
    setMood(finishedPhase === "focus" ? "ciclo concluído! ✦" : "pausa concluída!");
    showBubble(finishedPhase === "focus" ? "Mandou muito bem! ✦" : "Pronto para voltar!", 3200);
    notifyStats();
    renderToAllCanvases();
    clearTimeout(modeResetTimer);
    modeResetTimer = setTimeout(returnToRest, 2800);
  }

  function setTheme(themeName) {
    isDarkTheme = themeName !== "paper";
    renderToAllCanvases();
  }

  function registerCanvas(canvasEl) {
    if (!canvasEl) return;
    canvasEl.width = GRID;
    canvasEl.height = GRID;
    const ctx = canvasEl.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      canvases.push({ el: canvasEl, ctx });
    }
    renderToAllCanvases();
  }

  function init(options = {}) {
    canvases = [];
    moodEls = [];

    try {
      const savedPets = Number(localStorage.getItem("daijiro-pet-count"));
      if (Number.isFinite(savedPets) && savedPets > 0) state.petCount = savedPets;
    } catch (_) {}

    if (Array.isArray(options.canvases)) {
      options.canvases.forEach(registerCanvas);
    }
    if (Array.isArray(options.moodEls)) {
      moodEls = options.moodEls.filter(Boolean);
    }
    if (options.bubbleEl) {
      bubbleEl = options.bubbleEl;
    }
    if (typeof options.onStats === "function") {
      statsCallback = options.onStats;
    }

    setMood(getRestMood());
    notifyStats();
    renderToAllCanvases();

    clearInterval(animTimer);
    animTimer = setInterval(stepAnimation, 165);

    clearInterval(autonomousTimer);
    autonomousTimer = setInterval(stepAutonomous, 1800);
  }

  function forceRender() {
    renderToAllCanvases();
  }

  return {
    init,
    onType,
    onEnter,
    onPet,
    onSave,
    onBlock,
    doSip,
    doSnack,
    onPomodoroState,
    onPomodoroComplete,
    setTheme,
    showBubble,
    forceRender,
    getStats: () => ({
      mood: state.moodText,
      mode: state.mode,
      petCount: state.petCount,
    }),
  };
})();
