import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CSHighlite · CS2 highlights from your FACEIT matches",
  description: "Sign in with FACEIT and get your aces, clutches and multi-kills cut into clips and Highlite Reels.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
