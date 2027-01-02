import React, { useEffect, useState } from 'react';
import { X, Trash2, Download, FolderOpen, ImageOff, CloudOff, Loader2, RefreshCw } from 'lucide-react';
import { GalleryItem, pourPicture } from '@/lib/gallery';
import { SHARE_EDGE, shrinkPicture } from '@/lib/sharePicture';
import { SAMPLE_POURS, SamplePour } from '@/lib/samples';
import { isCloudConfigured } from '@/lib/supabase';

export type { GalleryItem };

interface Props {
  open: boolean;
  items: GalleryItem[];
  loading: boolean;
  offline: boolean;
  isPro: boolean;
  syncing: boolean;
  onClose: () => void;
  onLoad: (item: GalleryItem) => void;
  onLoadSample: (sample: SamplePour) => void;
  onDelete: (item: GalleryItem) => void;
  onSync: () => void;
  onProblem: (message: string) => void;
}

const GalleryPanel: React.FC<Props> = ({ open, items, loading, offline, isPro, syncing, onClose, onLoad, onLoadSample, onDelete, onSync, onProblem }) => {
  const download = async (item: GalleryItem) => {
    try {
      // Saves are kept at full detail now; downloading them that way stays a Pro feature.
      const picture = await pourPicture(item);
      const url = URL.createObjectURL(isPro ? picture : await shrinkPicture(picture, SHARE_EDGE));
      const link = document.createElement('a');
      link.download = `${item.name.replace(/\s+/g, '-').toLowerCase()}.jpg`;
      link.href = url;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      // last resort: open in new tab
      if (item.full) window.open(item.full, '_blank');
      else onProblem('Could not open that pour. Please try again.');
    }
  };

  // Delete asks twice, since a deleted pour can't come back.
  const [asking, setAsking] = useState<string | null>(null);
  useEffect(() => {
    if (!asking) return;
    const t = window.setTimeout(() => setAsking(null), 4000);
    return () => window.clearTimeout(t);
  }, [asking]);

  const localCount = items.filter(i => i.local).length;

  return (
    <>
      {open && <div className="fixed inset-0 bg-black/70 z-40" onClick={onClose} />}
      <aside
        className={`fixed top-0 right-0 h-full w-full sm:w-[380px] gallery-panel border-l border-white/10 z-50 transform transition-transform duration-300 ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-zinc-100">My pours</h2>
            {offline && !isCloudConfigured && (
              <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 text-xs font-medium" title="Your pours are saved on this device">
                On this device
              </span>
            )}
            {offline && isCloudConfigured && (
              <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-400 text-xs font-medium" title="Cloud unreachable — showing offline copies">
                <CloudOff className="w-3 h-3" /> Offline
              </span>
            )}
          </div>
          <button onClick={onClose} aria-label="Close gallery" className="gallery-close">
            <X size={18} />
          </button>
        </div>

        {localCount > 0 && !offline && (
          <div className="mx-5 mt-4 flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-500/10 ring-1 ring-amber-500/20">
            <p className="text-[13px] text-amber-300">
              {localCount} pour{localCount > 1 ? 's' : ''} saved offline
            </p>
            <button
              onClick={onSync}
              disabled={syncing}
              className="flex items-center gap-1 px-2 py-1 rounded bg-amber-500 text-zinc-950 text-xs font-semibold hover:bg-amber-400 disabled:opacity-60"
            >
              {syncing ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
              Sync to cloud
            </button>
          </div>
        )}

        <div className="p-5 overflow-y-auto h-[calc(100%-57px)]">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-zinc-400">
              <Loader2 className="w-8 h-8 animate-spin mb-3 text-amber-500/60" />
              <p className="text-sm">Loading your pours…</p>
            </div>
          ) : items.length === 0 ? (
            <>
              <div className="flex flex-col items-center justify-center text-center py-10 text-zinc-400">
                <ImageOff className="w-10 h-10 mb-3 opacity-40" />
                <p className="text-sm font-medium text-zinc-400">No saved pours yet</p>
                <p className="text-xs mt-1 max-w-[220px]">Create something beautiful, then tap Save at the top to keep it here.</p>
              </div>
              <h3 className="text-sm font-semibold text-zinc-100">Or start from one of ours</h3>
              <p className="text-xs mt-1 mb-3 text-zinc-400">Tap a pour to put it on your canvas, then paint over it.</p>
              <div className="grid grid-cols-2 gap-3">
                {SAMPLE_POURS.map(sample => (
                  <button
                    key={sample.id}
                    onClick={() => onLoadSample(sample)}
                    className="group block w-full text-left rounded-lg overflow-hidden ring-1 ring-white/10 bg-zinc-900 hover:ring-amber-500/60 transition-shadow"
                  >
                    <img src={sample.thumb} alt="" width={400} height={300} loading="lazy" className="w-full aspect-[4/3] object-cover group-hover:opacity-80 transition-opacity" />
                    <span className="block p-2 text-[13px] font-medium text-zinc-200">{sample.name}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {items.map(item => (
                <div key={item.id} className="group relative rounded-lg overflow-hidden ring-1 ring-white/10 bg-zinc-900">
                  {item.local && (
                    <span className="absolute top-1.5 left-1.5 z-10 flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-950/80 text-orange-400 text-[9px] font-medium" title="Stored on this device only">
                      <CloudOff className="w-2.5 h-2.5" /> Local
                    </span>
                  )}
                  <button className="block w-full" onClick={() => onLoad(item)} title="Load onto canvas">
                    <img src={item.thumb} alt={item.name} loading="lazy" className="w-full aspect-[4/3] object-cover group-hover:opacity-80 transition-opacity" />
                  </button>
                  <div className="p-2">
                    <p className="text-[13px] font-medium text-zinc-200 truncate">{item.name}</p>
                    <p className="text-xs text-zinc-400">{item.date}</p>
                    <div className="gallery-actions">
                      <button
                        onClick={() => onLoad(item)}
                        className="flex-1"
                      >
                        <FolderOpen size={16} /> Open
                      </button>
                      <button
                        onClick={() => download(item)}
                        aria-label={`Download ${item.name}`}
                      >
                        <Download size={16} />
                      </button>
                      <button
                        onClick={() => { if (asking === item.id) { setAsking(null); onDelete(item); } else setAsking(item.id); }}
                        className={asking === item.id ? 'confirm' : ''}
                        aria-label={asking === item.id ? `Tap again to delete ${item.name}` : `Delete ${item.name}`}
                      >
                        {asking === item.id ? 'Delete?' : <Trash2 size={16} />}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </>
  );
};

export default GalleryPanel;
