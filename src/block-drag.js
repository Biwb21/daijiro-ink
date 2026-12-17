// Notion-style Block Handle ("⋮⋮") + Drag-and-Drop Reordering & Dynamic Columns for TipTap Core.

export function attachBlockDragController(editorPaneEl, editor, options = {}) {
  const handleEl = document.createElement("button");
  handleEl.type = "button";
  handleEl.className = "block-drag-handle hidden";
  handleEl.title = "Arraste para mover ou formar colunas · Clique para ações";
  handleEl.setAttribute("aria-label", "Mover ou editar bloco");
  handleEl.innerHTML =
    '<svg width="12" height="14" viewBox="0 0 12 14" fill="currentColor" aria-hidden="true">' +
    '<circle cx="3.5" cy="2.5" r="1.15"/><circle cx="8.5" cy="2.5" r="1.15"/>' +
    '<circle cx="3.5" cy="7" r="1.15"/><circle cx="8.5" cy="7" r="1.15"/>' +
    '<circle cx="3.5" cy="11.5" r="1.15"/><circle cx="8.5" cy="11.5" r="1.15"/>' +
    "</svg>";

  const indicatorEl = document.createElement("div");
  indicatorEl.className = "block-drop-indicator hidden";

  const ghostEl = document.createElement("div");
  ghostEl.className = "block-drag-ghost hidden";
  ghostEl.textContent = "⋮⋮ Movendo bloco";

  const menuEl = document.createElement("div");
  menuEl.className = "block-action-menu hidden";
  menuEl.innerHTML =
    '<button type="button" class="block-action-item" data-act="sendTask">Enviar para Daijiro Tasks</button>' +
    '<button type="button" class="block-action-item" data-act="duplicate">Duplicar bloco</button>' +
    '<button type="button" class="block-action-item danger" data-act="delete">Excluir bloco</button>';

  document.body.appendChild(handleEl);
  document.body.appendChild(indicatorEl);
  document.body.appendChild(ghostEl);
  document.body.appendChild(menuEl);

  let hoveredBlock = null;
  let menuBlock = null;
  let dragState = null;

  const isEnabled = () => !options.isRawMode?.();

  /**
   * Collect all draggable/droppable blocks from ProseMirror doc using nodeDOM.
   * Returns both top-level blocks and inner blocks inside `columnList > column`.
   */
  function collectBlockDescriptors() {
    const view = editor.view;
    const doc = view.state.doc;
    const list = [];

    doc.forEach((topNode, topOffset) => {
      const topPos = topOffset;
      const topEnd = topOffset + topNode.nodeSize;
      const topDom = view.nodeDOM(topPos);

      if (topNode.type.name === "columnList") {
        let colListOffset = topPos + 1;
        topNode.forEach((colNode) => {
          const colPos = colListOffset;
          const colEnd = colPos + colNode.nodeSize;
          const colDom = view.nodeDOM(colPos);
          let innerOffset = colPos + 1;

          colNode.forEach((innerNode) => {
            const innerPos = innerOffset;
            const innerEnd = innerPos + innerNode.nodeSize;
            const innerDom = view.nodeDOM(innerPos);
            if (innerDom instanceof HTMLElement) {
              list.push({
                pos: innerPos,
                end: innerEnd,
                node: innerNode,
                dom: innerDom,
                inColumn: true,
                columnPos: colPos,
                columnEnd: colEnd,
                columnNode: colNode,
                columnDom: colDom instanceof HTMLElement ? colDom : null,
                columnListPos: topPos,
                columnListEnd: topEnd,
                columnListNode: topNode,
              });
            }
            innerOffset += innerNode.nodeSize;
          });

          colListOffset += colNode.nodeSize;
        });
      } else if (topDom instanceof HTMLElement) {
        list.push({
          pos: topPos,
          end: topEnd,
          node: topNode,
          dom: topDom,
          inColumn: false,
          columnPos: null,
          columnEnd: null,
          columnNode: null,
          columnDom: null,
          columnListPos: null,
          columnListEnd: null,
          columnListNode: null,
        });
      }
    });

    return list;
  }

  function hideHandle() {
    hoveredBlock = null;
    handleEl.classList.add("hidden");
  }

  function closeActionMenu() {
    menuBlock = null;
    menuEl.classList.add("hidden");
  }

  function positionHandle(blockInfo) {
    if (!blockInfo || !blockInfo.dom) {
      hideHandle();
      return;
    }
    const rect = blockInfo.dom.getBoundingClientRect();
    const pmRect = editor.view.dom.getBoundingClientRect();
    if (rect.height <= 0 || rect.bottom < 0 || rect.top > window.innerHeight) {
      hideHandle();
      return;
    }

    const left = Math.max(8, (blockInfo.inColumn ? rect.left : Math.min(rect.left, pmRect.left)) - 26);
    const top = Math.max(8, Math.min(window.innerHeight - 28, rect.top + 3));
    handleEl.style.left = `${Math.round(left)}px`;
    handleEl.style.top = `${Math.round(top)}px`;
    handleEl.classList.remove("hidden");
  }

  function findBlockUnderPoint(clientX, clientY, blocks) {
    let best = null;
    let bestDist = Infinity;

    for (const b of blocks) {
      const rect = b.dom.getBoundingClientRect();
      if (rect.height === 0 || rect.width === 0) continue;

      if (clientY >= rect.top - 10 && clientY <= rect.bottom + 10) {
        if (b.inColumn) {
          if (clientX >= rect.left - 34 && clientX <= rect.right + 16) {
            return b;
          }
        } else if (clientX >= rect.left - 44 && clientX <= rect.right + 44) {
          return b;
        }
      }

      const dy = clientY < rect.top ? rect.top - clientY : clientY > rect.bottom ? clientY - rect.bottom : 0;
      const dx = clientX < rect.left ? rect.left - clientX : clientX > rect.right ? clientX - rect.right : 0;
      const dist = Math.hypot(dx, dy);
      if (dist < 28 && dist < bestDist) {
        bestDist = dist;
        best = b;
      }
    }
    return best;
  }

  function onMouseMove(e) {
    if (dragState || !isEnabled()) return;
    if (!menuEl.classList.contains("hidden")) return;
    if (e.target === handleEl || handleEl.contains(e.target)) return;
    if (!editorPaneEl.contains(e.target)) {
      hideHandle();
      return;
    }

    const blocks = collectBlockDescriptors();
    const hit = findBlockUnderPoint(e.clientX, e.clientY, blocks);
    if (!hit) {
      hideHandle();
      return;
    }
    hoveredBlock = hit;
    positionHandle(hit);
  }

  function computeDropTarget(clientX, clientY, sourceInfo, blocks) {
    let best = null;
    let bestScore = Infinity;

    for (const b of blocks) {
      if (b.pos === sourceInfo.pos) continue;
      const rect = b.dom.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      if (clientY < rect.top - 18 || clientY > rect.bottom + 18) continue;
      const centerY = rect.top + rect.height / 2;
      const centerX = rect.left + rect.width / 2;
      const dx = b.inColumn && (clientX < rect.left - 18 || clientX > rect.right + 18) ? Math.abs(clientX - centerX) : 0;
      const score = Math.abs(clientY - centerY) + dx;
      if (score < bestScore) {
        bestScore = score;
        best = { block: b, rect };
      }
    }

    if (!best) return null;

    const { block, rect } = best;
    const edgeThreshold = Math.min(96, Math.max(40, rect.width * 0.2));

    // Side drop zones create/extend columns (max 3 columns in a columnList)
    let canSideDrop = true;
    if (block.inColumn && block.columnListNode) {
      const sameList = sourceInfo.columnListPos === block.columnListPos;
      const sourceIsSoleBlockInCol = sourceInfo.inColumn && sourceInfo.columnNode?.childCount === 1;
      const projectedCols =
        sameList && sourceIsSoleBlockInCol
          ? block.columnListNode.childCount
          : block.columnListNode.childCount + 1;
      if (projectedCols > 3) canSideDrop = false;
    }

    if (canSideDrop && clientX <= rect.left + edgeThreshold) {
      return { block, rect, zone: "left" };
    }
    if (canSideDrop && clientX >= rect.right - edgeThreshold) {
      return { block, rect, zone: "right" };
    }

    const zone = clientY < rect.top + rect.height / 2 ? "top" : "bottom";
    return { block, rect, zone };
  }

  function showDropIndicator(target) {
    if (!target) {
      indicatorEl.classList.add("hidden");
      return;
    }
    const { rect, zone } = target;
    indicatorEl.classList.remove("hidden", "horizontal", "vertical");

    if (zone === "left" || zone === "right") {
      indicatorEl.classList.add("vertical");
      const x = zone === "left" ? rect.left - 8 : rect.right + 5;
      indicatorEl.style.left = `${Math.round(x)}px`;
      indicatorEl.style.top = `${Math.round(rect.top)}px`;
      indicatorEl.style.width = "3px";
      indicatorEl.style.height = `${Math.max(24, Math.round(rect.height))}px`;
    } else {
      indicatorEl.classList.add("horizontal");
      const y = zone === "top" ? rect.top - 4 : rect.bottom + 2;
      indicatorEl.style.left = `${Math.round(rect.left)}px`;
      indicatorEl.style.top = `${Math.round(y)}px`;
      indicatorEl.style.width = `${Math.max(40, Math.round(rect.width))}px`;
      indicatorEl.style.height = "3px";
    }
  }

  function executeDrop(sourceInfo, dropTarget) {
    if (!sourceInfo || !dropTarget) return;
    const { state, dispatch } = editor.view;
    const { schema } = state;
    const target = dropTarget.block;
    const zone = dropTarget.zone;

    const liveSource = state.doc.nodeAt(sourceInfo.pos);
    if (!liveSource) return;
    const clonedSource = liveSource.copy(liveSource.content);

    let tr = state.tr;

    // 1. Delete source block (or its sole-child column if empty afterward)
    if (sourceInfo.inColumn && sourceInfo.columnNode && sourceInfo.columnNode.childCount === 1) {
      tr = tr.delete(sourceInfo.columnPos, sourceInfo.columnEnd);
    } else {
      tr = tr.delete(sourceInfo.pos, sourceInfo.end);
    }

    // 2. Insert / Wrap at mapped target position
    if (zone === "top" || zone === "bottom") {
      const insertPos = tr.mapping.map(zone === "top" ? target.pos : target.end);
      tr = tr.insert(insertPos, clonedSource);
    } else if (target.inColumn && target.columnPos != null) {
      // Insert a new column beside target's column inside the existing columnList
      const colInsertPos = tr.mapping.map(zone === "left" ? target.columnPos : target.columnEnd);
      const newCol = schema.nodes.column.create(null, [clonedSource]);
      tr = tr.insert(colInsertPos, newCol);
    } else {
      // Wrap normal top-level target + clonedSource into a 2-column ColumnList
      const mappedTargetPos = tr.mapping.map(target.pos);
      const liveTarget = tr.doc.nodeAt(mappedTargetPos);
      if (!liveTarget) return;
      const leftBlocks = zone === "left" ? [clonedSource] : [liveTarget];
      const rightBlocks = zone === "left" ? [liveTarget] : [clonedSource];
      const colList = schema.nodes.columnList.create(null, [
        schema.nodes.column.create(null, leftBlocks),
        schema.nodes.column.create(null, rightBlocks),
      ]);
      tr = tr.replaceWith(mappedTargetPos, mappedTargetPos + liveTarget.nodeSize, colList);
    }

    dispatch(tr);
    editor.view.focus();
  }

  function openActionMenu(blockInfo) {
    menuBlock = blockInfo;
    const rect = handleEl.getBoundingClientRect();
    menuEl.classList.remove("hidden");
    const menuRect = menuEl.getBoundingClientRect();
    const left = Math.min(window.innerWidth - menuRect.width - 10, Math.max(8, rect.left));
    const top = Math.min(window.innerHeight - menuRect.height - 10, rect.bottom + 4);
    menuEl.style.left = `${Math.round(left)}px`;
    menuEl.style.top = `${Math.round(top)}px`;
  }

  menuEl.addEventListener("mousedown", (e) => e.preventDefault());
  menuEl.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn || !menuBlock) return;
    const act = btn.dataset.act;
    const targetInfo = menuBlock;
    closeActionMenu();
    hideHandle();

    const { state, dispatch } = editor.view;
    const liveNode = state.doc.nodeAt(targetInfo.pos);
    if (!liveNode) return;

    if (act === "sendTask") {
      const text = (liveNode.textContent || "").trim();
      options.onSendBlockToTasks?.(text);
      editor.view.focus();
    } else if (act === "duplicate") {
      const copy = liveNode.copy(liveNode.content);
      dispatch(state.tr.insert(targetInfo.end, copy));
      editor.view.focus();
    } else if (act === "delete") {
      if (targetInfo.inColumn && targetInfo.columnNode && targetInfo.columnNode.childCount === 1) {
        dispatch(state.tr.delete(targetInfo.columnPos, targetInfo.columnEnd));
      } else {
        dispatch(state.tr.delete(targetInfo.pos, targetInfo.end));
      }
      editor.view.focus();
    }
  });

  handleEl.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || !hoveredBlock || !isEnabled()) return;
    e.preventDefault();
    e.stopPropagation();
    closeActionMenu();

    const sourceInfo = hoveredBlock;
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    let currentDrop = null;

    dragState = { sourceInfo };

    const onDragMove = (ev) => {
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (!moved && dist >= 5) {
        moved = true;
        document.body.classList.add("is-block-dragging");
        ghostEl.classList.remove("hidden");
      }
      if (!moved) return;

      ghostEl.style.left = `${Math.round(ev.clientX + 14)}px`;
      ghostEl.style.top = `${Math.round(ev.clientY + 10)}px`;

      const blocks = collectBlockDescriptors();
      currentDrop = computeDropTarget(ev.clientX, ev.clientY, sourceInfo, blocks);
      showDropIndicator(currentDrop);
    };

    const onDragEnd = () => {
      document.removeEventListener("mousemove", onDragMove);
      document.removeEventListener("mouseup", onDragEnd);
      document.body.classList.remove("is-block-dragging");
      indicatorEl.classList.add("hidden");
      ghostEl.classList.add("hidden");
      dragState = null;

      if (!moved) {
        openActionMenu(sourceInfo);
      } else if (currentDrop) {
        executeDrop(sourceInfo, currentDrop);
        hideHandle();
      }
    };

    document.addEventListener("mousemove", onDragMove);
    document.addEventListener("mouseup", onDragEnd);
  });

  const onDocMouseDown = (e) => {
    if (!menuEl.classList.contains("hidden") && !menuEl.contains(e.target) && e.target !== handleEl) {
      closeActionMenu();
    }
  };

  const onScroll = () => {
    closeActionMenu();
    if (hoveredBlock && !dragState) {
      hideHandle();
    }
  };

  editorPaneEl.addEventListener("mousemove", onMouseMove);
  editorPaneEl.addEventListener("scroll", onScroll, true);
  document.addEventListener("mousedown", onDocMouseDown);

  return {
    hide() {
      hideHandle();
      closeActionMenu();
    },
    destroy() {
      editorPaneEl.removeEventListener("mousemove", onMouseMove);
      editorPaneEl.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("mousedown", onDocMouseDown);
      handleEl.remove();
      indicatorEl.remove();
      ghostEl.remove();
      menuEl.remove();
    },
  };
}
