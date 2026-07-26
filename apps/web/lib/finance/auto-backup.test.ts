import { describe, expect, test } from "bun:test";

import {
  AUTO_BACKUP_FILE_NAME,
  writeAutoBackupFile,
} from "@/lib/finance/auto-backup";

type FakeStream = {
  aborted: boolean;
  closed: boolean;
  written: string[];
};

// Models the part of the File System Access API that matters here: a writable
// holds an exclusive lock on the file entry until it is closed or aborted, and
// createWritable() throws while another one is still open.
function fakeDirectory(input: { failFirstWrite: boolean }) {
  const streams: FakeStream[] = [];
  let locked = false;

  const directory = {
    getFileHandle: async () => ({
      createWritable: async () => {
        if (locked) {
          throw new Error("NoModificationAllowedError");
        }

        locked = true;

        const stream: FakeStream = {
          aborted: false,
          closed: false,
          written: [],
        };
        const isFirst = streams.length === 0;

        streams.push(stream);

        return {
          abort: async () => {
            stream.aborted = true;
            locked = false;
          },
          close: async () => {
            stream.closed = true;
            locked = false;
          },
          write: async (contents: string) => {
            if (input.failFirstWrite && isFirst) {
              throw new Error("QuotaExceededError");
            }

            stream.written.push(contents);
          },
        };
      },
    }),
  };

  return {
    directory: directory as unknown as FileSystemDirectoryHandle,
    streams,
  };
}

describe("auto-backup file writing", () => {
  test("writes and closes the file", async () => {
    const { directory, streams } = fakeDirectory({ failFirstWrite: false });
    const name = await writeAutoBackupFile({ contents: "{}", directory });

    expect(name).toBe(AUTO_BACKUP_FILE_NAME);
    expect(streams[0].written).toEqual(["{}"]);
    expect(streams[0].closed).toBe(true);
  });

  test("aborts the writable when the write fails so later backups still run", async () => {
    const { directory, streams } = fakeDirectory({ failFirstWrite: true });
    let thrown = "";

    try {
      await writeAutoBackupFile({ contents: "{}", directory });
    } catch (error) {
      thrown = error instanceof Error ? error.message : "";
    }

    expect(thrown).toBe("QuotaExceededError");
    expect(streams[0].aborted).toBe(true);

    // The lock is released, so the next debounced auto-backup gets a stream
    // instead of failing at createWritable().
    const name = await writeAutoBackupFile({ contents: "{}", directory });

    expect(name).toBe(AUTO_BACKUP_FILE_NAME);
    expect(streams[1].written).toEqual(["{}"]);
  });
});
