import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Wealth OS", template: "%s – Wealth OS" },
  description: "Asmeninio turto ir investicijų apskaita",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Wealth OS", statusBarStyle: "black" },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#0b0b0d",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="lt">
      <body>
        <div className="glow relative isolate min-h-dvh overflow-clip">
          {children}
        </div>
        <Toaster theme="dark" position="top-center" />
      </body>
    </html>
  );
}
