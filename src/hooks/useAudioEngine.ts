import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioTrack, EQ_FREQUENCIES, EQ_PRESETS, RepeatMode } from '../types/audio';
import { resolveTrackFile } from '../utils/folderScanner';

interface UseAudioEngineOptions {
  tracks: AudioTrack[];
  onDurationResolved?: (trackId: string, duration: number) => void;
}

export function useAudioEngine({ tracks, onDurationResolved }: UseAudioEngineOptions) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const preampNodeRef = useRef<GainNode | null>(null);
  const eqNodesRef = useRef<BiquadFilterNode[]>([]);
  const pannerNodeRef = useRef<StereoPannerNode | null>(null);
  const analyserNodeRef = useRef<AnalyserNode | null>(null);
  const masterGainNodeRef = useRef<GainNode | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);

  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [balance, setBalance] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [eqEnabled, setEqEnabled] = useState(true);
  const [preampDb, setPreampDb] = useState(0);
  const [eqBands, setEqBands] = useState<number[]>([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const [activePresetId, setActivePresetId] = useState<string>('flat');
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const currentTrackIdRef = useRef(currentTrackId);
  currentTrackIdRef.current = currentTrackId;
  const shuffleRef = useRef(shuffle);
  shuffleRef.current = shuffle;
  const repeatModeRef = useRef(repeatMode);
  repeatModeRef.current = repeatMode;

  const currentTrack = tracks.find((t) => t.id === currentTrackId) ?? null;

  const ensureAudioGraph = useCallback(() => {
    if (!audioRef.current) {
      const el = new Audio();
      el.preload = 'metadata';
      el.crossOrigin = 'anonymous';
      audioRef.current = el;
    }

    if (!audioCtxRef.current) {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioContextCtor();
      audioCtxRef.current = ctx;

      const source = ctx.createMediaElementSource(audioRef.current);
      sourceNodeRef.current = source;

      const preamp = ctx.createGain();
      preamp.gain.value = Math.pow(10, preampDb / 20);
      preampNodeRef.current = preamp;

      const filters = EQ_FREQUENCIES.map((freq, idx) => {
        const filter = ctx.createBiquadFilter();
        filter.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        filter.frequency.value = freq;
        filter.Q.value = 1.4;
        filter.gain.value = eqEnabled ? eqBands[idx] : 0;
        return filter;
      });
      eqNodesRef.current = filters;

      const panner = ctx.createStereoPanner();
      panner.pan.value = balance;
      pannerNodeRef.current = panner;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.78;
      analyser.minDecibels = -90;
      analyser.maxDecibels = -12;
      analyserNodeRef.current = analyser;

      const masterGain = ctx.createGain();
      masterGain.gain.value = isMuted ? 0 : volume;
      masterGainNodeRef.current = masterGain;

      // Wire graph: source -> preamp -> eq[0..9] -> panner -> analyser -> masterGain -> destination
      source.connect(preamp);
      let prev: AudioNode = preamp;
      for (const f of filters) {
        prev.connect(f);
        prev = f;
      }
      prev.connect(panner);
      panner.connect(analyser);
      analyser.connect(masterGain);
      masterGain.connect(ctx.destination);
    }

    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume();
    }
  }, [balance, eqBands, eqEnabled, isMuted, preampDb, volume]);

  // Sync EQ & Preamp live
  useEffect(() => {
    if (preampNodeRef.current) {
      preampNodeRef.current.gain.value = eqEnabled ? Math.pow(10, preampDb / 20) : 1;
    }
    eqNodesRef.current.forEach((node, idx) => {
      node.gain.value = eqEnabled ? (eqBands[idx] ?? 0) : 0;
    });
  }, [eqBands, eqEnabled, preampDb]);

  // Sync Master Gain & Balance
  useEffect(() => {
    if (masterGainNodeRef.current) {
      masterGainNodeRef.current.gain.value = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  useEffect(() => {
    if (pannerNodeRef.current) {
      pannerNodeRef.current.pan.value = balance;
    }
  }, [balance]);

  const playTrack = useCallback(
    async (track: AudioTrack) => {
      setPlaybackError(null);
      ensureAudioGraph();
      const audio = audioRef.current!;

      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }

      setCurrentTrackId(track.id);
      setCurrentTime(0);
      setDuration(track.duration ?? 0);

      try {
        const file = await resolveTrackFile(track);
        const objectUrl = URL.createObjectURL(file);
        activeObjectUrlRef.current = objectUrl;

        audio.src = objectUrl;
        audio.load();

        await audio.play();
        setIsPlaying(true);

        if ('mediaSession' in navigator) {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: track.title,
            artist: track.artist,
            album: track.album,
            artwork: track.coverArtUrl ? [{ src: track.coverArtUrl }] : [],
          });
        }
      } catch (err) {
        setIsPlaying(false);
        setPlaybackError(
          err instanceof Error
            ? `Unable to access or play file: ${err.message}`
            : 'Unable to play this file.',
        );
      }
    },
    [ensureAudioGraph],
  );

  const togglePlayPause = useCallback(async () => {
    const list = tracksRef.current;
    if (list.length === 0) return;

    if (!currentTrackIdRef.current) {
      await playTrack(list[0]);
      return;
    }

    ensureAudioGraph();
    const audio = audioRef.current;
    if (!audio) return;

    if (audio.paused) {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [ensureAudioGraph, playTrack]);

  const stop = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    setCurrentTime(0);
    setIsPlaying(false);
  }, []);

  const nextTrack = useCallback(
    async (fromEnded = false) => {
      const list = tracksRef.current;
      if (list.length === 0) return;

      const curId = currentTrackIdRef.current;
      const curIdx = list.findIndex((t) => t.id === curId);

      if (fromEnded && repeatModeRef.current === 'one' && curIdx !== -1) {
        await playTrack(list[curIdx]);
        return;
      }

      if (shuffleRef.current && list.length > 1) {
        let randIdx = Math.floor(Math.random() * list.length);
        if (randIdx === curIdx) {
          randIdx = (curIdx + 1) % list.length;
        }
        await playTrack(list[randIdx]);
        return;
      }

      const nextIdx = curIdx === -1 ? 0 : curIdx + 1;
      if (nextIdx >= list.length) {
        if (repeatModeRef.current === 'all' || !fromEnded) {
          await playTrack(list[0]);
        } else {
          stop();
        }
      } else {
        await playTrack(list[nextIdx]);
      }
    },
    [playTrack, stop],
  );

  const prevTrack = useCallback(async () => {
    const list = tracksRef.current;
    if (list.length === 0) return;

    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }

    const curId = currentTrackIdRef.current;
    const curIdx = list.findIndex((t) => t.id === curId);
    const prevIdx = curIdx <= 0 ? list.length - 1 : curIdx - 1;
    await playTrack(list[prevIdx]);
  }, [playTrack]);

  const seek = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(seconds)) return;
    const clamped = Math.max(0, Math.min(seconds, audio.duration || seconds));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  // Wire HTMLAudioElement events
  useEffect(() => {
    if (!audioRef.current) {
      const el = new Audio();
      el.preload = 'metadata';
      el.crossOrigin = 'anonymous';
      audioRef.current = el;
    }
    const audio = audioRef.current;

    const handleTimeUpdate = () => setCurrentTime(audio.currentTime);
    const handleLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
        if (currentTrackIdRef.current && onDurationResolved) {
          onDurationResolved(currentTrackIdRef.current, audio.duration);
        }
      }
    };
    const handleEnded = () => {
      void nextTrack(true);
    };
    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);
    const handleError = () => {
      setIsPlaying(false);
      setPlaybackError('Could not decode audio file.');
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('error', handleError);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('error', handleError);
    };
  }, [nextTrack, onDurationResolved]);

  // MediaSession hardware key support in Chrome
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    ms.setActionHandler('play', () => void togglePlayPause());
    ms.setActionHandler('pause', () => void togglePlayPause());
    ms.setActionHandler('previoustrack', () => void prevTrack());
    ms.setActionHandler('nexttrack', () => void nextTrack());
    ms.setActionHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') seek(details.seekTime);
    });
  }, [nextTrack, prevTrack, seek, togglePlayPause]);

  // Cleanup URLs and AudioContext on unmount
  useEffect(() => {
    return () => {
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close();
      }
    };
  }, []);

  const setEqBand = useCallback((bandIdx: number, gainDb: number) => {
    setActivePresetId('custom');
    setEqBands((prev) => {
      const next = [...prev];
      next[bandIdx] = Math.max(-12, Math.min(12, gainDb));
      return next;
    });
  }, []);

  const applyPreset = useCallback((presetId: string) => {
    const preset = EQ_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    setPreampDb(preset.preampDb);
    setEqBands([...preset.bands]);
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  return {
    analyserNode: analyserNodeRef.current,
    currentTrack,
    currentTrackId,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    balance,
    shuffle,
    repeatMode,
    eqEnabled,
    preampDb,
    eqBands,
    activePresetId,
    playbackError,
    playTrack,
    togglePlayPause,
    stop,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    setIsMuted,
    setBalance,
    setShuffle,
    cycleRepeat,
    setEqEnabled,
    setPreampDb,
    setEqBand,
    applyPreset,
  };
}
