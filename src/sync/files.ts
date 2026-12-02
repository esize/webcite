import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export function createFileStore(directory: string) {
  // Forum filenames are never used as paths.
  const filePath = (attachmentId: number) =>
    path.join(directory, String(attachmentId));

  return {
    async save(attachmentId: number, data: Uint8Array) {
      const target = filePath(attachmentId);
      const temporary = `${target}.tmp`;
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await writeFile(temporary, data, { mode: 0o600 });
      await rename(temporary, target);
    },

    async read(attachmentId: number): Promise<Uint8Array | null> {
      try {
        return await readFile(filePath(attachmentId));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },

    async remove(attachmentId: number) {
      const target = filePath(attachmentId);
      await rm(target, { force: true });
      await rm(`${target}.tmp`, { force: true });
    },
  };
}

export type FileStore = ReturnType<typeof createFileStore>;
