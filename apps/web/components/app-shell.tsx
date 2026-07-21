"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChartPie,
  Home,
  LayoutGrid,
  Lock,
  PiggyBank,
  ReceiptText,
  Settings,
  Split,
  Tags,
  Users,
  WalletCards,
} from "lucide-react";
import type { ReactNode } from "react";

import { AppLockScreen } from "@/components/app-lock-screen";
import { AppSecuritySetupScreen } from "@/components/app-security-setup-screen";
import { FirstRunWizard } from "@/components/first-run-wizard";
import { useFinance } from "@/components/finance-provider";
import { UrdFiLogo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const DESKTOP_NAV = [
  { href: "/", icon: Home, label: "Home" },
  { href: "/sources", icon: WalletCards, label: "Sources" },
  { href: "/categories", icon: Tags, label: "Categories" },
  { href: "/transactions", icon: ReceiptText, label: "Transactions" },
  { href: "/people", icon: Users, label: "People" },
  { href: "/cover", icon: Split, label: "Cover" },
  { href: "/budgets", icon: PiggyBank, label: "Budgets" },
  { href: "/reports", icon: ChartPie, label: "Reports" },
  { href: "/settings", icon: Settings, label: "Settings" },
] as const;

const MOBILE_NAV = [
  { href: "/", icon: Home, label: "Home" },
  { href: "/transactions", icon: ReceiptText, label: "Transactions" },
  { href: "/cover", icon: Split, label: "Cover" },
  { href: "/budgets", icon: PiggyBank, label: "Budgets" },
  { href: "/settings", icon: LayoutGrid, label: "More" },
] as const;

function isActive(pathname: string, href: string) {
  if (href === "/") {
    return pathname === "/";
  }

  return pathname.startsWith(href);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const {
    error,
    isAppLockEnabled,
    isAppLocked,
    isSecuritySetupRequired,
    lockApp,
  } = useFinance();
  const content = isSecuritySetupRequired ? (
    <AppSecuritySetupScreen />
  ) : isAppLocked ? (
    <AppLockScreen />
  ) : (
    children
  );

  return (
    <>
      <div className="min-h-screen lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-screen border-r bg-card/70 lg:block">
          <div className="p-5">
            <UrdFiLogo />
          </div>
          <nav className="grid gap-1 px-3">
            {DESKTOP_NAV.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;

              return (
                <Link
                  className={cn(
                    "focus-ring flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                    active && "bg-primary/10 text-primary",
                  )}
                  href={item.href}
                  key={item.href}
                >
                  <Icon aria-hidden="true" className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          {isAppLockEnabled && !isAppLocked ? (
            <div className="mt-4 px-3">
              <Button
                className="w-full justify-start"
                onClick={lockApp}
                type="button"
                variant="outline"
              >
                <Lock aria-hidden="true" className="h-4 w-4" />
                Lock
              </Button>
            </div>
          ) : null}
        </aside>

        <div className="min-w-0 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
          <header className="sticky top-0 z-30 border-b bg-background/88 px-4 py-3 backdrop-blur lg:hidden">
            <div className="flex items-center justify-between gap-3">
              <UrdFiLogo />
              {isAppLockEnabled && !isAppLocked ? (
                <Button
                  aria-label="Lock UrdFi"
                  onClick={lockApp}
                  size="icon"
                  type="button"
                  variant="outline"
                >
                  <Lock aria-hidden="true" className="h-4 w-4" />
                </Button>
              ) : null}
            </div>
          </header>
          <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
            {error ? (
              <div
                className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
                role="alert"
              >
                {error}
              </div>
            ) : null}
            {content}
          </main>
        </div>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-card/94 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {MOBILE_NAV.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;

          return (
            <Link
              className={cn(
                "focus-ring flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground",
                active && "text-primary",
              )}
              href={item.href}
              key={item.href}
            >
              <Icon aria-hidden="true" className="h-5 w-5" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {isAppLocked || isSecuritySetupRequired ? null : <FirstRunWizard />}
    </>
  );
}
