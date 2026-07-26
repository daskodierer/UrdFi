"use client";

import {
  Check,
  Clock,
  Download,
  Fingerprint,
  FolderOpen,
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
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";

import { useFinance } from "@/components/finance-provider";
import { PassphraseStrengthHint } from "@/components/passphrase-strength-hint";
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
import {
  AUTO_BACKUP_FILE_NAME,
  isAutoBackupSupported,
  pickAutoBackupDirectory,
  serializeAutoBackup,
  writeAutoBackupFile,
  type AutoBackupFormat,
} from "@/lib/finance/auto-backup";
import { parseBackup, serializeBackup } from "@/lib/finance/backup";
import {
  createEncryptedBackup,
  decryptEncryptedBackup,
  parseEncryptedBackup,
  serializeEncryptedBackup,
} from "@/lib/finance/encrypted-backup";
import {
  TRANSACTION_CSV_FIELDS,
  buildTransactionsFromCsv,
  guessTransactionCsvMapping,
  parseCsv,
  serializeTransactionsCsv,
  type TransactionCsvField,
  type TransactionCsvMapping,
} from "@/lib/finance/transaction-csv";
import type { FinanceSettings, ThemeMode } from "@/lib/finance/types";
import {
  clearAutoBackupDirectory,
  encryptBackupWithActiveKey,
  saveAutoBackupDirectory,
} from "@/lib/finance/indexed-db";
import {
  DEFAULT_GEMINI_API_KEY,
  DEFAULT_RECEIPT_OCR_MODEL,
} from "@/lib/receipts/ocr-config";
import {
  APP_LOCK_MIN_PASSPHRASE_LENGTH,
  DEFAULT_APP_LOCK_IDLE_TIMEOUT_MINUTES,
  isWebAuthnUnlockSupported,
} from "@/lib/security/app-lock";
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
    clearWebAuthnUnlock,
    lockApp,
    setupAppLock,
    setupWebAuthnUnlock,
    settings,
    updateAppLockIdleTimeout,
  } = useFinance();
  const enabled = Boolean(settings.appLock?.enabled);
  const biometricEnabled = Boolean(settings.appLock?.webAuthn);
  const savedIdleMinutes = String(
    settings.appLock?.idleTimeoutMinutes ??
      DEFAULT_APP_LOCK_IDLE_TIMEOUT_MINUTES,
  );
  const [passphrase, setPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [biometricPassphrase, setBiometricPassphrase] = useState("");
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [idleMinutesDraft, setIdleMinutesDraft] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const idleMinutes = idleMinutesDraft ?? savedIdleMinutes;

  useEffect(() => {
    let active = true;

    // The probe swallows its own failures and resolves false, but keep the
    // catch: an unhandled rejection here would silently leave the toggle stuck
    // on its initial value with no way to tell why.
    void isWebAuthnUnlockSupported()
      .then((supported) => {
        if (active) {
          setBiometricSupported(supported);
        }
      })
      .catch(() => {
        if (active) {
          setBiometricSupported(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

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

  async function onSaveIdleTimeout() {
    setStatus(null);
    await updateAppLockIdleTimeout(Number(idleMinutes));
    setIdleMinutesDraft(null);
    setStatus("Idle timeout saved.");
  }

  async function onEnableBiometric(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);
    setIsSubmitting(true);

    const result = await setupWebAuthnUnlock({
      passphrase: biometricPassphrase,
    });

    if (result.ok) {
      setBiometricPassphrase("");
      setStatus("Biometric unlock enabled.");
    } else {
      setStatus(result.error ?? "Biometric unlock could not be enabled.");
    }

    setIsSubmitting(false);
  }

  async function onClearBiometric() {
    setStatus(null);
    await clearWebAuthnUnlock();
    setStatus("Biometric unlock cleared.");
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

          <div className="space-y-3 rounded-md border p-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Fingerprint
                  aria-hidden="true"
                  className="h-4 w-4 text-primary"
                />
                <div>
                  <p className="text-sm font-medium">Biometric unlock</p>
                  <p className="text-xs text-muted-foreground">
                    {biometricSupported
                      ? "Uses this browser's passkey support"
                      : "Unavailable in this browser"}
                  </p>
                </div>
              </div>
              <Badge>
                {biometricEnabled
                  ? "Enabled"
                  : biometricSupported
                    ? "Available"
                    : "Unavailable"}
              </Badge>
            </div>

            {biometricSupported ? (
              biometricEnabled ? (
                <Button
                  onClick={onClearBiometric}
                  type="button"
                  variant="outline"
                >
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                  Clear biometric
                </Button>
              ) : (
                <form
                  className="grid gap-3 sm:grid-cols-[1fr_auto]"
                  onSubmit={onEnableBiometric}
                >
                  <div className="space-y-2">
                    <Label htmlFor="biometric-passphrase">
                      Current passphrase
                    </Label>
                    <Input
                      autoComplete="current-password"
                      id="biometric-passphrase"
                      onChange={(event) =>
                        setBiometricPassphrase(event.target.value)
                      }
                      type="password"
                      value={biometricPassphrase}
                    />
                  </div>
                  <Button
                    className="self-end"
                    disabled={
                      isSubmitting || biometricPassphrase.trim().length === 0
                    }
                    type="submit"
                    variant="outline"
                  >
                    <Fingerprint aria-hidden="true" className="h-4 w-4" />
                    Enable
                  </Button>
                </form>
              )
            ) : null}
          </div>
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
              <PassphraseStrengthHint passphrase={passphrase} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-lock-passphrase">Confirm</Label>
              <Input
                autoComplete="new-password"
                id="confirm-lock-passphrase"
                onChange={(event) => setConfirmPassphrase(event.target.value)}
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
        The passphrase is not recoverable. Wiping browser site data removes both
        the local lock and local records.
      </p>

      {status ? <Badge>{status}</Badge> : null}
    </CardContent>
  );
}

function downloadTextFile(input: {
  filename: string;
  text: string;
  type: string;
}) {
  const blob = new Blob([input.text], {
    type: input.type,
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.download = input.filename;
  anchor.href = url;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function DataControls() {
  const {
    addTransaction,
    autoBackupStatus,
    categories,
    exportBackup,
    importBackup,
    runAutoBackup,
    settings,
    sources,
    transactions,
    updateSettings,
    wipeAll,
  } = useFinance();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [backupPassphrase, setBackupPassphrase] = useState("");
  const [backupPassphraseConfirm, setBackupPassphraseConfirm] = useState("");
  const [csvDefaultSourceId, setCsvDefaultSourceId] = useState("");
  const [csvImport, setCsvImport] = useState<{
    fileName: string;
    headers: string[];
    mapping: TransactionCsvMapping;
    rows: string[][];
  } | null>(null);
  const [wipeText, setWipeText] = useState("");

  async function exportPlainBackup() {
    if (
      !window.confirm(
        "Plain JSON backups can be read by anyone with the file. Export anyway?",
      )
    ) {
      return;
    }

    const backup = await exportBackup();
    downloadTextFile({
      filename: `urdfi-backup-${backup.exportedAt.slice(0, 10)}.json`,
      text: serializeBackup(backup),
      type: "application/json",
    });
    setStatus("Backup downloaded.");
  }

  async function exportEncryptedBackup() {
    if (
      backupPassphrase.trim().length < APP_LOCK_MIN_PASSPHRASE_LENGTH ||
      backupPassphrase !== backupPassphraseConfirm
    ) {
      setStatus("Enter matching backup passphrases.");
      return;
    }

    const backup = await exportBackup();
    const encrypted = await createEncryptedBackup({
      backup,
      passphrase: backupPassphrase,
    });

    downloadTextFile({
      filename: `urdfi-backup-${backup.exportedAt.slice(0, 10)}.encrypted.json`,
      text: serializeEncryptedBackup(encrypted),
      type: "application/json",
    });
    setBackupPassphrase("");
    setBackupPassphraseConfirm("");
    setStatus("Encrypted backup downloaded.");
  }

  function exportCsv() {
    const exportedAt = new Date().toISOString();

    downloadTextFile({
      filename: `urdfi-transactions-${exportedAt.slice(0, 10)}.csv`,
      text: serializeTransactionsCsv({
        categories,
        sources,
        transactions,
      }),
      type: "text/csv",
    });
    setStatus("Transaction CSV downloaded.");
  }

  async function chooseAutoBackupFolder() {
    if (!isAutoBackupSupported()) {
      setStatus("Folder backup is not supported in this browser.");
      return;
    }

    // New setups default to encrypted (restorable with the app-lock passphrase).
    // Fall back to plain only if there is no app lock to derive a key from.
    const appLock = settings.appLock;
    const format: AutoBackupFormat = appLock ? "encrypted" : "plain";
    const warning =
      format === "encrypted"
        ? `Auto-backup writes an encrypted ${AUTO_BACKUP_FILE_NAME} (restore with your app-lock passphrase) to the selected folder. Continue?`
        : `Auto-backup writes plain JSON to ${AUTO_BACKUP_FILE_NAME} in the selected folder. Continue?`;

    if (!window.confirm(warning)) {
      return;
    }

    try {
      const directory = await pickAutoBackupDirectory();
      const timestamp = new Date().toISOString();
      const contents = await serializeAutoBackup({
        backup: await exportBackup(),
        encrypt: (backup) =>
          encryptBackupWithActiveKey({ backup, kdf: appLock!.kdf }),
        format,
      });

      await writeAutoBackupFile({
        contents,
        directory,
        requestPermission: true,
      });
      await saveAutoBackupDirectory(directory);
      await updateSettings({
        autoBackup: {
          enabled: true,
          folderName: directory.name,
          format,
          updatedAt: timestamp,
        },
      });
      setStatus("Auto-backup folder saved.");
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : "Auto-backup folder could not be saved.",
      );
    }
  }

  async function runFolderBackupNow() {
    const result = await runAutoBackup({ requestPermission: true });

    setStatus(result.ok ? "Auto-backup written." : (result.error ?? null));
  }

  async function disableAutoBackup() {
    await clearAutoBackupDirectory();
    await updateSettings({ autoBackup: null });
    setStatus("Auto-backup disabled.");
  }

  async function onImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    event.target.value = "";

    if (!file) {
      return;
    }

    const text = await file.text();
    const result = parseBackup(text);
    const plainError = result.ok ? null : result.error;
    let backup = result.ok ? result.backup : null;

    if (!backup) {
      const encrypted = parseEncryptedBackup(text);

      if (!encrypted.ok) {
        setStatus(plainError ?? encrypted.error);
        return;
      }

      if (backupPassphrase.trim().length === 0) {
        setStatus("Enter the backup passphrase, then import again.");
        return;
      }

      const decrypted = await decryptEncryptedBackup({
        encryptedBackup: encrypted.backup,
        passphrase: backupPassphrase,
      });

      if (!decrypted.ok) {
        setStatus(decrypted.error);
        return;
      }

      backup = decrypted.backup;
    }

    if (
      !window.confirm(
        "Importing replaces ALL current data on this device. Continue?",
      )
    ) {
      return;
    }

    const outcome = await importBackup(backup);

    setStatus(
      outcome.ok ? "Backup imported." : (outcome.error ?? "Import failed."),
    );
  }

  async function onImportCsvFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    event.target.value = "";

    if (!file) {
      return;
    }

    const parsed = parseCsv(await file.text());

    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      setStatus("CSV file has no transaction rows.");
      return;
    }

    setCsvDefaultSourceId(sources[0]?.id ?? "");
    setCsvImport({
      fileName: file.name,
      headers: parsed.headers,
      mapping: guessTransactionCsvMapping(parsed.headers),
      rows: parsed.rows,
    });
    setStatus(`Loaded ${parsed.rows.length} CSV rows.`);
  }

  function updateCsvMapping(field: TransactionCsvField, value: string) {
    setCsvImport((current) =>
      current
        ? {
            ...current,
            mapping: {
              ...current.mapping,
              [field]: value === "" ? null : Number(value),
            },
          }
        : current,
    );
  }

  async function importCsvTransactions() {
    if (!csvImport) {
      return;
    }

    const result = buildTransactionsFromCsv({
      categories,
      defaultCurrency: settings.primaryCurrency,
      defaultSourceId: csvDefaultSourceId || undefined,
      mapping: csvImport.mapping,
      rows: csvImport.rows,
      sources,
    });

    if (result.errors.length > 0) {
      setStatus(result.errors.slice(0, 3).join(" "));
      return;
    }

    for (const input of result.inputs) {
      await addTransaction(input, { learnCategory: true });
    }

    setCsvImport(null);
    setStatus(`Imported ${result.inputs.length} transactions.`);
  }

  async function onWipe() {
    await wipeAll();
    setWipeText("");
    setStatus("All local data wiped.");
  }

  return (
    <CardContent className="space-y-4">
      <div className="space-y-3 rounded-md border p-3">
        <Label>JSON backup</Label>
        <div className="flex flex-wrap gap-2">
          <Button onClick={exportPlainBackup} type="button" variant="outline">
            <Download aria-hidden="true" className="h-4 w-4" />
            Plain JSON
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
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <Input
            autoComplete="new-password"
            onChange={(event) => setBackupPassphrase(event.target.value)}
            placeholder="Backup passphrase"
            type="password"
            value={backupPassphrase}
          />
          <Input
            autoComplete="new-password"
            onChange={(event) => setBackupPassphraseConfirm(event.target.value)}
            placeholder="Confirm passphrase"
            type="password"
            value={backupPassphraseConfirm}
          />
          <Button onClick={exportEncryptedBackup} type="button">
            <KeyRound aria-hidden="true" className="h-4 w-4" />
            Encrypted JSON
          </Button>
        </div>
      </div>

      <div className="space-y-3 rounded-md border p-3">
        <Label>Transaction CSV</Label>
        <div className="flex flex-wrap gap-2">
          <Button onClick={exportCsv} type="button" variant="outline">
            <Download aria-hidden="true" className="h-4 w-4" />
            Export CSV
          </Button>
          <Button
            onClick={() => csvInputRef.current?.click()}
            type="button"
            variant="outline"
          >
            <Upload aria-hidden="true" className="h-4 w-4" />
            Import CSV
          </Button>
          <input
            accept="text/csv,.csv"
            className="sr-only"
            onChange={onImportCsvFile}
            ref={csvInputRef}
            type="file"
          />
        </div>

        {csvImport ? (
          <div className="space-y-3 rounded-md bg-muted/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium">{csvImport.fileName}</p>
                <p className="text-xs text-muted-foreground">
                  {csvImport.rows.length} rows ready to map.
                </p>
              </div>
              <Button
                onClick={() => setCsvImport(null)}
                size="sm"
                type="button"
                variant="outline"
              >
                Clear
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {TRANSACTION_CSV_FIELDS.map((field) => (
                <div className="space-y-2" key={field.field}>
                  <Label htmlFor={`csv-map-${field.field}`}>
                    {field.label}
                    {field.required ? " *" : ""}
                  </Label>
                  <Select
                    id={`csv-map-${field.field}`}
                    onChange={(event) =>
                      updateCsvMapping(field.field, event.target.value)
                    }
                    value={csvImport.mapping[field.field]?.toString() ?? ""}
                  >
                    <option value="">Unmapped</option>
                    {csvImport.headers.map((header, index) => (
                      <option key={`${header}-${index}`} value={index}>
                        {header || `Column ${index + 1}`}
                      </option>
                    ))}
                  </Select>
                </div>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <div className="space-y-2">
                <Label htmlFor="csv-default-source">Fallback source</Label>
                <Select
                  id="csv-default-source"
                  onChange={(event) =>
                    setCsvDefaultSourceId(event.target.value)
                  }
                  value={csvDefaultSourceId}
                >
                  <option value="">CSV source or single source</option>
                  {sources.map((source) => (
                    <option key={source.id} value={source.id}>
                      {source.name}
                    </option>
                  ))}
                </Select>
              </div>
              <Button
                className="self-end"
                onClick={importCsvTransactions}
                type="button"
              >
                <Upload aria-hidden="true" className="h-4 w-4" />
                Import rows
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="space-y-3 rounded-md border p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Label>Folder auto-backup</Label>
            <p className="mt-1 text-xs text-muted-foreground">
              {settings.autoBackup?.enabled
                ? `Writing ${
                    settings.autoBackup.format === "encrypted"
                      ? "encrypted"
                      : "plain"
                  } ${AUTO_BACKUP_FILE_NAME} to ${settings.autoBackup.folderName}`
                : "Off for this browser"}
            </p>
          </div>
          <Badge>{settings.autoBackup?.enabled ? "Enabled" : "Off"}</Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={chooseAutoBackupFolder}
            type="button"
            variant="outline"
          >
            <FolderOpen aria-hidden="true" className="h-4 w-4" />
            Choose folder
          </Button>
          <Button
            disabled={!settings.autoBackup?.enabled}
            onClick={runFolderBackupNow}
            type="button"
            variant="outline"
          >
            <Download aria-hidden="true" className="h-4 w-4" />
            Back up now
          </Button>
          <Button
            disabled={!settings.autoBackup?.enabled}
            onClick={disableAutoBackup}
            type="button"
            variant="outline"
          >
            <Trash2 aria-hidden="true" className="h-4 w-4" />
            Disable
          </Button>
        </div>
        {autoBackupStatus ? <Badge>{autoBackupStatus}</Badge> : null}
      </div>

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
            <CardDescription>
              Provider defaults for receipt scan.
            </CardDescription>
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
            <CardDescription>
              Backup, import, and wipe controls.
            </CardDescription>
          </CardHeader>
          <DataControls />
        </Card>
      </div>
    </div>
  );
}
