import type { FinanceSnapshot } from "@/lib/finance/types";

export const BACKUP_APP = "urdfi";

export interface UrdfiBackup {
  app: typeof BACKUP_APP;
  data: FinanceSnapshot;
  exportedAt: string;
  schemaVersion: number;
}

// The snapshot arrays that must be present (and arrays) for a backup to be
// considered structurally valid on import.
const SNAPSHOT_ARRAY_KEYS = [
  "sources",
  "categories",
  "transactions",
  "categoryRules",
  "people",
  "coverExpenses",
  "coverParticipants",
  "coverSettlements",
  "budgets",
  "fxRates",
  "recurringRules",
  "recurringOccurrences",
] as const;

// The receipt archive is only present in backups taken after it was added, so
// it is validated only when present (older backups stay importable).
const OPTIONAL_SNAPSHOT_ARRAY_KEYS = ["receiptScans", "receiptImages"] as const;

function validateIdKeyedArray(
  value: unknown,
  key: string,
): { error: string; ok: false } | { ok: true } {
  if (!Array.isArray(value)) {
    return { error: `Backup data is missing "${key}".`, ok: false };
  }

  // Every record in these stores is keyed by a string `id`. Validate the
  // element shape here so a structurally-plausible but garbage array (e.g.
  // `[1]`) is rejected at the boundary instead of throwing later when
  // replaceAllData writes it against the `id` keyPath.
  for (const record of value) {
    if (!record || typeof record !== "object") {
      return { error: `Backup "${key}" has a non-object record.`, ok: false };
    }

    if (typeof (record as Record<string, unknown>).id !== "string") {
      return { error: `Backup "${key}" has a record without an id.`, ok: false };
    }
  }

  return { ok: true };
}

// Builds a backup, stripping secrets that must never leave the device. The
// Gemini API key is intentionally cleared (it is a local credential, not data).
export function createBackup(input: {
  exportedAt: string;
  schemaVersion: number;
  snapshot: FinanceSnapshot;
}): UrdfiBackup {
  const settings = {
    ...input.snapshot.settings,
    appLock: null,
    autoBackup: null,
    receiptOcrApiKey: "",
  };

  return {
    app: BACKUP_APP,
    data: {
      ...input.snapshot,
      settings,
    },
    exportedAt: input.exportedAt,
    schemaVersion: input.schemaVersion,
  };
}

export function serializeBackup(backup: UrdfiBackup): string {
  return JSON.stringify(backup, null, 2);
}

export type ParseBackupResult =
  | { backup: UrdfiBackup; ok: true }
  | { error: string; ok: false };

export function parseBackup(text: string): ParseBackupResult {
  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: "File is not valid JSON.", ok: false };
  }

  if (!parsed || typeof parsed !== "object") {
    return { error: "Backup is not an object.", ok: false };
  }

  const candidate = parsed as Record<string, unknown>;

  if (candidate.app !== BACKUP_APP) {
    return { error: "This file is not a UrdFi backup.", ok: false };
  }

  if (typeof candidate.schemaVersion !== "number") {
    return { error: "Backup is missing a schema version.", ok: false };
  }

  const data = candidate.data;

  if (!data || typeof data !== "object") {
    return { error: "Backup has no data.", ok: false };
  }

  const dataObject = data as Record<string, unknown>;

  if (!dataObject.settings || typeof dataObject.settings !== "object") {
    return { error: "Backup data is missing settings.", ok: false };
  }

  for (const key of SNAPSHOT_ARRAY_KEYS) {
    const result = validateIdKeyedArray(dataObject[key], key);

    if (!result.ok) {
      return result;
    }
  }

  for (const key of OPTIONAL_SNAPSHOT_ARRAY_KEYS) {
    if (dataObject[key] === undefined) {
      continue;
    }

    const result = validateIdKeyedArray(dataObject[key], key);

    if (!result.ok) {
      return result;
    }
  }

  return {
    backup: {
      app: BACKUP_APP,
      data: data as FinanceSnapshot,
      exportedAt:
        typeof candidate.exportedAt === "string" ? candidate.exportedAt : "",
      schemaVersion: candidate.schemaVersion,
    },
    ok: true,
  };
}
