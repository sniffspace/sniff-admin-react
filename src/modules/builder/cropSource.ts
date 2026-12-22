import { session } from '@/lib/session';

// Files stay in this tab only. Closing and reopening a settings panel must not lose the upload.
const recent = new Map<string, File>();
const maxFiles = 8;
const maxBytes = 32 * 1024 * 1024;
let owner = session.generation;

/**
 * Releases previous uploads when the editor signs out or changes accounts.
 *
 * @returns The current session generation.
 */
function currentSession(): number {
  const generation = session.generation;
  if (owner !== generation) {
    recent.clear();
    owner = generation;
  }
  return generation;
}

session.subscribe(currentSession);

/**
 * Keeps the original only after a successful upload in the same session.
 *
 * @param file - Picture selected by the editor.
 * @param upload - The existing upload request, including its normal server validation.
 * @returns The unmodified server response used by the draft.
 */
export async function keepCropSource<T extends { url: string | null; value?: string }>(file: File, upload: Promise<T>): Promise<T> {
  const started = currentSession();
  const result = await upload;
  const key = result.url || result.value;
  if (key && currentSession() === started && session.isSignedIn) {
    recent.delete(key);
    recent.set(key, file);
    let bytes = 0;
    for (const item of recent.values()) bytes += item.size;
    for (const [address, item] of recent) {
      if (recent.size <= maxFiles && bytes <= maxBytes) break;
      recent.delete(address);
      bytes -= item.size;
    }
  }
  return result;
}

/**
 * Finds the original selected for this exact uploaded picture.
 *
 * @param key - Address or stored file name returned by the server.
 * @returns The local file if it is still available in this session.
 */
export function cropSource(key: string): File | undefined {
  currentSession();
  return recent.get(key);
}
