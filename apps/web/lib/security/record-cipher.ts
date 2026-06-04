import {
  decryptText,
  encryptText,
  type CiphertextPayload,
} from "@/lib/security/app-lock";

// An at-rest record envelope. The keyPath field (`id` or `key`) is left in the
// clear so IndexedDB can still index/get the record; everything else lives in
// the AES-GCM ciphertext. `__enc` marks the record so reads can tell an
// encrypted envelope from a legacy plaintext record in the same store.
export type EncryptedRecord = {
  __enc: 1;
  payload: CiphertextPayload;
  id?: string;
  key?: string;
};

export function isEncryptedRecord(value: unknown): value is EncryptedRecord {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { __enc?: unknown }).__enc === 1
  );
}

// Encrypts the whole record (including its key field) and returns an envelope
// that preserves the key field in cleartext so it remains the IndexedDB key.
export async function encryptRecord(
  record: Record<string, unknown>,
  keyField: "id" | "key",
  key: CryptoKey,
): Promise<EncryptedRecord> {
  const payload = await encryptText(JSON.stringify(record), key);
  const envelope: EncryptedRecord = { __enc: 1, payload };

  envelope[keyField] = String(record[keyField]);

  return envelope;
}

export async function decryptRecord<T>(
  envelope: EncryptedRecord,
  key: CryptoKey,
): Promise<T> {
  const json = await decryptText(envelope.payload, key);

  return JSON.parse(json) as T;
}
