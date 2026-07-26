import { describe, expect, test } from "bun:test";

import { createBackup } from "@/lib/finance/backup";
import {
  createEncryptedBackup,
  createEncryptedBackupWithKey,
  decryptEncryptedBackup,
  parseEncryptedBackup,
  serializeEncryptedBackup,
  type UrdfiEncryptedBackup,
} from "@/lib/finance/encrypted-backup";
import type { AppLockSettings, FinanceSnapshot } from "@/lib/finance/types";
import {
  APP_LOCK_KDF_ITERATIONS,
  deriveAppLockKey,
} from "@/lib/security/app-lock";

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

// Mirrors the auto-backup path but with a cheap kdf, so tests that only care
// about error handling do not pay for a 600k-iteration derivation.
async function encryptedFixture(passphrase: string) {
  const kdf: AppLockSettings["kdf"] = {
    hash: "SHA-256",
    iterations: 1000,
    name: "PBKDF2",
    salt: btoa("sixteen-byte-salt"),
  };
  const backup = createBackup({
    exportedAt: "2026-06-03T00:00:00.000Z",
    schemaVersion: 7,
    snapshot: snapshot(),
  });
  const key = await deriveAppLockKey(passphrase, kdf);

  return createEncryptedBackupWithKey({ backup, key, kdf });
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

  test("encrypts with a derived key and decrypts with the matching passphrase", async () => {
    // Mirrors the auto-backup path: encrypt with an already-derived key while
    // stamping the kdf that produced it, so the file is restorable by anyone who
    // knows the passphrase (here, the app-lock passphrase).
    const backup = createBackup({
      exportedAt: "2026-06-03T00:00:00.000Z",
      schemaVersion: 7,
      snapshot: snapshot(),
    });
    const kdf: AppLockSettings["kdf"] = {
      hash: "SHA-256",
      iterations: 1000,
      name: "PBKDF2",
      salt: btoa("sixteen-byte-salt"),
    };
    const key = await deriveAppLockKey("app lock pass", kdf);
    const encrypted = await createEncryptedBackupWithKey({ backup, key, kdf });
    const decrypted = await decryptEncryptedBackup({
      encryptedBackup: encrypted,
      passphrase: "app lock pass",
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
    expect(decrypted.ok ? "" : decrypted.error).toBe(
      "Backup passphrase did not match, or the file was altered.",
    );
  });

  test("reports a damaged payload instead of a wrong passphrase", async () => {
    // A truncated or corrupted file makes atob throw before AES-GCM is reached.
    // Reporting that as a passphrase mismatch makes the user retype a correct
    // passphrase forever.
    const encrypted = await encryptedFixture("app lock pass");
    const damaged: UrdfiEncryptedBackup = {
      ...encrypted,
      encryption: {
        ...encrypted.encryption,
        payload: {
          ...encrypted.encryption.payload,
          ciphertext: "not base64!!",
        },
      },
    };
    const decrypted = await decryptEncryptedBackup({
      encryptedBackup: damaged,
      passphrase: "app lock pass",
    });

    expect(decrypted.ok).toBe(false);
    expect(decrypted.ok ? "" : decrypted.error).toBe(
      "Encrypted backup payload is damaged and cannot be read.",
    );
  });

  test("bounds the kdf work factor read from a file", async () => {
    const encrypted = await encryptedFixture("app lock pass");
    const parseWith = (iterations: unknown) => {
      const file = JSON.parse(
        serializeEncryptedBackup(encrypted),
      ) as UrdfiEncryptedBackup;

      (file.encryption.kdf as { iterations: unknown }).iterations = iterations;

      return parseEncryptedBackup(JSON.stringify(file));
    };

    // A crafted count spins a core inside deriveKey with no timeout or cancel.
    expect(parseWith(2000000000).ok).toBe(false);
    // The mirror case silently downgrades the KDF.
    expect(parseWith(1).ok).toBe(false);
    expect(parseWith(600000.5).ok).toBe(false);
    expect(parseWith("600000").ok).toBe(false);
    expect(parseWith(APP_LOCK_KDF_ITERATIONS).ok).toBe(true);
    // What installs from before the 600k floor wrote; those must still import.
    expect(parseWith(210000).ok).toBe(true);
  });
});
