import { serializeBackup, type UrdfiBackup } from "@/lib/finance/backup";

export const AUTO_BACKUP_FILE_NAME = "urdfi-auto-backup-latest.json";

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
  backup: UrdfiBackup;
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

  await writable.write(serializeBackup(input.backup));
  await writable.close();

  return AUTO_BACKUP_FILE_NAME;
}
