<script lang="ts">
  /**
   * The editing canvas. One finger (or the mouse) moves the layer under it, or the photo in its
   * cell; the round handle scales and turns; two fingers pinch and turn the selected layer (or
   * zoom the selected photo). On a PC the mouse wheel scales, with Shift it turns.
   */
  import { app } from '../lib/state.svelte.ts';
  import { coverPlacement, renderBackground, renderDoc, type Size } from '../lib/render.ts';
  import { cellRects } from '../lib/mosaic.ts';
  import { getImage } from '../lib/images.ts';
  import { docAspect, type Layer } from '../lib/model.ts';
  import { clamp } from '../lib/util.ts';
  import { t } from '../lib/i18n.ts';

  let { onEmptyCell }: { onEmptyCell: (cell: number) => void } = $props();

  let wrap: HTMLDivElement | undefined = $state();
  let canvas: HTMLCanvasElement | undefined = $state();
  let avail = $state({ w: 0, h: 0 });
  let guides = $state({ v: false, h: false });
  /** layer sizes from the last drawing, for hit tests and the handle */
  let boxes = new Map<string, Size>();

  const aspect = $derived.by(() => {
    void app.tick;
    return docAspect(app.doc);
  });
  const size = $derived.by(() => {
    const { w, h } = avail;
    if (w <= 0 || h <= 0) return { w: 0, h: 0 };
    return w / h > aspect ? { w: Math.floor(h * aspect), h: Math.floor(h) } : { w: Math.floor(w), h: Math.floor(w / aspect) };
  });
  /** the export tab shows the overlay alone when that is what will be exported */
  const showBackground = $derived(app.tab !== 'export' || app.doc.output.background);

  $effect(() => {
    if (!wrap) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]!.contentRect;
      avail = { w: r.width, h: r.height };
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  });

  $effect(() => {
    draw();
  });

  const dpr = () => Math.min(window.devicePixelRatio || 1, 2.5);

  function draw() {
    void app.tick;
    if (!canvas || size.w < 2) return;
    const W = Math.round(size.w * dpr());
    const H = Math.round(size.h * dpr());
    if (canvas.width !== W) canvas.width = W;
    if (canvas.height !== H) canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const backdrop = showBackground ? cachedBackdrop(W, H) : null;
    boxes = renderDoc(ctx, W, H, app.doc, app.activity, { background: showBackground, preview: true, backdrop });
    drawOverlay(ctx, W, H);
  }

  /** the background drawn once per size and change, so moving a layer only redraws the layers */
  let backdropCache: { key: string; canvas: HTMLCanvasElement } | null = null;
  function cachedBackdrop(W: number, H: number): HTMLCanvasElement | null {
    // photos are not reactive: their loading bumps app.tick
    const key = `${W}x${H}|${app.tick}|${JSON.stringify(app.doc.background)}`;
    if (backdropCache?.key !== key) {
      const c = backdropCache?.canvas ?? document.createElement('canvas');
      c.width = W;
      c.height = H;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      renderBackground(ctx, W, H, app.doc, true);
      backdropCache = { key, canvas: c };
    }
    return backdropCache.canvas;
  }

  // ---- geometry (canvas pixels) ---------------------------------------------------------------

  type P = { x: number; y: number };
  const unit = () => Math.min(canvas!.width, canvas!.height) / 1080;
  const anchor = (l: Layer): P => ({ x: l.x * canvas!.width, y: l.y * canvas!.height });
  const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
  const angle = (a: P, b: P) => Math.atan2(b.y - a.y, b.x - a.x);

  /** canvas point → the layer's own units */
  function toLocal(l: Layer, p: P): P {
    const k = unit() * l.scale;
    const a = anchor(l);
    const r = (-l.rot * Math.PI) / 180;
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    return { x: (dx * Math.cos(r) - dy * Math.sin(r)) / k, y: (dx * Math.sin(r) + dy * Math.cos(r)) / k };
  }
  function toCanvas(l: Layer, q: P): P {
    const k = unit() * l.scale;
    const a = anchor(l);
    const r = (l.rot * Math.PI) / 180;
    return { x: a.x + (q.x * Math.cos(r) - q.y * Math.sin(r)) * k, y: a.y + (q.x * Math.sin(r) + q.y * Math.cos(r)) * k };
  }
  /** half width and height in units, with a margin and a minimum so small layers can be grabbed */
  function halfBox(l: Layer, margin: number): P | null {
    const b = boxes.get(l.id);
    if (!b) return null;
    const k = unit() * l.scale;
    const min = (22 * dpr()) / k;
    return { x: Math.max(b.w / 2, min) + margin / k, y: Math.max(b.h / 2, min) + margin / k };
  }
  function hit(l: Layer, p: P): boolean {
    const half = halfBox(l, 6 * dpr());
    if (!half) return false;
    const q = toLocal(l, p);
    return Math.abs(q.x) <= half.x && Math.abs(q.y) <= half.y;
  }
  function handlePos(l: Layer): P | null {
    const half = halfBox(l, 8 * dpr());
    return half ? toCanvas(l, half) : null;
  }
  const visibleLayers = () => app.doc.layers.filter((l) => !l.hidden);
  function topLayerAt(p: P): Layer | null {
    const layers = visibleLayers();
    for (let i = layers.length - 1; i >= 0; i--) if (hit(layers[i]!, p)) return layers[i]!;
    return null;
  }
  function cells() {
    const bg = app.doc.background;
    return cellRects(bg.mosaic, bg.split, canvas!.width, canvas!.height, bg.gap * unit());
  }
  function cellAt(p: P): number | null {
    const i = cells().findIndex((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
    return i >= 0 ? i : null;
  }
  const findLayer = (id: string) => app.doc.layers.find((l) => l.id === id);

  // ---- selection drawing ---------------------------------------------------------------------

  function drawOverlay(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const d = dpr();
    ctx.save();
    if (guides.v || guides.h) {
      ctx.strokeStyle = '#ff3b8d';
      ctx.lineWidth = 1.5 * d;
      ctx.setLineDash([6 * d, 5 * d]);
      ctx.beginPath();
      if (guides.v) {
        ctx.moveTo(W / 2, 0);
        ctx.lineTo(W / 2, H);
      }
      if (guides.h) {
        ctx.moveTo(0, H / 2);
        ctx.lineTo(W, H / 2);
      }
      ctx.stroke();
    }
    const sel = app.layer;
    if (sel && !sel.hidden) {
      const half = halfBox(sel, 8 * d);
      if (half) {
        const corners = [
          { x: -half.x, y: -half.y },
          { x: half.x, y: -half.y },
          { x: half.x, y: half.y },
          { x: -half.x, y: half.y },
        ].map((q) => toCanvas(sel, q));
        ctx.setLineDash([]);
        for (const [color, width] of [
          ['rgba(0,0,0,0.55)', 3.5 * d],
          ['#ffffff', 1.5 * d],
        ] as const) {
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.beginPath();
          corners.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
          ctx.closePath();
          ctx.stroke();
        }
        const h = corners[2]!;
        ctx.fillStyle = '#fc4c02';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5 * d;
        ctx.beginPath();
        ctx.arc(h.x, h.y, 12 * d, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // arrows in the handle: "scale and turn"
        ctx.beginPath();
        ctx.moveTo(h.x - 5 * d, h.y - 5 * d);
        ctx.lineTo(h.x + 5 * d, h.y + 5 * d);
        ctx.stroke();
      }
    } else if (app.cell !== null && showBackground) {
      const r = cells()[app.cell];
      if (r) {
        ctx.strokeStyle = '#fc4c02';
        ctx.lineWidth = 3 * d;
        ctx.setLineDash([]);
        ctx.strokeRect(r.x + 1.5 * d, r.y + 1.5 * d, r.w - 3 * d, r.h - 3 * d);
      }
    }
    ctx.restore();
  }

  // ---- pointer handling --------------------------------------------------------------------------

  type Target = { layer: string } | { cell: number };
  type Gesture =
    | { kind: 'move'; id: string; start: P; x0: number; y0: number }
    | { kind: 'handle'; id: string; d0: number; a0: number; s0: number; r0: number }
    | { kind: 'pan'; cell: number; start: P; px0: number; py0: number }
    | { kind: 'pinch'; target: Target; d0: number; a0: number; mid0: P; s0: number; r0: number; x0: number; y0: number }
    | { kind: 'tap'; cell: number; start: P };

  const pointers = new Map<number, P>();
  let gesture: Gesture | null = null;
  /** where and when the current single touch began, and the last short tap: a double tap toggles the full view */
  let press: { time: number; p: P } | null = null;
  let lastTap: { time: number; p: P } | null = null;
  const narrow = () => matchMedia('(max-width: 899.98px)').matches;

  function pos(e: PointerEvent | WheelEvent): P {
    const r = canvas!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * canvas!.width) / r.width, y: ((e.clientY - r.top) * canvas!.height) / r.height };
  }

  function selectLayer(id: string) {
    app.selected = id;
    app.cell = null;
    if (app.tab !== 'layers') app.tab = 'layers';
  }

  function startMove(l: Layer, p: P) {
    gesture = { kind: 'move', id: l.id, start: p, x0: l.x, y0: l.y };
  }
  function startPan(cell: number, p: P) {
    const c = app.doc.background.cells[cell];
    gesture = c ? { kind: 'pan', cell, start: p, px0: c.px, py0: c.py } : null;
  }

  function startPinch() {
    const [a, b] = [...pointers.values()];
    if (!a || !b) return;
    let target: Target | null = null;
    if (gesture?.kind === 'move' || gesture?.kind === 'handle') target = { layer: gesture.id };
    else if (gesture?.kind === 'pan') target = { cell: gesture.cell };
    else if (app.selected) target = { layer: app.selected };
    else if (app.cell !== null) target = { cell: app.cell };
    if (!target) return;
    const mid0 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if ('layer' in target) {
      const l = findLayer(target.layer);
      if (!l) return;
      gesture = { kind: 'pinch', target, d0: dist(a, b), a0: angle(a, b), mid0, s0: l.scale, r0: l.rot, x0: l.x, y0: l.y };
    } else {
      const c = app.doc.background.cells[target.cell];
      if (!c) return;
      gesture = { kind: 'pinch', target, d0: dist(a, b), a0: angle(a, b), mid0, s0: c.zoom, r0: 0, x0: 0, y0: 0 };
    }
  }

  function down(e: PointerEvent) {
    if (!canvas || (e.pointerType === 'mouse' && e.button !== 0)) return;
    canvas.setPointerCapture(e.pointerId);
    const p = pos(e);
    pointers.set(e.pointerId, p);
    press = pointers.size === 1 ? { time: e.timeStamp, p } : null;
    if (pointers.size === 2) return startPinch();
    if (pointers.size > 2) return;
    const sel = app.layer;
    if (sel && !sel.hidden) {
      const hp = handlePos(sel);
      if (hp && dist(hp, p) < 26 * dpr()) {
        const a = anchor(sel);
        gesture = { kind: 'handle', id: sel.id, d0: Math.max(1, dist(p, a)), a0: angle(a, p), s0: sel.scale, r0: sel.rot };
        return;
      }
    }
    const target = sel && !sel.hidden && hit(sel, p) ? sel : topLayerAt(p);
    if (target) {
      selectLayer(target.id);
      startMove(target, p);
      return;
    }
    app.selected = null;
    const ci = showBackground ? cellAt(p) : null;
    if (ci === null) {
      app.cell = null;
      gesture = null;
      return;
    }
    const photo = app.doc.background.cells[ci]?.photo;
    if (photo && getImage(photo)) {
      app.cell = ci;
      if (app.tab !== 'bg') app.tab = 'bg';
      startPan(ci, p);
    } else {
      app.cell = null;
      gesture = { kind: 'tap', cell: ci, start: p };
    }
  }

  function snapAngle(deg: number): number {
    let r = ((((deg + 180) % 360) + 360) % 360) - 180;
    for (const s of [-180, -90, 0, 90, 180]) if (Math.abs(r - s) < 4) r = s;
    return r;
  }

  function move(e: PointerEvent) {
    if (!canvas || !pointers.has(e.pointerId)) return;
    const p = pos(e);
    pointers.set(e.pointerId, p);
    const g = gesture;
    if (!g) return;
    const W = canvas.width;
    const H = canvas.height;
    switch (g.kind) {
      case 'move': {
        const l = findLayer(g.id);
        if (!l) return;
        let x = g.x0 + (p.x - g.start.x) / W;
        let y = g.y0 + (p.y - g.start.y) / H;
        const snapX = Math.abs(x - 0.5) * W < 8 * dpr();
        const snapY = Math.abs(y - 0.5) * H < 8 * dpr();
        if (snapX) x = 0.5;
        if (snapY) y = 0.5;
        if (guides.v !== snapX || guides.h !== snapY) guides = { v: snapX, h: snapY };
        l.x = clamp(x, -0.2, 1.2);
        l.y = clamp(y, -0.2, 1.2);
        break;
      }
      case 'handle': {
        const l = findLayer(g.id);
        if (!l) return;
        const a = anchor(l);
        l.scale = clamp((g.s0 * dist(p, a)) / g.d0, 0.03, 30);
        l.rot = snapAngle(g.r0 + ((angle(a, p) - g.a0) * 180) / Math.PI);
        break;
      }
      case 'pan': {
        const c = app.doc.background.cells[g.cell];
        const img = c?.photo ? getImage(c.photo) : undefined;
        const r = cells()[g.cell];
        if (!c || !img || !r) return;
        const pl = coverPlacement(img, r, c);
        if (pl.overflowX > 0.5) c.px = clamp(g.px0 + (2 * (p.x - g.start.x)) / pl.overflowX, -1, 1);
        if (pl.overflowY > 0.5) c.py = clamp(g.py0 + (2 * (p.y - g.start.y)) / pl.overflowY, -1, 1);
        break;
      }
      case 'pinch': {
        const [a, b] = [...pointers.values()];
        if (!a || !b) return;
        const f = dist(a, b) / Math.max(1, g.d0);
        if ('layer' in g.target) {
          const l = findLayer(g.target.layer);
          if (!l) return;
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          l.scale = clamp(g.s0 * f, 0.03, 30);
          l.rot = snapAngle(g.r0 + ((angle(a, b) - g.a0) * 180) / Math.PI);
          l.x = clamp(g.x0 + (mid.x - g.mid0.x) / W, -0.2, 1.2);
          l.y = clamp(g.y0 + (mid.y - g.mid0.y) / H, -0.2, 1.2);
        } else {
          const c = app.doc.background.cells[g.target.cell];
          if (c) c.zoom = clamp(g.s0 * f, 1, 6);
        }
        break;
      }
      case 'tap':
        if (dist(p, g.start) > 12 * dpr()) gesture = null;
        break;
    }
  }

  function up(e: PointerEvent) {
    if (!pointers.has(e.pointerId)) return;
    const p = pos(e);
    pointers.delete(e.pointerId);
    if (press && pointers.size === 0 && e.type === 'pointerup') {
      const tap = e.timeStamp - press.time < 300 && dist(p, press.p) < 12 * dpr();
      if (tap && lastTap && e.timeStamp - lastTap.time < 400 && dist(p, lastTap.p) < 40 * dpr() && narrow()) {
        app.fullView = !app.fullView;
        lastTap = null;
      } else {
        lastTap = tap ? { time: e.timeStamp, p } : null;
      }
    }
    const g = gesture;
    if (g?.kind === 'tap' && pointers.size === 0 && dist(p, g.start) <= 12 * dpr() && e.type === 'pointerup') onEmptyCell(g.cell);
    if (g?.kind === 'pinch' && pointers.size === 1) {
      // one finger left: carry on moving with it
      const [rest] = [...pointers.values()];
      if (rest && 'layer' in g.target) {
        const l = findLayer(g.target.layer);
        if (l) return startMove(l, rest);
      } else if (rest && 'cell' in g.target) {
        return startPan(g.target.cell, rest);
      }
    }
    if (pointers.size === 0) {
      gesture = null;
      if (guides.v || guides.h) guides = { v: false, h: false };
    }
  }

  function wheel(e: WheelEvent) {
    const l = app.layer;
    if (l && !l.hidden) {
      e.preventDefault();
      if (e.shiftKey || e.altKey) l.rot = snapAngle(l.rot + Math.sign(e.deltaY || e.deltaX) * 3);
      else l.scale = clamp(l.scale * Math.exp(-e.deltaY * 0.0015), 0.03, 30);
      return;
    }
    const c = app.cell !== null ? app.doc.background.cells[app.cell] : undefined;
    if (c?.photo) {
      e.preventDefault();
      c.zoom = clamp(c.zoom * Math.exp(-e.deltaY * 0.0015), 1, 6);
    }
  }

  $effect(() => {
    if (!canvas) return;
    const c = canvas;
    c.addEventListener('wheel', wheel, { passive: false });
    return () => c.removeEventListener('wheel', wheel);
  });
</script>

<div class="stage" bind:this={wrap}>
  <canvas
    bind:this={canvas}
    class:checker={!showBackground || app.doc.background.transparent}
    style:width="{size.w}px"
    style:height="{size.h}px"
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    aria-label={t.stageLabel}
  ></canvas>
</div>

<style>
  .stage {
    position: absolute;
    inset: 12px;
    display: grid;
    place-items: center;
  }
  canvas {
    display: block;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    box-shadow: 0 6px 24px rgb(0 0 0 / 35%);
    border-radius: 2px;
    cursor: grab;
  }
  canvas:active {
    cursor: grabbing;
  }
  .checker {
    background-color: #c9ced4;
    background-image:
      linear-gradient(45deg, #e6e9ec 25%, transparent 25%, transparent 75%, #e6e9ec 75%),
      linear-gradient(45deg, #e6e9ec 25%, transparent 25%, transparent 75%, #e6e9ec 75%);
    background-size: 20px 20px;
    background-position:
      0 0,
      10px 10px;
  }
</style>
