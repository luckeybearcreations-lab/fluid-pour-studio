import type { Metadata } from "next";
import "@fontsource/manrope/400.css";
import "@fontsource/manrope/500.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/dm-mono/400.css";
import "@fontsource/dm-mono/500.css";
import "@fontsource/playfair-display/600.css";
import "@fontsource/playfair-display/600-italic.css";
import "@/index.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://fluidpour.shopluckybears.com"),
  alternates: { canonical: "/" },
  title: "Fluid Pour Studio: Acrylic Pour Painting App | Lucky Bear",
  description:
    "Free acrylic pour painting on your phone or computer. Flip cup, Dutch pour, ring pour and cells. No account. Order your pour on a phone case, print or canvas.",
  robots: { index: true, follow: true },
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon-192.png", apple: "/icon-192.png" },
  openGraph: {
    title: "Fluid Pour Studio: Lucky Bear",
    description: "Pour, tilt and spin real-feeling acrylic paint on your phone. Free, no ads, no account.",
    type: "website",
    url: "https://fluidpour.shopluckybears.com/",
    images: ["https://fluidpour.shopluckybears.com/og-v2.jpg"],
  },
  twitter: {
    card: "summary_large_image",
    images: ["https://fluidpour.shopluckybears.com/og-v2.jpg"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        <section className="sr-only" aria-label="About Fluid Pour Studio">
          <h2>What is Fluid Pour Studio?</h2>
          <p>A free acrylic pour painting app for your phone or computer. Try flip cup, Dutch pour, ring pour and cells, then tilt and spin the canvas. No mess, no ads, no account. <a href="https://play.google.com/store/apps/details?id=com.luckybearcreations.fluidstudio">Get it on Google Play</a>.</p>
          <p>Made by Lucky Bear Creations LLC in Minot, North Dakota. More from the Lucky Bear family: <a href="https://shopluckybears.com">shopluckybears.com</a> and <a href="https://luckybeartap.com">luckybeartap.com</a>.</p>
        </section>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "SoftwareApplication",
              name: "Fluid Pour Studio",
              url: "https://fluidpour.shopluckybears.com/",
              applicationCategory: "DesignApplication",
              operatingSystem: "Web browser, Android",
              description:
                "Free acrylic pour painting on your phone or computer. Flip cup, Dutch pour, ring pour and cells, with tilt and spin. No mess, no ads, no account.",
              installUrl: "https://play.google.com/store/apps/details?id=com.luckybearcreations.fluidstudio",
              publisher: { "@type": "Organization", name: "Lucky Bear Creations LLC", url: "https://www.shopluckybears.com/" },
              offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
            }),
          }}
        />
      </body>
    </html>
  );
}
