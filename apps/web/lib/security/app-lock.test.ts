import { describe, expect, test } from "bun:test";

import {
  createAppLockSettings,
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
});
