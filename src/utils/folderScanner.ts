import { AudioTrack } from '../types/audio';
import { deriveFallbackTitle, parseAudioFileMetadata } from './id3Parser';

const SUPPORTED_EXTENSIONS = new Set(['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus', 'webm']);

export interface RawScannedEntry {
  fileHandle?: FileSystemFileHandle;
  file?: File;
  fileName: string;
  relativePath: string;
}

const IDB_NAME = 'pulseamp-handles';
const IDB_STORE = 'folders';
const LAST_HANDLE_KEY = 'lastDirectoryHandle';

interface FsaPermissionCapable {
  queryPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
  requestPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
}

function openHandlesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLastDirectoryHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  try {
    const db = await openHandlesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, LAST_HANDLE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB errors in restricted contexts
  }
}

export async function getLastDirectoryHandle(): Promise<{
  handle: FileSystemDirectoryHandle;
  name: string;
} | null> {
  try {
    const db = await openHandlesDb();
    const handle = await new Promise<FileSystemDirectoryHandle | undefined>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(LAST_HANDLE_KEY);
      req.onsuccess = () => resolve(req.result as FileSystemDirectoryHandle | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (handle && handle.kind === 'directory') {
      return { handle, name: handle.name };
    }
    return null;
  } catch {
    return null;
  }
}

export function isAudioFile(fileName: string, mimeType = ''): boolean {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (SUPPORTED_EXTENSIONS.has(ext)) return true;
  if (mimeType.startsWith('audio/')) return true;
  return false;
}

export function isFileSystemAccessSupported(): boolean {
  return 'showDirectoryPicker' in window;
}

async function walkDirectoryHandle(
  dirHandle: FileSystemDirectoryHandle,
  prefix: string,
  results: RawScannedEntry[],
): Promise<void> {
  const entries = (
    dirHandle as FileSystemDirectoryHandle & {
      values: () => AsyncIterable<FileSystemDirectoryHandle | FileSystemFileHandle>;
    }
  ).values();

  for await (const entry of entries) {
    if (entry.kind === 'file') {
      if (isAudioFile(entry.name)) {
        const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
        results.push({
          fileHandle: entry,
          fileName: entry.name,
          relativePath,
        });
      }
    } else if (entry.kind === 'directory') {
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      await walkDirectoryHandle(entry, nextPrefix, results);
    }
  }
}

export async function pickAndScanDirectory(): Promise<{
  folderName: string;
  entries: RawScannedEntry[];
} | null> {
  const picker = (
    window as unknown as {
      showDirectoryPicker: (opts?: { id?: string; mode?: 'read' }) => Promise<FileSystemDirectoryHandle>;
    }
  ).showDirectoryPicker;

  const dirHandle = await picker({ id: 'pulseamp-music-folder', mode: 'read' });
  await saveLastDirectoryHandle(dirHandle);

  const entries: RawScannedEntry[] = [];
  await walkDirectoryHandle(dirHandle, dirHandle.name, entries);
  entries.sort((a, b) =>
    a.relativePath.localeCompare(b.relativePath, undefined, { numeric: true }),
  );

  return { folderName: dirHandle.name, entries };
}

export async function rescanDirectoryHandle(dirHandle: FileSystemDirectoryHandle): Promise<{
  folderName: string;
  entries: RawScannedEntry[];
} | null> {
  const permTarget = dirHandle as unknown as FsaPermissionCapable;
  if (permTarget.queryPermission && permTarget.requestPermission) {
    let perm = await permTarget.queryPermission({ mode: 'read' });
    if (perm !== 'granted') {
      perm = await permTarget.requestPermission({ mode: 'read' });
    }
    if (perm !== 'granted') return null;
  }

  const entries: RawScannedEntry[] = [];
  await walkDirectoryHandle(dirHandle, dirHandle.name, entries);
  entries.sort((a, b) =>
    a.relativePath.localeCompare(b.relativePath, undefined, { numeric: true }),
  );
  return { folderName: dirHandle.name, entries };
}

// Drag & Drop using File System Access handles (DataTransferItem.getAsFileSystemHandle)
// with fallback to webkitGetAsEntry only if needed
interface WebkitEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: WebkitEntry[]) => void, err?: (e: unknown) => void) => void;
  };
}

function readAllLegacyDirectoryEntries(entry: WebkitEntry): Promise<WebkitEntry[]> {
  return new Promise((resolve) => {
    if (!entry.createReader) {
      resolve([]);
      return;
    }
    const reader = entry.createReader();
    const collected: WebkitEntry[] = [];
    const readBatch = () => {
      reader.readEntries(
        (batch) => {
          if (batch.length === 0) {
            resolve(collected);
          } else {
            collected.push(...batch);
            readBatch();
          }
        },
        () => resolve(collected),
      );
    };
    readBatch();
  });
}

async function traverseLegacyEntry(
  entry: WebkitEntry,
  prefix: string,
  results: RawScannedEntry[],
): Promise<void> {
  if (entry.isFile && entry.file) {
    const file = await new Promise<File | null>((resolve) => {
      entry.file!(
        (f) => resolve(f),
        () => resolve(null),
      );
    });
    if (file && isAudioFile(file.name, file.type)) {
      const relativePath = prefix ? `${prefix}/${file.name}` : file.name;
      results.push({ file, fileName: file.name, relativePath });
    }
  } else if (entry.isDirectory) {
    const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    const children = await readAllLegacyDirectoryEntries(entry);
    for (const child of children) {
      await traverseLegacyEntry(child, nextPrefix, results);
    }
  }
}

export async function extractHandlesFromDataTransfer(dataTransfer: DataTransfer): Promise<{
  folderName: string;
  entries: RawScannedEntry[];
}> {
  const results: RawScannedEntry[] = [];
  let folderName = 'Dropped Folder';
  const items = Array.from(dataTransfer.items ?? []);

  // Prefer Chrome File System Access handle extraction
  const handlePromises = items.map(async (item) => {
    const getter = (
      item as DataTransferItem & {
        getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
      }
    ).getAsFileSystemHandle;
    if (!getter) return null;
    try {
      return await getter.call(item);
    } catch {
      return null;
    }
  });

  const handles = (await Promise.all(handlePromises)).filter(
    (h): h is FileSystemHandle => h !== null,
  );

  if (handles.length > 0) {
    const firstDir = handles.find((h) => h.kind === 'directory');
    if (firstDir) folderName = firstDir.name;

    for (const handle of handles) {
      if (handle.kind === 'directory') {
        const dirHandle = handle as FileSystemDirectoryHandle;
        if (handles.length === 1) {
          await saveLastDirectoryHandle(dirHandle);
        }
        await walkDirectoryHandle(dirHandle, dirHandle.name, results);
      } else if (handle.kind === 'file') {
        const fileHandle = handle as FileSystemFileHandle;
        if (isAudioFile(fileHandle.name)) {
          results.push({
            fileHandle,
            fileName: fileHandle.name,
            relativePath: fileHandle.name,
          });
        }
      }
    }
  } else {
    // Fallback for browsers/contexts where getAsFileSystemHandle returns null
    const legacyEntries = items
      .map((item) => {
        const getter = (item as DataTransferItem & { webkitGetAsEntry?: () => WebkitEntry | null })
          .webkitGetAsEntry;
        return getter ? getter.call(item) : null;
      })
      .filter((e): e is WebkitEntry => e !== null);

    const firstDir = legacyEntries.find((e) => e.isDirectory);
    if (firstDir) folderName = firstDir.name;

    for (const entry of legacyEntries) {
      await traverseLegacyEntry(entry, '', results);
    }
  }

  results.sort((a, b) =>
    a.relativePath.localeCompare(b.relativePath, undefined, { numeric: true }),
  );
  return { folderName, entries: results };
}

// Fallback for browsers without showDirectoryPicker (Safari, Firefox):
// <input type="file" webkitdirectory> yields lazy File references, not file contents.
export function entriesFromFileList(files: FileList | File[]): {
  folderName: string;
  entries: RawScannedEntry[];
} {
  const entries: RawScannedEntry[] = [];
  let folderName = 'Selected Folder';
  for (const file of Array.from(files)) {
    const relativePath = file.webkitRelativePath || file.name;
    if (!isAudioFile(file.name, file.type)) continue;
    entries.push({ file, fileName: file.name, relativePath });
  }
  const first = Array.from(files)[0]?.webkitRelativePath;
  if (first?.includes('/')) folderName = first.split('/')[0];
  entries.sort((a, b) =>
    a.relativePath.localeCompare(b.relativePath, undefined, { numeric: true }),
  );
  return { folderName, entries };
}

export function buildInitialTrack(raw: RawScannedEntry, index: number): AudioTrack {
  const { fileHandle, file, fileName, relativePath } = raw;
  const parts = relativePath.split('/');
  const folderPath = parts.length > 1 ? parts.slice(0, -1).join('/') : 'Root';
  const ext = fileName.split('.').pop()?.toUpperCase() ?? 'AUDIO';
  const fallback = deriveFallbackTitle(fileName);

  return {
    id: `${relativePath}::${index}`,
    index,
    fileHandle,
    file,
    fileName,
    relativePath,
    folderPath,
    extension: ext,
    sizeBytes: file ? file.size : null,
    lastModified: file ? file.lastModified : null,
    title: fallback.title,
    artist: fallback.artist,
    album: folderPath === 'Root' ? 'Local Folder' : parts[parts.length - 2] || 'Local Folder',
    year: '',
    genre: '',
    trackNumber: null,
    duration: null,
    bitrateKbps: null,
    sampleRateHz: null,
    channelMode: null,
    isVbr: false,
    coverArtUrl: null,
    metadataParsed: false,
  };
}

export async function resolveTrackFile(track: AudioTrack): Promise<File> {
  if (track.fileHandle) {
    return await track.fileHandle.getFile();
  }
  if (track.file) {
    return track.file;
  }
  throw new Error('No file handle available for this track.');
}

export async function enrichTrackMetadata(track: AudioTrack): Promise<AudioTrack> {
  try {
    const file = await resolveTrackFile(track);
    const meta = await parseAudioFileMetadata(file);
    const fallback = deriveFallbackTitle(track.fileName);

    // Notice we do NOT store `file` on the returned track when `fileHandle` exists,
    // keeping memory usage minimal across large folders.
    return {
      ...track,
      sizeBytes: file.size,
      lastModified: file.lastModified,
      title: meta.title || fallback.title,
      artist: meta.artist || fallback.artist,
      album: meta.album || track.album,
      year: meta.year || '',
      genre: meta.genre || '',
      trackNumber: meta.trackNumber,
      duration: meta.duration,
      bitrateKbps: meta.bitrateKbps,
      sampleRateHz: meta.sampleRateHz,
      channelMode: meta.channelMode,
      isVbr: meta.isVbr,
      coverArtUrl: meta.coverArtUrl,
      metadataParsed: true,
    };
  } catch {
    return {
      ...track,
      metadataParsed: true,
    };
  }
}

export function exportPlaylistM3u(tracks: AudioTrack[], folderName: string): void {
  const lines = ['#EXTM3U'];
  for (const t of tracks) {
    const secs = t.duration ? Math.round(t.duration) : -1;
    lines.push(`#EXTINF:${secs},${t.artist} - ${t.title}`);
    lines.push(t.relativePath);
  }
  const blob = new Blob([lines.join('\n')], { type: 'audio/x-mpegurl;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${folderName.replace(/[^a-z0-9_-]+/gi, '_') || 'playlist'}.m3u`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportLibraryJson(tracks: AudioTrack[], folderName: string): void {
  const payload = tracks.map((t) => ({
    index: t.index + 1,
    title: t.title,
    artist: t.artist,
    album: t.album,
    year: t.year || null,
    genre: t.genre || null,
    trackNumber: t.trackNumber,
    durationSeconds: t.duration ? Number(t.duration.toFixed(2)) : null,
    bitrateKbps: t.bitrateKbps,
    sampleRateHz: t.sampleRateHz,
    channelMode: t.channelMode,
    extension: t.extension,
    sizeBytes: t.sizeBytes,
    relativePath: t.relativePath,
  }));
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${folderName.replace(/[^a-z0-9_-]+/gi, '_') || 'library'}_catalog.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
