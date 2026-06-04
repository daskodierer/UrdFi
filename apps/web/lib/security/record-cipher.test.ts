import { describe, expect, test } from "bun:test";

import {
  decryptRecord,
  encryptRecord,
  isEncryptedRecord,
} from "@/lib/security/record-cipher";

function makeKey() {
  return crypto.subtle.generateKey({ length: 256, name: "AES-GCM" }, false, [
    "decrypt",
    "encrypt",
  ]);
}

describe("record-cipher", () => {
  test("round-trips a record and keeps the key field in cleartext", async () => {
    const key = await makeKey();
    const record = { id: "txn_1", amount: 42.5, title: "Coffee", tags: ["a"] };

    const envelope = await encryptRecord(record, "id", key);

    expect(isEncryptedRecord(envelope)).toBe(true);
    expect(envelope.id).toBe("txn_1");
    // The sensitive fields must not appear in the envelope.
    expect(JSON.stringify(envelope).includes("Coffee")).toBe(false);

    const decrypted = await decryptRecord<typeof record>(envelope, key);
    expect(decrypted).toEqual(record);
  });

  test("supports a 'key'-keyed store", async () => {
    const key = await makeKey();
    const record = { key: "settings", value: { primaryCurrency: "USD" } };

    const envelope = await encryptRecord(record, "key", key);

    expect(envelope.key).toBe("settings");
    expect(await decryptRecord(envelope, key)).toEqual(record);
  });

  test("a wrong key fails the GCM auth tag", async () => {
    const envelope = await encryptRecord({ id: "x" }, "id", await makeKey());
    let threw = false;

    try {
      await decryptRecord(envelope, await makeKey());
    } catch {
      threw = true;
    }

    expect(threw).toBe(true);
  });

  test("isEncryptedRecord rejects plaintext records", () => {
    expect(isEncryptedRecord({ id: "x", amount: 1 })).toBe(false);
    expect(isEncryptedRecord(null)).toBe(false);
    expect(isEncryptedRecord("nope")).toBe(false);
  });
});
