import { cn } from "@/lib/utils";

type EmptyStateProps = {
  action?: React.ReactNode;
  className?: string;
  title: string;
};

export function EmptyState({ action, className, title }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex min-h-48 flex-col items-center justify-center gap-4 rounded-lg border border-dashed p-6 text-center",
        className,
      )}
    >
      <svg
        aria-hidden="true"
        className="h-16 w-16 text-primary"
        fill="none"
        viewBox="0 0 80 80"
      >
        <circle cx="40" cy="43" r="22" stroke="currentColor" strokeWidth="3" />
        <ellipse
          cx="40"
          cy="38"
          rx="18"
          ry="7"
          stroke="currentColor"
          strokeWidth="3"
        />
        <path
          d="M21 35c-7-4-11-9-11-17M40 21V8M59 35c7-4 11-9 11-17M40 45c-8 8-11 15-11 26M40 45c8 8 11 15 11 26M40 45v27"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="3"
        />
      </svg>
      <div className="space-y-3">
        <p className="text-sm font-medium">{title}</p>
        {action}
      </div>
    </div>
  );
}

