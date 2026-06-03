import { describe, expect, test } from "bun:test";

import { createBackup } from "@/lib/finance/backup";
import {
  createEncryptedBackup,
  decryptEncryptedBackup,
  parseEncryptedBackup,
  serializeEncryptedBackup,
} from "@/lib/finance/encrypted-backup";
import type { FinanceSnapshot } from "@/lib/finance/types";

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
      appLock: null,
      autoBackup: null,
      firstRunComplete: true,
      primaryCurrency: "USD",
      receiptOcrApiKey: "",
      receiptOcrModel: "gemini-3.1-flash-lite",
      themeMode: "system",
    },
    sources: [],
    transactions: [],
  };
}

describe("encrypted backup", () => {
  test("encrypts and decrypts a backup with a passphrase", async () => {
    const backup = createBackup({
      exportedAt: "2026-06-03T00:00:00.000Z",
      schemaVersion: 6,
      snapshot: snapshot(),
    });
    const encrypted = await createEncryptedBackup({
      backup,
      passphrase: "correct horse",
    });
    const parsed = parseEncryptedBackup(serializeEncryptedBackup(encrypted));

    expect(parsed.ok).toBe(true);

    if (!parsed.ok) {
      throw new Error(parsed.error);
    }

    const decrypted = await decryptEncryptedBackup({
      encryptedBackup: parsed.backup,
      passphrase: "correct horse",
    });

    expect(decrypted.ok).toBe(true);

    if (decrypted.ok) {
      expect(decrypted.backup).toEqual(backup);
    }
  });

  test("rejects the wrong passphrase", async () => {
    const backup = createBackup({
      exportedAt: "2026-06-03T00:00:00.000Z",
      schemaVersion: 6,
      snapshot: snapshot(),
    });
    const encrypted = await createEncryptedBackup({
      backup,
      passphrase: "correct horse",
    });
    const decrypted = await decryptEncryptedBackup({
      encryptedBackup: encrypted,
      passphrase: "wrong horse",
    });

    expect(decrypted.ok).toBe(false);
  });
});
