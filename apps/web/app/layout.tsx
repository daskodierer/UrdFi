import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { AppShell } from "@/components/app-shell";
import { FinanceProvider } from "@/components/finance-provider";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import "./globals.css";

export const metadata: Metadata = {
  applicationName: "UrdFi",
  description: "Offline-first personal finance tracking.",
  manifest: "/manifest.webmanifest",
  title: {
    default: "UrdFi",
    template: "%s | UrdFi",
  },
};

export const viewport: Viewport = {
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#0f766e",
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

