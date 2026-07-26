import { serializeBackup, type UrdfiBackup } from "@/lib/finance/backup";
import {
  serializeEncryptedBackup,
  type UrdfiEncryptedBackup,
} from "@/lib/finance/encrypted-backup";

export const AUTO_BACKUP_FILE_NAME = "urdfi-auto-backup-latest.json";

export type AutoBackupFormat = "plain" | "encrypted";

// Produces the auto-backup file contents. Encryption is injected (the active-key
// encryptor lives in the IndexedDB layer) so this stays free of that dependency.
export async function serializeAutoBackup(input: {
  backup: UrdfiBackup;
  format: AutoBackupFormat;
  encrypt: (backup: UrdfiBackup) => Promise<UrdfiEncryptedBackup>;
}): Promise<string> {
  if (input.format === "encrypted") {
    return serializeEncryptedBackup(await input.encrypt(input.backup));
  }

  return serializeBackup(input.backup);
}

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options?: {
    mode?: "read" | "readwrite";
  }) => Promise<FileSystemDirectoryHandle>;
};

type PermissionState = "denied" | "granted" | "prompt";
type PermissionedDirectoryHandle = FileSystemDirectoryHandle & {
  queryPermission?: (descriptor?: {
    mode?: "read" | "readwrite";
  }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: {
    mode?: "read" | "readwrite";
  }) => Promise<PermissionState>;
};

export function isAutoBackupSupported() {
  if (typeof window === "undefined") {
    return false;
  }

  return typeof (window as DirectoryPickerWindow).showDirectoryPicker === "function";
}

export async function pickAutoBackupDirectory() {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;

  if (!picker) {
    throw new Error("Folder backup is not supported in this browser.");
  }

  return picker({ mode: "readwrite" });
}

async function ensureWritePermission(
  directory: PermissionedDirectoryHandle,
  requestPermission: boolean,
) {
  const descriptor = { mode: "readwrite" as const };
  const current = directory.queryPermission
    ? await directory.queryPermission(descriptor)
    : "granted";

  if (current === "granted") {
    return;
  }

  if (!requestPermission || !directory.requestPermission) {
    throw new Error("Folder backup permission is not granted.");
  }

  const next = await directory.requestPermission(descriptor);

  if (next !== "granted") {
    throw new Error("Folder backup permission was denied.");
  }
}

export async function writeAutoBackupFile(input: {
  contents: string;
  directory: FileSystemDirectoryHandle;
  requestPermission?: boolean;
}) {
  await ensureWritePermission(
    input.directory as PermissionedDirectoryHandle,
    Boolean(input.requestPermission),
  );

  const fileHandle = await input.directory.getFileHandle(AUTO_BACKUP_FILE_NAME, {
    create: true,
  });
  const writable = await fileHandle.createWritable();

  // The stream holds an exclusive lock on the file entry until it is closed or
  // aborted, so a failed write has to abort — otherwise every later auto-backup
  // (2.5s debounce after each edit) fails at createWritable().
  try {
    await writable.write(input.contents);
    await writable.close();
  } catch (error) {
    try {
      await writable.abort();
    } catch {
      // Already errored or closed; the original failure is the one to report.
    }

    throw error;
  }

  return AUTO_BACKUP_FILE_NAME;
}
