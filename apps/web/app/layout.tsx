import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { AppShell } from "@/components/app-shell";
import { FinanceProvider } from "@/components/finance-provider";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import "./globals.css";

export const metadata: Metadata = {
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "UrdFi",
  },
  applicationName: "UrdFi",
  description: "Offline-first personal finance tracking.",
  icons: {
    apple: "/icons/urdfi-192.png",
  },
  manifest: "/manifest.webmanifest",
  title: {
    default: "UrdFi",
    template: "%s | UrdFi",
  },
};

export const viewport: Viewport = {
  // No maximumScale: capping it blocks pinch-zoom (WCAG 1.4.4).
  initialScale: 1,
  themeColor: "#0f766e",
  // Opt into the display cutout / gesture-bar area so safe-area insets resolve;
  // the fixed bottom nav pads for them.
  viewportFit: "cover",
  width: "device-width",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <FinanceProvider>
          <ServiceWorkerRegister />
          <AppShell>{children}</AppShell>
        </FinanceProvider>
      </body>
    </html>
  );
}

