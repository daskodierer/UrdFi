"use client";

import {
  APP_LOCK_MIN_PASSPHRASE_LENGTH,
  assessPassphraseStrength,
} from "@/lib/security/app-lock";
import { cn } from "@/lib/utils";

// A lightweight guidance line under a new-passphrase input. The length floor is
// the actual gate (enforced in setup); this only nudges toward a stronger
// choice.
export function PassphraseStrengthHint({ passphrase }: { passphrase: string }) {
  if (passphrase.length === 0) {
    return null;
  }

  const strength = assessPassphraseStrength(passphrase);
  const tone = !strength.meetsMinimum
    ? "text-destructive"
    : strength.score >= 2
      ? "text-primary"
      : "text-muted-foreground";

  return (
    <p className={cn("text-xs", tone)}>
      Strength: {strength.label}
      {strength.meetsMinimum
        ? null
        : ` (use at least ${APP_LOCK_MIN_PASSPHRASE_LENGTH} characters)`}
    </p>
  );
}
