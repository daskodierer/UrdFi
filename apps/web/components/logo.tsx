import { cn } from "@/lib/utils";

export function UrdFiMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={cn("h-9 w-9 text-primary", className)}
      fill="none"
      viewBox="0 0 48 48"
    >
      <circle cx="24" cy="25" r="13" stroke="currentColor" strokeWidth="3" />
      <ellipse
        cx="24"
        cy="23"
        rx="11"
        ry="4.5"
        stroke="currentColor"
        strokeWidth="2.6"
      />
      <path
        d="M13 20c-4-2.5-6-6-6-10M24 12V5M35 20c4-2.5 6-6 6-10"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="2.6"
      />
      <path
        d="M24 25c-4 4-6 8-6 14M24 25c4 4 6 8 6 14M24 25v15"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="2.3"
      />
    </svg>
  );
}

export function UrdFiLogo() {
  return (
    <div className="flex items-center gap-3">
      <UrdFiMark />
      <div>
        <p className="text-base font-semibold leading-none">UrdFi</p>
        <p className="mt-1 text-xs text-muted-foreground">Local finance</p>
      </div>
    </div>
  );
}

