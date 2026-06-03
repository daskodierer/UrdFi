import { describe, expect, test } from "bun:test";

import { BACKUP_APP, createBackup, parseBackup, serializeBackup } from "./backup";
import type { FinanceSnapshot } from "./types";

function snapshot(): FinanceSnapshot {
  return {
    budgets: [],
    categories: [],
    categoryRules: [],
    coverExpenses: [],
    coverParticipants: [],
    coverSettlements: [],
    fxRates: [],
    people: [],
    recurringOccurrences: [],
    recurringRules: [],
    settings: {
      accentColor: "#0f766e",
      appLock: {
        createdAt: "2026-06-03T00:00:00.000Z",
        enabled: true,
        idleTimeoutMinutes: 10,
        kdf: {
          hash: "SHA-256",
          iterations: 210000,
          name: "PBKDF2",
          salt: "salt",
        },
        keyCheck: {
          ciphertext: "ciphertext",
          iv: "iv",
        },
        updatedAt: "2026-06-03T00:00:00.000Z",
      },
      autoBackup: {
        enabled: true,
        folderName: "Documents",
        updatedAt: "2026-06-03T00:00:00.000Z",
      },
      firstRunComplete: true,
      primaryCurrency: "USD",
      receiptOcrApiKey: "secret-key",
      receiptOcrModel: "gemini-3.1-flash-lite",
      themeMode: "system",
    },
    sources: [],
    transactions: [],
  };
}

describe("backup", () => {
  test("createBackup strips local secrets and stamps app + version", () => {
    const backup = createBackup({
      exportedAt: "2026-06-03T00:00:00.000Z",
      schemaVersion: 6,
      snapshot: snapshot(),
    });

    expect(backup.app).toBe(BACKUP_APP);
    expect(backup.schemaVersion).toBe(6);
    expect(backup.data.settings.appLock).toBe(null);
    expect(backup.data.settings.autoBackup).toBe(null);
    expect(backup.data.settings.receiptOcrApiKey).toBe("");
    // the source snapshot must not be mutated
    expect(snapshot().settings.appLock === null).toBe(false);
    expect(snapshot().settings.autoBackup === null).toBe(false);
    expect(snapshot().settings.receiptOcrApiKey).toBe("secret-key");
  });

  test("serialize then parse round-trips a valid backup", () => {
    const backup = createBackup({
      exportedAt: "2026-06-03T00:00:00.000Z",
      schemaVersion: 6,
      snapshot: snapshot(),
    });
    const result = parseBackup(serializeBackup(backup));

    expect(result.ok).toBe(true);

    if (result.ok) {
      expect(result.backup).toEqual(backup);
    }
  });

  test("parseBackup rejects non-JSON, foreign files, and malformed data", () => {
    expect(parseBackup("not json").ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: "other" })).ok).toBe(false);
    expect(
      parseBackup(
        JSON.stringify({ app: BACKUP_APP, data: { settings: {} }, schemaVersion: 6 }),
      ).ok,
    ).toBe(false);
  });

  test("parseBackup rejects array records that are not id-keyed objects", () => {
    const valid = createBackup({
      exportedAt: "2026-06-03T00:00:00.000Z",
      schemaVersion: 6,
      snapshot: snapshot(),
    });
    // A structurally-plausible but garbage array would otherwise reach the DB
    // and throw against the `id` keyPath during import.
    const poisoned = {
      ...valid,
      data: { ...valid.data, sources: [1] },
    };

    expect(parseBackup(JSON.stringify(poisoned)).ok).toBe(false);
  });
});
