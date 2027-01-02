import React, { useRef, useState, useEffect, useCallback } from 'react';
import FluidCanvas, { FluidCanvasHandle } from '@/components/FluidCanvas';
import Toolbar from '@/components/Toolbar';
import ColorPalette from '@/components/ColorPalette';
import PhysicsControls from '@/components/PhysicsControls';
import GalleryPanel from '@/components/GalleryPanel';
import StudioNotebook, { PourRecipe } from '@/components/StudioNotebook';
import CanvasControls from '@/components/CanvasControls';
import SpinDock from '@/components/SpinDock';
import { PaywallModal } from '@/components/PaywallGate';
import { PLAY_WEB_URL, WelcomeModal } from '@/components/WelcomeModal';
import { CASE_PRICE, PrintModal, type PrintProduct } from '@/components/PrintModal';
import { useProSession, MANAGE_SUBSCRIPTION_URL, HOME_HOST, homeAddress } from '@/lib/useProSession';
import { CanvasSurface, PhysicsParams, PourMode, Tool } from '@/lib/fluidEngine';
import { PaintColor, DEFAULT_COLOR, PALETTE, lighten } from '@/lib/palette';
import { GalleryItem, blobToDataUrl, fetchPours, nextPourName, pourPicture, savePour, deletePour, syncLocalPours } from '@/lib/gallery';
import { HAS_POURS_KEY } from '@/lib/pourStore';
import { SamplePour, samplePicture } from '@/lib/samples';
import { looksBlank } from '@/lib/blankCheck';
import { SHARE_EDGE, signPicture } from '@/lib/sharePicture';
import { DEFAULT_PHYSICS, downloadFluidProject, FluidProjectData, normalizeFluidProject } from '@/lib/projectFile';
import { Save, Download, Trash2, Images, PanelLeft, Loader2, Sparkles, BookOpen, WandSparkles, Droplets, Move, CircleDot, Palette, Undo2, Redo2, FolderDown, FolderOpen, MoreHorizontal, Rewind, LocateFixed, Square, Pause, Video, Share2, X, HelpCircle, Frame, Maximize2, Minimize2, ChevronDown, ChevronRight, Check, Plus } from 'lucide-react';

const WELCOME_KEY = 'lbfs_welcomed_v1';
// Set once the welcome screen has been closed, so it shows only on first launch.
const WELCOME_SCREEN_KEY = 'lbfs_welcome_screen_v1';
const HOLD_TILT_KEY = 'lbfs_hold_tilt';
// Saved pours a free account can keep before Pro is needed.
const FREE_SAVES = 3;
// Longest clip, in seconds.
const CLIP_SECONDS = 8;

const AppLayout: React.FC = () => {
  const { pro: isPro, playApp, playPrice, refreshPlayPrice, buyWithPlay, restoreWithPlay } = useProSession(message => showToast(message, 5000));
  const [paywallOpen, setPaywallOpen] = useState(false);
  useEffect(() => { if (paywallOpen && playApp && !playPrice) refreshPlayPrice(); }, [paywallOpen, playApp, playPrice, refreshPlayPrice]);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [welcomeChecked, setWelcomeChecked] = useState(false);
  useEffect(() => {
    let seen = true;
    try { seen = Boolean(window.localStorage.getItem(WELCOME_SCREEN_KEY)); } catch { /* storage blocked: don't nag every visit */ }
    setWelcomeOpen(!seen && !new URLSearchParams(window.location.search).has('checkout'));
    setWelcomeChecked(true);
  }, []);
  const closeWelcome = () => {
    setWelcomeOpen(false);
    try { window.localStorage.setItem(WELCOME_SCREEN_KEY, '1'); } catch { /* ignore */ }
  };
  const [paywallFeature, setPaywallFeature] = useState<'save' | 'export'>('save');
  const canvasRef = useRef<FluidCanvasHandle>(null);
  // The box the canvas fills; samples are cut to its shape.
  const fitRef = useRef<HTMLDivElement>(null);
  // Phone case orders (worker/case.ts): website only, and only once the server has them set up.
  const [caseEnabled, setCaseEnabled] = useState(false);
  const [caseSending, setCaseSending] = useState(false);
  useEffect(() => {
    fetch('/api/case/config').then(r => (r.ok ? r.json() : null)).then((c: { enabled?: boolean } | null) => setCaseEnabled(Boolean(c?.enabled))).catch(() => {});
  }, []);
  const orderPhoneCase = async () => {
    if (caseSending) return;
    setCaseSending(true);
    showToast('Sending your pour to checkout…', 15000);
    try {
      const blob = await canvasRef.current?.exportPrintBlob();
      if (!blob) throw new Error('Paint something first, then try again.');
      if (await looksBlank(blob)) throw new Error('Your canvas is empty. Pour some paint first, then try again.');
      const res = await fetch('/api/case/upload', { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob });
      const data = await res.json().catch(() => null) as { checkout?: string; error?: string } | null;
      if (!res.ok || !data?.checkout) throw new Error(data?.error || 'Could not send your pour. Please try again.');
      window.location.assign(data.checkout);
    } catch (error) {
      setCaseSending(false);
      showToast(error instanceof Error ? error.message : 'Could not send your pour. Please try again.', 5000);
    }
  };
  // Print and canvas orders (worker/print.ts): website only, sizes come from the server.
  const [printProducts, setPrintProducts] = useState<PrintProduct[]>([]);
  const [printOpen, setPrintOpen] = useState(false);
  const [printSending, setPrintSending] = useState<string | null>(null);
  useEffect(() => {
    fetch('/api/print/config').then(r => (r.ok ? r.json() : null)).then((c: { enabled?: boolean; products?: PrintProduct[] } | null) => setPrintProducts(c?.enabled && Array.isArray(c.products) ? c.products : [])).catch(() => {});
  }, []);
  const canOrder = (caseEnabled || printProducts.length > 0) && !playApp;
  // What a pour can be put on, for the welcome screen. Only what is really on sale.
  const cheapest = (kind: PrintProduct['kind']) => Math.min(...printProducts.filter(p => p.kind === kind).map(p => p.price));
  const orderLine = [
    caseEnabled && `a phone case for $${CASE_PRICE / 100}`,
    printProducts.some(p => p.kind === 'print') && `an art print from $${(cheapest('print') / 100).toFixed(2)}`,
  ].filter(Boolean).join(' or ') || null;
  const [orderPicture, setOrderPicture] = useState<string | null>(null);
  // Opens the order window with a small picture of the pour, so people see it before they pay.
  const openOrder = async () => {
    const blob = await canvasRef.current?.exportPrintBlob(900);
    if (!blob || await looksBlank(blob)) { showToast('Pour some paint first, then you can order it.', 4000); return; }
    setOrderPicture(await blobToDataUrl(blob));
    setPrintOpen(true);
  };
  const orderPrint = async (product: string) => {
    if (printSending) return;
    setPrintSending(product);
    showToast('Sending your pour to checkout…', 20000);
    try {
      // Bigger than a phone case so large prints stay sharp.
      const blob = await canvasRef.current?.exportPrintBlob(6000);
      if (!blob) throw new Error('Paint something first, then try again.');
      if (await looksBlank(blob)) throw new Error('Your canvas is empty. Pour some paint first, then try again.');
      const res = await fetch(`/api/print/upload?product=${encodeURIComponent(product)}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob });
      const data = await res.json().catch(() => null) as { checkout?: string; error?: string } | null;
      if (!res.ok || !data?.checkout) throw new Error(data?.error || 'Could not send your pour. Please try again.');
      window.location.assign(data.checkout);
    } catch (error) {
      setPrintSending(null);
      showToast(error instanceof Error ? error.message : 'Could not send your pour. Please try again.', 5000);
    }
  };
  const frameRef = useRef<HTMLDivElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const [tool, setTool] = useState<Tool>('pour');
  const [pourMode, setPourMode] = useState<PourMode>('stream');
  const [color, setColor] = useState<PaintColor>(DEFAULT_COLOR);
  const [cupColors, setCupColors] = useState<PaintColor[]>([DEFAULT_COLOR]);
  const [params, setParams] = useState<PhysicsParams>(DEFAULT_PHYSICS);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [spin, setSpin] = useState(0);
  const [surface, setSurface] = useState<CanvasSurface>('white');
  const [exportScale, setExportScale] = useState<1 | 2 | 4>(2);
  const [transparentExport, setTransparentExport] = useState(false);
  const [projectName, setProjectName] = useState('Untitled Fluid Pour');
  const [artistName, setArtistName] = useState('');
  const [notes, setNotes] = useState('');
  const [stats, setStats] = useState<{ particles: number; cells: number; unit?: 'particles' | 'percent' }>({ particles: 0, cells: 0 });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  // The File menu on wide screens; on phones its buttons sit in the More menu.
  const [fileOpen, setFileOpen] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [clipState, setClipState] = useState<'idle' | 'recording' | 'ready'>('idle');
  const [clip, setClip] = useState<Blob | null>(null);
  const stopClipRef = useRef<(() => void) | null>(null);
  // Set when this is an old address and the visitor has pours or recipes saved here.
  const [movedTo, setMovedTo] = useState<string | null>(null);
  const [holdTilt, setHoldTilt] = useState(false);
  // Full-screen pouring: everything but the canvas tucks away, and the paints
  // come from a thin bar that slides out from the right edge.
  const [focusMode, setFocusMode] = useState(false);
  const [paintRailOpen, setPaintRailOpen] = useState(false);
  // When the pour already has paint on it, full screen keeps the canvas's shape
  // (paint would stretch otherwise); this is that shape, or null to fill the screen.
  const [focusAspect, setFocusAspect] = useState<number | null>(null);
  const [fitSize, setFitSize] = useState<{ w: number; h: number } | null>(null);
  // True while a finger or the mouse is down on the canvas: the floating buttons fade out of the way.
  const [pouring, setPouring] = useState(false);
  const pouringTimer = useRef(0);
  const tiltRef = useRef(tilt);
  tiltRef.current = tilt;
  const levelAnim = useRef(0);
  const toastTimer = useRef(0);

  const showToast = (msg: string, ms = 2600) => { setToast(msg); window.clearTimeout(toastTimer.current); toastTimer.current = window.setTimeout(() => setToast(null), ms); };
  const refreshGallery = useCallback(async () => {
    setGalleryLoading(true);
    const { items, offline: off, failed } = await fetchPours();
    setGallery(items); setOffline(off); setGalleryLoading(false);
    if (failed) showToast('Your saved pours did not open. Reload the page to try again.', 6000);
  }, []);
  useEffect(() => {
    setSidebarOpen(window.innerWidth >= 1024);
    refreshGallery();
  }, [refreshGallery]);

  // The controls panel covers the canvas on phones and tablets; on a wide screen it sits beside it.
  useEffect(() => {
    const update = () => setNarrow(window.innerWidth < 1024);
    update();
    window.addEventListener('resize', update);
    try { setHoldTilt(window.localStorage.getItem(HOLD_TILT_KEY) === '1'); } catch { /* storage blocked */ }
    return () => window.removeEventListener('resize', update);
  }, []);

  // While any menu or panel is open the paint holds still, so nothing runs away while you look for a button.
  const paused = moreOpen || galleryOpen || notebookOpen || paywallOpen || welcomeOpen || (narrow && sidebarOpen && !focusMode);

  // Tilt: a new drag takes over from any levelling in progress; letting go eases back to level unless tilt is held.
  const changeTilt = useCallback((next: { x: number; y: number }) => {
    cancelAnimationFrame(levelAnim.current);
    setTilt(next);
  }, []);
  const levelCanvas = useCallback(() => {
    cancelAnimationFrame(levelAnim.current);
    const ease = () => {
      const t = tiltRef.current;
      const next = { x: t.x * 0.78, y: t.y * 0.78 };
      if (Math.abs(next.x) < 0.01 && Math.abs(next.y) < 0.01) { setTilt({ x: 0, y: 0 }); return; }
      setTilt(next);
      levelAnim.current = requestAnimationFrame(ease);
    };
    levelAnim.current = requestAnimationFrame(ease);
  }, []);
  const handleTiltEnd = useCallback(() => { if (!holdTilt) levelCanvas(); }, [holdTilt, levelCanvas]);
  const changeHoldTilt = (hold: boolean) => {
    setHoldTilt(hold);
    try { window.localStorage.setItem(HOLD_TILT_KEY, hold ? '1' : '0'); } catch { /* storage blocked */ }
    if (!hold) levelCanvas();
  };
  useEffect(() => () => cancelAnimationFrame(levelAnim.current), []);

  // One home address. At any other address: visitors with nothing saved here go straight to
  // the home address; visitors with saved pours or recipes stay (their saves live at this
  // address) and see a notice instead.
  useEffect(() => {
    const home = homeAddress();
    if (!home) return;
    let saved = false;
    try {
      saved = [HAS_POURS_KEY, 'lbfps_gallery_v2', 'lbfps_gallery_v1', 'lucky-bear-fluid-recipes-v1'].some(key => {
        const raw = window.localStorage.getItem(key);
        return Boolean(raw && raw !== '[]');
      });
    } catch { /* storage blocked: nothing can be saved here */ }
    if (saved) setMovedTo(home);
    else window.location.replace(home);
  }, []);

  // Offline support. Skipped on localhost so development never serves stale files.
  useEffect(() => {
    if (!('serviceWorker' in navigator) || ['localhost', '127.0.0.1'].includes(window.location.hostname)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);

  // First visit: pour a small demo cup so the canvas isn't blank. Waits until the welcome screen is closed.
  useEffect(() => {
    if (!welcomeChecked || welcomeOpen) return;
    let seen = true;
    try { seen = Boolean(window.localStorage.getItem(WELCOME_KEY)); } catch { /* storage blocked: skip the demo */ }
    if (seen || new URLSearchParams(window.location.search).has('checkout')) return;
    const demoCup = ['cobalt', 'titanium', 'gold', 'crimson'].map(id => PALETTE.find(p => p.id === id)).filter(Boolean) as PaintColor[];
    setCupColors(demoCup); setColor(demoCup[0]); setPourMode('flip');
    const pour = window.setTimeout(() => {
      canvasRef.current?.demoPour?.(0.5, 0.46);
      try { window.localStorage.setItem(WELCOME_KEY, '1'); } catch { /* ignore */ }
      showToast('A demo pour to start you off. Hold and drag to add paint, or tap Clear for a fresh canvas.', 7000);
    }, 900);
    const back = window.setTimeout(() => setPourMode('stream'), 1500);
    return () => { window.clearTimeout(pour); window.clearTimeout(back); };
  }, [welcomeChecked, welcomeOpen]);

  // Free accounts can keep a few saved pours; Pro lifts the limit.
  const freeSavesLeft = Math.max(0, FREE_SAVES - gallery.length);
  const canSave = isPro || galleryLoading || freeSavesLeft > 0;

  const startClip = () => {
    const stop = canvasRef.current?.recordClip?.(CLIP_SECONDS, blob => {
      stopClipRef.current = null;
      setClip(blob);
      setClipState(blob ? 'ready' : 'idle');
      if (!blob) showToast('The clip could not be recorded on this device');
    });
    if (!stop) { showToast('Clips are not supported on this device'); return; }
    stopClipRef.current = stop;
    setClipState('recording');
    showToast(`Recording for ${CLIP_SECONDS} seconds. Pour, tilt or spin!`, 3000);
  };
  const clipFile = () => clip && new File([clip], `lucky-bear-pour-${Date.now()}.${clip.type.includes('mp4') ? 'mp4' : 'webm'}`, { type: clip.type });
  const downloadClip = () => {
    const file = clipFile();
    if (!file) return;
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.download = file.name; link.href = url; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const shareClip = async () => {
    const file = clipFile();
    if (!file) return;
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'My fluid pour', text: 'Made with Fluid Pour Studio' }); } catch { /* closed the share sheet */ }
    } else {
      downloadClip();
      showToast('Clip downloaded. Share it from your files.');
    }
  };
  const closeClip = () => { setClip(null); setClipState('idle'); };

  // Share a picture of the pour. Free: it is sized for posting, while Pro keeps the print-ready PNG.
  const [sharing, setSharing] = useState(false);
  const sharePour = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const blob = await canvasRef.current?.exportPrintBlob(SHARE_EDGE);
      if (!blob || await looksBlank(blob)) { showToast('Pour some paint first, then share it.'); return; }
      const file = new File([await signPicture(blob)], 'my-fluid-pour.jpg', { type: 'image/jpeg' });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'My fluid pour', text: 'I made this in Fluid Pour Studio. Try it free: https://fluidpour.shopluckybears.com' }); } catch { /* closed the share sheet */ }
        return;
      }
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.download = file.name; link.href = url; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      showToast('Picture saved. Share it from your downloads.', 4000);
    } catch { showToast('Could not make the picture. Please try again.'); }
    finally { setSharing(false); }
  };

  const requirePro = (feature: 'save' | 'export', action: () => void) => {
    if (isPro) { action(); return; }
    setPaywallFeature(feature);
    setPaywallOpen(true);
  };

  const handleSave = useCallback(async () => {
    if (saving) return;
    if (!canvasRef.current) return;
    setSaving(true);
    try {
      // The list on screen is empty while it loads, so read it before picking a number.
      const name = nextPourName(galleryLoading ? (await fetchPours()).items : gallery);
      const { item, offline: savedOffline, lowRoom } = await savePour(name, full => canvasRef.current?.getSnapshot({ full }));
      setGallery(prev => [item, ...prev.filter(g => g.id !== item.id)]); setOffline(savedOffline);
      // The list was still loading when this was saved, and may have been read just before it.
      if (galleryLoading) refreshGallery();
      const left = FREE_SAVES - gallery.length - 1;
      if (lowRoom) showToast('Saved, but this device is almost out of room. Download or delete some pours soon.', 6000);
      else showToast(isPro ? 'Saved to your gallery' : left > 0 ? `Saved. ${left} free save${left > 1 ? 's' : ''} left.` : 'Saved. That was your last free save.', 3500);
    } catch (e) { showToast(e instanceof Error ? e.message : 'Could not save pour'); }
    finally { setSaving(false); }
  }, [gallery, galleryLoading, refreshGallery, saving, isPro]);

  const handleLoad = async (item: GalleryItem) => {
    let picture: string;
    try { picture = await blobToDataUrl(await pourPicture(item)); }
    catch { showToast('Could not open that pour. Please try again.'); return; }
    canvasRef.current?.loadSnapshot(picture); setGalleryOpen(false); setTilt({ x: 0, y: 0 }); setSpin(0); showToast(`Loaded ${item.name}`);
  };
  const handleLoadSample = async (sample: SamplePour) => {
    const box = fitRef.current;
    if (!box) return;
    try {
      const picture = await samplePicture(sample, box.clientWidth, box.clientHeight);
      canvasRef.current?.loadSnapshot(picture); setGalleryOpen(false); setTilt({ x: 0, y: 0 }); setSpin(0); showToast(`Loaded ${sample.name}. Paint over it to make it yours.`);
    } catch { showToast('Could not load that pour. Check your connection and try again.'); }
  };
  const handleDelete = async (item: GalleryItem) => {
    setGallery(prev => prev.filter(g => g.id !== item.id));
    try { await deletePour(item); } catch { showToast('Could not delete that pour. Please try again.'); refreshGallery(); }
  };
  const handleSync = async () => {
    if (syncing) return; setSyncing(true);
    try { const n = await syncLocalPours(); showToast(n ? `Synced ${n} pour${n > 1 ? 's' : ''}` : 'Everything is already synced'); await refreshGallery(); }
    finally { setSyncing(false); }
  };
  const handleClear = () => {
    if (!confirmClear) { setConfirmClear(true); window.setTimeout(() => setConfirmClear(false), 3000); return; }
    canvasRef.current?.clear(); setTilt({ x: 0, y: 0 }); setSpin(0); setConfirmClear(false); showToast('Fresh canvas ready');
  };
  const toggleCupColor = (paint: PaintColor) => {
    setCupColors(current => {
      const exists = current.some(item => item.id === paint.id);
      if (exists) {
        const next = current.filter(item => item.id !== paint.id);
        const safe = next.length ? next : [DEFAULT_COLOR];
        setColor(safe[0]);
        return safe;
      }
      if (current.length >= 5) {
        showToast('A pour cup can hold up to five colors');
        return current;
      }
      setColor(paint);
      return [...current, paint];
    });
  };
  const resetCup = () => { setCupColors([DEFAULT_COLOR]); setColor(DEFAULT_COLOR); };
  const updateSelectedPaint = (patch: Partial<PaintColor>) => {
    const updated = { ...color, ...patch };
    setColor(updated);
    setCupColors(current => current.map(paint => paint.id === color.id ? updated : paint));
  };
  const handleUndo = () => showToast(canvasRef.current?.undo() ? 'Undid the last canvas action' : 'Nothing to undo');
  const handleExport = () => {
    const size = canvasRef.current?.exportPNG(exportScale, transparentExport);
    showToast(size ? `Exported ${size.width} × ${size.height} PNG` : 'Could not make the picture on this device. Try 1× export.', 4000);
  };

  const enterFocus = () => {
    const frame = frameRef.current;
    const blank = canvasRef.current?.isBlank?.() ?? false;
    const fit = frame?.querySelector<HTMLElement>('.canvas-fit');
    setFocusAspect(!blank && fit && fit.clientHeight > 0 ? fit.clientWidth / fit.clientHeight : null);
    setSidebarOpen(false);
    setMoreOpen(false);
    setFocusMode(true);
    // Real full screen where the browser allows it (Android, desktop); iPhones keep the browser bar.
    const root = document.documentElement;
    if (!document.fullscreenElement && root.requestFullscreen) root.requestFullscreen({ navigationUI: 'hide' }).catch(() => { /* not allowed here: the in-page full view still works */ });
  };
  const exitFocus = useCallback(() => {
    setFocusMode(false);
    setPaintRailOpen(false);
    setFocusAspect(null);
    setFitSize(null);
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  }, []);
  // Leaving the browser's full screen (back gesture, Esc) leaves the full view too.
  useEffect(() => {
    const onChange = () => { if (!document.fullscreenElement) setFocusMode(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFocusMode(false); };
    document.addEventListener('fullscreenchange', onChange);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('fullscreenchange', onChange); window.removeEventListener('keydown', onKey); };
  }, []);
  // Escape closes whichever menu or panel is open, so a keyboard never gets stuck.
  useEffect(() => {
    if (!moreOpen && !fileOpen && !galleryOpen && !notebookOpen && !printOpen && !paywallOpen && !welcomeOpen && !(narrow && sidebarOpen)) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMoreOpen(false); setFileOpen(false); setGalleryOpen(false); setNotebookOpen(false);
      setPaywallOpen(false); if (welcomeOpen) closeWelcome();
      if (!caseSending && !printSending) setPrintOpen(false);
      if (narrow) setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen, fileOpen, galleryOpen, notebookOpen, printOpen, paywallOpen, welcomeOpen, caseSending, printSending, narrow, sidebarOpen]);
  useEffect(() => { if (!focusMode) { setPaintRailOpen(false); setFocusAspect(null); setFitSize(null); } }, [focusMode]);
  // Keep the locked shape as big as the screen allows, also when the phone turns.
  useEffect(() => {
    const frame = frameRef.current;
    if (!focusMode || !focusAspect || !frame) { setFitSize(null); return; }
    const fit = () => {
      const cs = window.getComputedStyle(frame);
      const w = frame.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const h = frame.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      if (w <= 0 || h <= 0) return;
      const fw = Math.min(w, h * focusAspect);
      setFitSize({ w: Math.floor(fw), h: Math.floor(fw / focusAspect) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(frame);
    return () => ro.disconnect();
  }, [focusMode, focusAspect]);

  // The floating buttons fade while the canvas is being touched, and come back a moment after.
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const down = (e: PointerEvent) => {
      if (!(e.target instanceof HTMLCanvasElement)) return;
      window.clearTimeout(pouringTimer.current);
      setPouring(true);
    };
    const up = () => {
      window.clearTimeout(pouringTimer.current);
      pouringTimer.current = window.setTimeout(() => setPouring(false), 1200);
    };
    frame.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      frame.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.clearTimeout(pouringTimer.current);
    };
  }, []);

  const handleRewind = () => showToast(canvasRef.current?.rewind() ? 'Stepped back about 2 seconds' : 'Nothing to step back to yet');
  const handleRedo = () => showToast(canvasRef.current?.redo() ? 'Restored the next canvas action' : 'Nothing to redo');
  const handleSaveProject = () => {
    // Project files keep the artwork at full detail, not just screen size.
    const snapshot = canvasRef.current?.getSnapshot({ full: true });
    if (!snapshot) return;
    const project: FluidProjectData = {
      app: 'Lucky Bear Fluid Studio', version: 'recovery-2', projectName, artistName, notes,
      color, cupColors, tool, pourMode, params, tilt, spin, surface, exportScale,
      // The finished artwork is a Pro feature; free project files keep the recipe and settings.
      transparentExport, canvasImage: isPro ? snapshot.full : '', savedAt: new Date().toISOString(),
    };
    downloadFluidProject(project);
    showToast(isPro ? 'Lucky Bear project downloaded' : 'Recipe and settings downloaded. Pro also keeps the artwork.', isPro ? 2600 : 4500);
  };
  const handleLoadProject = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 30 * 1024 * 1024) { showToast('Project file is too large'); return; }
    try {
      const project = normalizeFluidProject(JSON.parse(await file.text()));
      setProjectName(project.projectName); setArtistName(project.artistName); setNotes(project.notes);
      setColor(project.color); setCupColors(project.cupColors); setTool(project.tool); setPourMode(project.pourMode);
      setParams(project.params); setTilt(project.tilt); setSpin(project.spin); setSurface(project.surface);
      setExportScale(project.exportScale); setTransparentExport(project.transparentExport);
      if (project.canvasImage) canvasRef.current?.loadSnapshot(project.canvasImage);
      showToast('Project loaded safely');
    } catch {
      showToast('That is not a valid Lucky Bear project file');
    }
  };
  const loadRecipe = (recipe: PourRecipe) => {
    setColor(recipe.color);
    setCupColors([recipe.color]);
    setPourMode(recipe.mode);
    setParams({ ...DEFAULT_PHYSICS, ...recipe.params });
    setTool('pour');
    setTilt({ x: 0, y: 0 });
    setSpin(0);
    showToast(`Loaded ${recipe.name}`);
  };
  const surpriseMe = () => {
    const colors = ['#D4A537', '#1F4FD8', '#D7263D', '#7B2FBE', '#0E9F6E', '#B87333'];
    const hex = colors[Math.floor(Math.random() * colors.length)];
    const special = Math.random();
    const material: NonNullable<PaintColor['material']> = special > .72 ? 'metallic' : special > .5 ? 'pearl' : special > .3 ? 'siliconeMix' : 'fluidAcrylic';
    const surpriseColor: PaintColor = { id: `surprise-${hex}`, name: 'Studio Surprise', hex, material, metallic: material === 'metallic' || material === 'pearl', silicone: material === 'siliconeMix' ? .58 : .08, amount: 20 };
    setColor(surpriseColor);
    setCupColors([surpriseColor]);
    setPourMode((['stream', 'splatter', 'drip'] as PourMode[])[Math.floor(Math.random() * 3)]);
    setParams({
      viscosity: .25 + Math.random() * .6,
      flowRate: .35 + Math.random() * .55,
      gravity: .35 + Math.random() * .55,
      turbulence: .15 + Math.random() * .55,
      cellFrequency: .15 + Math.random() * .7,
      surfaceTension: .35 + Math.random() * .55,
      colorMixing: .12 + Math.random() * .58,
      dryingRate: .18 + Math.random() * .48,
      silicone: .15 + Math.random() * .6,
    });
    showToast('A fresh studio recipe is ready');
  };

  return (
    <div className={`studio-shell ${focusMode ? 'focus-mode' : ''}`}>
      <header className="studio-header">
        <div className="brand-lockup">
          <button onClick={() => setSidebarOpen(o => !o)} className="icon-button lg:hidden" aria-label="Toggle studio controls"><PanelLeft /></button>
          <img className="brand-mark" src="/lucky-bear-mark.webp" alt="Lucky Bear logo" width={38} height={38} />
          <div>
            <h1>Fluid Pour Studio<span className="sr-only">: free acrylic pour painting</span></h1>
            <p>by Lucky Bear Creations</p>
          </div>
        </div>
        <div className="header-actions">
          <button onClick={handleUndo} className="action-button secondary compact" title="Undo last canvas action" aria-label="Undo last canvas action"><Undo2 /></button>
          <button onClick={handleRedo} className="action-button secondary compact" title="Redo canvas action" aria-label="Redo canvas action"><Redo2 /></button>
          <button onClick={() => setMoreOpen(o => !o)} className="action-button secondary compact more-toggle" aria-label="More actions" aria-expanded={moreOpen} aria-controls="header-more"><MoreHorizontal /></button>
          {moreOpen && <div className="more-backdrop" onClick={() => setMoreOpen(false)} aria-hidden="true" />}
          <div id="header-more" className={`header-more ${moreOpen ? 'open' : ''}`} onClick={() => setMoreOpen(false)}>
          <button onClick={sharePour} disabled={sharing} className="action-button secondary share-menu" title="Share a picture of this pour" aria-label="Share a picture of this pour"><Share2 /><span className="action-label">Share</span></button>
          <button onClick={surpriseMe} className="action-button secondary" title="Create a random studio recipe" aria-label="Surprise me with a recipe"><WandSparkles /><span className="action-label">Surprise me</span></button>
          <button onClick={() => setNotebookOpen(true)} className="action-button secondary" aria-label="Open recipe lab"><BookOpen /><span className="action-label">Recipes</span></button>
          <button onClick={() => setGalleryOpen(true)} className="action-button secondary" aria-label="Open saved pours"><Images /><span className="action-label">My pours</span>{gallery.length > 0 && <b>{gallery.length}</b>}</button>
          <div className={`file-menu ${fileOpen ? 'open' : ''}`}>
          <button onClick={event => { event.stopPropagation(); setFileOpen(o => !o); }} className="action-button secondary file-toggle" aria-expanded={fileOpen} aria-controls="file-menu-list"><FolderOpen /><span className="action-label">File</span><ChevronDown className="file-caret" /></button>
          <div id="file-menu-list" className="file-list" onClick={() => setFileOpen(false)}>
          <button onClick={() => projectInputRef.current?.click()} className="action-button secondary" title="Open Lucky Bear project" aria-label="Open Lucky Bear project"><FolderOpen /><span className="action-label">Open a file</span></button>
          <button onClick={handleSaveProject} className="action-button secondary" title="Download Lucky Bear project" aria-label="Download Lucky Bear project"><FolderDown /><span className="action-label">Save as a file</span></button>
          <button onClick={() => requirePro('export', handleExport)} className="action-button secondary" title={`Export ${exportScale}× PNG`} aria-label={`Export ${exportScale}× PNG`}><Download /><span className="action-label">Print-ready PNG</span></button>
          <button onClick={() => setWelcomeOpen(true)} className="action-button secondary" aria-label="Open welcome and tips"><HelpCircle /><span className="action-label">Tips</span></button>
          </div></div>
          {fileOpen && <div className="file-backdrop" onClick={() => setFileOpen(false)} aria-hidden="true" />}
          <button onClick={event => { if (!confirmClear) event.stopPropagation(); handleClear(); }} className={`action-button secondary clear ${confirmClear ? 'danger' : ''}`} aria-label={confirmClear ? 'Confirm clear canvas' : 'Clear canvas'}><Trash2 /><span className="action-label">{confirmClear ? 'Confirm' : 'Clear'}</span></button>
          </div>
          {canOrder && <button onClick={openOrder} className="action-button order" title="Put this pour on a phone case, print or canvas" aria-label="Order this pour on a phone case, print or canvas"><Frame /><span className="action-label">Order this pour</span></button>}
          <button onClick={() => (canSave ? handleSave() : requirePro('save', handleSave))} disabled={saving} className="action-button primary">{saving ? <Loader2 className="animate-spin" /> : <Save />}<span>{saving ? 'Saving' : <>Save<span className="save-long"> pour</span>{!canSave && ' ✦'}</>}</span></button>
          <input ref={projectInputRef} className="sr-only" type="file" aria-label="Open a saved project file" accept=".json,.luckybear.json,application/json" onChange={handleLoadProject} />
        </div>
      </header>

      {movedTo && <div className="moved-banner" role="status">
        <span>Fluid Studio has moved to {HOME_HOST}. Pours and recipes saved at this address stay here, so download the ones you want to keep before you switch.</span>
        <a href={movedTo}>Go to the new address</a>
      </div>}

      <div className="studio-body">
        <aside className={`control-rail ${sidebarOpen ? 'open' : ''}`}>
          <div className="rail-scroll">
            <Toolbar tool={tool} onToolChange={setTool} pourMode={pourMode} onPourModeChange={setPourMode} />
            <ColorPalette selected={color} cup={cupColors} onSelect={setColor} onToggleCup={toggleCupColor} onResetCup={resetCup} onUpdateSelected={updateSelectedPaint} />
            <PhysicsControls params={params} onParamsChange={setParams} tilt={tilt} onTiltChange={changeTilt} onTiltEnd={handleTiltEnd} holdTilt={holdTilt} onHoldTiltChange={changeHoldTilt} spin={spin} onSpinChange={setSpin} />
            <CanvasControls projectName={projectName} artistName={artistName} notes={notes} surface={surface} exportScale={exportScale} transparentExport={transparentExport} onProjectNameChange={setProjectName} onArtistNameChange={setArtistName} onNotesChange={setNotes} onSurfaceChange={setSurface} onExportScaleChange={setExportScale} onTransparentExportChange={setTransparentExport} />
          </div>
        </aside>

        <main className="canvas-stage">
          <div className="stage-meta">
            <div className="live-status"><span className="live-dot" />Live canvas <i /> {stats.unit === 'percent' ? `${stats.particles}% wet` : `${stats.particles} wet`} <i /> {stats.cells} cells</div>
            <div className="stage-tip"><Sparkles /> Hold and drag to pour</div>
          </div>
          <div ref={frameRef} className={`canvas-frame ${pouring ? 'pouring' : ''} ${fitSize ? 'fitted' : ''}`}>
            <div ref={fitRef} className="canvas-fit" style={fitSize ? { width: fitSize.w, height: fitSize.h } : undefined}>
            <FluidCanvas ref={canvasRef} tool={tool} pourMode={pourMode} color={color} cupColors={cupColors} params={params} tilt={tilt} spin={spin} surface={surface} paused={paused} onTiltChange={changeTilt} onTiltEnd={handleTiltEnd} onStats={(particles, cells, unit) => setStats({ particles, cells, unit })} />
            </div>
            <SpinDock spin={spin} onSpinChange={setSpin} frameRef={frameRef} />
            {focusMode && <button className="focus-exit" onClick={exitFocus} aria-label="Leave full screen"><Minimize2 /></button>}
            {focusMode && <div className={`paint-rail ${paintRailOpen ? 'open' : ''}`}>
              <button className="paint-rail-tab" onClick={() => setPaintRailOpen(o => !o)} aria-expanded={paintRailOpen} aria-label={paintRailOpen ? 'Hide paints' : 'Show paints'}>
                {paintRailOpen ? <ChevronRight /> : <i className="dock-swatch" style={{ background: color.hex }}><Palette /></i>}
              </button>
              <div className="paint-rail-body" aria-hidden={!paintRailOpen}>
                <div className="paint-rail-tools">
                  <button className={tool === 'pour' ? 'active' : ''} onClick={() => setTool('pour')} aria-pressed={tool === 'pour'} aria-label="Use pour tool"><Droplets /></button>
                  <button className={tool === 'tilt' ? 'active' : ''} onClick={() => setTool('tilt')} aria-pressed={tool === 'tilt'} aria-label="Use tilt tool"><Move /></button>
                  <button className={tool === 'cell' ? 'active' : ''} onClick={() => setTool('cell')} aria-pressed={tool === 'cell'} aria-label="Use cell tool"><CircleDot /></button>
                </div>
                <div className="paint-rail-cup" aria-label={`${cupColors.length} paints in the cup`}>
                  {cupColors.map((paint, i) => <button key={`${paint.id}-${i}`} className={paint.id === color.id ? 'active' : ''} onClick={() => setColor(paint)} aria-label={`Select ${paint.name}`} style={{ background: paint.hex }} />)}
                </div>
                <div className="paint-rail-wells">
                  {PALETTE.map(paint => {
                    const inCup = cupColors.some(c => c.id === paint.id);
                    return <button key={paint.id} onClick={() => toggleCupColor(paint)} aria-pressed={inCup} aria-label={`${inCup ? 'Remove' : 'Add'} ${paint.name} ${inCup ? 'from' : 'to'} the cup`} className={inCup ? 'in-cup' : ''} style={{ background: `radial-gradient(circle at 32% 28%, ${lighten(paint.hex, .25)}, ${paint.hex} 66%)` }}>{inCup ? <Check /> : <Plus />}</button>;
                  })}
                </div>
              </div>
            </div>}
            <div className="canvas-quick">
              {!focusMode && <button onClick={enterFocus} title="Full screen pouring" aria-label="Full screen pouring"><Maximize2 /></button>}
              <button onClick={sharePour} disabled={sharing} className="share-quick" title="Share a picture of this pour" aria-label="Share a picture of this pour">{sharing ? <Loader2 className="animate-spin" /> : <Share2 />}<span>Share</span></button>
              <button onClick={handleRewind} title="Step back about 2 seconds" aria-label="Step back about 2 seconds"><Rewind /><span>2s</span></button>
              {clipState === 'recording'
                ? <button onClick={() => stopClipRef.current?.()} className="recording" aria-label="Stop recording the clip"><i className="rec-dot" /><span>Stop</span></button>
                : <button onClick={startClip} title={`Record a ${CLIP_SECONDS}-second clip to share`} aria-label="Record a clip to share"><Video /><span>Clip</span></button>}
              {canOrder && <button onClick={openOrder} className="case-quick" title="Put this pour on a phone case, print or canvas" aria-label="Order this pour on a phone case, print or canvas"><Frame /><span>Order</span></button>}
              {(tilt.x !== 0 || tilt.y !== 0) && <button onClick={levelCanvas} className="alert" aria-label="Level the canvas"><LocateFixed /><span>Level</span></button>}
              {spin !== 0 && <button onClick={() => setSpin(0)} className="alert" aria-label="Stop the turntable"><Square /><span>Stop</span></button>}
            </div>
            {paused && <div className="canvas-paused" role="status"><Pause /> Paused while the menu is open</div>}
            {clipState === 'ready' && <div className="clip-ready" role="dialog" aria-label="Your clip is ready">
              <span>Your clip is ready</span>
              <button onClick={shareClip} className="primary"><Share2 /> Share</button>
              <button onClick={downloadClip}><Download /> Save</button>
              <button onClick={closeClip} aria-label="Discard the clip"><X /></button>
            </div>}
          </div>
          <div className="stage-footer"><span>{projectName}</span>{offline && <span className="offline">Saved pours stay on this device</span>}</div>
          <div className="stage-legal">{!playApp && <a href={PLAY_WEB_URL} target="_blank" rel="noopener noreferrer">Get it on Google Play</a>}<a href="/privacy">Privacy</a><a href="/terms">Terms</a>{isPro && !playApp && <a href={MANAGE_SUBSCRIPTION_URL}>Manage subscription</a>}</div>
        </main>
      </div>

      <nav className="mobile-tool-dock" aria-label="Quick studio tools">
        <button className={tool === 'pour' ? 'active' : ''} onClick={() => setTool('pour')} aria-pressed={tool === 'pour'} aria-label="Use pour tool"><Droplets /><span>Pour</span></button>
        <button className={tool === 'tilt' ? 'active' : ''} onClick={() => setTool('tilt')} aria-pressed={tool === 'tilt'} aria-label="Use tilt tool"><Move /><span>Tilt</span></button>
        <button className={tool === 'cell' ? 'active' : ''} onClick={() => setTool('cell')} aria-pressed={tool === 'cell'} aria-label="Use cell tool"><CircleDot /><span>Cells</span></button>
        <button onClick={() => setSidebarOpen(true)} aria-label="Open paint and physics controls"><i className="dock-swatch" style={{ background: color.hex }}><Palette /></i><span>Mix</span></button>
        <button className={notebookOpen ? 'active' : ''} onClick={() => setNotebookOpen(true)} aria-label="Open recipe lab"><BookOpen /><span>Recipes</span></button>
      </nav>

      <GalleryPanel open={galleryOpen} items={gallery} loading={galleryLoading} offline={offline} isPro={isPro} syncing={syncing} onClose={() => setGalleryOpen(false)} onLoad={handleLoad} onLoadSample={handleLoadSample} onDelete={handleDelete} onSync={handleSync} onProblem={showToast} />
      <StudioNotebook open={notebookOpen} color={color} mode={pourMode} params={params} onClose={() => setNotebookOpen(false)} onLoad={loadRecipe} />
      <PaywallModal open={paywallOpen} feature={paywallFeature} note={paywallFeature === 'save' ? `You have used your ${FREE_SAVES} free saves. Go Pro for unlimited saves, or delete a saved pour to make room.` : undefined} onClose={() => setPaywallOpen(false)} movedTo={movedTo ?? undefined} play={playApp ? { price: playPrice, onBuy: buyWithPlay, onRestore: restoreWithPlay } : undefined} />
      <WelcomeModal open={welcomeOpen} playApp={playApp} narrow={narrow} orders={orderLine} onClose={closeWelcome} />
      <PrintModal open={printOpen} caseEnabled={caseEnabled} products={printProducts} picture={orderPicture} sending={caseSending ? 'case' : printSending} onPick={id => (id === 'case' ? orderPhoneCase() : orderPrint(id))} onClose={() => setPrintOpen(false)} />
      <div role="status" aria-live="polite">{toast && <div className="studio-toast">{toast}</div>}</div>
    </div>
  );
};

export default AppLayout;
