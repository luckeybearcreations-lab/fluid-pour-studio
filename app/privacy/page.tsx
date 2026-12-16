import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy | Lucky Bear Fluid Studio",
  description: "How Fluid Pour Studio handles your pours, phone case, print and canvas orders, and Pro payments. No accounts, no ads, no tracking.",
  alternates: { canonical: "/privacy" },
  openGraph: { url: "https://fluidpour.shopluckybears.com/privacy", title: "Privacy Policy | Lucky Bear Fluid Studio" },
};

export default function PrivacyPage() {
  return (
    <main className="legal-page">
      <article>
        <a href="/">← Back to the studio</a>
        <h1>Privacy Policy</h1>
        <p className="legal-meta">Lucky Bear Fluid Studio · Luckey Bear Creations LLC, Minot, North Dakota · Last updated December 16, 2026</p>

        <h2>The short version</h2>
        <p>Fluid Studio has no accounts, no ads and no tracking or analytics. Your artwork stays on your device unless you choose to download or share it, or you order a phone case, art print or canvas with it.</p>

        <h2>What stays on your device</h2>
        <ul>
          <li>Saved pours in your gallery, your recipes, and your studio settings are stored in your browser's storage on your device. We cannot see them.</li>
          <li>Project files and exported images are downloaded to your device. They are not sent to us.</li>
          <li>Clearing your browser or app data removes them.</li>
        </ul>

        <h2>Phone case orders (website only)</h2>
        <p>If you tap Phone case, the app sends a picture of your current pour to our server so it can be printed. It is stored with a random order number and is not linked to your name until you pay.</p>
        <p>Checkout is handled by Stripe, which collects your name, email, shipping address, phone model and payment details. We see your name, email, shipping address and phone model so we can fill the order. We send the picture, your phone model and your shipping address to our print partner, Printify, which makes and ships the case. See <a href="https://printify.com/privacy-policy/" rel="noopener noreferrer">Printify's privacy policy</a>.</p>
        <p>We delete the pour picture from our server within 90 days of the order. To have it deleted sooner, email us with your order number. The phone case option is not offered in the Android app from Google Play.</p>

        <h2>Print and canvas orders (website only)</h2>
        <p>If you tap Print and pick a size, the app sends a picture of your current pour to our server so it can be printed. Like a phone case picture, it is stored with a random order number and is not linked to your name until you pay.</p>
        <p>Checkout is handled by Stripe, which collects your name, email, shipping address and payment details. We see your name, email, shipping address and the size you picked so we can fill the order. We send the picture, the size and your shipping address to our print partner, Printify, which makes and ships the print or canvas. See <a href="https://printify.com/privacy-policy/" rel="noopener noreferrer">Printify's privacy policy</a>.</p>
        <p>We delete the pour picture from our server within 90 days of the order. To have it deleted sooner, email us with your order number. Prints and canvases are not offered in the Android app from Google Play.</p>

        <h2>Payments</h2>
        <p>Fluid Studio Pro is sold through Stripe. Stripe collects your payment details and email address to process the subscription; we never see your card number. We can see your subscription status, your email address and your payment history in our Stripe account. See <a href="https://stripe.com/privacy" rel="noopener noreferrer">Stripe's privacy policy</a>.</p>
        <p>In the Android app from Google Play, Pro is sold through Google Play instead. Google processes the payment; we receive a purchase reference so the app can confirm it with Google, and we never see your card. See <a href="https://policies.google.com/privacy" rel="noopener noreferrer">Google's privacy policy</a>.</p>
        <p>After you subscribe or buy, the app stores one cookie, <code>lbfs_pro</code>, that holds a signed reference to your subscription or purchase so the app knows Pro is active. It is not used for advertising or tracking.</p>

        <h2>Hosting</h2>
        <p>The app is served through Cloudflare. Like any web host, Cloudflare processes technical information such as your IP address and browser type to deliver the app and protect it from abuse.</p>

        <h2>Children</h2>
        <p>Fluid Studio is a general-audience art app. We do not knowingly collect personal information from children. Purchases must be made by an adult.</p>

        <h2>Your choices</h2>
        <ul>
          <li>To delete your saved pours and settings, clear the app's data in your browser or device settings.</li>
          <li>To cancel Pro, use the <a href="https://billing.stripe.com/p/login/5kQfZi6IAdrPfdFchu1sQ00">subscription page</a>. To ask what we hold about your subscription, or to have it deleted, email us.</li>
        </ul>

        <h2>Changes</h2>
        <p>If this policy changes, the new version will be posted on this page with a new date.</p>

        <h2>Contact</h2>
        <p>Luckey Bear Creations LLC · <a href="mailto:luckeybearcreations@gmail.com">luckeybearcreations@gmail.com</a></p>
      </article>
    </main>
  );
}
