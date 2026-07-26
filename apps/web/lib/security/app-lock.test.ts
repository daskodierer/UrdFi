import { describe, expect, test } from "bun:test";

import {
  createAppLockSettings,
  isWebAuthnUnlockSupported,
  verifyAppLockPassphrase,
} from "@/lib/security/app-lock";

describe("app lock crypto", () => {
  test("verifies the correct passphrase and rejects the wrong one", async () => {
    const settings = await createAppLockSettings({
      idleTimeoutMinutes: 10,
      now: "2026-06-03T00:00:00.000Z",
      passphrase: "1234",
    });

    expect(await verifyAppLockPassphrase("1234", settings)).toBe(true);
    expect(await verifyAppLockPassphrase("0000", settings)).toBe(false);
  });

  test("uses fresh salts and IVs for each setup", async () => {
    const first = await createAppLockSettings({
      idleTimeoutMinutes: 10,
      now: "2026-06-03T00:00:00.000Z",
      passphrase: "same-passphrase",
    });
    const second = await createAppLockSettings({
      idleTimeoutMinutes: 10,
      now: "2026-06-03T00:00:00.000Z",
      passphrase: "same-passphrase",
    });

    expect(first.kdf.salt === second.kdf.salt).toBe(false);
    expect(first.keyCheck.iv === second.keyCheck.iv).toBe(false);
    expect(first.keyCheck.ciphertext === second.keyCheck.ciphertext).toBe(false);
  });

  test("reports unsupported when the authenticator probe rejects", async () => {
    // WebViews and a `publickey-credentials-get` permissions policy reject the
    // probe asynchronously. The caller attaches no .catch, so the rejection has
    // to be swallowed here rather than surface as an unhandled rejection.
    const globals = globalThis as unknown as Record<string, unknown>;
    const originalWindow = globals.window;
    const originalNavigator = globals.navigator;
    const originalPublicKeyCredential = globals.PublicKeyCredential;

    globals.window = { isSecureContext: true };
    globals.navigator = { credentials: {} };
    globals.PublicKeyCredential = {
      isUserVerifyingPlatformAuthenticatorAvailable: () =>
        Promise.reject(new Error("probe blocked")),
    };

    try {
      expect(await isWebAuthnUnlockSupported()).toBe(false);
    } finally {
      globals.window = originalWindow;
      globals.navigator = originalNavigator;
      globals.PublicKeyCredential = originalPublicKeyCredential;
    }
  });
});
