import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, FolderOpen } from 'lucide-react';
import { CollectionView } from './components/CollectionView';
import { EqualizerPanel } from './components/EqualizerPanel';
import { PlayerDeck } from './components/PlayerDeck';
import { PlaylistTable } from './components/PlaylistTable';
import { VisualizerCanvas } from './components/VisualizerCanvas';
import { useAudioEngine } from './hooks/useAudioEngine';
import { AudioTrack, ScanProgress, VisualizerMode, WorkspaceView } from './types/audio';
import {
  buildInitialTrack,
  enrichTrackMetadata,
  extractHandlesFromDataTransfer,
  getLastDirectoryHandle,
  isFileSystemAccessSupported,
  pickAndScanDirectory,
  RawScannedEntry,
  rescanDirectoryHandle,
} from './utils/folderScanner';

const VISUALIZER_ORDER: VisualizerMode[] = ['spectrum', 'oscilloscope', 'radial', 'waterfall'];

const NAV_VIEWS: { id: WorkspaceView; label: string }[] = [
  { id: 'studio', label: 'Studio' },
  { id: 'visualizer', label: 'Visualizer' },
  { id: 'equalizer', label: 'Equalizer' },
  { id: 'collection', label: 'Collection' },
];

export default function App() {
  const [activeView, setActiveView] = useState<WorkspaceView>('studio');
  const [visualizerMode, setVisualizerMode] = useState<VisualizerMode>('spectrum');
  const [tracks, setTracks] = useState<AudioTrack[]>([]);
  const [scanProgress, setScanProgress] = useState<ScanProgress>({
    isScanning: false,
    folderName: '',
    totalFilesFound: 0,
    processedCount: 0,
    sourceMethod: null,
  });
  const [scanNotice, setScanNotice] = useState<{
    message: string;
    showOpenTabLink?: boolean;
  } | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [savedHandleInfo, setSavedHandleInfo] = useState<{
    handle: FileSystemDirectoryHandle;
    name: string;
  } | null>(null);

  const scanRunIdRef = useRef(0);
  const tracksRef = useRef<AudioTrack[]>(tracks);
  tracksRef.current = tracks;

  // Check if a previously granted FileSystemDirectoryHandle exists in IndexedDB
  useEffect(() => {
    if (!isFileSystemAccessSupported()) return;
    void getLastDirectoryHandle().then((res) => {
      if (res) {
        setSavedHandleInfo({ handle: res.handle, name: res.name });
      }
    });
  }, []);

  // Revoke cover art Object URLs on unmount
  useEffect(() => {
    return () => {
      for (const t of tracksRef.current) {
        if (t.coverArtUrl) URL.revokeObjectURL(t.coverArtUrl);
      }
    };
  }, []);

  const handleDurationResolved = useCallback((trackId: string, resolvedDuration: number) => {
    setTracks((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, duration: resolvedDuration } : t)),
    );
  }, []);

  const engine = useAudioEngine({
    tracks,
    onDurationResolved: handleDurationResolved,
  });

  const revokeExistingCovers = (list: AudioTrack[]) => {
    for (const t of list) {
      if (t.coverArtUrl) URL.revokeObjectURL(t.coverArtUrl);
    }
  };

  const ingestScannedEntries = useCallback(
    async (
      folderName: string,
      rawEntries: RawScannedEntry[],
      sourceMethod: ScanProgress['sourceMethod'],
    ) => {
      setScanNotice(null);
      if (rawEntries.length === 0) {
        setScanNotice({
          message:
            'No supported audio files (.mp3, .flac, .wav, .ogg, .m4a, .aac) were found in that folder.',
        });
        return;
      }

      const runId = ++scanRunIdRef.current;
      revokeExistingCovers(tracksRef.current);

      const initialTracks = rawEntries.map((raw, i) => buildInitialTrack(raw, i));

      setTracks(initialTracks);
      setScanProgress({
        isScanning: true,
        folderName,
        totalFilesFound: initialTracks.length,
        processedCount: 0,
        sourceMethod,
      });

      // Progressive lightweight ID3/MPEG header parsing via FileSystemFileHandle
      // Reads only tag/header slices without keeping File objects in memory
      const BATCH_SIZE = 8;
      for (let i = 0; i < initialTracks.length; i += BATCH_SIZE) {
        if (scanRunIdRef.current !== runId) return;

        const batch = initialTracks.slice(i, i + BATCH_SIZE);
        const enrichedBatch = await Promise.all(batch.map((t) => enrichTrackMetadata(t)));

        if (scanRunIdRef.current !== runId) {
          for (const item of enrichedBatch) {
            if (item.coverArtUrl) URL.revokeObjectURL(item.coverArtUrl);
          }
          return;
        }

        const enrichedMap = new Map(enrichedBatch.map((item) => [item.id, item]));
        setTracks((prev) => prev.map((t) => enrichedMap.get(t.id) ?? t));
        setScanProgress((prev) => ({
          ...prev,
          processedCount: Math.min(initialTracks.length, i + batch.length),
        }));

        await new Promise((r) => setTimeout(r, 0));
      }

      if (scanRunIdRef.current === runId) {
        setScanProgress((prev) => ({
          ...prev,
          isScanning: false,
          processedCount: initialTracks.length,
        }));
      }
    },
    [],
  );

  const handleChooseFolder = useCallback(async () => {
    setScanNotice(null);

    if (!isFileSystemAccessSupported()) {
      setScanNotice({
        message:
          'File System Access API (showDirectoryPicker) is not supported in this browser. Please open PulseAmp in desktop Chrome or Edge, or drag and drop a folder onto the window.',
      });
      return;
    }

    try {
      const res = await pickAndScanDirectory();
      if (res) {
        const latest = await getLastDirectoryHandle();
        if (latest) {
          setSavedHandleInfo({ handle: latest.handle, name: latest.name });
        }
        await ingestScannedEntries(res.folderName, res.entries, 'fs-access');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      if (err instanceof DOMException && err.name === 'SecurityError') {
        setScanNotice({
          message:
            'Chrome blocks window.showDirectoryPicker() inside embedded preview iframes. Open PulseAmp in a standalone Chrome tab to pick folders via File System Access, or drag and drop a folder directly onto this window.',
          showOpenTabLink: true,
        });
        return;
      }
      setScanNotice({
        message:
          err instanceof Error
            ? `Folder access failed: ${err.message}`
            : 'Unable to access the selected folder.',
      });
    }
  }, [ingestScannedEntries]);

  const handleRescanLast = useCallback(async () => {
    if (!savedHandleInfo?.handle) return;
    setScanNotice(null);
    try {
      const res = await rescanDirectoryHandle(savedHandleInfo.handle);
      if (res) {
        await ingestScannedEntries(res.folderName, res.entries, 'fs-access');
      } else {
        setScanNotice({ message: 'Read permission for the previous folder was not granted.' });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'SecurityError') {
        setScanNotice({
          message:
            'Permission prompts for File System Access handles require a top-level Chrome tab.',
          showOpenTabLink: true,
        });
        return;
      }
      setScanNotice({
        message: 'Could not re-open the previous folder. Please choose the folder again.',
      });
    }
  }, [ingestScannedEntries, savedHandleInfo]);

  const handleClearPlaylist = () => {
    scanRunIdRef.current += 1;
    engine.stop();
    revokeExistingCovers(tracks);
    setTracks([]);
    setScanProgress({
      isScanning: false,
      folderName: '',
      totalFilesFound: 0,
      processedCount: 0,
      sourceMethod: null,
    });
  };

  const handleCycleVisualizer = useCallback(() => {
    setVisualizerMode((prev) => {
      const idx = VISUALIZER_ORDER.indexOf(prev);
      return VISUALIZER_ORDER[(idx + 1) % VISUALIZER_ORDER.length];
    });
  }, []);

  // Drag & Drop handlers using FileSystemHandle
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDraggingOver) setIsDraggingOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget === e.target) {
      setIsDraggingOver(false);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    if (!e.dataTransfer) return;
    const { folderName, entries } = await extractHandlesFromDataTransfer(e.dataTransfer);
    await ingestScannedEntries(folderName, entries, 'drop-handle');
  };

  // Global keyboard shortcuts for player control
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea') return;

      if (e.code === 'Space') {
        e.preventDefault();
        void engine.togglePlayPause();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        engine.seek(engine.currentTime + 5);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        engine.seek(engine.currentTime - 5);
      } else if (e.key === 'm' || e.key === 'M') {
        engine.setIsMuted(!engine.isMuted);
      } else if (e.key === 's' || e.key === 'S') {
        engine.setShuffle(!engine.shuffle);
      } else if (e.key === 'r' || e.key === 'R') {
        engine.cycleRepeat();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [engine]);

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="min-h-screen bg-[#0B0D11] text-[#E6E9F0] flex flex-col relative"
    >
      {/* Drag & Drop Folder Overlay */}
      {isDraggingOver && (
        <div
          onDragLeave={() => setIsDraggingOver(false)}
          className="fixed inset-0 z-50 bg-[#0B0D11]/90 border-2 border-dashed border-[#4ADE80] m-4 rounded-xl flex flex-col items-center justify-center gap-3 pointer-events-none"
        >
          <FolderOpen className="w-10 h-10 text-[#4ADE80]" />
          <p className="font-display text-xl font-semibold text-[#F1F5F9]">
            Drop folder to access local audio files
          </p>
          <p className="text-sm text-[#94A3B8]">
            Subfolders and MP3/FLAC/WAV/OGG/M4A handles will be indexed immediately
          </p>
        </div>
      )}

      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="border-b border-[#1E2330] bg-[#0E1117] sticky top-0 z-30">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('studio');
            }}
            className="font-display text-lg font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            PulseAmp
          </a>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav aria-label="Workspace views" className="hidden md:flex items-center gap-6">
            {NAV_VIEWS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 cursor-pointer ${
                  activeView === item.id
                    ? 'text-[#4ADE80] border-[#4ADE80]'
                    : 'text-[#94A3B8] border-transparent hover:text-[#F1F5F9]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => void handleChooseFolder()}
              className="px-4 py-2 rounded-md bg-[#22C55E] text-[#052E16] text-xs sm:text-sm font-semibold hover:bg-[#4ADE80] transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
            >
              <FolderOpen className="w-4 h-4" />
              <span>Choose Folder</span>
            </button>
          </div>
        </div>

        {/* Mobile View Switcher Row (shown only < md) */}
        <div className="md:hidden border-t border-[#1A1F2B] px-4 py-2 flex items-center gap-4 overflow-x-auto">
          {NAV_VIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`text-xs font-medium whitespace-nowrap shrink-0 py-1 ${
                activeView === item.id ? 'text-[#4ADE80]' : 'text-[#94A3B8]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Workspace Container */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col gap-6">
        {scanNotice && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 bg-[#78350F]/25 border border-[#F59E0B]/40 text-[#FDE68A] text-xs px-4 py-3 rounded-lg"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#F59E0B] shrink-0" />
              <span>{scanNotice.message}</span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {scanNotice.showOpenTabLink && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-[#F59E0B] text-[#0B0D11] font-semibold hover:bg-[#FBBF24] transition-colors whitespace-nowrap"
                >
                  <span>Open in Chrome Tab</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setScanNotice(null)}
                className="text-[#FDE68A] hover:text-white underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {activeView === 'studio' && (
          <>
            {/* Top Split: Deck + EQ (Left) & Live Visualizer (Right) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 flex flex-col gap-5">
                <PlayerDeck
                  track={engine.currentTrack}
                  analyser={engine.analyserNode}
                  isPlaying={engine.isPlaying}
                  currentTime={engine.currentTime}
                  duration={engine.duration}
                  volume={engine.volume}
                  isMuted={engine.isMuted}
                  balance={engine.balance}
                  shuffle={engine.shuffle}
                  repeatMode={engine.repeatMode}
                  playbackError={engine.playbackError}
                  onTogglePlay={() => void engine.togglePlayPause()}
                  onStop={engine.stop}
                  onPrev={() => void engine.prevTrack()}
                  onNext={() => void engine.nextTrack()}
                  onSeek={engine.seek}
                  onVolumeChange={(v) => {
                    engine.setIsMuted(false);
                    engine.setVolume(v);
                  }}
                  onToggleMute={() => engine.setIsMuted(!engine.isMuted)}
                  onBalanceChange={engine.setBalance}
                  onToggleShuffle={() => engine.setShuffle(!engine.shuffle)}
                  onCycleRepeat={engine.cycleRepeat}
                  onCycleVisualizer={handleCycleVisualizer}
                />

                <EqualizerPanel
                  enabled={engine.eqEnabled}
                  preampDb={engine.preampDb}
                  bands={engine.eqBands}
                  activePresetId={engine.activePresetId}
                  onToggleEnabled={() => engine.setEqEnabled(!engine.eqEnabled)}
                  onPreampChange={engine.setPreampDb}
                  onBandChange={engine.setEqBand}
                  onApplyPreset={engine.applyPreset}
                />
              </div>

              <div className="lg:col-span-5 flex flex-col">
                <VisualizerCanvas
                  analyser={engine.analyserNode}
                  isPlaying={engine.isPlaying}
                  mode={visualizerMode}
                  onModeChange={setVisualizerMode}
                  className="h-full min-h-[320px]"
                />
              </div>
            </div>

            {/* Winamp-Style Playlist Table */}
            <PlaylistTable
              tracks={tracks}
              currentTrackId={engine.currentTrackId}
              isPlaying={engine.isPlaying}
              scanProgress={scanProgress}
              canRescanLast={Boolean(savedHandleInfo)}
              lastFolderName={savedHandleInfo?.name ?? null}
              onSelectTrack={(t) => void engine.playTrack(t)}
              onChooseFolder={() => void handleChooseFolder()}
              onRescanLast={() => void handleRescanLast()}
              onClearPlaylist={handleClearPlaylist}
            />
          </>
        )}

        {activeView === 'visualizer' && (
          <div className="flex flex-col gap-5">
            <VisualizerCanvas
              analyser={engine.analyserNode}
              isPlaying={engine.isPlaying}
              mode={visualizerMode}
              onModeChange={setVisualizerMode}
              className="h-[54vh] min-h-[380px]"
            />
            <PlayerDeck
              track={engine.currentTrack}
              analyser={engine.analyserNode}
              isPlaying={engine.isPlaying}
              currentTime={engine.currentTime}
              duration={engine.duration}
              volume={engine.volume}
              isMuted={engine.isMuted}
              balance={engine.balance}
              shuffle={engine.shuffle}
              repeatMode={engine.repeatMode}
              playbackError={engine.playbackError}
              onTogglePlay={() => void engine.togglePlayPause()}
              onStop={engine.stop}
              onPrev={() => void engine.prevTrack()}
              onNext={() => void engine.nextTrack()}
              onSeek={engine.seek}
              onVolumeChange={(v) => {
                engine.setIsMuted(false);
                engine.setVolume(v);
              }}
              onToggleMute={() => engine.setIsMuted(!engine.isMuted)}
              onBalanceChange={engine.setBalance}
              onToggleShuffle={() => engine.setShuffle(!engine.shuffle)}
              onCycleRepeat={engine.cycleRepeat}
              onCycleVisualizer={handleCycleVisualizer}
            />
          </div>
        )}

        {activeView === 'equalizer' && (
          <div className="flex flex-col gap-5">
            <EqualizerPanel
              enabled={engine.eqEnabled}
              preampDb={engine.preampDb}
              bands={engine.eqBands}
              activePresetId={engine.activePresetId}
              onToggleEnabled={() => engine.setEqEnabled(!engine.eqEnabled)}
              onPreampChange={engine.setPreampDb}
              onBandChange={engine.setEqBand}
              onApplyPreset={engine.applyPreset}
              expanded
            />
            <PlayerDeck
              track={engine.currentTrack}
              analyser={engine.analyserNode}
              isPlaying={engine.isPlaying}
              currentTime={engine.currentTime}
              duration={engine.duration}
              volume={engine.volume}
              isMuted={engine.isMuted}
              balance={engine.balance}
              shuffle={engine.shuffle}
              repeatMode={engine.repeatMode}
              playbackError={engine.playbackError}
              onTogglePlay={() => void engine.togglePlayPause()}
              onStop={engine.stop}
              onPrev={() => void engine.prevTrack()}
              onNext={() => void engine.nextTrack()}
              onSeek={engine.seek}
              onVolumeChange={(v) => {
                engine.setIsMuted(false);
                engine.setVolume(v);
              }}
              onToggleMute={() => engine.setIsMuted(!engine.isMuted)}
              onBalanceChange={engine.setBalance}
              onToggleShuffle={() => engine.setShuffle(!engine.shuffle)}
              onCycleRepeat={engine.cycleRepeat}
              onCycleVisualizer={handleCycleVisualizer}
            />
          </div>
        )}

        {activeView === 'collection' && (
          <div className="flex flex-col gap-5">
            <PlayerDeck
              track={engine.currentTrack}
              analyser={engine.analyserNode}
              isPlaying={engine.isPlaying}
              currentTime={engine.currentTime}
              duration={engine.duration}
              volume={engine.volume}
              isMuted={engine.isMuted}
              balance={engine.balance}
              shuffle={engine.shuffle}
              repeatMode={engine.repeatMode}
              playbackError={engine.playbackError}
              onTogglePlay={() => void engine.togglePlayPause()}
              onStop={engine.stop}
              onPrev={() => void engine.prevTrack()}
              onNext={() => void engine.nextTrack()}
              onSeek={engine.seek}
              onVolumeChange={(v) => {
                engine.setIsMuted(false);
                engine.setVolume(v);
              }}
              onToggleMute={() => engine.setIsMuted(!engine.isMuted)}
              onBalanceChange={engine.setBalance}
              onToggleShuffle={() => engine.setShuffle(!engine.shuffle)}
              onCycleRepeat={engine.cycleRepeat}
              onCycleVisualizer={handleCycleVisualizer}
            />
            <CollectionView
              tracks={tracks}
              folderName={scanProgress.folderName}
              onPlayTrack={(t) => void engine.playTrack(t)}
              onChooseFolder={() => void handleChooseFolder()}
            />
          </div>
        )}
      </main>
    </div>
  );
}
