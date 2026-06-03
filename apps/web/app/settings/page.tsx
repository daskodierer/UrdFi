"use client";

import {
  Check,
  Clock,
  Download,
  KeyRound,
  Lock,
  Moon,
  Paintbrush,
  Shield,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import {
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";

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
import { DEFAULT_APP_LOCK_IDLE_TIMEOUT_MINUTES } from "@/lib/security/app-lock";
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

function AppLockControls() {
  const {
    disableAppLock,
    lockApp,
    setupAppLock,
    settings,
    updateAppLockIdleTimeout,
  } = useFinance();
  const enabled = Boolean(settings.appLock?.enabled);
  const savedIdleMinutes = String(
    settings.appLock?.idleTimeoutMinutes ??
      DEFAULT_APP_LOCK_IDLE_TIMEOUT_MINUTES,
  );
  const [passphrase, setPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [disablePassphrase, setDisablePassphrase] = useState("");
  const [idleMinutesDraft, setIdleMinutesDraft] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const idleMinutes = idleMinutesDraft ?? savedIdleMinutes;

  async function onEnable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);

    if (passphrase !== confirmPassphrase) {
      setStatus("Passphrases do not match.");
      return;
    }

    setIsSubmitting(true);
    const result = await setupAppLock({
      idleTimeoutMinutes: Number(idleMinutes),
      passphrase,
    });

    if (result.ok) {
      setPassphrase("");
      setConfirmPassphrase("");
      setIdleMinutesDraft(null);
      setStatus("App lock enabled.");
    } else {
      setStatus(result.error ?? "App lock could not be enabled.");
    }

    setIsSubmitting(false);
  }

  async function onDisable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);
    setIsSubmitting(true);

    const result = await disableAppLock({ passphrase: disablePassphrase });

    if (result.ok) {
      setDisablePassphrase("");
      setStatus("App lock disabled.");
    } else {
      setStatus(result.error ?? "App lock could not be disabled.");
    }

    setIsSubmitting(false);
  }

  async function onSaveIdleTimeout() {
    setStatus(null);
    await updateAppLockIdleTimeout(Number(idleMinutes));
    setIdleMinutesDraft(null);
    setStatus("Idle timeout saved.");
  }

  return (
    <CardContent className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
        <div className="flex min-w-0 items-center gap-3">
          <Shield aria-hidden="true" className="h-4 w-4 text-primary" />
          <div>
            <p className="text-sm font-medium">Passphrase lock</p>
            <p className="text-xs text-muted-foreground">
              {enabled
                ? `Auto-locks after ${settings.appLock?.idleTimeoutMinutes} minutes idle`
                : "Off for this browser"}
            </p>
          </div>
        </div>
        <Badge>{enabled ? "Enabled" : "Off"}</Badge>
      </div>

      {enabled ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <div className="space-y-2">
              <Label htmlFor="idle-timeout">
                <Clock aria-hidden="true" className="mr-2 inline h-4 w-4" />
                Idle timeout
              </Label>
              <Input
                id="idle-timeout"
                min={1}
                onChange={(event) => setIdleMinutesDraft(event.target.value)}
                type="number"
                value={idleMinutes}
              />
            </div>
            <Button
              className="self-end"
              onClick={onSaveIdleTimeout}
              type="button"
              variant="outline"
            >
              <Check aria-hidden="true" className="h-4 w-4" />
              Save
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={lockApp} type="button" variant="outline">
              <Lock aria-hidden="true" className="h-4 w-4" />
              Lock now
            </Button>
          </div>

          <form className="space-y-3" onSubmit={onDisable}>
            <div className="space-y-2">
              <Label htmlFor="disable-lock-passphrase">
                Current passphrase
              </Label>
              <Input
                autoComplete="current-password"
                id="disable-lock-passphrase"
                onChange={(event) =>
                  setDisablePassphrase(event.target.value)
                }
                type="password"
                value={disablePassphrase}
              />
            </div>
            <Button
              disabled={isSubmitting || disablePassphrase.trim().length === 0}
              type="submit"
              variant="destructive"
            >
              <Trash2 aria-hidden="true" className="h-4 w-4" />
              Disable lock
            </Button>
          </form>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={onEnable}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="new-lock-passphrase">Passphrase</Label>
              <Input
                autoComplete="new-password"
                id="new-lock-passphrase"
                onChange={(event) => setPassphrase(event.target.value)}
                type="password"
                value={passphrase}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-lock-passphrase">Confirm</Label>
              <Input
                autoComplete="new-password"
                id="confirm-lock-passphrase"
                onChange={(event) =>
                  setConfirmPassphrase(event.target.value)
                }
                type="password"
                value={confirmPassphrase}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <div className="space-y-2">
              <Label htmlFor="new-idle-timeout">Idle timeout</Label>
              <Input
                id="new-idle-timeout"
                min={1}
                onChange={(event) => setIdleMinutesDraft(event.target.value)}
                type="number"
                value={idleMinutes}
              />
            </div>
            <Button
              className="self-end"
              disabled={
                isSubmitting ||
                passphrase.trim().length === 0 ||
                confirmPassphrase.trim().length === 0
              }
              type="submit"
            >
              <KeyRound aria-hidden="true" className="h-4 w-4" />
              Enable
            </Button>
          </div>
        </form>
      )}

      <p className="text-xs text-muted-foreground">
        The passphrase is not recoverable. Wiping browser site data removes
        both the local lock and local records.
      </p>

      {status ? <Badge>{status}</Badge> : null}
    </CardContent>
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
            <CardTitle>App Lock</CardTitle>
            <CardDescription>
              Passphrase gate and idle lock for this browser.
            </CardDescription>
          </CardHeader>
          <AppLockControls />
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
