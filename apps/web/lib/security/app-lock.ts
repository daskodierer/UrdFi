import type { AppLockSettings } from "@/lib/finance/types";

const APP_LOCK_CHECK_TEXT = "urdfi-app-lock-v1";
const AES_GCM_IV_BYTES = 12;
const SALT_BYTES = 16;

export const APP_LOCK_KDF_ITERATIONS = 210000;
export const APP_LOCK_MIN_PASSPHRASE_LENGTH = 4;
export const DEFAULT_APP_LOCK_IDLE_TIMEOUT_MINUTES = 10;

export type CiphertextPayload = {
  ciphertext: string;
  iv: string;
};

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary);
}

function base64ToBytes(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

function cryptoApi() {
  const crypto = globalThis.crypto;

  if (!crypto?.subtle) {
    throw new Error("WebCrypto is not available in this browser.");
  }

  return crypto;
}

function randomBytes(length: number) {
  const bytes = new Uint8Array(length);
  cryptoApi().getRandomValues(bytes);
  return bytes;
}

export function normalizeIdleTimeoutMinutes(value: number) {
  if (!Number.isFinite(value)) {
    return DEFAULT_APP_LOCK_IDLE_TIMEOUT_MINUTES;
  }

  return Math.min(240, Math.max(1, Math.round(value)));
}

export function normalizePassphrase(passphrase: string) {
  return passphrase.trim();
}

export async function deriveAppLockKey(
  passphrase: string,
  kdf: AppLockSettings["kdf"],
) {
  const crypto = cryptoApi();
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );

  return crypto.subtle.deriveKey(
    {
      hash: kdf.hash,
      iterations: kdf.iterations,
      name: kdf.name,
      salt: base64ToBytes(kdf.salt),
    },
    keyMaterial,
    { length: 256, name: "AES-GCM" },
    false,
    ["decrypt", "encrypt"],
  );
}

export async function encryptText(
  plaintext: string,
  key: CryptoKey,
): Promise<CiphertextPayload> {
  const crypto = cryptoApi();
  const encoder = new TextEncoder();
  const iv = randomBytes(AES_GCM_IV_BYTES);
  const ciphertext = await crypto.subtle.encrypt(
    { iv, name: "AES-GCM" },
    key,
    encoder.encode(plaintext),
  );

  return {
    ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
    iv: bytesToBase64(iv),
  };
}

export async function decryptText(payload: CiphertextPayload, key: CryptoKey) {
  const crypto = cryptoApi();
  const plaintext = await crypto.subtle.decrypt(
    { iv: base64ToBytes(payload.iv), name: "AES-GCM" },
    key,
    base64ToBytes(payload.ciphertext),
  );

  return new TextDecoder().decode(plaintext);
}

export async function createAppLockSettings(input: {
  idleTimeoutMinutes: number;
  now: string;
  passphrase: string;
}): Promise<AppLockSettings> {
  const salt = randomBytes(SALT_BYTES);
  const kdf: AppLockSettings["kdf"] = {
    hash: "SHA-256",
    iterations: APP_LOCK_KDF_ITERATIONS,
    name: "PBKDF2",
    salt: bytesToBase64(salt),
  };
  const key = await deriveAppLockKey(input.passphrase, kdf);
  const keyCheck = await encryptText(APP_LOCK_CHECK_TEXT, key);

  return {
    createdAt: input.now,
    enabled: true,
    idleTimeoutMinutes: normalizeIdleTimeoutMinutes(
      input.idleTimeoutMinutes,
    ),
    kdf,
    keyCheck,
    updatedAt: input.now,
  };
}

export async function verifyAppLockPassphrase(
  passphrase: string,
  settings: AppLockSettings,
) {
  try {
    const key = await deriveAppLockKey(passphrase, settings.kdf);
    const plaintext = await decryptText(settings.keyCheck, key);

    return plaintext === APP_LOCK_CHECK_TEXT;
  } catch {
    return false;
  }
}
