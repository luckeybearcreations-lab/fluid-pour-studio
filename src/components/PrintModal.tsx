/**
 * PrintModal: see the current pour on a phone case, art print or canvas, pick
 * one, and go to checkout (worker/case.ts and worker/print.ts). Website only.
 *
 * Print and canvas sizes and prices come from /api/print/config, so only sizes
 * with a Stripe payment link show. The phone case has one price, set on its
 * Stripe payment link; CASE_PRICE below must match it.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { X, Loader2 } from 'lucide-react';

export interface PrintProduct { id: string; kind: 'print' | 'canvas'; size: string; price: number }
export type OrderKind = 'case' | PrintProduct['kind'];

/** US cents. Same as the "Fluid Pour Phone Case" payment link in Stripe. */
export const CASE_PRICE = 3700;

interface PrintModalProps {
  open: boolean;
  /** True when phone case orders are set up on the server. */
  caseEnabled: boolean;
  products: PrintProduct[];
  /** A small picture of the pour on the canvas, for the preview. */
  picture: string | null;
  /** The size (or 'case') being sent to checkout, if any. */
  sending: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
}

const money = (cents: number) => `$${(cents / 100).toFixed(2).replace(/\.00$/, '')}`;

const KINDS: Record<OrderKind, { label: string; text: string }> = {
  case: { label: 'Phone case', text: 'Your whole pour across the back. Pick from over 30 phone models at checkout.' },
  print: { label: 'Art print', text: 'Matte paper, rolled and ready to frame.' },
  canvas: { label: 'Canvas', text: 'Stretched canvas, 1.25 in deep and ready to hang.' },
};

/** Width over height from a size like "14 × 11 in", turned to match the pour. */
function shapeOf(size: string, tall: boolean): number {
  const [a, b] = (size.match(/\d+(\.\d+)?/g) ?? ['4', '3']).map(Number);
  const wide = Math.max(a, b) / Math.min(a, b);
  return tall ? 1 / wide : wide;
}

/** "14 × 11 in" reads "11 × 14 in" for an upright pour. Same print, turned. */
const turned = (size: string) => size.replace(/^(\S+) × (\S+)/, '$2 × $1');

export const PrintModal: React.FC<PrintModalProps> = ({ open, caseEnabled, products, picture, sending, onPick, onClose }) => {
  const kinds = useMemo(() => (['case', 'print', 'canvas'] as OrderKind[]).filter(k => (k === 'case' ? caseEnabled : products.some(p => p.kind === k))), [caseEnabled, products]);
  const [kind, setKind] = useState<OrderKind>('case');
  const [sizeId, setSizeId] = useState('');
  const [tall, setTall] = useState(false);

  const active = kinds.includes(kind) ? kind : kinds[0];
  const sizes = products.filter(p => p.kind === active);
  const size = sizes.find(p => p.id === sizeId) ?? sizes[0];

  // Turn the preview the same way the pour is turned.
  useEffect(() => {
    if (!picture) return;
    const img = new Image();
    img.onload = () => setTall(img.naturalHeight > img.naturalWidth);
    img.src = picture;
  }, [picture]);

  if (!open || !active) return null;
  const price = active === 'case' ? CASE_PRICE : size.price;
  const art = picture ? { backgroundImage: `url("${picture}")` } : undefined;

  return (
    <div className="paywall-overlay" role="dialog" aria-modal="true" aria-labelledby="print-title">
      <div className="paywall-card order-card">
        <button className="paywall-close" onClick={onClose} aria-label="Close" disabled={Boolean(sending)}>
          <X size={18} />
        </button>

        <div className={`order-wall order-wall-${active}`} aria-hidden="true">
          {active === 'case'
            ? <div className="order-phone" style={art}><i /></div>
            : <div className={`order-frame order-frame-${active}`} style={{ aspectRatio: String(shapeOf(size.size, tall)), [tall ? 'height' : 'width']: tall ? '74%' : '72%' }}><span style={art} /></div>}
        </div>

        <div className="order-side">
          <h2 id="print-title" className="paywall-title">Order this pour</h2>
          <div className="order-kinds" role="group" aria-label="What to make">
            {kinds.map(k => <button key={k} type="button" aria-pressed={k === active} className={k === active ? 'active' : ''} disabled={Boolean(sending)} onClick={() => setKind(k)}>{KINDS[k].label}</button>)}
          </div>
          <p className="order-text">{KINDS[active].text}</p>

          {active !== 'case' && <div className="order-sizes" role="group" aria-label="Size">
            {sizes.map(item => (
              <button key={item.id} type="button" aria-pressed={item.id === size.id} className={item.id === size.id ? 'active' : ''} disabled={Boolean(sending)} onClick={() => setSizeId(item.id)}>
                <span>{tall ? turned(item.size) : item.size}</span><b>{money(item.price)}</b>
              </button>
            ))}
          </div>}

          <button type="button" className="paywall-cta" disabled={Boolean(sending)} onClick={() => onPick(active === 'case' ? 'case' : size.id)}>
            {sending ? <><Loader2 className="animate-spin" size={18} /> Sending your pour</> : `Go to checkout, ${money(price)}`}
          </button>
          <p className="print-note">Made to order. Ships to U.S. addresses only. The preview shows the idea; the crop and colors can shift a little in print.</p>
        </div>
      </div>
    </div>
  );
};
