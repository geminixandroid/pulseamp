# PulseAmp

Local-folder MP3 player with real-time audio visualizers, a 10-band graphic equalizer and a Winamp-inspired playlist catalog. Everything runs in the browser — your files are never uploaded anywhere.

**Live demo:** https://pulseamp.geminixandroid.com/

## Features

- **Open a local folder** via the File System Access API, or drag & drop a folder onto the window
- **ID3 tag parsing** (title, artist, album, embedded cover art; ID3v2.2/2.3/2.4)
- **Real-time visualizers** built on Web Audio + Canvas: spectrum, oscilloscope, radial, waterfall
- **10-band graphic equalizer**
- **Playlist / collection views** with sortable track table
- **Keyboard shortcuts:** `Space` play/pause, `←` / `→` previous/next, `M` mute, `S` shuffle, `R` repeat

## Browser support

**Chrome / Edge:** full support (File System Access API, remembers the last folder).
**Safari / Firefox:** the folder button falls back to a standard folder input and drag & drop works too; the last folder is not remembered. Files are streamed from disk, not loaded into memory.

## Tech stack

React 19 · TypeScript · Vite · Tailwind CSS 4 · lucide-react · Web Audio API

## Getting started

```bash
yarn install
yarn dev        # http://localhost:3000
yarn build      # production build into dist/
yarn preview    # serve the production build
yarn lint       # type check (tsc --noEmit)
```

## Project structure

```
src/
  App.tsx                  # app shell, folder loading, hotkeys
  components/              # PlayerDeck, EqualizerPanel, VisualizerCanvas, PlaylistTable, CollectionView
  hooks/useAudioEngine.ts  # Web Audio graph: playback, analyser, EQ
  utils/                   # folderScanner, id3Parser
  types/audio.ts
```
