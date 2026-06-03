"use client";

import {
  Check,
  Download,
  KeyRound,
  Moon,
  Paintbrush,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";

import { useFinance } from "@/components/finance-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { ACCENT_SWATCHES } from "@/lib/colors";
import { CURRENCY_OPTIONS } from "@/lib/currency";
import { parseBackup, serializeBackup } from "@/lib/finance/backup";
import type { FinanceSettings, ThemeMode } from "@/lib/finance/types";
import {
  DEFAULT_GEMINI_API_KEY,
  DEFAULT_RECEIPT_OCR_MODEL,
} from "@/lib/receipts/ocr-config";
import { cn } from "@/lib/utils";

const THEME_OPTIONS: Array<{
  icon: typeof Sun;
  label: string;
  value: ThemeMode;
}> = [
  { icon: Sun, label: "Light", value: "light" },
  { icon: Moon, label: "Dark", value: "dark" },
  { icon: Paintbrush, label: "System", value: "system" },
];

function GeminiKeyControls({
  savedKey,
  updateSettings,
}: {
  savedKey: string;
  updateSettings: (settings: Partial<FinanceSettings>) => Promise<void>;
}) {
  const [apiKeyDraft, setApiKeyDraft] = useState(savedKey);
  const hasSavedKey = Boolean(savedKey.trim());
  const hasDefaultKey = Boolean(DEFAULT_GEMINI_API_KEY.trim());

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="gemini-api-key">Gemini key</Label>
        <div className="flex gap-2">
          <Input
            autoComplete="off"
            id="gemini-api-key"
            onChange={(event) => setApiKeyDraft(event.target.value)}
            type="password"
            value={apiKeyDraft}
          />
          <Button
            disabled={apiKeyDraft.trim() === savedKey}
            onClick={() =>
              updateSettings({ receiptOcrApiKey: apiKeyDraft.trim() })
            }
            type="button"
          >
            <KeyRound aria-hidden="true" className="h-4 w-4" />
            Save
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
        <div className="flex min-w-0 items-center gap-3">
          <KeyRound aria-hidden="true" className="h-4 w-4 text-primary" />
          <div>
            <p className="text-sm font-medium">Gemini key</p>
            <p className="text-xs text-muted-foreground">
              {hasSavedKey
                ? "Saved locally"
                : hasDefaultKey
                  ? "Local test value set"
                  : "No key saved"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge>{hasSavedKey || hasDefaultKey ? "Ready" : "Missing"}</Badge>
          <Button
            disabled={!hasSavedKey}
            onClick={() => updateSettings({ receiptOcrApiKey: "" })}
            size="sm"
            type="button"
            variant="outline"
          >
            <Trash2 aria-hidden="true" className="h-4 w-4" />
            Clear
          </Button>
        </div>
      </div>
    </>
  );
}

function DataControls() {
  const { exportBackup, importBackup, wipeAll } = useFinance();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [wipeText, setWipeText] = useState("");

  function downloadBackup() {
    const backup = exportBackup();
    const blob = new Blob([serializeBackup(backup)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.download = `urdfi-backup-${backup.exportedAt.slice(0, 10)}.json`;
    anchor.href = url;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setStatus("Backup downloaded.");
  }

  async function onImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    event.target.value = "";

    if (!file) {
      return;
    }

    const result = parseBackup(await file.text());

    if (!result.ok) {
      setStatus(result.error);
      return;
    }

    if (
      !window.confirm(
        "Importing replaces ALL current data on this device. Continue?",
      )
    ) {
      return;
    }

    const outcome = await importBackup(result.backup);

    setStatus(
      outcome.ok ? "Backup imported." : (outcome.error ?? "Import failed."),
    );
  }

  async function onWipe() {
    await wipeAll();
    setWipeText("");
    setStatus("All local data wiped.");
  }

  return (
    <CardContent className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button onClick={downloadBackup} type="button" variant="outline">
          <Download aria-hidden="true" className="h-4 w-4" />
          Export JSON
        </Button>
        <Button
          onClick={() => fileInputRef.current?.click()}
          type="button"
          variant="outline"
        >
          <Upload aria-hidden="true" className="h-4 w-4" />
          Import JSON
        </Button>
        <input
          accept="application/json,.json"
          className="sr-only"
          onChange={onImportFile}
          ref={fileInputRef}
          type="file"
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Export is a full JSON backup (your Gemini key is never included). Import
        replaces all data on this device.
      </p>

      <div className="space-y-2 rounded-md border border-destructive/40 p-3">
        <Label htmlFor="wipe-confirm">Danger zone</Label>
        <p className="text-xs text-muted-foreground">
          Type WIPE to erase all local data. This cannot be undone.
        </p>
        <div className="flex gap-2">
          <Input
            autoComplete="off"
            id="wipe-confirm"
            onChange={(event) => setWipeText(event.target.value)}
            placeholder="WIPE"
            value={wipeText}
          />
          <Button
            disabled={wipeText.trim() !== "WIPE"}
            onClick={onWipe}
            type="button"
            variant="destructive"
          >
            <Trash2 aria-hidden="true" className="h-4 w-4" />
            Wipe all
          </Button>
        </div>
      </div>

      {status ? <Badge>{status}</Badge> : null}
    </CardContent>
  );
}

export default function SettingsPage() {
  const { settings, updateSettings } = useFinance();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold">Settings</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Local preferences for this device.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>Theme, accent, and currency.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label>Theme</Label>
              <div className="grid grid-cols-3 gap-2">
                {THEME_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  const active = settings.themeMode === option.value;

                  return (
                    <Button
                      aria-pressed={active}
                      key={option.value}
                      onClick={() =>
                        updateSettings({ themeMode: option.value })
                      }
                      type="button"
                      variant={active ? "default" : "outline"}
                    >
                      <Icon aria-hidden="true" className="h-4 w-4" />
                      {option.label}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="accent-color">Accent</Label>
              <div className="flex items-center gap-2">
                <Input
                  className="h-10 w-16 p-1"
                  id="accent-color"
                  onChange={(event) =>
                    updateSettings({ accentColor: event.target.value })
                  }
                  type="color"
                  value={settings.accentColor}
                />
                <div className="flex flex-wrap gap-1">
                  {ACCENT_SWATCHES.map((color) => (
                    <button
                      aria-label={`Use ${color}`}
                      className={cn(
                        "focus-ring grid h-8 w-8 place-items-center rounded-md border",
                        settings.accentColor === color && "ring-2 ring-ring",
                      )}
                      key={color}
                      onClick={() => updateSettings({ accentColor: color })}
                      style={{ backgroundColor: color }}
                      type="button"
                    >
                      {settings.accentColor === color ? (
                        <Check
                          aria-hidden="true"
                          className="h-4 w-4 text-white"
                        />
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="primary-currency">Primary currency</Label>
              <Select
                id="primary-currency"
                onChange={(event) =>
                  updateSettings({ primaryCurrency: event.target.value })
                }
                value={settings.primaryCurrency}
              >
                {CURRENCY_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Receipt OCR</CardTitle>
            <CardDescription>Provider defaults for receipt scan.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="ocr-model">Model</Label>
              <div className="flex gap-2">
                <Input
                  id="ocr-model"
                  onChange={(event) =>
                    updateSettings({ receiptOcrModel: event.target.value })
                  }
                  value={settings.receiptOcrModel}
                />
                <Button
                  onClick={() =>
                    updateSettings({
                      receiptOcrModel: DEFAULT_RECEIPT_OCR_MODEL,
                    })
                  }
                  type="button"
                  variant="outline"
                >
                  Reset
                </Button>
              </div>
            </div>

            <GeminiKeyControls
              key={settings.receiptOcrApiKey}
              savedKey={settings.receiptOcrApiKey}
              updateSettings={updateSettings}
            />
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Data</CardTitle>
            <CardDescription>Backup, import, and wipe controls.</CardDescription>
          </CardHeader>
          <DataControls />
        </Card>
      </div>
    </div>
  );
}
