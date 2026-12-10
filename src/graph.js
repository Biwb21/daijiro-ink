// Visão de Grafo interativa otimizada (0% CPU em repouso, pré-aquecimento, cutoff e LOD)
export const DaijiroGraph = (() => {
  let canvas = null;
  let ctx = null;
  let rafId = null;
  let drawPending = false;
  let active = false;
  let nodes = [];
  let edges = [];
  let activePath = null;
  let onNodeClick = null;

  let width = 800;
  let height = 500;
  let camX = 0;
  let camY = 0;
  let zoom = 1;
  let alpha = 0;
  let highDegreeThreshold = 3;

  let hoveredNode = null;
  let draggedNode = null;
  let isPanning = false;
  let panStartX = 0;
  let panStartY = 0;
  let pointerMoved = false;

  let themeColors = {
    edgeLit: "rgba(242, 236, 224, 0.78)",
    edgeDim: "rgba(184, 176, 160, 0.12)",
    edge: "rgba(184, 176, 160, 0.30)",
    node: "#E6DFD1",
    nodeActive: "#F2ECE0",
    phantomBg: "#1B1B1E",
    label: "#B8B0A0",
    labelActive: "#F2ECE0",
  };

  function updateThemeColors() {
    const cs = window.getComputedStyle(document.body);
    themeColors = {
      edgeLit: cs.getPropertyValue("--graph-edge-lit").trim() || "rgba(242, 236, 224, 0.78)",
      edgeDim: cs.getPropertyValue("--graph-edge-dim").trim() || "rgba(184, 176, 160, 0.12)",
      edge: cs.getPropertyValue("--graph-edge").trim() || "rgba(184, 176, 160, 0.30)",
      node: cs.getPropertyValue("--graph-node").trim() || "#E6DFD1",
      nodeActive: cs.getPropertyValue("--graph-node-active").trim() || "#F2ECE0",
      phantomBg: cs.getPropertyValue("--graph-node-phantom-bg").trim() || "#1B1B1E",
      label: cs.getPropertyValue("--graph-label").trim() || "#B8B0A0",
      labelActive: cs.getPropertyValue("--graph-label-active").trim() || "#F2ECE0",
    };
  }

  function resize() {
    if (!canvas || !canvas.parentElement) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    width = Math.max(300, rect.width);
    height = Math.max(240, rect.height);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    updateThemeColors();
  }

  function screenToWorld(sx, sy) {
    return {
      x: (sx - width / 2) / zoom - camX,
      y: (sy - height / 2) / zoom - camY,
    };
  }

  function findNodeAt(wx, wy) {
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      const r = n.radius + 5;
      const dx = wx - n.x;
      const dy = wy - n.y;
      if (dx * dx + dy * dy <= r * r) return n;
    }
    return null;
  }

  function stepPhysics() {
    const repulsion = 2400;
    const cutoffSq = 280 * 280;
    const springLen = 112;
    const springK = 0.022;
    const centerPull = 0.01;
    const stepAlpha = Math.max(0.05, alpha);

    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      if (a === draggedNode) continue;

      a.vx += -a.x * centerPull * stepAlpha;
      a.vy += -a.y * centerPull * stepAlpha;

      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let distSq = dx * dx + dy * dy;
        if (distSq > cutoffSq) continue;
        if (distSq < 1) {
          dx = (Math.random() - 0.5) * 2;
          dy = (Math.random() - 0.5) * 2;
          distSq = 4;
        }
        const force = (repulsion / distSq) * stepAlpha;
        const dist = Math.sqrt(distSq);
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        a.vx += fx;
        a.vy += fy;
        if (b !== draggedNode) {
          b.vx -= fx;
          b.vy -= fy;
        }
      }
    }

    for (const e of edges) {
      const dx = e.t.x - e.s.x;
      const dy = e.t.y - e.s.y;
      const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const delta = dist - springLen;
      const fx = (dx / dist) * delta * springK * stepAlpha;
      const fy = (dy / dist) * delta * springK * stepAlpha;
      if (e.s !== draggedNode) {
        e.s.vx += fx;
        e.s.vy += fy;
      }
      if (e.t !== draggedNode) {
        e.t.vx -= fx;
        e.t.vy -= fy;
      }
    }

    for (const n of nodes) {
      if (n === draggedNode) {
        n.vx = 0;
        n.vy = 0;
        continue;
      }
      n.vx *= 0.82;
      n.vy *= 0.82;
      n.x += n.vx;
      n.y += n.vy;
    }

    if (!draggedNode) {
      alpha *= 0.97;
    }
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(camX, camY);

    const connected = new Set();
    if (hoveredNode) {
      connected.add(hoveredNode.id);
      for (const e of edges) {
        if (e.s.id === hoveredNode.id) connected.add(e.t.id);
        if (e.t.id === hoveredNode.id) connected.add(e.s.id);
      }
    }

    const {
      edgeLit,
      edgeDim,
      edge,
      node,
      nodeActive,
      phantomBg,
      label,
      labelActive,
    } = themeColors;

    // Draw edges
    for (const e of edges) {
      const isLit =
        hoveredNode && (e.s.id === hoveredNode.id || e.t.id === hoveredNode.id);
      ctx.beginPath();
      ctx.moveTo(e.s.x, e.s.y);
      ctx.lineTo(e.t.x, e.t.y);
      ctx.strokeStyle = isLit ? edgeLit : hoveredNode ? edgeDim : edge;
      ctx.lineWidth = isLit ? 1.8 : 1.05;
      ctx.stroke();
    }

    const lowZoom = zoom < 0.75;
    ctx.font = '500 12.5px "Plus Jakarta Sans", "Inter", system-ui, sans-serif';
    ctx.textAlign = "center";

    // Draw nodes
    for (const n of nodes) {
      const isActive = activePath && n.path === activePath;
      const isHovered = hoveredNode && hoveredNode.id === n.id;
      const isNeighbor = hoveredNode && connected.has(n.id);
      const isDimmed = hoveredNode && !isNeighbor;

      ctx.save();
      if (isDimmed) ctx.globalAlpha = 0.24;

      if (isActive || isHovered) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius + 4, 0, Math.PI * 2);
        ctx.strokeStyle = edgeLit;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
      if (n.exists) {
        ctx.fillStyle = isActive || isHovered ? nodeActive : node;
        ctx.fill();
      } else {
        ctx.fillStyle = phantomBg;
        ctx.fill();
        ctx.setLineDash([2, 2]);
        ctx.strokeStyle = label;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // LOD: at far zoom, show labels only for active, hovered/neighbors, or hubs
      const showLabel =
        !lowZoom ||
        isActive ||
        isHovered ||
        isNeighbor ||
        n.degree >= highDegreeThreshold;

      if (showLabel) {
        ctx.fillStyle = isHovered || isActive ? labelActive : label;
        ctx.fillText(n.label, n.x, n.y + n.radius + 16);
      }

      ctx.restore();
    }

    ctx.restore();
  }

  function loop() {
    if (!active) {
      rafId = null;
      return;
    }

    stepPhysics();
    draw();

    if (alpha >= 0.015 || draggedNode) {
      rafId = requestAnimationFrame(loop);
    } else {
      rafId = null;
    }
  }

  function requestDraw() {
    if (!active || rafId !== null || drawPending) return;
    drawPending = true;
    requestAnimationFrame(() => {
      drawPending = false;
      if (active) draw();
    });
  }

  function reheat(targetAlpha = 0.35) {
    alpha = Math.max(alpha, targetAlpha);
    if (active && rafId === null) {
      rafId = requestAnimationFrame(loop);
    }
  }

  function start(canvasEl, data, currentPath, clickCb) {
    canvas = canvasEl;
    ctx = canvas.getContext("2d");
    activePath = currentPath;
    onNodeClick = clickCb;
    camX = 0;
    camY = 0;
    zoom = 1;
    hoveredNode = null;
    draggedNode = null;

    stop();
    active = true;
    resize();

    const degree = new Map();
    for (const e of data.edges) {
      degree.set(e.source, (degree.get(e.source) || 0) + 1);
      degree.set(e.target, (degree.get(e.target) || 0) + 1);
    }

    const degValues = Array.from(degree.values()).sort((a, b) => b - a);
    highDegreeThreshold = Math.max(2, degValues[Math.min(7, Math.max(0, degValues.length - 1))] || 2);

    const total = Math.max(1, data.nodes.length);
    const ringR = Math.min(200, 45 + total * 10);
    nodes = data.nodes.map((n, idx) => {
      const angle = (idx / total) * Math.PI * 2;
      const deg = degree.get(n.id) || 0;
      return {
        ...n,
        degree: deg,
        x: Math.cos(angle) * ringR + (Math.random() - 0.5) * 16,
        y: Math.sin(angle) * ringR + (Math.random() - 0.5) * 16,
        vx: 0,
        vy: 0,
        radius: Math.min(13, 5.5 + deg * 1.25),
      };
    });

    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    edges = data.edges
      .map((e) => ({ s: nodeById.get(e.source), t: nodeById.get(e.target) }))
      .filter((e) => e.s && e.t);

    // Pre-warm ~60 iterations synchronously so the graph opens settled without exploding
    alpha = 1.0;
    for (let i = 0; i < 60; i++) {
      stepPhysics();
    }

    draw();
    if (alpha >= 0.015) {
      rafId = requestAnimationFrame(loop);
    }
  }

  function stop() {
    active = false;
    drawPending = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function bindEvents(canvasEl) {
    canvasEl.addEventListener("mousedown", (e) => {
      if (!active) return;
      const rect = canvasEl.getBoundingClientRect();
      const w = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
      const hit = findNodeAt(w.x, w.y);
      pointerMoved = false;
      if (hit) {
        draggedNode = hit;
        reheat(0.35);
      } else {
        isPanning = true;
        panStartX = e.clientX;
        panStartY = e.clientY;
      }
    });

    window.addEventListener("mousemove", (e) => {
      if (!active || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (draggedNode) {
        pointerMoved = true;
        const w = screenToWorld(sx, sy);
        draggedNode.x = w.x;
        draggedNode.y = w.y;
        reheat(0.3);
        requestDraw();
        return;
      }

      if (isPanning) {
        pointerMoved = true;
        camX += (e.clientX - panStartX) / zoom;
        camY += (e.clientY - panStartY) / zoom;
        panStartX = e.clientX;
        panStartY = e.clientY;
        requestDraw();
        return;
      }

      const w = screenToWorld(sx, sy);
      const nextHover = findNodeAt(w.x, w.y);
      if (nextHover !== hoveredNode) {
        hoveredNode = nextHover;
        canvas.style.cursor = hoveredNode ? "pointer" : "grab";
        requestDraw();
      }
    });

    window.addEventListener("mouseup", () => {
      if (!active) return;
      if (draggedNode && !pointerMoved && onNodeClick) {
        onNodeClick(draggedNode);
      }
      draggedNode = null;
      isPanning = false;
    });

    canvasEl.addEventListener(
      "wheel",
      (e) => {
        if (!active) return;
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.1 : 0.91;
        zoom = Math.min(2.8, Math.max(0.35, zoom * factor));
        requestDraw();
      },
      { passive: false }
    );

    window.addEventListener("resize", () => {
      if (active) {
        resize();
        requestDraw();
      }
    });
  }

  return { start, stop, bindEvents };
})();
