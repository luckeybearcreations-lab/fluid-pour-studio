/**
 * WelcomeModal: what the app is, how to pour, and a friendly ask for a review.
 *
 * Shown once on first launch (AppLayout, WELCOME_SCREEN_KEY) and again from
 * Tips. The review button opens the app's Google Play page: inside the Play app
 * through the Play Store itself, in an Android browser through the Play web
 * page. Elsewhere (iPhone, desktop) there is no Play page to review on, so the
 * review ask is left out. The Play app never mentions website orders.
 */

import React from 'react';
import { X, Star } from 'lucide-react';

const PLAY_PACKAGE = 'com.luckybearcreations.fluidstudio';
export const PLAY_WEB_URL = `https://play.google.com/store/apps/details?id=${PLAY_PACKAGE}`;
// Opens the Play Store app directly; Chrome hands market:// links to Android.
const PLAY_STORE_URL = `market://details?id=${PLAY_PACKAGE}`;

/** True when a Google Play review is possible from this device. */
function canReviewOnPlay(playApp: boolean): boolean {
  if (playApp) return true;
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent);
}

/** Opens the app's Google Play page so the visitor can leave a review. */
function openPlayReview(playApp: boolean) {
  const insideApp = playApp || (typeof document !== 'undefined' && document.referrer.startsWith('android-app://'));
  if (insideApp) window.location.href = PLAY_STORE_URL;
  else window.open(PLAY_WEB_URL, '_blank', 'noopener');
}

interface WelcomeModalProps {
  open: boolean;
  /** True inside the Android app from Google Play. */
  playApp: boolean;
  /** True on phones and tablets, where paints sit behind the Mix button. */
  narrow: boolean;
  /** What a pour can be ordered on, like "a phone case for $37". Null hides the line. */
  orders: string | null;
  onClose: () => void;
}

export const WelcomeModal: React.FC<WelcomeModalProps> = ({ open, playApp, narrow, orders, onClose }) => {
  if (!open) return null;
  const review = canReviewOnPlay(playApp);

  return (
    <div className="paywall-overlay" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="paywall-card welcome-card">
        <button className="paywall-close" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>

        <div className="welcome-art"><img src="/samples/pour-8.jpg" alt="A finished pour: purple and blue paint with teal and orange cells" /></div>

        <div className="welcome-body">
          <h2 id="welcome-title" className="paywall-title">Pour paint. Skip the mess.</h2>
          <p className="paywall-desc">Fluid Pour Studio moves like real acrylic. Pouring is free, with no account and no ads.</p>

          <ol className="welcome-steps">
            <li><b>Fill your cup.</b> {narrow ? 'Tap Mix and pick' : 'On the left, pick'} up to five colors.</li>
            <li><b>Pour.</b> Hold and drag on the canvas.</li>
            <li><b>Tilt or spin.</b> Stretch the paint until cells open up.</li>
          </ol>

          <button className="paywall-cta" onClick={onClose}>Start pouring</button>

          {orders && !playApp && <p className="welcome-orders">Like how it turned out? Put it on {orders}.</p>}

          {review && (
            <div className="welcome-review">
              <p>I'm a small business and this app is brand new. If you're enjoying it, a quick review on Google Play helps a lot. I read every one.</p>
              <button type="button" className="welcome-review-button" onClick={() => openPlayReview(playApp)}>
                <Star size={16} /> Leave a review
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
