"use client";

import { Landmark, Sparkles } from "lucide-react";
import { FormEvent, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { CURRENCY_OPTIONS, parseAmount } from "@/lib/currency";
import {
  SOURCE_ICON_OPTIONS,
  SOURCE_TYPE_OPTIONS,
} from "@/lib/finance/defaults";
import type { SourceIcon, SourceInput, SourceType } from "@/lib/finance/types";
import { useFinance } from "@/components/finance-provider";

const DEFAULT_SOURCE_COLOR = "#0f766e";

export function FirstRunWizard() {
  const { isFirstRun, isLoading, setupFirstRun, settings } = useFinance();
  const [currency, setCurrency] = useState(settings.primaryCurrency);
  const [sourceName, setSourceName] = useState("");
  const [sourceType, setSourceType] = useState<SourceType>("bank");
  const [sourceIcon, setSourceIcon] = useState<SourceIcon>("landmark");
  const [openingBalance, setOpeningBalance] = useState("0");
  const [isSaving, setIsSaving] = useState(false);

  const canSubmit = useMemo(
    () => sourceName.trim().length > 0 && currency.trim().length === 3,
    [currency, sourceName],
  );

  if (isLoading || !isFirstRun) {
    return null;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canSubmit) {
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
    await setupFirstRun({
      primaryCurrency: currency,
      source,
    });
    setIsSaving(false);
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-background/92 p-4 backdrop-blur">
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
              Choose a primary currency and create the first source.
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

        <div className="mt-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Landmark aria-hidden="true" className="h-4 w-4" />
            <span>Starter categories will be added.</span>
          </div>
          <Button disabled={!canSubmit || isSaving} type="submit">
            Continue
          </Button>
        </div>
      </form>
    </div>
  );
}

