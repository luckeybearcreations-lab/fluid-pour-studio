import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Use | Lucky Bear Fluid Studio",
  description: "Terms for using Fluid Pour Studio, Fluid Studio Pro, and ordering phone cases, art prints and canvases made from your pours.",
  alternates: { canonical: "/terms" },
  openGraph: { url: "https://fluidpour.shopluckybears.com/terms", title: "Terms of Use | Lucky Bear Fluid Studio" },
};

export default function TermsPage() {
  return (
    <main className="legal-page">
      <article>
        <a href="/">← Back to the studio</a>
        <h1>Terms of Use</h1>
        <p className="legal-meta">Lucky Bear Fluid Studio · Luckey Bear Creations LLC, Minot, North Dakota · Last updated December 16, 2026</p>

        <h2>Using the app</h2>
        <p>Fluid Studio is a digital paint-pouring studio. Pouring, tilting, spinning, undo and redo are free, along with up to 3 saved pours and shareable clips. By using the app you agree to these terms.</p>

        <h2>Your artwork</h2>
        <p>The artwork you make is yours. You may use, print, share and sell it. We claim no rights in it.</p>

        <h2>Fluid Studio Pro</h2>
        <ul>
          <li>On the website, Pro is a subscription billed at $4.99 per month through Stripe until you cancel.</li>
          <li>In the Android app from Google Play, Pro is a one-time purchase through Google Play. It is not a subscription, and it restores on any phone signed in to the Google account that bought it. Refunds for Google Play purchases follow Google Play's refund policy.</li>
          <li>Pro adds unlimited saved pours in your gallery, PNG export at 1×, 2× and 4×, and keeping the artwork inside project files.</li>
          <li>A website subscription is tied to the browser you subscribe in. It does not currently carry over to other devices or to the Android app.</li>
          <li>You can cancel a website subscription at any time from the <a href="https://billing.stripe.com/p/login/5kQfZi6IAdrPfdFchu1sQ00">subscription page</a> (enter the email you subscribed with), or by emailing <a href="mailto:luckeybearcreations@gmail.com">luckeybearcreations@gmail.com</a>. Pro stays active until the end of the period you have paid for.</li>
          <li>If something went wrong with a charge, email us and we will sort it out.</li>
        </ul>

        <h2>Phone cases (website only)</h2>
        <ul>
          <li>Phone cases are printed to order with the pour you send from the app, by our print partner, and shipped to US addresses only. The price and shipping are shown at checkout.</li>
          <li>Pick your exact phone model at checkout. If your phone is not listed, choose Other and we will email you before anything is printed.</li>
          <li>Because each case is made just for you, we cannot take returns for a change of mind. If your case arrives damaged, misprinted or for the wrong phone model, email us within 30 days of delivery with a photo and we will replace it free.</li>
          <li>Colors on a printed case can look a little different from your screen.</li>
          <li>Printing usually takes a few business days, plus shipping time. Questions about an order: <a href="mailto:luckeybearcreations@gmail.com">luckeybearcreations@gmail.com</a>.</li>
        </ul>

        <h2>Art prints and canvases (website only)</h2>
        <ul>
          <li>Matte art prints and stretched canvases are printed to order with the pour you send from the app, by our print partner, and shipped to US addresses only. The size and price are shown in the app and at checkout.</li>
          <li>Because each print and canvas is made just for you, we cannot take returns for a change of mind. If yours arrives damaged or misprinted, email us within 30 days of delivery with a photo and we will replace it free.</li>
          <li>Colors on paper and canvas can look a little different from your screen, and the pour may be cropped slightly to fit the size you pick.</li>
          <li>Printing usually takes a few business days, plus shipping time. Questions about an order: <a href="mailto:luckeybearcreations@gmail.com">luckeybearcreations@gmail.com</a>.</li>
        </ul>

        <h2>Saved work</h2>
        <p>Saved pours, recipes and settings are stored on your device. Clearing your browser or app data deletes them, and we cannot recover them. Download a project file or export an image to keep a copy.</p>

        <h2>The app is provided as is</h2>
        <p>We work to keep Fluid Studio running well, but it is provided without warranties, and we are not liable for lost artwork or other losses from using it, to the extent the law allows.</p>

        <h2>Changes</h2>
        <p>We may update the app and these terms. The current terms are always on this page.</p>

        <h2>Contact</h2>
        <p>Luckey Bear Creations LLC · <a href="mailto:luckeybearcreations@gmail.com">luckeybearcreations@gmail.com</a></p>
      </article>
    </main>
  );
}
