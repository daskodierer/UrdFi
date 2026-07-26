import type {
  AppLockSettings,
  WebAuthnUnlockSettings,
} from "@/lib/finance/types";

const APP_LOCK_CHECK_TEXT = "urdfi-app-lock-v1";
const AES_GCM_IV_BYTES = 12;
const SALT_BYTES = 16;

// OWASP 2023+ floor for PBKDF2-SHA256. Existing locks keep the iteration count
// stored in their own kdf metadata, so raising this only affects new setups.
export const APP_LOCK_KDF_ITERATIONS = 600000;
// A short passphrase plus the known-plaintext keyCheck in the cleartext settings
// store makes the master key offline-brute-forceable, so the floor is 8. Only
// new setups are gated (unlock never re-checks length), so existing shorter
// passphrases keep working.
export const APP_LOCK_MIN_PASSPHRASE_LENGTH = 8;
export const DEFAULT_APP_LOCK_IDLE_TIMEOUT_MINUTES = 10;

export type PassphraseStrength = {
  label: "Too short" | "Weak" | "Fair" | "Strong";
  meetsMinimum: boolean;
  score: 0 | 1 | 2 | 3;
};

// A lightweight, dependency-free strength hint for the setup UIs. Not a security
// control (the length floor is), just guidance so users pick something better
// than the minimum.
export function assessPassphraseStrength(
  passphrase: string,
): PassphraseStrength {
  const value = normalizePassphrase(passphrase);

  if (value.length < APP_LOCK_MIN_PASSPHRASE_LENGTH) {
    return { label: "Too short", meetsMinimum: false, score: 0 };
  }

  let variety = 0;

  if (/[a-z]/.test(value)) variety += 1;
  if (/[A-Z]/.test(value)) variety += 1;
  if (/\d/.test(value)) variety += 1;
  if (/[^a-zA-Z0-9]/.test(value)) variety += 1;

  if (variety >= 3 && value.length >= 12) {
    return { label: "Strong", meetsMinimum: true, score: 3 };
  }

  if (variety >= 2 && value.length >= 10) {
    return { label: "Fair", meetsMinimum: true, score: 2 };
  }

  return { label: "Weak", meetsMinimum: true, score: 1 };
}

export type CiphertextPayload = {
  ciphertext: string;
  iv: string;
};

type WebAuthnPrfExtensionResults = {
  prf?: {
    enabled?: boolean;
    results?: {
      first?: ArrayBuffer;
    };
  };
};

type WebAuthnPrfInput = {
  prf: {
    eval: {
      first: BufferSource;
    };
  };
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

function bytesToBase64Url(bytes: Uint8Array) {
  return bytesToBase64(bytes)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function base64UrlToBytes(value: string) {
  const padded = value.padEnd(
    value.length + ((4 - (value.length % 4)) % 4),
    "=",
  );
  return base64ToBytes(padded.replaceAll("-", "+").replaceAll("_", "/"));
}

function cryptoApi() {
  const crypto = globalThis.crypto;

  if (!crypto?.subtle) {
    throw new Error("WebCrypto is not available in this browser.");
  }

  return crypto;
}

function webAuthnApi() {
  if (
    typeof window === "undefined" ||
    typeof PublicKeyCredential === "undefined" ||
    !navigator.credentials
  ) {
    throw new Error("WebAuthn is not available in this browser.");
  }

  if (!window.isSecureContext) {
    throw new Error("WebAuthn requires HTTPS or localhost.");
  }

  return navigator.credentials;
}

function randomBytes(length: number) {
  const bytes = new Uint8Array(length);
  cryptoApi().getRandomValues(bytes);
  return bytes;
}

async function importAesGcmKey(
  bytes: BufferSource,
  usages: KeyUsage[] = ["decrypt", "encrypt"],
) {
  return cryptoApi().subtle.importKey(
    "raw",
    bytes,
    { name: "AES-GCM" },
    false,
    usages,
  );
}

function readPrfSecret(credential: PublicKeyCredential) {
  const extensions =
    credential.getClientExtensionResults() as WebAuthnPrfExtensionResults;
  const first = extensions.prf?.results?.first;

  if (!first) {
    throw new Error("This authenticator does not support WebAuthn PRF.");
  }

  return first;
}

async function requestWebAuthnPrfKey(settings: WebAuthnUnlockSettings) {
  const credentials = webAuthnApi();
  const credential = (await credentials.get({
    publicKey: {
      allowCredentials: [
        {
          id: base64UrlToBytes(settings.credentialId),
          type: "public-key",
        },
      ],
      challenge: randomBytes(32),
      extensions: {
        prf: {
          eval: {
            first: base64UrlToBytes(settings.prfSalt),
          },
        },
      } satisfies WebAuthnPrfInput,
      timeout: 60000,
      userVerification: "required",
    },
  } as CredentialRequestOptions)) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error("WebAuthn unlock was cancelled.");
  }

  return importAesGcmKey(readPrfSecret(credential));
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

export async function isWebAuthnUnlockSupported() {
  if (
    typeof window === "undefined" ||
    typeof PublicKeyCredential === "undefined" ||
    !navigator.credentials ||
    !window.isSecureContext
  ) {
    return false;
  }

  // Without the availability probe we can't confirm a platform authenticator,
  // so report unsupported rather than surface a setup path likely to fail.
  if (!PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) {
    return false;
  }

  try {
    // `return await`, not a bare `return`: the probe rejects on WebViews and
    // under a `publickey-credentials-get` permissions policy, and an adopted
    // promise would settle after the try block and escape this handler.
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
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
    idleTimeoutMinutes: normalizeIdleTimeoutMinutes(input.idleTimeoutMinutes),
    kdf,
    keyCheck,
    updatedAt: input.now,
    webAuthn: null,
  };
}

export async function createWebAuthnUnlockSettings(input: {
  appLock: AppLockSettings;
  now: string;
  passphrase: string;
}): Promise<WebAuthnUnlockSettings> {
  const passphrase = normalizePassphrase(input.passphrase);
  const appKey = await unlockAppLockKey(passphrase, input.appLock);

  if (!appKey) {
    throw new Error("Passphrase did not match.");
  }

  const credentials = webAuthnApi();
  const prfSalt = randomBytes(32);
  const userId = randomBytes(16);
  const credential = (await credentials.create({
    publicKey: {
      attestation: "none",
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        residentKey: "preferred",
        userVerification: "required",
      },
      challenge: randomBytes(32),
      extensions: {
        prf: {
          eval: {
            first: prfSalt,
          },
        },
      } satisfies WebAuthnPrfInput,
      pubKeyCredParams: [
        { alg: -7, type: "public-key" },
        { alg: -257, type: "public-key" },
      ],
      rp: {
        name: "UrdFi",
      },
      timeout: 60000,
      user: {
        displayName: "UrdFi local user",
        id: userId,
        name: "urdfi-local-user",
      },
    },
  } as CredentialCreationOptions)) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error("WebAuthn setup was cancelled.");
  }

  const credentialId = bytesToBase64Url(new Uint8Array(credential.rawId));
  const prfSaltText = bytesToBase64Url(prfSalt);
  const prfKey = await requestWebAuthnPrfKey({
    credentialId,
    createdAt: input.now,
    encryptedPassphrase: { ciphertext: "", iv: "" },
    prfSalt: prfSaltText,
    updatedAt: input.now,
  });

  return {
    credentialId,
    createdAt: input.now,
    encryptedPassphrase: await encryptText(passphrase, prfKey),
    prfSalt: prfSaltText,
    updatedAt: input.now,
  };
}

export async function verifyAppLockPassphrase(
  passphrase: string,
  settings: AppLockSettings,
) {
  return (await unlockAppLockKey(passphrase, settings)) !== null;
}

// Derives the key and verifies it against the keyCheck sentinel, returning the
// key itself on success so callers can use it to en/decrypt at-rest records.
// Returns null on a wrong passphrase (GCM auth-tag failure) or crypto error.
export async function unlockAppLockKey(
  passphrase: string,
  settings: AppLockSettings,
): Promise<CryptoKey | null> {
  try {
    const key = await deriveAppLockKey(passphrase, settings.kdf);
    const plaintext = await decryptText(settings.keyCheck, key);

    return plaintext === APP_LOCK_CHECK_TEXT ? key : null;
  } catch {
    return null;
  }
}

export async function unlockAppLockKeyWithWebAuthn(
  settings: AppLockSettings,
): Promise<CryptoKey | null> {
  if (!settings.webAuthn) {
    return null;
  }

  const prfKey = await requestWebAuthnPrfKey(settings.webAuthn);
  const passphrase = await decryptText(
    settings.webAuthn.encryptedPassphrase,
    prfKey,
  );

  return unlockAppLockKey(passphrase, settings);
}
