// Visão de Grafo interativa (estilo Obsidian na paleta monocromática do Daijiro Desk)
window.DaijiroGraph = (() => {
  let canvas = null;
  let ctx = null;
  let rafId = null;
  let nodes = [];
  let edges = [];
  let activePath = null;
  let onNodeClick = null;

  let width = 800;
  let height = 500;
  let camX = 0;
  let camY = 0;
  let zoom = 1;

  let hoveredNode = null;
  let draggedNode = null;
  let isPanning = false;
  let panStartX = 0;
  let panStartY = 0;
  let pointerMoved = false;

  function resize() {
    if (!canvas) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    width = Math.max(300, rect.width);
    height = Math.max(240, rect.height);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
    const repulsion = 2600;
    const springLen = 115;
    const springK = 0.018;
    const centerPull = 0.008;

    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      if (a === draggedNode) continue;

      // Gentle gravity toward center
      a.vx += -a.x * centerPull;
      a.vy += -a.y * centerPull;

      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let distSq = dx * dx + dy * dy;
        if (distSq < 1) {
          dx = (Math.random() - 0.5) * 2;
          dy = (Math.random() - 0.5) * 2;
          distSq = 4;
        }
        const force = repulsion / distSq;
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

    // Spring forces along edges
    for (const e of edges) {
      const dx = e.t.x - e.s.x;
      const dy = e.t.y - e.s.y;
      const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const delta = dist - springLen;
      const fx = (dx / dist) * delta * springK;
      const fy = (dy / dist) * delta * springK;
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
      n.vx *= 0.84;
      n.vy *= 0.84;
      n.x += n.vx;
      n.y += n.vy;
    }
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(camX, camY);

    // Highlight set around hovered node
    const connected = new Set();
    if (hoveredNode) {
      connected.add(hoveredNode.id);
      for (const e of edges) {
        if (e.s.id === hoveredNode.id) connected.add(e.t.id);
        if (e.t.id === hoveredNode.id) connected.add(e.s.id);
      }
    }

    // Read theme-aware colors
    const cs = window.getComputedStyle(document.body);
    const colEdgeLit = cs.getPropertyValue("--graph-edge-lit").trim() || "rgba(242, 236, 224, 0.75)";
    const colEdgeDim = cs.getPropertyValue("--graph-edge-dim").trim() || "rgba(184, 176, 160, 0.12)";
    const colEdge = cs.getPropertyValue("--graph-edge").trim() || "rgba(184, 176, 160, 0.30)";
    const colNode = cs.getPropertyValue("--graph-node").trim() || "#E6DFD1";
    const colNodeActive = cs.getPropertyValue("--graph-node-active").trim() || "#F2ECE0";
    const colPhantomBg = cs.getPropertyValue("--graph-node-phantom-bg").trim() || "#1B1B1E";
    const colLabel = cs.getPropertyValue("--graph-label").trim() || "#B8B0A0";
    const colLabelActive = cs.getPropertyValue("--graph-label-active").trim() || "#F2ECE0";

    // Draw edges
    for (const e of edges) {
      const isLit =
        hoveredNode && (e.s.id === hoveredNode.id || e.t.id === hoveredNode.id);
      ctx.beginPath();
      ctx.moveTo(e.s.x, e.s.y);
      ctx.lineTo(e.t.x, e.t.y);
      ctx.strokeStyle = isLit
        ? colEdgeLit
        : hoveredNode
          ? colEdgeDim
          : colEdge;
      ctx.lineWidth = isLit ? 1.8 : 1.1;
      ctx.stroke();
    }

    // Draw nodes
    for (const n of nodes) {
      const isActive = activePath && n.path === activePath;
      const isHovered = hoveredNode && hoveredNode.id === n.id;
      const isDimmed = hoveredNode && !connected.has(n.id);

      ctx.save();
      if (isDimmed) ctx.globalAlpha = 0.25;

      // Active outer halo
      if (isActive || isHovered) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius + 4, 0, Math.PI * 2);
        ctx.strokeStyle = colEdgeLit;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
      if (n.exists) {
        ctx.fillStyle = isActive || isHovered ? colNodeActive : colNode;
        ctx.fill();
      } else {
        ctx.fillStyle = colPhantomBg;
        ctx.fill();
        ctx.setLineDash([2, 2]);
        ctx.strokeStyle = colLabel;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Node label
      ctx.font = '500 12.5px "Plus Jakarta Sans", "Inter", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.fillStyle = isHovered || isActive ? colLabelActive : colLabel;
      ctx.fillText(n.label, n.x, n.y + n.radius + 16);
      ctx.restore();
    }

    ctx.restore();
  }

  function loop() {
    stepPhysics();
    draw();
    rafId = requestAnimationFrame(loop);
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

    resize();

    // Count degrees for node radius
    const degree = new Map();
    for (const e of data.edges) {
      degree.set(e.source, (degree.get(e.source) || 0) + 1);
      degree.set(e.target, (degree.get(e.target) || 0) + 1);
    }

    const total = Math.max(1, data.nodes.length);
    const ringR = Math.min(200, 45 + total * 12);
    nodes = data.nodes.map((n, idx) => {
      const angle = (idx / total) * Math.PI * 2;
      const deg = degree.get(n.id) || 0;
      return {
        ...n,
        x: Math.cos(angle) * ringR + (Math.random() - 0.5) * 18,
        y: Math.sin(angle) * ringR + (Math.random() - 0.5) * 18,
        vx: 0,
        vy: 0,
        radius: Math.min(13, 5.5 + deg * 1.3),
      };
    });

    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    edges = data.edges
      .map((e) => ({ s: nodeById.get(e.source), t: nodeById.get(e.target) }))
      .filter((e) => e.s && e.t);

    stop();
    loop();
  }

  function stop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function bindEvents(canvasEl) {
    canvasEl.addEventListener("mousedown", (e) => {
      const rect = canvasEl.getBoundingClientRect();
      const w = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
      const hit = findNodeAt(w.x, w.y);
      pointerMoved = false;
      if (hit) {
        draggedNode = hit;
      } else {
        isPanning = true;
        panStartX = e.clientX;
        panStartY = e.clientY;
      }
    });

    window.addEventListener("mousemove", (e) => {
      if (!rafId || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (draggedNode) {
        pointerMoved = true;
        const w = screenToWorld(sx, sy);
        draggedNode.x = w.x;
        draggedNode.y = w.y;
        return;
      }

      if (isPanning) {
        pointerMoved = true;
        camX += (e.clientX - panStartX) / zoom;
        camY += (e.clientY - panStartY) / zoom;
        panStartX = e.clientX;
        panStartY = e.clientY;
        return;
      }

      const w = screenToWorld(sx, sy);
      hoveredNode = findNodeAt(w.x, w.y);
      canvas.style.cursor = hoveredNode ? "pointer" : "grab";
    });

    window.addEventListener("mouseup", () => {
      if (draggedNode && !pointerMoved && onNodeClick) {
        onNodeClick(draggedNode);
      }
      draggedNode = null;
      isPanning = false;
    });

    canvasEl.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.1 : 0.91;
        zoom = Math.min(2.8, Math.max(0.35, zoom * factor));
      },
      { passive: false }
    );

    window.addEventListener("resize", () => {
      if (rafId) resize();
    });
  }

  return { start, stop, bindEvents };
})();
