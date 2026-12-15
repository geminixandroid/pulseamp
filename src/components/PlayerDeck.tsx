import { useState } from 'react';
import {
  Disc3,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
  AlertCircle,
} from 'lucide-react';
import { AudioTrack, RepeatMode } from '../types/audio';
import { formatDuration } from '../utils/id3Parser';
import { MiniSpectrumCanvas } from './VisualizerCanvas';

interface PlayerDeckProps {
  track: AudioTrack | null;
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  balance: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  playbackError: string | null;
  onTogglePlay: () => void;
  onStop: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onBalanceChange: (val: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onCycleVisualizer: () => void;
}

export function PlayerDeck({
  track,
  analyser,
  isPlaying,
  currentTime,
  duration,
  volume,
  isMuted,
  balance,
  shuffle,
  repeatMode,
  playbackError,
  onTogglePlay,
  onStop,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onBalanceChange,
  onToggleShuffle,
  onCycleRepeat,
  onCycleVisualizer,
}: PlayerDeckProps) {
  const [showRemaining, setShowRemaining] = useState(false);

  const safeDuration = duration > 0 ? duration : track?.duration ?? 0;
  const progressPct = safeDuration > 0 ? Math.min(100, (currentTime / safeDuration) * 100) : 0;

  const displayClock =
    showRemaining && safeDuration > 0
      ? `-${formatDuration(Math.max(0, safeDuration - currentTime))}`
      : formatDuration(currentTime);

  const specsParts: string[] = [];
  if (track) {
    specsParts.push(track.extension);
    if (track.bitrateKbps) {
      specsParts.push(`${track.bitrateKbps} kbps${track.isVbr ? ' VBR' : ''}`);
    }
    if (track.sampleRateHz) {
      specsParts.push(`${(track.sampleRateHz / 1000).toFixed(1)} kHz`);
    }
    if (track.channelMode) {
      specsParts.push(track.channelMode);
    }
  }

  return (
    <section
      aria-label="Audio Player Deck"
      className="bg-[#14171F] border border-[#262B38] rounded-lg p-4 sm:p-5 flex flex-col gap-4"
    >
      {/* Top LCD Readout Row */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        {/* Cover Art + Digital Clock Bay */}
        <div className="flex items-center gap-3.5 shrink-0">
          <div className="w-16 h-16 rounded-md bg-[#090B0F] border border-[#262B38] overflow-hidden flex items-center justify-center shrink-0">
            {track?.coverArtUrl ? (
              <img
                src={track.coverArtUrl}
                alt={`${track.album} cover art`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <Disc3
                className={`w-7 h-7 text-[#475569] ${isPlaying ? 'animate-spin' : ''}`}
                style={{ animationDuration: '6s' }}
              />
            )}
          </div>

          <div className="bg-[#090B0F] border border-[#232938] rounded-md px-3 py-2 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowRemaining((prev) => !prev)}
              title="Click to toggle elapsed / remaining time"
              className="font-mono text-xl sm:text-2xl font-semibold tracking-tight text-[#4ADE80] tabular-nums hover:text-[#86EFAC] transition-colors cursor-pointer whitespace-nowrap"
            >
              {displayClock}
            </button>
            <MiniSpectrumCanvas
              analyser={analyser}
              isPlaying={isPlaying}
              onClick={onCycleVisualizer}
            />
          </div>
        </div>

        {/* Active Track Metadata */}
        <div className="min-w-0 flex-1 flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-display text-lg font-semibold text-[#F1F5F9] truncate">
              {track ? track.title : 'No Track Loaded'}
            </h2>
            {track && (
              <span className="font-mono text-xs text-[#94A3B8] tabular-nums whitespace-nowrap shrink-0">
                #{String(track.index + 1).padStart(2, '0')}
              </span>
            )}
          </div>
          <p className="text-sm text-[#94A3B8] truncate">
            {track
              ? `${track.artist}${track.album ? ` · ${track.album}` : ''}${track.year ? ` · ${track.year}` : ''}`
              : 'Choose a local folder or drop MP3 files to start listening'}
          </p>
          <div className="font-mono text-xs text-[#64748B] truncate tabular-nums">
            {specsParts.length > 0 ? specsParts.join(' · ') : 'Ready for local audio playback'}
          </div>
        </div>
      </div>

      {playbackError && (
        <div
          role="alert"
          className="flex items-center gap-2 text-xs text-[#FCA5A5] bg-[#7F1D1D]/30 border border-[#EF4444]/40 rounded px-3 py-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 text-[#EF4444]" />
          <span>{playbackError}</span>
        </div>
      )}

      {/* Seek Scrubber */}
      <div className="flex items-center gap-3">
        <span className="font-mono text-xs text-[#94A3B8] tabular-nums w-11 text-right shrink-0">
          {formatDuration(currentTime)}
        </span>
        <div className="relative flex-1 flex items-center">
          <div className="w-full h-1.5 bg-[#090B0F] border border-[#232938] rounded-full overflow-hidden pointer-events-none">
            <div
              className="h-full bg-[#22C55E] transition-[width] duration-75"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <input
            type="range"
            aria-label="Seek track position"
            min={0}
            max={safeDuration || 100}
            step={0.25}
            value={Math.min(currentTime, safeDuration || 0)}
            disabled={!track || safeDuration <= 0}
            onChange={(e) => onSeek(parseFloat(e.target.value))}
            className="absolute inset-0 w-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
          />
        </div>
        <span className="font-mono text-xs text-[#94A3B8] tabular-nums w-11 shrink-0">
          {formatDuration(safeDuration)}
        </span>
      </div>

      {/* Transport & Gain Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-1 border-t border-[#1E2330]">
        {/* Primary Transport Buttons */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPrev}
            disabled={!track}
            aria-label="Previous track"
            title="Previous track"
            className="h-10 w-10 flex items-center justify-center rounded-md bg-[#1B1F2A] border border-[#282E3D] text-[#CBD5E1] hover:text-white hover:border-[#3B4459] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4ADE80]"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="h-10 px-4 flex items-center justify-center gap-2 rounded-md bg-[#22C55E] text-[#052E16] font-semibold text-sm hover:bg-[#4ADE80] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white"
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={onStop}
            disabled={!track}
            aria-label="Stop"
            title="Stop"
            className="h-10 w-10 flex items-center justify-center rounded-md bg-[#1B1F2A] border border-[#282E3D] text-[#CBD5E1] hover:text-white hover:border-[#3B4459] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4ADE80]"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>

          <button
            type="button"
            onClick={onNext}
            disabled={!track}
            aria-label="Next track"
            title="Next track"
            className="h-10 w-10 flex items-center justify-center rounded-md bg-[#1B1F2A] border border-[#282E3D] text-[#CBD5E1] hover:text-white hover:border-[#3B4459] disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4ADE80]"
          >
            <SkipForward className="w-4 h-4" />
          </button>

          <div className="w-px h-6 bg-[#262B38] mx-1" aria-hidden="true" />

          <button
            type="button"
            onClick={onToggleShuffle}
            aria-pressed={shuffle}
            title="Shuffle (S)"
            className={`h-10 px-3 flex items-center gap-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#4ADE80] ${
              shuffle
                ? 'bg-[#166534]/35 border-[#22C55E]/60 text-[#4ADE80]'
                : 'bg-[#1B1F2A] border-[#282E3D] text-[#94A3B8] hover:text-white'
            }`}
          >
            <Shuffle className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Shuffle</span>
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            title="Cycle Repeat Mode (R)"
            className={`h-10 px-3 flex items-center gap-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#4ADE80] ${
              repeatMode !== 'off'
                ? 'bg-[#166534]/35 border-[#22C55E]/60 text-[#4ADE80]'
                : 'bg-[#1B1F2A] border-[#282E3D] text-[#94A3B8] hover:text-white'
            }`}
          >
            {repeatMode === 'one' ? (
              <Repeat1 className="w-3.5 h-3.5" />
            ) : (
              <Repeat className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {repeatMode === 'off' ? 'Repeat Off' : repeatMode === 'all' ? 'Repeat All' : 'Repeat One'}
            </span>
          </button>
        </div>

        {/* Volume & Balance Controls */}
        <div className="flex items-center gap-4">
          <div className="hidden md:flex items-center gap-2">
            <span className="text-xs text-[#64748B] whitespace-nowrap">Bal</span>
            <input
              type="range"
              aria-label="Stereo balance"
              min={-1}
              max={1}
              step={0.05}
              value={balance}
              onChange={(e) => onBalanceChange(parseFloat(e.target.value))}
              onDoubleClick={() => onBalanceChange(0)}
              title={`Balance: ${balance === 0 ? 'Center' : balance < 0 ? `L ${Math.round(Math.abs(balance) * 100)}%` : `R ${Math.round(balance * 100)}%`} (double-click to center)`}
              className="audio-slider w-20"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              title="Mute (M)"
              className="h-9 w-9 flex items-center justify-center rounded text-[#94A3B8] hover:text-white hover:bg-[#1B1F2A] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#4ADE80]"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4 text-[#F59E0B]" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              aria-label="Master volume"
              min={0}
              max={1}
              step={0.01}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
              className="audio-slider w-24 sm:w-28"
            />
            <span className="font-mono text-xs text-[#94A3B8] tabular-nums w-9 text-right">
              {Math.round((isMuted ? 0 : volume) * 100)}%
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
