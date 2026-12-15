import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  FolderOpen,
  Play,
  RefreshCw,
  Search,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { AudioTrack, ScanProgress, SortDirection, SortField } from '../types/audio';
import { exportLibraryJson, exportPlaylistM3u } from '../utils/folderScanner';
import { formatBytes, formatDuration } from '../utils/id3Parser';

interface PlaylistTableProps {
  tracks: AudioTrack[];
  currentTrackId: string | null;
  isPlaying: boolean;
  scanProgress: ScanProgress;
  canRescanLast: boolean;
  lastFolderName: string | null;
  onSelectTrack: (track: AudioTrack) => void;
  onChooseFolder: () => void;
  onRescanLast: () => void;
  onClearPlaylist: () => void;
}

export function PlaylistTable({
  tracks,
  currentTrackId,
  isPlaying,
  scanProgress,
  canRescanLast,
  lastFolderName,
  onSelectTrack,
  onChooseFolder,
  onRescanLast,
  onClearPlaylist,
}: PlaylistTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<SortField>('index');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  const uniqueFolders = useMemo(() => {
    const set = new Set<string>();
    for (const t of tracks) {
      set.add(t.folderPath);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tracks]);

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = tracks.filter((t) => {
      if (folderFilter !== 'all' && t.folderPath !== folderFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        t.fileName.toLowerCase().includes(q) ||
        t.folderPath.toLowerCase().includes(q)
      );
    });

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'index':
          cmp = a.index - b.index;
          break;
        case 'title':
          cmp = a.title.localeCompare(b.title);
          break;
        case 'artist':
          cmp = a.artist.localeCompare(b.artist);
          break;
        case 'album':
          cmp = a.album.localeCompare(b.album);
          break;
        case 'folder':
          cmp = a.folderPath.localeCompare(b.folderPath);
          break;
        case 'bitrate':
          cmp = (a.bitrateKbps ?? 0) - (b.bitrateKbps ?? 0);
          break;
        case 'duration':
          cmp = (a.duration ?? 0) - (b.duration ?? 0);
          break;
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [folderFilter, searchQuery, sortDirection, sortField, tracks]);

  const summaryStats = useMemo(() => {
    let totalDuration = 0;
    let totalSize = 0;
    for (const t of filteredTracks) {
      if (t.duration) totalDuration += t.duration;
      totalSize += t.sizeBytes ?? 0;
    }
    return {
      count: filteredTracks.length,
      totalDuration,
      totalSize,
    };
  }, [filteredTracks]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const renderSortIndicator = (field: SortField) => {
    if (sortField !== field) return null;
    return sortDirection === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#4ADE80] inline ml-1" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#4ADE80] inline ml-1" />
    );
  };

  return (
    <section
      aria-label="Collected Folder Playlist"
      className="bg-[#14171F] border border-[#262B38] rounded-lg flex flex-col overflow-hidden"
    >
      {/* Playlist Toolbar */}
      <div className="px-4 py-3 border-b border-[#222734] bg-[#10131A] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <h3 className="font-display text-sm font-semibold text-[#F1F5F9] whitespace-nowrap">
            Playlist
          </h3>
          {tracks.length > 0 && (
            <span className="font-mono text-xs text-[#94A3B8] tabular-nums truncate">
              {scanProgress.folderName || 'Local Library'} · {summaryStats.count}{' '}
              {summaryStats.count === 1 ? 'track' : 'tracks'} ·{' '}
              {formatDuration(summaryStats.totalDuration)} · {formatBytes(summaryStats.totalSize)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tracks.length > 0 && (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter tracks, artists..."
                  aria-label="Filter playlist tracks"
                  className="bg-[#090B0F] border border-[#262B38] rounded pl-8 pr-7 py-1.5 text-xs text-[#E2E8F0] placeholder:text-[#64748B] focus:outline-none focus:border-[#4ADE80] w-48 sm:w-56"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {uniqueFolders.length > 1 && (
                <select
                  value={folderFilter}
                  onChange={(e) => setFolderFilter(e.target.value)}
                  aria-label="Filter by subfolder"
                  className="bg-[#090B0F] border border-[#262B38] rounded px-2.5 py-1.5 text-xs text-[#CBD5E1] focus:outline-none focus:border-[#4ADE80] max-w-[180px] cursor-pointer"
                >
                  <option value="all">All Folders ({uniqueFolders.length})</option>
                  {uniqueFolders.map((folder) => (
                    <option key={folder} value={folder}>
                      {folder}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={onChooseFolder}
                title="Choose another local folder via File System Access"
                className="px-2.5 py-1.5 rounded bg-[#1B1F2A] border border-[#282E3D] text-xs font-medium text-[#CBD5E1] hover:text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Open Folder</span>
              </button>

              <button
                type="button"
                onClick={() => exportPlaylistM3u(filteredTracks, scanProgress.folderName || 'playlist')}
                title="Export Winamp M3U playlist"
                className="px-2.5 py-1.5 rounded bg-[#1B1F2A] border border-[#282E3D] text-xs font-medium text-[#CBD5E1] hover:text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>M3U</span>
              </button>

              <button
                type="button"
                onClick={() => exportLibraryJson(filteredTracks, scanProgress.folderName || 'library')}
                title="Export collected track data as JSON"
                className="px-2.5 py-1.5 rounded bg-[#1B1F2A] border border-[#282E3D] text-xs font-medium text-[#CBD5E1] hover:text-white transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON</span>
              </button>

              <button
                type="button"
                onClick={onClearPlaylist}
                title="Clear playlist"
                aria-label="Clear playlist"
                className="p-1.5 rounded bg-[#1B1F2A] border border-[#282E3D] text-[#94A3B8] hover:text-[#FCA5A5] transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Scanning Progress Bar */}
      {scanProgress.isScanning && (
        <div className="px-4 py-2 bg-[#0F172A] border-b border-[#1E293B] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-[#86EFAC]">
            <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>
              Scanning {scanProgress.folderName}: reading ID3 tags & audio headers (
              <span className="font-mono tabular-nums">
                {scanProgress.processedCount}/{scanProgress.totalFilesFound}
              </span>
              )
            </span>
          </div>
          <div className="w-36 h-1.5 bg-[#090B0F] rounded-full overflow-hidden shrink-0">
            <div
              className="h-full bg-[#22C55E] transition-[width] duration-150"
              style={{
                width: `${
                  scanProgress.totalFilesFound > 0
                    ? Math.round((scanProgress.processedCount / scanProgress.totalFilesFound) * 100)
                    : 10
                }%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Empty State */}
      {tracks.length === 0 ? (
        <div className="px-6 py-14 flex flex-col items-center justify-center text-center gap-4">
          <div className="w-12 h-12 rounded-lg bg-[#090B0F] border border-[#262B38] flex items-center justify-center">
            <FolderOpen className="w-6 h-6 text-[#4ADE80]" />
          </div>
          <div className="max-w-md space-y-1.5">
            <h4 className="font-display text-base font-semibold text-[#F1F5F9]">
              Choose a local music folder
            </h4>
            <p className="text-sm text-[#94A3B8]">
              Select a folder directly from your disk using Chrome File System Access. PulseAmp indexes subfolder paths immediately and reads ID3 metadata and audio streams on demand without uploading files.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onChooseFolder}
              className="px-4 py-2 rounded-md bg-[#22C55E] text-[#052E16] text-sm font-semibold hover:bg-[#4ADE80] transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FolderOpen className="w-4 h-4" />
              <span>Choose Folder</span>
            </button>

            {canRescanLast && lastFolderName && (
              <button
                type="button"
                onClick={onRescanLast}
                className="px-4 py-2 rounded-md bg-[#1B1F2A] border border-[#282E3D] text-sm font-medium text-[#86EFAC] hover:border-[#4ADE80]/50 transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Re-open {lastFolderName}</span>
              </button>
            )}
          </div>
        </div>
      ) : filteredTracks.length === 0 ? (
        <div className="px-6 py-12 text-center text-sm text-[#94A3B8]">
          No tracks match "{searchQuery}"
          {folderFilter !== 'all' ? ` in ${folderFilter}` : ''}.
        </div>
      ) : (
        /* Winamp High-Density Playlist Table */
        <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-[#10131A] border-b border-[#222734] text-xs font-medium text-[#64748B]">
              <tr>
                <th className="py-2.5 pl-4 pr-2 w-12">
                  <button
                    type="button"
                    onClick={() => handleSort('index')}
                    className="hover:text-[#E2E8F0] cursor-pointer whitespace-nowrap"
                  >
                    # {renderSortIndicator('index')}
                  </button>
                </th>
                <th className="py-2.5 px-2 min-w-[200px]">
                  <button
                    type="button"
                    onClick={() => handleSort('title')}
                    className="hover:text-[#E2E8F0] cursor-pointer whitespace-nowrap"
                  >
                    Title {renderSortIndicator('title')}
                  </button>
                </th>
                <th className="py-2.5 px-2 min-w-[140px]">
                  <button
                    type="button"
                    onClick={() => handleSort('artist')}
                    className="hover:text-[#E2E8F0] cursor-pointer whitespace-nowrap"
                  >
                    Artist {renderSortIndicator('artist')}
                  </button>
                </th>
                <th className="py-2.5 px-2 hidden md:table-cell min-w-[140px]">
                  <button
                    type="button"
                    onClick={() => handleSort('album')}
                    className="hover:text-[#E2E8F0] cursor-pointer whitespace-nowrap"
                  >
                    Album {renderSortIndicator('album')}
                  </button>
                </th>
                <th className="py-2.5 px-2 hidden lg:table-cell min-w-[130px]">
                  <button
                    type="button"
                    onClick={() => handleSort('folder')}
                    className="hover:text-[#E2E8F0] cursor-pointer whitespace-nowrap"
                  >
                    Folder {renderSortIndicator('folder')}
                  </button>
                </th>
                <th className="py-2.5 px-2 hidden sm:table-cell text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('bitrate')}
                    className="hover:text-[#E2E8F0] cursor-pointer whitespace-nowrap"
                  >
                    Audio Info {renderSortIndicator('bitrate')}
                  </button>
                </th>
                <th className="py-2.5 pl-2 pr-4 text-right w-20 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('duration')}
                    className="hover:text-[#E2E8F0] cursor-pointer whitespace-nowrap"
                  >
                    Time {renderSortIndicator('duration')}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1C212E] text-[13px]">
              {filteredTracks.map((track, rowIdx) => {
                const isActive = track.id === currentTrackId;
                const specs = [
                  track.extension,
                  track.bitrateKbps ? `${track.bitrateKbps}k` : null,
                  track.sampleRateHz ? `${(track.sampleRateHz / 1000).toFixed(1)}kHz` : null,
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <tr
                    key={track.id}
                    onClick={() => onSelectTrack(track)}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectTrack(track);
                      }
                    }}
                    className={`group cursor-pointer transition-colors outline-none focus-visible:bg-[#1D2330] ${
                      isActive
                        ? 'bg-[#17251E] text-[#86EFAC]'
                        : 'hover:bg-[#191E29] text-[#CBD5E1]'
                    }`}
                  >
                    <td className="py-2 pl-4 pr-2 font-mono text-xs tabular-nums">
                      {isActive ? (
                        isPlaying ? (
                          <Volume2 className="w-3.5 h-3.5 text-[#4ADE80]" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-[#4ADE80]" />
                        )
                      ) : (
                        <span className="text-[#64748B] group-hover:text-[#CBD5E1]">
                          {String(rowIdx + 1).padStart(2, '0')}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2 max-w-[260px]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {track.coverArtUrl ? (
                          <img
                            src={track.coverArtUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-6 h-6 rounded-xs object-cover shrink-0 border border-[#262B38]"
                          />
                        ) : null}
                        <span
                          className={`truncate font-medium ${
                            isActive ? 'text-[#4ADE80]' : 'text-[#F1F5F9]'
                          }`}
                        >
                          {track.title}
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-2 max-w-[180px] truncate text-[#94A3B8]">
                      {track.artist}
                    </td>
                    <td className="py-2 px-2 hidden md:table-cell max-w-[180px] truncate text-[#64748B]">
                      {track.album}
                    </td>
                    <td className="py-2 px-2 hidden lg:table-cell max-w-[160px] truncate font-mono text-xs text-[#64748B]">
                      {track.folderPath}
                    </td>
                    <td className="py-2 px-2 hidden sm:table-cell text-right font-mono text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                      {specs}
                    </td>
                    <td className="py-2 pl-2 pr-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className={isActive ? 'text-[#4ADE80]' : 'text-[#94A3B8]'}>
                        {formatDuration(track.duration)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
