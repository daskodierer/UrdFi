import {
  Banknote,
  BookOpen,
  Car,
  CircleDollarSign,
  CreditCard,
  Film,
  HeartPulse,
  Home,
  Landmark,
  PiggyBank,
  Plane,
  Receipt,
  ShoppingBag,
  Smartphone,
  Utensils,
  WalletCards,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

const ICONS = {
  banknote: Banknote,
  "book-open": BookOpen,
  car: Car,
  "circle-dollar-sign": CircleDollarSign,
  "credit-card": CreditCard,
  film: Film,
  "heart-pulse": HeartPulse,
  home: Home,
  landmark: Landmark,
  "piggy-bank": PiggyBank,
  plane: Plane,
  receipt: Receipt,
  "shopping-bag": ShoppingBag,
  smartphone: Smartphone,
  utensils: Utensils,
  wallet: WalletCards,
} satisfies Record<string, LucideIcon>;

export type AppIconName = keyof typeof ICONS;

export function AppIcon({
  className,
  name,
}: {
  className?: string;
  name: AppIconName | string;
}) {
  const Icon = ICONS[name as AppIconName] ?? CircleDollarSign;

  return <Icon aria-hidden="true" className={cn("h-4 w-4", className)} />;
}

export function IconBadge({
  className,
  color,
  icon,
}: {
  className?: string;
  color: string;
  icon: AppIconName | string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-white",
        className,
      )}
      style={{ backgroundColor: color }}
    >
      <AppIcon className="h-5 w-5" name={icon} />
    </span>
  );
}

