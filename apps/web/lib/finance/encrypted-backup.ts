import type { AppLockSettings } from "@/lib/finance/types";
import {
  BACKUP_APP,
  parseBackup,
  serializeBackup,
  type ParseBackupResult,
  type UrdfiBackup,
} from "@/lib/finance/backup";
import {
  APP_LOCK_KDF_ITERATIONS,
  decryptText,
  deriveAppLockKey,
  encryptText,
  normalizePassphrase,
} from "@/lib/security/app-lock";

const SALT_BYTES = 16;

// PBKDF2 work-factor bounds for an untrusted file. The floor is the lowest count
// this app has ever written (the pre-600k app-lock default), so backups from
// older installs still import while a downgraded `1` is rejected. The ceiling
// leaves room for future raises of the app-lock floor without letting a crafted
// file pin a core inside deriveKey, which has no timeout and cannot be cancelled.
const MIN_BACKUP_KDF_ITERATIONS = 210000;
const MAX_BACKUP_KDF_ITERATIONS = APP_LOCK_KDF_ITERATIONS * 10;

export const ENCRYPTED_BACKUP_APP = "urdfi-encrypted";
export const ENCRYPTED_BACKUP_FORMAT = `${BACKUP_APP}-backup-json-v1`;

export interface UrdfiEncryptedBackup {
  app: typeof ENCRYPTED_BACKUP_APP;
  encryption: {
    algorithm: "AES-GCM";
    dataFormat: typeof ENCRYPTED_BACKUP_FORMAT;
    kdf: AppLockSettings["kdf"];
    payload: {
      ciphertext: string;
      iv: string;
    };
  };
  exportedAt: string;
  schemaVersion: number;
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary);
}

function randomBytes(length: number) {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

function createBackupKdf(): AppLockSettings["kdf"] {
  return {
    hash: "SHA-256",
    iterations: APP_LOCK_KDF_ITERATIONS,
    name: "PBKDF2",
    salt: bytesToBase64(randomBytes(SALT_BYTES)),
  };
}

export function serializeEncryptedBackup(backup: UrdfiEncryptedBackup) {
  return JSON.stringify(backup, null, 2);
}

// Encrypts a backup with an already-derived key, stamping the kdf that produced
// it so the file can be decrypted by re-deriving from the matching passphrase.
// The auto-backup path passes the active app-lock key + app-lock kdf, making the
// file restorable with the user's existing app-lock passphrase (no separate
// backup passphrase is available unattended).
export async function createEncryptedBackupWithKey(input: {
  backup: UrdfiBackup;
  key: CryptoKey;
  kdf: AppLockSettings["kdf"];
}): Promise<UrdfiEncryptedBackup> {
  const payload = await encryptText(serializeBackup(input.backup), input.key);

  return {
    app: ENCRYPTED_BACKUP_APP,
    encryption: {
      algorithm: "AES-GCM",
      dataFormat: ENCRYPTED_BACKUP_FORMAT,
      kdf: input.kdf,
      payload,
    },
    exportedAt: input.backup.exportedAt,
    schemaVersion: input.backup.schemaVersion,
  };
}

export async function createEncryptedBackup(input: {
  backup: UrdfiBackup;
  passphrase: string;
}): Promise<UrdfiEncryptedBackup> {
  const passphrase = normalizePassphrase(input.passphrase);
  const kdf = createBackupKdf();
  const key = await deriveAppLockKey(passphrase, kdf);

  return createEncryptedBackupWithKey({ backup: input.backup, key, kdf });
}

export type ParseEncryptedBackupResult =
  | { backup: UrdfiEncryptedBackup; ok: true }
  | { error: string; ok: false };

export function parseEncryptedBackup(text: string): ParseEncryptedBackupResult {
  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: "File is not valid JSON.", ok: false };
  }

  if (!parsed || typeof parsed !== "object") {
    return { error: "Encrypted backup is not an object.", ok: false };
  }

  const candidate = parsed as Record<string, unknown>;

  if (candidate.app !== ENCRYPTED_BACKUP_APP) {
    return { error: "This file is not an encrypted UrdFi backup.", ok: false };
  }

  if (typeof candidate.schemaVersion !== "number") {
    return { error: "Encrypted backup is missing a schema version.", ok: false };
  }

  if (typeof candidate.exportedAt !== "string") {
    return { error: "Encrypted backup is missing an export date.", ok: false };
  }

  const encryption = candidate.encryption;

  if (!encryption || typeof encryption !== "object") {
    return { error: "Encrypted backup is missing encryption metadata.", ok: false };
  }

  const encryptionObject = encryption as Record<string, unknown>;
  const kdf = encryptionObject.kdf;
  const payload = encryptionObject.payload;

  if (
    encryptionObject.algorithm !== "AES-GCM" ||
    encryptionObject.dataFormat !== ENCRYPTED_BACKUP_FORMAT ||
    !kdf ||
    typeof kdf !== "object" ||
    !payload ||
    typeof payload !== "object"
  ) {
    return { error: "Encrypted backup metadata is not supported.", ok: false };
  }

  const kdfObject = kdf as Record<string, unknown>;
  const payloadObject = payload as Record<string, unknown>;
  const iterations = kdfObject.iterations;

  if (
    kdfObject.name !== "PBKDF2" ||
    kdfObject.hash !== "SHA-256" ||
    typeof iterations !== "number" ||
    typeof kdfObject.salt !== "string" ||
    typeof payloadObject.ciphertext !== "string" ||
    typeof payloadObject.iv !== "string"
  ) {
    return { error: "Encrypted backup key data is malformed.", ok: false };
  }

  // The count is fed straight to PBKDF2, so bound it here at the file boundary.
  if (
    !Number.isInteger(iterations) ||
    iterations < MIN_BACKUP_KDF_ITERATIONS ||
    iterations > MAX_BACKUP_KDF_ITERATIONS
  ) {
    return {
      error: "Encrypted backup uses an unsupported key-derivation work factor.",
      ok: false,
    };
  }

  return {
    backup: candidate as unknown as UrdfiEncryptedBackup,
    ok: true,
  };
}

// Base64 decoding (atob) reports a corrupted payload as InvalidCharacterError,
// and AES-GCM reports a failed authentication tag as OperationError. DOMException
// is not guaranteed to subclass Error everywhere, so the name is read structurally.
function errorName(error: unknown) {
  if (typeof error === "object" && error !== null && "name" in error) {
    const name = (error as { name: unknown }).name;

    return typeof name === "string" ? name : "";
  }

  return "";
}

export async function decryptEncryptedBackup(input: {
  encryptedBackup: UrdfiEncryptedBackup;
  passphrase: string;
}): Promise<ParseBackupResult> {
  const passphrase = normalizePassphrase(input.passphrase);
  const { kdf, payload } = input.encryptedBackup.encryption;
  let key: CryptoKey;

  try {
    key = await deriveAppLockKey(passphrase, kdf);
  } catch (error) {
    // Nothing here depends on the passphrase being right: either the stored salt
    // is not decodable or WebCrypto is missing (an insecure context).
    return {
      error:
        errorName(error) === "InvalidCharacterError"
          ? "Encrypted backup key data is malformed."
          : "This browser cannot decrypt backups. Open UrdFi over HTTPS and try again.",
      ok: false,
    };
  }

  let plaintext: string;

  try {
    plaintext = await decryptText(payload, key);
  } catch (error) {
    // Only an authentication-tag failure is evidence about the passphrase, and
    // even that cannot be told apart from an altered ciphertext. A damaged file
    // must not send the user back to retype a passphrase that was right.
    if (errorName(error) !== "OperationError") {
      return {
        error: "Encrypted backup payload is damaged and cannot be read.",
        ok: false,
      };
    }

    return {
      error: "Backup passphrase did not match, or the file was altered.",
      ok: false,
    };
  }

  return parseBackup(plaintext);
}
