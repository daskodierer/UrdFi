"use client";

import { KeyRound, Landmark, Sparkles } from "lucide-react";
import { FormEvent, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PassphraseStrengthHint } from "@/components/passphrase-strength-hint";
import { Select } from "@/components/ui/select";
import { CURRENCY_OPTIONS, parseAmount } from "@/lib/currency";
import {
  SOURCE_ICON_OPTIONS,
  SOURCE_TYPE_OPTIONS,
} from "@/lib/finance/defaults";
import type { SourceIcon, SourceInput, SourceType } from "@/lib/finance/types";
import { useFinance } from "@/components/finance-provider";
import {
  APP_LOCK_MIN_PASSPHRASE_LENGTH,
  DEFAULT_APP_LOCK_IDLE_TIMEOUT_MINUTES,
} from "@/lib/security/app-lock";

const DEFAULT_SOURCE_COLOR = "#0f766e";

export function FirstRunWizard() {
  const { isFirstRun, isLoading, setupFirstRun, settings } = useFinance();
  const [currency, setCurrency] = useState(settings.primaryCurrency);
  const [sourceName, setSourceName] = useState("");
  const [sourceType, setSourceType] = useState<SourceType>("bank");
  const [sourceIcon, setSourceIcon] = useState<SourceIcon>("landmark");
  const [openingBalance, setOpeningBalance] = useState("0");
  const [passphrase, setPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [idleMinutes, setIdleMinutes] = useState(
    String(DEFAULT_APP_LOCK_IDLE_TIMEOUT_MINUTES),
  );
  const [status, setStatus] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const canSubmit = useMemo(
    () =>
      sourceName.trim().length > 0 &&
      currency.trim().length === 3 &&
      passphrase.trim().length >= APP_LOCK_MIN_PASSPHRASE_LENGTH &&
      confirmPassphrase.trim().length > 0,
    [confirmPassphrase, currency, passphrase, sourceName],
  );

  if (isLoading || !isFirstRun) {
    return null;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canSubmit) {
      return;
    }

    if (passphrase !== confirmPassphrase) {
      setStatus("Passphrases do not match.");
      return;
    }

    const source: SourceInput = {
      archived: false,
      color: DEFAULT_SOURCE_COLOR,
      creditLimit: sourceType === "credit-card" ? 0 : null,
      currency,
      icon: sourceIcon,
      name: sourceName.trim(),
      notes: "",
      openingBalance: parseAmount(openingBalance),
      type: sourceType,
    };

    setIsSaving(true);
    setStatus(null);
    const result = await setupFirstRun({
      idleTimeoutMinutes: Number(idleMinutes),
      passphrase,
      primaryCurrency: currency,
      source,
    });

    if (!result.ok) {
      setStatus(result.error ?? "Setup failed.");
    }

    setIsSaving(false);
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-background/92 backdrop-blur">
      <div className="flex min-h-full items-center justify-center p-4">
        <form
          className="w-full max-w-xl rounded-lg border bg-card p-6 shadow-lg"
          onSubmit={onSubmit}
        >
          <div className="flex items-start gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Sparkles aria-hidden="true" className="h-5 w-5" />
            </span>
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold">Set up UrdFi</h1>
              <p className="text-sm leading-6 text-muted-foreground">
                Choose a primary currency, create the first source, and secure
                local records.
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="primary-currency">Primary currency</Label>
              <Select
                id="primary-currency"
                onChange={(event) => setCurrency(event.target.value)}
                value={currency}
              >
                {CURRENCY_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="source-type">Source type</Label>
              <Select
                id="source-type"
                onChange={(event) =>
                  setSourceType(event.target.value as SourceType)
                }
                value={sourceType}
              >
                {SOURCE_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="source-name">Source name</Label>
              <Input
                autoFocus
                id="source-name"
                onChange={(event) => setSourceName(event.target.value)}
                placeholder="Everyday account"
                value={sourceName}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="opening-balance">Opening balance</Label>
              <Input
                id="opening-balance"
                inputMode="decimal"
                onChange={(event) => setOpeningBalance(event.target.value)}
                value={openingBalance}
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="source-icon">Icon</Label>
              <Select
                id="source-icon"
                onChange={(event) =>
                  setSourceIcon(event.target.value as SourceIcon)
                }
                value={sourceIcon}
              >
                {SOURCE_ICON_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="mt-6 space-y-4 rounded-md border p-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <KeyRound aria-hidden="true" className="h-4 w-4 text-primary" />
              Passphrase lock
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="first-run-passphrase">Passphrase</Label>
                <Input
                  autoComplete="new-password"
                  id="first-run-passphrase"
                  onChange={(event) => setPassphrase(event.target.value)}
                  type="password"
                  value={passphrase}
                />
                <PassphraseStrengthHint passphrase={passphrase} />
              </div>

              <div className="space-y-2">
                <Label htmlFor="first-run-confirm">Confirm</Label>
                <Input
                  autoComplete="new-password"
                  id="first-run-confirm"
                  onChange={(event) => setConfirmPassphrase(event.target.value)}
                  type="password"
                  value={confirmPassphrase}
                />
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="first-run-idle-timeout">Idle timeout</Label>
                <Input
                  id="first-run-idle-timeout"
                  min={1}
                  onChange={(event) => setIdleMinutes(event.target.value)}
                  type="number"
                  value={idleMinutes}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Forgotten passphrases cannot be recovered except from a backup you
              can decrypt.
            </p>
          </div>

          <div className="mt-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Landmark aria-hidden="true" className="h-4 w-4" />
              <span>Starter categories will be added.</span>
            </div>
            <Button disabled={!canSubmit || isSaving} type="submit">
              Continue
            </Button>
          </div>
          {status ? (
            <p className="mt-3 text-sm text-destructive">{status}</p>
          ) : null}
        </form>
      </div>
    </div>
  );
}
