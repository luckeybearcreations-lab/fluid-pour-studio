import React, { useRef, useEffect, useImperativeHandle, forwardRef, useCallback } from 'react';
import {
  createSim, step, render, spawnPour, spawnCupPour, spawnCell, applyScrape, applyBlower, applyTorch,
  ONE_SHOT_POUR_MODES, Sim, PhysicsParams, PourMode, Tool, CanvasSurface,
} from '@/lib/fluidEngine';
import { PaintColor } from '@/lib/palette';
import { fitPicture } from '@/lib/pictureFit';

export interface FluidCanvasHandle {
  clear: () => void;
  /** Downloads a PNG of the pour; returns its size, or null if it couldn't be made. */
  exportPNG: (scale?: number, transparent?: boolean) => { width: number; height: number } | null;
  /** The painting as a large JPEG for printing (phone case orders), or null if it can't be made. */
  /** JPEG of the pour for print orders, about longEdge pixels on the long side (default 3000). */
  exportPrintBlob: (longEdge?: number) => Promise<Blob | null>;
  /** Picture of the pour. `full` keeps it at print detail; otherwise it is screen-sized. */
  getSnapshot: (opts?: { full?: boolean }) => { full: string; thumb: string } | null;
  loadSnapshot: (dataUrl: string) => void;
  /** True while nothing has been poured yet, so the canvas can change shape without stretching paint. */
  isBlank?: () => boolean;
  undo: () => boolean;
  redo: () => boolean;
  /** Starts one pour at a point (0..1 across and down the canvas), as if tapped there. GPU engine only. */
  demoPour?: (x: number, y: number) => void;
  /** Steps the painting back about two seconds. Returns false when there is nothing to step back to. */
  rewind: () => boolean;
  /**
   * Records the canvas for up to `seconds` and hands back a video. Returns a function that
   * stops early, or null when this device can't record. GPU engine only.
   */
  recordClip?: (seconds: number, onDone: (clip: Blob | null) => void) => (() => void) | null;
}

export interface FluidCanvasProps {
  tool: Tool;
  pourMode: PourMode;
  color: PaintColor;
  cupColors: PaintColor[];
  params: PhysicsParams;
  tilt: { x: number; y: number };
  spin: number;
  surface: CanvasSurface;
  onTiltChange: (t: { x: number; y: number }) => void;
  /** Called when a tilt drag on the canvas ends. */
  onTiltEnd?: () => void;
  /** Freezes the paint (no flow, tilt, spin or drying) while a menu is open. */
  paused?: boolean;
  /** Live readout: wet paint (particle count, or percent of the canvas for the GPU engine) and cells. */
  onStats?: (wet: number, cells: number, unit?: 'particles' | 'percent') => void;
}

const LegacyFluidCanvas = forwardRef<FluidCanvasHandle, FluidCanvasProps>((props, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<Sim | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const historyRef = useRef<string[]>([]);
  const redoRef = useRef<string[]>([]);
  const pourFrameRef = useRef(0);

  const pointerRef = useRef<{ down: boolean; x: number; y: number; lastX: number; lastY: number; startX: number; startY: number; flowX: number; flowY: number }>({
    down: false, x: 0, y: 0, lastX: 0, lastY: 0, startX: 0, startY: 0, flowX: 0, flowY: 0,
  });

  // Keep sim tilt/spin/params synced with props
  useEffect(() => {
    const sim = simRef.current;
    if (sim) {
      sim.tiltX = props.tilt.x;
      sim.tiltY = props.tilt.y;
      sim.spin = props.spin;
      sim.params = props.params;
      sim.surface = props.surface;
    }
  }, [props.tilt, props.spin, props.params, props.surface]);

  const composite = useCallback((scale: number, transparent = false): HTMLCanvasElement | null => {
    const canvas = canvasRef.current;
    const base = baseRef.current;
    const sim = simRef.current;
    if (!canvas || !base || !sim) return null;
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(sim.width * scale));
    out.height = Math.max(1, Math.round(sim.height * scale));
    const ctx = out.getContext('2d')!;
    ctx.scale(scale, scale);
    // Render the current full frame (base + live paint) onto the export canvas
    render(ctx, base, sim, transparent);
    return out;
  }, []);

  /** `keepShape` is for a loaded picture; undo steps fill the canvas they came from. */
  const restoreDataUrl = useCallback((url: string, keepShape = false) => {
    const base = baseRef.current;
    const sim = simRef.current;
    if (!base || !sim) return;
    const img = new Image();
    if (!url.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.onload = () => {
      const ctx = base.getContext('2d')!;
      ctx.clearRect(0, 0, base.width, base.height);
      const [fitX, fitY] = keepShape ? fitPicture(img.naturalWidth, img.naturalHeight, base.width, base.height) : [1, 1];
      const w = base.width / fitX;
      const h = base.height / fitY;
      ctx.drawImage(img, (base.width - w) / 2, (base.height - h) / 2, w, h);
      sim.particles = [];
      sim.cells = [];
      sim.turbEnergy = 0;
    };
    img.src = url;
  }, []);

  const pushHistory = useCallback(() => {
    const current = composite(1);
    if (!current) return;
    historyRef.current.push(current.toDataURL('image/png'));
    if (historyRef.current.length > 20) historyRef.current.shift();
    redoRef.current = [];
  }, [composite]);

  useImperativeHandle(ref, () => ({
    clear: () => {
      pushHistory();
      const sim = simRef.current;
      const base = baseRef.current;
      if (sim) { sim.particles = []; sim.cells = []; sim.turbEnergy = 0; }
      if (base) base.getContext('2d')!.clearRect(0, 0, base.width, base.height);
    },
    exportPNG: (scale = 2, transparent = false) => {
      const sim = simRef.current;
      if (!sim) return null;
      const safeScale = Math.max(1, Math.min(4, Math.round(scale)));
      // Same detail as the GPU engine: at least about 1000 pixels on the short side
      // before the 2x/3x/4x, capped at what a phone can safely hold.
      const detail = Math.max(1, 1024 / Math.max(1, Math.min(sim.width, sim.height)));
      const w = sim.width * detail * safeScale;
      const h = sim.height * detail * safeScale;
      const cap = Math.min(1, 4096 / Math.max(w, h), Math.sqrt(12_000_000 / (w * h)));
      const out = composite(detail * safeScale * cap, transparent);
      if (!out) return null;
      const link = document.createElement('a');
      link.download = `lucky-bear-pour-${safeScale}x-${Date.now()}.png`;
      link.href = out.toDataURL('image/png');
      link.click();
      return { width: out.width, height: out.height };
    },
    exportPrintBlob: () => new Promise<Blob | null>(resolve => {
      const out = composite(4, false);
      if (!out) { resolve(null); return; }
      out.toBlob(resolve, 'image/jpeg', 0.92);
    }),
    getSnapshot: (opts?: { full?: boolean }) => {
      const full = composite(opts?.full ? 2 : 1);
      if (!full) return null;
      const thumb = document.createElement('canvas');
      const tw = 260;
      const th = Math.round((full.height / full.width) * tw);
      thumb.width = tw; thumb.height = th;
      thumb.getContext('2d')!.drawImage(full, 0, 0, tw, th);
      return {
        full: full.toDataURL('image/jpeg', opts?.full ? 0.92 : 0.82),
        thumb: thumb.toDataURL('image/jpeg', 0.7),
      };
    },
    loadSnapshot: (url: string) => {
      pushHistory();
      restoreDataUrl(url, true);
    },
    // The classic engine keeps no timed history, so rewind steps back one action, like undo.
    rewind: () => {
      const previous = historyRef.current.pop();
      if (!previous) return false;
      const current = composite(1);
      if (current) redoRef.current.push(current.toDataURL('image/png'));
      restoreDataUrl(previous);
      return true;
    },
    undo: () => {
      const previous = historyRef.current.pop();
      if (!previous) return false;
      const current = composite(1);
      if (current) redoRef.current.push(current.toDataURL('image/png'));
      restoreDataUrl(previous);
      return true;
    },
    redo: () => {
      const next = redoRef.current.pop();
      if (!next) return false;
      const current = composite(1);
      if (current) historyRef.current.push(current.toDataURL('image/png'));
      restoreDataUrl(next);
      return true;
    },
  }), [composite, pushHistory, restoreDataUrl]);

  // Main setup: sizing, sim creation, rAF loop
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const base = document.createElement('canvas');
    baseRef.current = base;

    const resize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w === 0 || h === 0) return;
      // preserve dried paint across resizes
      const old = document.createElement('canvas');
      old.width = base.width || 1; old.height = base.height || 1;
      old.getContext('2d')!.drawImage(base, 0, 0);
      canvas.width = w; canvas.height = h;
      base.width = w; base.height = h;
      if (old.width > 1) base.getContext('2d')!.drawImage(old, 0, 0, w, h);
      if (!simRef.current) {
        simRef.current = createSim(w, h, propsRef.current.params);
      } else {
        simRef.current.width = w;
        simRef.current.height = h;
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const ctx = canvas.getContext('2d')!;
    let raf = 0;
    let frame = 0;
    const loop = () => {
      const sim = simRef.current;
      if (sim && !propsRef.current.paused) {
        const p = propsRef.current;
        const ptr = pointerRef.current;
        // Continuous pour while pointer held
        if (ptr.down && p.tool === 'pour' && !ONE_SHOT_POUR_MODES.has(p.pourMode)) {
          const layers = p.cupColors.length ? p.cupColors : [p.color];
          const activeColor = layers[Math.floor(pourFrameRef.current / 18) % layers.length];
          spawnPour(sim, ptr.x, ptr.y, activeColor, p.pourMode, ptr.flowX, ptr.flowY);
          pourFrameRef.current++;
          ptr.flowX *= 0.86;
          ptr.flowY *= 0.86;
        }
        step(sim, base.getContext('2d')!);
        render(ctx, base, sim);
        frame++;
        if (frame % 20 === 0 && p.onStats) p.onStats(sim.particles.length, sim.cells.length);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  // Pointer handlers
  const getPos = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    const { x, y } = getPos(e);
    const ptr = pointerRef.current;
    ptr.down = true; ptr.x = x; ptr.y = y;
    ptr.lastX = x; ptr.lastY = y; ptr.startX = x; ptr.startY = y; ptr.flowX = 0; ptr.flowY = 0;
    const sim = simRef.current;
    const p = propsRef.current;
    if (!sim) return;
    pushHistory();
    if (p.tool === 'pour' && ONE_SHOT_POUR_MODES.has(p.pourMode)) {
      spawnCupPour(sim, x, y, p.cupColors.length ? p.cupColors : [p.color], p.pourMode as Exclude<PourMode, 'stream' | 'splatter' | 'drip'>);
      ptr.down = false;
    } else if (p.tool === 'cell') {
      const other = p.cupColors.find(paint => paint.id !== p.color.id)?.hex;
      spawnCell(sim, x, y, p.color.hex, other, .9 + (p.color.silicone ?? 0));
    } else if (p.tool === 'torch') {
      applyTorch(sim, x, y, p.color.hex);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const ptr = pointerRef.current;
    const { x, y } = getPos(e);
    const dx = x - ptr.lastX, dy = y - ptr.lastY;
    ptr.x = x; ptr.y = y;
    ptr.flowX = dx; ptr.flowY = dy;
    if (!ptr.down) return;
    const sim = simRef.current;
    const p = propsRef.current;
    if (!sim) return;
    if (p.tool === 'scraper' || p.tool === 'comb') {
      applyScrape(sim, x, y, dx, dy, p.tool === 'comb');
    } else if (p.tool === 'blower') {
      applyBlower(sim, x, y, dx, dy);
    } else if (p.tool === 'tilt') {
      const tx = Math.max(-1, Math.min(1, (x - ptr.startX) / 140));
      const ty = Math.max(-1, Math.min(1, (y - ptr.startY) / 140));
      p.onTiltChange({ x: tx, y: ty });
    }
    ptr.lastX = x; ptr.lastY = y;
  };

  const onPointerUp = () => {
    pointerRef.current.down = false;
  };

  const cursorFor = (tool: Tool) =>
    tool === 'pour' ? 'crosshair'
      : tool === 'tilt' ? 'move'
      : tool === 'cell' ? 'cell'
      : tool === 'torch' ? 'pointer'
      : 'grab';

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden canvas-surface">
      <canvas
        ref={canvasRef}
        className="block w-full h-full touch-none"
        style={{ cursor: cursorFor(props.tool) }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
      />
      {/* subtle canvas texture vignette */}
      <div className="pointer-events-none absolute inset-0" style={{
        boxShadow: 'inset 0 0 110px rgba(37,30,20,0.13)',
      }} />
    </div>
  );
});

LegacyFluidCanvas.displayName = 'LegacyFluidCanvas';
export default LegacyFluidCanvas;
