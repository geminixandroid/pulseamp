import { useMemo } from 'react';
import { FolderOpen, Play } from 'lucide-react';
import { AudioTrack } from '../types/audio';
import { formatBytes, formatDuration } from '../utils/id3Parser';

interface CollectionViewProps {
  tracks: AudioTrack[];
  folderName: string;
  onPlayTrack: (track: AudioTrack) => void;
  onChooseFolder: () => void;
}

export function CollectionView({
  tracks,
  folderName,
  onPlayTrack,
  onChooseFolder,
}: CollectionViewProps) {
  const analytics = useMemo(() => {
    let totalDuration = 0;
    let totalSize = 0;
    let bitrateSum = 0;
    let bitrateCount = 0;

    const artists = new Map<string, { count: number; duration: number; firstTrack: AudioTrack }>();
    const albums = new Map<
      string,
      { artist: string; count: number; duration: number; coverArtUrl: string | null; firstTrack: AudioTrack }
    >();
    const folders = new Map<string, { count: number; size: number; duration: number; firstTrack: AudioTrack }>();
    const formats = new Map<string, number>();

    for (const t of tracks) {
      const fileSize = t.sizeBytes ?? 0;
      totalSize += fileSize;
      if (t.duration) totalDuration += t.duration;
      if (t.bitrateKbps) {
        bitrateSum += t.bitrateKbps;
        bitrateCount += 1;
      }

      formats.set(t.extension, (formats.get(t.extension) ?? 0) + 1);

      const artistEntry = artists.get(t.artist);
      if (artistEntry) {
        artistEntry.count += 1;
        artistEntry.duration += t.duration ?? 0;
      } else {
        artists.set(t.artist, { count: 1, duration: t.duration ?? 0, firstTrack: t });
      }

      const albumKey = `${t.album}:::${t.artist}`;
      const albumEntry = albums.get(albumKey);
      if (albumEntry) {
        albumEntry.count += 1;
        albumEntry.duration += t.duration ?? 0;
        if (!albumEntry.coverArtUrl && t.coverArtUrl) {
          albumEntry.coverArtUrl = t.coverArtUrl;
        }
      } else {
        albums.set(albumKey, {
          artist: t.artist,
          count: 1,
          duration: t.duration ?? 0,
          coverArtUrl: t.coverArtUrl,
          firstTrack: t,
        });
      }

      const folderEntry = folders.get(t.folderPath);
      if (folderEntry) {
        folderEntry.count += 1;
        folderEntry.size += fileSize;
        folderEntry.duration += t.duration ?? 0;
      } else {
        folders.set(t.folderPath, {
          count: 1,
          size: fileSize,
          duration: t.duration ?? 0,
          firstTrack: t,
        });
      }
    }

    return {
      totalDuration,
      totalSize,
      avgBitrate: bitrateCount > 0 ? Math.round(bitrateSum / bitrateCount) : null,
      artists: Array.from(artists.entries()).sort((a, b) => b[1].count - a[1].count),
      albums: Array.from(albums.entries()).sort((a, b) => b[1].count - a[1].count),
      folders: Array.from(folders.entries()).sort((a, b) => a[0].localeCompare(b[0])),
      formats: Array.from(formats.entries()).sort((a, b) => b[1] - a[1]),
    };
  }, [tracks]);

  if (tracks.length === 0) {
    return (
      <section className="bg-[#14171F] border border-[#262B38] rounded-lg px-6 py-14 flex flex-col items-center justify-center text-center gap-4">
        <FolderOpen className="w-8 h-8 text-[#4ADE80]" />
        <div className="max-w-md space-y-1.5">
          <h3 className="font-display text-base font-semibold text-[#F1F5F9]">
            No Folder Scanned Yet
          </h3>
          <p className="text-sm text-[#94A3B8]">
            Choose a local folder to inspect collected artists, albums, subfolders, formats, and bitrate telemetry.
          </p>
        </div>
        <button
          type="button"
          onClick={onChooseFolder}
          className="px-4 py-2 rounded-md bg-[#22C55E] text-[#052E16] text-sm font-semibold hover:bg-[#4ADE80] transition-colors cursor-pointer whitespace-nowrap"
        >
          Choose Folder
        </button>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Top 4-column Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#14171F] border border-[#262B38] rounded-lg p-4">
          <p className="text-xs text-[#64748B]">Scanned Folder</p>
          <p className="font-display text-lg font-semibold text-[#F1F5F9] truncate mt-1">
            {folderName || 'Local Files'}
          </p>
          <p className="font-mono text-xs text-[#94A3B8] tabular-nums mt-0.5">
            {tracks.length} tracks · {analytics.folders.length}{' '}
            {analytics.folders.length === 1 ? 'folder' : 'folders'}
          </p>
        </div>

        <div className="bg-[#14171F] border border-[#262B38] rounded-lg p-4">
          <p className="text-xs text-[#64748B]">Total Playback Time</p>
          <p className="font-mono text-xl font-semibold text-[#4ADE80] tabular-nums mt-1">
            {formatDuration(analytics.totalDuration)}
          </p>
          <p className="font-mono text-xs text-[#94A3B8] tabular-nums mt-0.5">
            {formatBytes(analytics.totalSize)} on disk
          </p>
        </div>

        <div className="bg-[#14171F] border border-[#262B38] rounded-lg p-4">
          <p className="text-xs text-[#64748B]">Catalog Diversity</p>
          <p className="font-mono text-xl font-semibold text-[#F1F5F9] tabular-nums mt-1">
            {analytics.artists.length} artists
          </p>
          <p className="font-mono text-xs text-[#94A3B8] tabular-nums mt-0.5">
            {analytics.albums.length} albums detected
          </p>
        </div>

        <div className="bg-[#14171F] border border-[#262B38] rounded-lg p-4">
          <p className="text-xs text-[#64748B]">Audio Encoding</p>
          <p className="font-mono text-xl font-semibold text-[#F1F5F9] tabular-nums mt-1">
            {analytics.avgBitrate ? `${analytics.avgBitrate} kbps` : 'Lossless / VBR'}
          </p>
          <p className="font-mono text-xs text-[#94A3B8] tabular-nums mt-0.5 truncate">
            {analytics.formats.map(([ext, count]) => `${ext} (${count})`).join(' · ')}
          </p>
        </div>
      </div>

      {/* Subfolders & Artists Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Folders Table */}
        <section className="bg-[#14171F] border border-[#262B38] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[#222734] bg-[#10131A]">
            <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">
              Directory Breakdown
            </h3>
          </div>
          <div className="max-h-[340px] overflow-y-auto divide-y divide-[#1C212E]">
            {analytics.folders.map(([folder, data]) => (
              <button
                key={folder}
                type="button"
                onClick={() => onPlayTrack(data.firstTrack)}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#191E29] transition-colors cursor-pointer group"
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <Play className="w-3.5 h-3.5 text-[#64748B] group-hover:text-[#4ADE80] shrink-0" />
                  <span className="font-mono text-xs text-[#E2E8F0] truncate">{folder}</span>
                </div>
                <span className="font-mono text-xs text-[#94A3B8] tabular-nums whitespace-nowrap shrink-0">
                  {data.count} · {formatDuration(data.duration)} · {formatBytes(data.size)}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Artists Table */}
        <section className="bg-[#14171F] border border-[#262B38] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[#222734] bg-[#10131A]">
            <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">
              Artists in Folder
            </h3>
          </div>
          <div className="max-h-[340px] overflow-y-auto divide-y divide-[#1C212E]">
            {analytics.artists.map(([artist, data]) => (
              <button
                key={artist}
                type="button"
                onClick={() => onPlayTrack(data.firstTrack)}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#191E29] transition-colors cursor-pointer group"
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <Play className="w-3.5 h-3.5 text-[#64748B] group-hover:text-[#4ADE80] shrink-0" />
                  <span className="text-sm text-[#E2E8F0] truncate">{artist}</span>
                </div>
                <span className="font-mono text-xs text-[#94A3B8] tabular-nums whitespace-nowrap shrink-0">
                  {data.count} {data.count === 1 ? 'track' : 'tracks'} · {formatDuration(data.duration)}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
