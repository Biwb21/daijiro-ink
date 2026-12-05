// Daijiro 32x32 pixel-art nítido no rodapé (reage à escrita, Enter e carinho)
window.DaijiroSprite = (() => {
  const C = {
    ".": null,
    "O": "#0E0E10", // contorno escuro
    "W": "#E6DFD1", // pelagem creme e-ink
    "S": "#B8B0A0", // sombra suave / orelha interna
    "E": "#141416", // olhos
    "N": "#D49B8E", // focinho rosado discreto
    "D": "#4A4742", // escrivaninha
    "L": "#7E7970", // borda da mesa
    "P": "#F2ECE0", // papel / caderninho / brilho
    "H": "#F2ECE0", // coração / faísca
  };

  // Helper: cria um frame 32x32 de Daijiro sentado atrás da escrivaninha
  function buildFrame(variant) {
    const g = Array.from({ length: 32 }, () => Array(32).fill("."));
    const put = (x, y, ch) => {
      if (x >= 0 && x < 32 && y >= 0 && y < 32) g[y][x] = ch;
    };
    const rect = (x0, y0, w, h, ch) => {
      for (let y = y0; y < y0 + h; y++) {
        for (let x = x0; x < x0 + w; x++) put(x, y, ch);
      }
    };

    // Orelhas pontudas do gato (esquerda e direita)
    // Esquerda
    put(8, 5, "O"); put(9, 5, "O");
    put(7, 6, "O"); put(8, 6, "W"); put(9, 6, "W"); put(10, 6, "O");
    put(7, 7, "O"); put(8, 7, "W"); put(9, 7, "S"); put(10, 7, "W"); put(11, 7, "O");
    put(7, 8, "O"); put(8, 8, "W"); put(9, 8, "S"); put(10, 8, "W"); put(11, 8, "W"); put(12, 8, "O");

    // Direita
    put(22, 5, "O"); put(23, 5, "O");
    put(21, 6, "O"); put(22, 6, "W"); put(23, 6, "W"); put(24, 6, "O");
    put(20, 7, "O"); put(21, 7, "W"); put(22, 7, "S"); put(23, 7, "W"); put(24, 7, "O");
    put(19, 8, "O"); put(20, 8, "W"); put(21, 8, "W"); put(22, 8, "S"); put(23, 8, "W"); put(24, 8, "O");

    // Topo da cabeça
    rect(11, 8, 10, 1, "O");
    // Cabeça arredondada
    rect(7, 9, 18, 9, "W");
    rect(6, 11, 20, 6, "W");
    // Contorno lateral da cabeça
    for (let y = 9; y <= 17; y++) {
      put(y >= 11 && y <= 16 ? 5 : 6, y, "O");
      put(y >= 11 && y <= 16 ? 26 : 25, y, "O");
    }
    // Bochechas / bigodinhos
    put(4, 14, "S"); put(5, 14, "S");
    put(4, 16, "S"); put(5, 16, "S");
    put(26, 14, "S"); put(27, 14, "S");
    put(26, 16, "S"); put(27, 16, "S");

    // Listrinha sutil na testa
    put(15, 9, "S"); put(16, 9, "S");
    put(15, 10, "S"); put(16, 10, "S");

    // Olhos conforme estado
    if (variant === "blink" || variant === "pet") {
      // Olhinhos fechados felizes
      rect(10, 13, 3, 1, "E");
      rect(19, 13, 3, 1, "E");
      if (variant === "pet") {
        put(11, 12, "E");
        put(20, 12, "E");
      }
    } else if (variant === "spark") {
      // Olhinhos arregalados animados
      rect(10, 12, 2, 3, "E");
      rect(20, 12, 2, 3, "E");
      put(10, 12, "P");
      put(20, 12, "P");
    } else {
      // Olhos atentos
      rect(10, 12, 2, 2, "E");
      rect(20, 12, 2, 2, "E");
      put(10, 12, "P");
      put(20, 12, "P");
    }

    // Focinho & boquinha
    put(15, 15, "N"); put(16, 15, "N");
    put(14, 16, "S"); put(17, 16, "S");

    // Corpo / ombros atrás da mesa
    rect(8, 18, 16, 6, "W");
    for (let y = 18; y <= 23; y++) {
      put(7, y, "O");
      put(24, y, "O");
    }
    // Sombreamento leve no peito
    rect(13, 19, 6, 3, "S");

    // Escrivaninha
    rect(2, 24, 28, 1, "L");
    rect(2, 25, 28, 5, "D");
    rect(4, 30, 3, 2, "D");
    rect(25, 30, 3, 2, "D");

    // Caderninho aberto na mesa
    rect(11, 22, 10, 3, "P");
    rect(15, 22, 2, 3, "S");

    // Patinhas na mesa / escrevendo
    if (variant === "write1") {
      rect(9, 22, 3, 2, "W");
      rect(18, 21, 3, 2, "W");
      put(17, 22, "E"); // canetinha
      put(16, 23, "E");
    } else if (variant === "write2") {
      rect(9, 22, 3, 2, "W");
      rect(20, 21, 3, 2, "W");
      put(19, 22, "E");
      put(18, 23, "E");
    } else {
      rect(9, 22, 3, 2, "W");
      rect(20, 22, 3, 2, "W");
    }

    // Efeitos especiais acima da cabeça
    if (variant === "spark") {
      // Faísca 8-bit ao apertar Enter
      put(15, 2, "H"); put(16, 2, "H");
      put(14, 3, "H"); put(17, 3, "H");
      put(15, 4, "H"); put(16, 4, "H");
      put(27, 4, "H"); put(28, 5, "H"); put(27, 6, "H");
    } else if (variant === "pet") {
      // Coraçõezinhos pixelados
      const heart = (hx, hy) => {
        put(hx, hy, "H"); put(hx + 2, hy, "H");
        put(hx, hy + 1, "H"); put(hx + 1, hy + 1, "H"); put(hx + 2, hy + 1, "H");
        put(hx + 1, hy + 2, "H");
      };
      heart(14, 2);
      heart(25, 3);
    }

    return g;
  }

  const FRAMES = {
    idle: buildFrame("idle"),
    blink: buildFrame("blink"),
    write1: buildFrame("write1"),
    write2: buildFrame("write2"),
    spark: buildFrame("spark"),
    pet: buildFrame("pet"),
  };

  let ctx = null;
  let moodEl = null;
  let mode = "idle";
  let writeToggle = false;
  let idleTimer = null;
  let specialTimer = null;
  let blinkPhase = false;

  function drawFrame(name) {
    if (!ctx) return;
    const grid = FRAMES[name] || FRAMES.idle;
    ctx.clearRect(0, 0, 32, 32);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const col = C[grid[y][x]];
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  }

  function setMood(text) {
    if (moodEl) moodEl.textContent = text;
  }

  function render() {
    if (mode === "pet") return drawFrame("pet");
    if (mode === "spark") return drawFrame("spark");
    if (mode === "writing") return drawFrame(writeToggle ? "write1" : "write2");
    drawFrame(blinkPhase ? "blink" : "idle");
  }

  function init(canvasEl, moodLabelEl) {
    ctx = canvasEl.getContext("2d");
    moodEl = moodLabelEl;
    render();

    setInterval(() => {
      if (mode !== "idle") return;
      blinkPhase = true;
      render();
      setTimeout(() => {
        blinkPhase = false;
        if (mode === "idle") render();
      }, 170);
    }, 4200);
  }

  function onType() {
    if (mode === "pet") return;
    mode = "writing";
    writeToggle = !writeToggle;
    setMood("Daijiro anotando junto...");
    render();
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (mode === "writing") {
        mode = "idle";
        setMood("Daijiro na escrivaninha");
        render();
      }
    }, 1800);
  }

  function onEnter() {
    mode = "spark";
    setMood("nova linha!");
    render();
    clearTimeout(specialTimer);
    specialTimer = setTimeout(() => {
      mode = "writing";
      setMood("Daijiro anotando junto...");
      render();
    }, 320);
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      mode = "idle";
      setMood("Daijiro na escrivaninha");
      render();
    }, 2000);
  }

  function onPet() {
    mode = "pet";
    setMood("Daijiro ronronando ♡");
    render();
    clearTimeout(specialTimer);
    specialTimer = setTimeout(() => {
      mode = "idle";
      setMood("Daijiro na escrivaninha");
      render();
    }, 1500);
  }

  return { init, onType, onEnter, onPet };
})();
