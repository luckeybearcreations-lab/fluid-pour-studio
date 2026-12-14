/**
 * PrintModal: pick a print or canvas size for the current pour (worker/print.ts).
 *
 * The sizes and prices come from /api/print/config, so only sizes with a
 * Stripe payment link show. Picking one sends the pour to checkout.
 */

import React from 'react';
import { X, Loader2 } from 'lucide-react';

export interface PrintProduct { id: string; kind: 'print' | 'canvas'; size: string; price: number }

interface PrintModalProps {
  open: boolean;
  products: PrintProduct[];
  /** The size being sent to checkout, if any. */
  sending: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
}

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

const GROUPS: { kind: PrintProduct['kind']; title: string; text: string }[] = [
  { kind: 'print', title: 'Matte art print', text: 'Rolled matte paper, made to order.' },
  { kind: 'canvas', title: 'Stretched canvas', text: '1.25 in deep, ready to hang.' },
];

export const PrintModal: React.FC<PrintModalProps> = ({ open, products, sending, onPick, onClose }) => {
  if (!open) return null;
  return (
    <div className="paywall-overlay" role="dialog" aria-modal="true" aria-labelledby="print-title">
      <div className="paywall-card print-card">
        <button className="paywall-close" onClick={onClose} aria-label="Close" disabled={Boolean(sending)}>
          <X size={18} />
        </button>
        <h2 id="print-title" className="paywall-title">Print this pour</h2>
        <p className="paywall-desc">Pick a size. Your pour goes to checkout, then it is printed and shipped to you.</p>
        {GROUPS.map(group => {
          const items = products.filter(p => p.kind === group.kind);
          if (items.length === 0) return null;
          return (
            <section key={group.kind} className="print-group">
              <h3>{group.title}</h3>
              <p>{group.text}</p>
              <div className="print-options">
                {items.map(item => (
                  <button key={item.id} type="button" className="print-option" disabled={Boolean(sending)} onClick={() => onPick(item.id)}>
                    <span>{item.size}</span>
                    <b>{sending === item.id ? <Loader2 className="animate-spin" size={16} /> : money(item.price)}</b>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
        <p className="print-note">Ships to the U.S. only. Colors may look a little different in print than on screen.</p>
      </div>
    </div>
  );
};
