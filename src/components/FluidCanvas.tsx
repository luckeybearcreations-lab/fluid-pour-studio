import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import LegacyFluidCanvas, { FluidCanvasHandle, FluidCanvasProps } from './LegacyFluidCanvas';
import { GpuFluidEngine } from '@/lib/gpu/GpuFluidEngine';
import { PourDirector, engineSettings } from '@/lib/gpu/pours';
import { CupOverlay } from '@/lib/gpu/cupOverlay';
import type { Tool } from '@/lib/fluidEngine';

export type { FluidCanvasHandle, FluidCanvasProps };

const MAX_DPR = 2;
// How fast the turntable spins up and coasts to a stop (per second).
const SPIN_UP = 1.6;
const SPIN_DOWN = 2.4;
// How often a rewind point is saved while paint is moving (seconds).
const REWIND_STEP = 2;

const cursorFor = (tool: Tool) =>
  tool === 'pour' ? 'crosshair'
    : tool === 'tilt' ? 'move'
      : tool === 'cell' ? 'cell'
        : tool === 'torch' ? 'pointer'
          : 'grab';

/**
 * Export size for the pour: always the exact shape of the canvas on screen, at
 * the paint's own detail (about 1000+ pixels on the short side, more than a
 * phone screen shows), or the screen size if that is bigger. Using the screen's
 * shape keeps the picture from being squashed or cut into a strip if the paint
 * buffers lag behind a resize or a turn of the phone.
 */
const paintSize = (engine: GpuFluidEngine, box: HTMLElement): [number, number] => {
  const bw = Math.max(1, box.clientWidth);
  const bh = Math.max(1, box.clientHeight);
  const detail = Math.min(engine.dyeSize[0], engine.dyeSize[1]);
  const k = Math.max(1, detail / Math.min(bw, bh));
  return [Math.round(bw * k), Math.round(bh * k)];
};

type GpuProps = FluidCanvasProps & { onUnsupported: () => void };

/** The GPU paint simulation (WebGL2). Same props and handle as the classic canvas. */
const GpuFluidCanvas = forwardRef<FluidCanvasHandle, GpuProps>((props, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GpuFluidEngine | null>(null);
  const directorRef = useRef<PourDirector | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const tiltDragRef = useRef<{ id: number; x: number; y: number } | null>(null);
  // Seconds of paint movement since the last rewind point.
  const rewindClockRef = useRef(REWIND_STEP);
  // The copy of the canvas that is being recorded into a clip, when one is.
  const clipRef = useRef<{ out: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const overlay = overlayRef.current ? new CupOverlay(overlayRef.current) : null;

    const pixelSize = (): [number, number] => {
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      overlay?.resize(container.clientWidth, container.clientHeight, dpr);
      return [Math.max(1, Math.round(container.clientWidth * dpr)), Math.max(1, Math.round(container.clientHeight * dpr))];
    };
    // Copies the frame just drawn into the clip being recorded, with the app's name on it.
    const captureClip = () => {
      const clip = clipRef.current;
      if (!clip) return;
      const { out, ctx } = clip;
      ctx.drawImage(canvas, 0, 0, out.width, out.height);
      if (overlayRef.current) ctx.drawImage(overlayRef.current, 0, 0, out.width, out.height);
      const size = Math.round(out.width * 0.036);
      ctx.font = `600 ${size}px Manrope, system-ui, sans-serif`;
      const label = 'Lucky Bear Fluid Studio';
      const w = ctx.measureText(label).width + size * 1.4;
      const x = out.width - w - size * 0.6;
      const y = out.height - size * 2.4;
      ctx.fillStyle = 'rgba(20,24,22,0.62)';
      ctx.beginPath();
      ctx.roundRect(x, y, w, size * 1.9, size * 0.95);
      ctx.fill();
      ctx.fillStyle = '#f2c572';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + size * 0.7, y + size * 0.98);
    };
    let applied: unknown[] | null = null;
    const create = () => {
      // Size the drawing buffer first so the paint buffers match the canvas shape.
      const [w, h] = pixelSize();
      canvas.width = w;
      canvas.height = h;
      const engine = new GpuFluidEngine(canvas);
      engineRef.current = engine;
      directorRef.current = new PourDirector(engine);
      applied = null;
    };
    try {
      create();
    } catch (err) {
      console.warn('GPU paint engine unavailable, using the classic engine.', err);
      propsRef.current.onUnsupported();
      return;
    }

    let resizeTimer = 0;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        const [w, h] = pixelSize();
        engineRef.current?.resize(w, h);
      }, 120);
    });
    ro.observe(container);

    const onLost = (ev: Event) => ev.preventDefault();
    const onRestored = () => {
      try {
        create();
      } catch {
        propsRef.current.onUnsupported();
      }
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);

    let raf = 0;
    let last = performance.now();
    let statsClock = 0;
    let reported = '';
    let spin = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const engine = engineRef.current;
      const director = directorRef.current;
      if (!engine || !director || engine.lost) return;
      // Clamp the step so a background tab or a hitch can't blow the paint apart.
      const dt = Math.min(Math.max((now - last) / 1000, 0), 1 / 30);
      last = now;
      const p = propsRef.current;
      // A menu is open: hold everything exactly as it is and just keep the picture on screen.
      if (p.paused) {
        engine.render();
        captureClip();
        return;
      }
      // The turntable has momentum: it spins up and coasts down instead of jumping.
      const target = p.spin;
      spin += (target - spin) * (1 - Math.exp(-dt * (Math.abs(target) > Math.abs(spin) ? SPIN_UP : SPIN_DOWN)));
      if (Math.abs(target - spin) < 0.002) spin = target;
      const key = [p.params, p.surface, p.tilt, spin];
      if (!applied || key.some((k, i) => k !== applied?.[i])) {
        engine.setSettings(engineSettings(p.params, p.surface, p.tilt, spin));
        applied = key;
      }
      // Once every bit of paint has dried and nothing is being poured, the
      // simulation has nothing left to do; just keep drawing.
      const settled = !director.active && engine.stats.wet < 0.0005 && engine.statsFresh;
      if (!settled) {
        // Save a rewind point just before paint starts moving, then every couple of seconds.
        rewindClockRef.current += dt;
        if (rewindClockRef.current >= REWIND_STEP) {
          rewindClockRef.current = 0;
          engine.checkpoint();
        }
        director.update(dt, p);
        engine.step(dt);
      } else {
        rewindClockRef.current = REWIND_STEP;
      }
      engine.render();
      overlay?.draw(settled ? null : director.view, dt);
      captureClip();
      statsClock += dt;
      if (statsClock > 0.25) {
        statsClock = 0;
        engine.updateStats();
        const wet = Math.round(engine.stats.wet * 100);
        const next = `${wet}/${engine.cellCount}`;
        if (next !== reported && p.onStats) {
          reported = next;
          p.onStats(wet, engine.cellCount, 'percent');
        }
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(resizeTimer);
      ro.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      engineRef.current?.destroy();
      engineRef.current = null;
      directorRef.current = null;
    };
  }, []);

  useImperativeHandle(ref, () => ({
    clear: () => {
      const engine = engineRef.current;
      if (!engine) return;
      directorRef.current?.cancel();
      engine.pushUndo();
      engine.clear();
    },
    isBlank: () => {
      const engine = engineRef.current;
      return !engine || (engine.stats.coverage < 0.002 && engine.cellCount === 0);
    },
    exportPNG: (scale = 2, transparent = false) => {
      const engine = engineRef.current;
      const box = containerRef.current;
      if (!engine || !box) return null;
      const s = Math.max(1, Math.min(4, Math.round(scale)));
      // Start from the paint's own detail, not the on-screen size, so the file
      // keeps every bit of the pour (the engine caps it at what the device can make).
      const [bw, bh] = paintSize(engine, box);
      const out = engine.exportCanvas(bw * s, bh * s, transparent);
      if (!out) return null;
      out.toBlob(blob => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = `lucky-bear-pour-${s}x-${Date.now()}.png`;
        link.href = url;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }, 'image/png');
      return { width: out.width, height: out.height };
    },
    exportPrintBlob: (longEdge = 3000) => new Promise<Blob | null>(resolve => {
      const engine = engineRef.current;
      const box = containerRef.current;
      if (!engine || !box) { resolve(null); return; }
      // About 3000 pixels on the long edge is enough for a phone case; prints ask for more.
      // Sized from the paint itself, so a small screen no longer shrinks the print.
      const [bw, bh] = paintSize(engine, box);
      const s = longEdge / Math.max(bw, bh);
      const out = engine.exportCanvas(Math.round(bw * s), Math.round(bh * s), false);
      if (!out) { resolve(null); return; }
      out.toBlob(resolve, 'image/jpeg', 0.92);
    }),
    getSnapshot: (opts?: { full?: boolean }) => {
      const engine = engineRef.current;
      const box = containerRef.current;
      if (!engine || !box) return null;
      // Saved pours and project files keep the paint at its full detail. Screen size is
      // only for devices where saves have to go in the browser's small storage.
      const [fw, fh] = opts?.full ? paintSize(engine, box) : [box.clientWidth, box.clientHeight];
      const full = engine.exportCanvas(fw, fh, false);
      if (!full) return null;
      const thumb = document.createElement('canvas');
      const tw = 260;
      const th = Math.round((full.height / full.width) * tw);
      thumb.width = tw;
      thumb.height = th;
      thumb.getContext('2d')?.drawImage(full, 0, 0, tw, th);
      return {
        full: full.toDataURL('image/jpeg', opts?.full ? 0.92 : 0.82),
        thumb: thumb.toDataURL('image/jpeg', 0.7),
      };
    },
    loadSnapshot: (url: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      directorRef.current?.cancel();
      engine.pushUndo();
      const img = new Image();
      if (!url.startsWith('data:')) img.crossOrigin = 'anonymous';
      img.onload = () => engineRef.current?.loadImage(img);
      img.src = url;
    },
    undo: () => {
      directorRef.current?.cancel();
      return engineRef.current?.undo() ?? false;
    },
    redo: () => {
      directorRef.current?.cancel();
      return engineRef.current?.redo() ?? false;
    },
    rewind: () => {
      directorRef.current?.cancel();
      rewindClockRef.current = 0;
      return engineRef.current?.rewind() ?? false;
    },
    recordClip: (seconds: number, onDone: (clip: Blob | null) => void) => {
      const src = canvasRef.current;
      if (!src || clipRef.current || typeof MediaRecorder === 'undefined') return null;
      const mime = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
      const out = document.createElement('canvas');
      // 720 wide is plenty for social posts and keeps phones recording smoothly. Encoders want even sizes.
      const scale = Math.min(1, 720 / src.width);
      out.width = Math.max(2, Math.round((src.width * scale) / 2) * 2);
      out.height = Math.max(2, Math.round((src.height * scale) / 2) * 2);
      const ctx = out.getContext('2d');
      if (!mime || !ctx || typeof out.captureStream !== 'function') return null;
      const stream = out.captureStream(30);
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = () => {
        clipRef.current = null;
        stream.getTracks().forEach(track => track.stop());
        onDone(chunks.length ? new Blob(chunks, { type: mime.split(';')[0] }) : null);
      };
      clipRef.current = { out, ctx };
      recorder.start();
      const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
      const timer = window.setTimeout(stop, seconds * 1000);
      return () => { window.clearTimeout(timer); stop(); };
    },
    demoPour: (x: number, y: number) => {
      const director = directorRef.current;
      if (!director || director.active) return;
      if (director.pointerDown(-1, x, y, propsRef.current)) director.pointerUp(-1);
    },
  }), []);

  const pointOf = (e: React.PointerEvent) => {
    const r = (canvasRef.current as HTMLCanvasElement).getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    return { px, py, x: px / Math.max(1, r.width), y: py / Math.max(1, r.height) };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const p = propsRef.current;
    if (p.paused) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    const pt = pointOf(e);
    if (p.tool === 'tilt') {
      tiltDragRef.current = { id: e.pointerId, x: pt.px, y: pt.py };
      return;
    }
    directorRef.current?.pointerDown(e.pointerId, pt.x, pt.y, p);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const pt = pointOf(e);
    const drag = tiltDragRef.current;
    if (drag && drag.id === e.pointerId) {
      const tx = Math.max(-1, Math.min(1, (pt.px - drag.x) / 140));
      const ty = Math.max(-1, Math.min(1, (pt.py - drag.y) / 140));
      propsRef.current.onTiltChange({ x: tx, y: ty });
      return;
    }
    directorRef.current?.pointerMove(e.pointerId, pt.x, pt.y);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (tiltDragRef.current?.id === e.pointerId) {
      tiltDragRef.current = null;
      propsRef.current.onTiltEnd?.();
    }
    directorRef.current?.pointerUp(e.pointerId);
  };

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden canvas-surface">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 block w-full h-full touch-none"
        style={{ cursor: cursorFor(props.tool) }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onLostPointerCapture={onPointerUp}
      />
      <canvas ref={overlayRef} className="pointer-events-none absolute inset-0 block w-full h-full" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-0" style={{ boxShadow: 'inset 0 0 110px rgba(37,30,20,0.13)' }} />
    </div>
  );
});
GpuFluidCanvas.displayName = 'GpuFluidCanvas';

/**
 * Paint canvas. Uses the GPU paint engine, and falls back to the classic
 * particle engine on devices without WebGL2 (or with ?engine=classic).
 */
const FluidCanvas = forwardRef<FluidCanvasHandle, FluidCanvasProps>((props, ref) => {
  const [engine, setEngine] = useState<'gpu' | 'classic'>('gpu');
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('engine') === 'classic') setEngine('classic');
  }, []);
  const onUnsupported = useCallback(() => setEngine('classic'), []);
  return engine === 'gpu'
    ? <GpuFluidCanvas ref={ref} {...props} onUnsupported={onUnsupported} />
    : <LegacyFluidCanvas ref={ref} {...props} />;
});

FluidCanvas.displayName = 'FluidCanvas';
export default FluidCanvas;
