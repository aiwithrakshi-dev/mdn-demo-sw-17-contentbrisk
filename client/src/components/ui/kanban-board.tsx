"use client";

/* Adapted from 21st.dev — uvain/kanban-board (pointer-based drag, placeholder flow,
   keyboard support, custom scroll rail). Changes for ContentBrisk:
   - generic items with a render prop; columns carry a header node
   - drag starts after a 6px threshold so a click opens the card
   - drops are validated asynchronously (onMove); rejected moves snap back
   - no in-column reordering, no placeholder "Add task"/menu buttons */

import * as React from "react";
import { AnimatePresence, LayoutGroup, motion, useMotionValue, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

const GAP = 8;
const LIFT_SPRING = { type: "spring", stiffness: 520, damping: 34, mass: 0.7 } as const;
const FLOW_SPRING = { type: "spring", stiffness: 420, damping: 36, mass: 0.9 } as const;
const DRAG_THRESHOLD = 6;

export interface KanbanItem {
  id: string;
}

export interface KanbanColumn<T extends KanbanItem> {
  id: string;
  header: React.ReactNode;
  highlight?: boolean;
  items: T[];
  empty?: React.ReactNode;
}

export interface KanbanBoardProps<T extends KanbanItem> {
  columns: KanbanColumn<T>[];
  renderCard: (item: T, state: { floating?: boolean }) => React.ReactNode;
  /** Resolve true to accept a move, false to snap back. */
  onMove?: (itemId: string, fromCol: string, toCol: string) => Promise<boolean>;
  onOpen?: (itemId: string) => void;
  canDrag?: (item: T) => boolean;
  label?: string;
  className?: string;
}

type DragState = { itemId: string; fromCol: string; width: number; height: number; offsetX: number; offsetY: number };
type Slot = { col: string; index: number };
type Pending = { itemId: string; colId: string; index: number; startX: number; startY: number; el: HTMLElement; noDrag?: boolean };

export function KanbanBoard<T extends KanbanItem>({ columns, renderCard, onMove, onOpen, canDrag, label = "Board", className }: KanbanBoardProps<T>) {
  const [cols, setCols] = React.useState(columns);
  const [drag, setDrag] = React.useState<DragState | null>(null);
  const [slot, setSlot] = React.useState<Slot | null>(null);
  const [grabbed, setGrabbed] = React.useState<string | null>(null);
  const [announcement, setAnnouncement] = React.useState("");
  const [atStart, setAtStart] = React.useState(true);
  const [atEnd, setAtEnd] = React.useState(true);
  const reduceMotion = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const trackRef = React.useRef<HTMLDivElement>(null);
  const listRefs = React.useRef(new Map<string, HTMLDivElement>());
  const colRefs = React.useRef(new Map<string, HTMLDivElement>());
  const cardRefs = React.useRef(new Map<string, HTMLDivElement>());
  const dragRef = React.useRef<DragState | null>(null);
  const slotRef = React.useRef<Slot | null>(null);
  const pendingRef = React.useRef<Pending | null>(null);
  const autoScroll = React.useRef(0);
  const rafRef = React.useRef<number | null>(null);
  const snapRef = React.useRef(new Map<string, number[]>());

  React.useEffect(() => setCols(columns), [columns]);

  const syncEdges = React.useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setAtStart(el.scrollLeft < 8);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 8);
  }, []);

  React.useEffect(() => {
    syncEdges();
    const el = trackRef.current;
    if (!el) return;
    const ro = new ResizeObserver(syncEdges);
    ro.observe(el);
    return () => ro.disconnect();
  }, [syncEdges, cols.length]);

  const fade = "24px";
  const mask = atStart && atEnd ? undefined : `linear-gradient(to right, transparent 0%, #000 ${atStart ? "0%" : fade}, #000 ${atEnd ? "100%" : `calc(100% - ${fade})`}, transparent 100%)`;

  const locate = React.useCallback((list: KanbanColumn<T>[], itemId: string) => {
    for (const c of list) {
      const i = c.items.findIndex(t => t.id === itemId);
      if (i > -1) return { col: c.id, index: i, item: c.items[i] };
    }
    return null;
  }, []);

  const tryMove = React.useCallback(
    async (itemId: string, toCol: string) => {
      const found = locate(cols, itemId);
      if (!found || found.col === toCol) return;
      const before = cols;
      const next = cols.map(c => ({ ...c, items: [...c.items] }));
      const from = next.find(c => c.id === found.col)!;
      from.items.splice(found.index, 1);
      next.find(c => c.id === toCol)!.items.push(found.item);
      setCols(next); // optimistic
      const ok = onMove ? await onMove(itemId, found.col, toCol) : true;
      if (!ok) setCols(before);
    },
    [cols, locate, onMove],
  );

  const snapshot = React.useCallback((itemId: string, fromCol: string) => {
    const map = new Map<string, number[]>();
    listRefs.current.forEach((list, colId) => {
      const listTop = list.getBoundingClientRect().top;
      const cards = Array.from(list.querySelectorAll<HTMLElement>("[data-kanban-card]"));
      let removed = -1;
      let removedH = 0;
      const rows = cards.map((el, i) => {
        const r = el.getBoundingClientRect();
        const isDragged = colId === fromCol && el.dataset.kanbanCard === itemId;
        if (isDragged) {
          removed = i;
          removedH = r.height;
        }
        return { top: r.top - listTop, h: r.height, isDragged };
      });
      map.set(
        colId,
        rows.filter(r => !r.isDragged).map((row, i) => row.top - (removed > -1 && i >= removed ? removedH + GAP : 0) + row.h / 2),
      );
    });
    snapRef.current = map;
  }, []);

  const slotAt = React.useCallback((clientX: number, clientY: number): Slot | null => {
    if (!dragRef.current) return null;
    let inside = "";
    let nearestId = "";
    let nearest = Infinity;
    colRefs.current.forEach((el, id) => {
      const r = el.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right) inside = id;
      const dx = Math.abs(clientX - (r.left + r.width / 2));
      if (dx < nearest) {
        nearest = dx;
        nearestId = id;
      }
    });
    const colId = inside || nearestId;
    if (!colId) return null;
    const list = listRefs.current.get(colId);
    if (!list) return { col: colId, index: 0 };
    const listTop = list.getBoundingClientRect().top;
    const mids = snapRef.current.get(colId) ?? [];
    let index = mids.length;
    for (let i = 0; i < mids.length; i++) {
      if (clientY < listTop + mids[i]) {
        index = i;
        break;
      }
    }
    return { col: colId, index };
  }, []);

  const endDrag = React.useCallback(() => {
    const d = dragRef.current;
    const s = slotRef.current;
    dragRef.current = null;
    slotRef.current = null;
    autoScroll.current = 0;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    setDrag(null);
    setSlot(null);
    if (d && s && s.col !== d.fromCol) void tryMove(d.itemId, s.col);
  }, [tryMove]);

  // Pending press → drag after threshold, or click on release.
  React.useEffect(() => {
    const onMovePending = (e: PointerEvent) => {
      const p = pendingRef.current;
      if (!p || dragRef.current || p.noDrag) return;
      if (Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < DRAG_THRESHOLD) return;
      const r = p.el.getBoundingClientRect();
      const state: DragState = { itemId: p.itemId, fromCol: p.colId, width: r.width, height: r.height, offsetX: p.startX - r.left, offsetY: p.startY - r.top };
      x.set(e.clientX - state.offsetX);
      y.set(e.clientY - state.offsetY);
      snapshot(p.itemId, p.colId);
      dragRef.current = state;
      slotRef.current = { col: p.colId, index: p.index };
      pendingRef.current = null;
      setDrag(state);
      setSlot({ col: p.colId, index: p.index });
    };
    const onUpPending = () => {
      const p = pendingRef.current;
      pendingRef.current = null;
      if (p && !dragRef.current) onOpen?.(p.itemId);
    };
    const onCancelPending = () => {
      pendingRef.current = null;
    };
    window.addEventListener("pointermove", onMovePending);
    window.addEventListener("pointerup", onUpPending);
    window.addEventListener("pointercancel", onCancelPending);
    return () => {
      window.removeEventListener("pointermove", onMovePending);
      window.removeEventListener("pointerup", onUpPending);
      window.removeEventListener("pointercancel", onCancelPending);
    };
  }, [onOpen, snapshot, x, y]);

  React.useEffect(() => {
    if (!drag) return;
    const onMovePtr = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      x.set(e.clientX - d.offsetX);
      y.set(e.clientY - d.offsetY);
      const next = slotAt(e.clientX, e.clientY);
      const cur = slotRef.current;
      if (next && (!cur || cur.col !== next.col || cur.index !== next.index)) {
        slotRef.current = next;
        setSlot(next);
      }
      const track = trackRef.current;
      if (track) {
        const r = track.getBoundingClientRect();
        autoScroll.current = e.clientX < r.left + 72 ? -14 : e.clientX > r.right - 72 ? 14 : 0;
      }
    };
    const onUp = () => endDrag();
    window.addEventListener("pointermove", onMovePtr);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    const tick = () => {
      if (autoScroll.current && trackRef.current) trackRef.current.scrollLeft += autoScroll.current;
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onMovePtr);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [drag, endDrag, slotAt, x, y]);

  const startPress = (e: React.PointerEvent, item: T, colId: string, index: number) => {
    if (e.button !== 0) return;
    if (canDrag && !canDrag(item)) {
      pendingRef.current = { itemId: item.id, colId, index, startX: e.clientX, startY: e.clientY, el: e.currentTarget as HTMLElement, noDrag: true };
      return;
    }
    pendingRef.current = { itemId: item.id, colId, index, startX: e.clientX, startY: e.clientY, el: e.currentTarget as HTMLElement };
  };

  const originRef = React.useRef<string | null>(null);
  const onCardKeyDown = (e: React.KeyboardEvent, item: T) => {
    const isGrabbed = grabbed === item.id;
    if (e.key === "Enter" && !isGrabbed) {
      e.preventDefault();
      onOpen?.(item.id);
      return;
    }
    if (e.key === " ") {
      e.preventDefault();
      if (canDrag && !canDrag(item)) return;
      const at = locate(cols, item.id);
      if (isGrabbed) {
        setGrabbed(null);
        const origin = originRef.current;
        if (at && origin && at.col !== origin) {
          // revert local preview, then commit through validation
          setCols(columns);
          void tryMoveFrom(item.id, origin, at.col);
        }
        setAnnouncement(at ? `Dropped in ${at.col}.` : "");
      } else {
        originRef.current = at?.col ?? null;
        setGrabbed(item.id);
        setAnnouncement("Picked up. Use left and right arrows to change stage, space to drop.");
      }
      return;
    }
    if (e.key === "Escape" && isGrabbed) {
      e.preventDefault();
      setCols(columns);
      setGrabbed(null);
      setAnnouncement("Cancelled.");
      return;
    }
    if (!isGrabbed) return;
    const at = locate(cols, item.id);
    if (!at) return;
    const ci = cols.findIndex(c => c.id === at.col);
    const target = e.key === "ArrowLeft" ? ci - 1 : e.key === "ArrowRight" ? ci + 1 : -1;
    if (target >= 0 && target < cols.length) {
      e.preventDefault();
      const next = cols.map(c => ({ ...c, items: c.items.filter(t => t.id !== item.id) }));
      next[target].items.push(at.item);
      setCols(next);
      setAnnouncement(`Moved to column ${target + 1}.`);
    }
  };

  const tryMoveFrom = async (itemId: string, fromCol: string, toCol: string) => {
    const ok = onMove ? await onMove(itemId, fromCol, toCol) : true;
    if (!ok) setCols(columns);
  };

  React.useEffect(() => {
    if (!grabbed) return;
    const el = cardRefs.current.get(grabbed);
    if (el && document.activeElement !== el) el.focus({ preventScroll: true });
  }, [cols, grabbed]);

  const dragged = drag ? locate(cols, drag.itemId) : null;

  return (
    <div className={cn("w-full select-none", className)}>
      <div
        ref={trackRef}
        role="group"
        aria-label={label}
        onScroll={syncEdges}
        style={mask ? ({ maskImage: mask, WebkitMaskImage: mask } as React.CSSProperties) : undefined}
        className="flex items-start gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <LayoutGroup>
          {cols.map(col => {
            const isTarget = slot?.col === col.id && !!drag;
            const visible = col.items.filter(t => t.id !== drag?.itemId);
            return (
              <div
                key={col.id}
                data-kanban-column={col.id}
                ref={el => {
                  if (el) colRefs.current.set(col.id, el);
                  else colRefs.current.delete(col.id);
                }}
                className={cn(
                  "w-[272px] shrink-0 rounded-2xl border p-2.5 transition-colors duration-200",
                  col.highlight ? "border-tally/35 bg-tally/[0.05]" : "border-white/[0.06] bg-white/[0.025]",
                  isTarget && "bg-white/[0.07]",
                )}
              >
                {col.header}
                <div
                  ref={el => {
                    if (el) listRefs.current.set(col.id, el);
                    else listRefs.current.delete(col.id);
                  }}
                  className="mt-2.5 flex min-h-[64px] flex-col gap-2"
                >
                  {visible.map((item, i) => (
                    <React.Fragment key={item.id}>
                      {isTarget && slot!.index === i && <Placeholder height={drag!.height} />}
                      <motion.div
                        ref={el => {
                          if (el) cardRefs.current.set(item.id, el);
                          else cardRefs.current.delete(item.id);
                        }}
                        layout
                        data-kanban-card={item.id}
                        tabIndex={0}
                        role="button"
                        aria-roledescription="Draggable card"
                        aria-label="Open card. Press space to pick up."
                        onPointerDown={e => startPress(e, item, col.id, i)}
                        onKeyDown={e => onCardKeyDown(e, item)}
                        transition={reduceMotion ? { duration: 0 } : FLOW_SPRING}
                        whileHover={reduceMotion ? undefined : { y: -1 }}
                        className={cn(
                          "rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tally/60",
                          canDrag && !canDrag(item) ? "cursor-pointer" : "cursor-grab touch-pan-y active:cursor-grabbing",
                          grabbed === item.id && "ring-2 ring-tally/70",
                        )}
                      >
                        {renderCard(item, {})}
                      </motion.div>
                    </React.Fragment>
                  ))}
                  {isTarget && slot!.index >= visible.length && <Placeholder height={drag!.height} />}
                  {visible.length === 0 && !isTarget && col.empty}
                </div>
              </div>
            );
          })}
        </LayoutGroup>
      </div>
      <ScrollRail trackRef={trackRef} />
      <AnimatePresence>
        {drag && dragged && (
          <motion.div
            style={{ x, y, width: drag.width }}
            initial={{ scale: 1, rotate: 0 }}
            animate={{ scale: reduceMotion ? 1 : 1.03, rotate: reduceMotion ? 0 : 1.6 }}
            exit={{ scale: 1, rotate: 0, opacity: 0 }}
            transition={LIFT_SPRING}
            className="pointer-events-none fixed left-0 top-0 z-50 origin-top-left drop-shadow-2xl"
          >
            {renderCard(dragged.item, { floating: true })}
          </motion.div>
        )}
      </AnimatePresence>
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}

function ScrollRail({ trackRef }: { trackRef: React.RefObject<HTMLDivElement | null> }) {
  const railRef = React.useRef<HTMLDivElement>(null);
  const [geom, setGeom] = React.useState({ ratio: 1, offset: 0 });
  const [held, setHeld] = React.useState(false);
  const sync = React.useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setGeom({ ratio: el.clientWidth / el.scrollWidth, offset: max > 0 ? el.scrollLeft / max : 0 });
  }, [trackRef]);
  React.useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    sync();
    el.addEventListener("scroll", sync, { passive: true });
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    Array.from(el.children).forEach(c => ro.observe(c));
    return () => {
      el.removeEventListener("scroll", sync);
      ro.disconnect();
    };
  }, [sync, trackRef]);
  const scrollTo = React.useCallback(
    (clientX: number) => {
      const rail = railRef.current;
      const el = trackRef.current;
      if (!rail || !el) return;
      const r = rail.getBoundingClientRect();
      const thumbW = r.width * geom.ratio;
      const p = (clientX - r.left - thumbW / 2) / (r.width - thumbW);
      el.scrollLeft = Math.max(0, Math.min(1, p)) * (el.scrollWidth - el.clientWidth);
    },
    [geom.ratio, trackRef],
  );
  React.useEffect(() => {
    if (!held) return;
    const onMove = (e: PointerEvent) => scrollTo(e.clientX);
    const onUp = () => setHeld(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [held, scrollTo]);
  if (geom.ratio >= 0.999) return null;
  return (
    <div
      ref={railRef}
      onPointerDown={e => {
        setHeld(true);
        scrollTo(e.clientX);
      }}
      className="mt-3 h-[6px] w-full cursor-pointer rounded-full bg-white/[0.06]"
    >
      <div
        style={{ width: `${geom.ratio * 100}%`, marginLeft: `${geom.offset * (100 - geom.ratio * 100)}%` }}
        className={cn("h-full rounded-full transition-colors", held ? "bg-white/50" : "bg-white/25 hover:bg-white/40")}
      />
    </div>
  );
}

function Placeholder({ height }: { height: number }) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, scaleY: 0.7 }}
      animate={{ opacity: 1, scaleY: 1 }}
      exit={{ opacity: 0, scaleY: 0.7 }}
      transition={FLOW_SPRING}
      style={{ height }}
      className="origin-top rounded-xl border border-dashed border-tally/40 bg-tally/[0.05]"
    />
  );
}
