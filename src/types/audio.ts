export type RepeatMode = 'off' | 'all' | 'one';

export type VisualizerMode = 'spectrum' | 'oscilloscope' | 'radial' | 'waterfall';

export type WorkspaceView = 'studio' | 'visualizer' | 'equalizer' | 'collection';

export type SortField = 'index' | 'title' | 'artist' | 'album' | 'folder' | 'bitrate' | 'duration';

export type SortDirection = 'asc' | 'desc';

export interface AudioTrack {
  id: string;
  index: number;
  fileHandle?: FileSystemFileHandle;
  file?: File;
  fileName: string;
  relativePath: string;
  folderPath: string;
  extension: string;
  sizeBytes: number | null;
  lastModified: number | null;
  // Extracted / parsed metadata
  title: string;
  artist: string;
  album: string;
  year: string;
  genre: string;
  trackNumber: number | null;
  duration: number | null;
  bitrateKbps: number | null;
  sampleRateHz: number | null;
  channelMode: string | null;
  isVbr: boolean;
  coverArtUrl: string | null;
  metadataParsed: boolean;
}

export interface ScanProgress {
  isScanning: boolean;
  folderName: string;
  totalFilesFound: number;
  processedCount: number;
  sourceMethod: 'fs-access' | 'drop-handle' | null;
}

export interface EqPreset {
  id: string;
  name: string;
  preampDb: number;
  bands: number[]; // 10 bands in dB (-12 to +12)
}

export const EQ_FREQUENCIES = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000] as const;

export const EQ_LABELS = ['60', '170', '310', '600', '1K', '3K', '6K', '12K', '14K', '16K'] as const;

export const EQ_PRESETS: EqPreset[] = [
  { id: 'flat', name: 'Flat', preampDb: 0, bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'rock', name: 'Rock', preampDb: -1, bands: [5, 4, 2.5, 0.5, -1, -0.5, 2, 4, 5.5, 6] },
  { id: 'electronic', name: 'Electronic', preampDb: -1, bands: [5, 4.5, 1.5, 0, -1.5, 2, 1, 2.5, 5, 5.5] },
  { id: 'jazz', name: 'Jazz', preampDb: 0, bands: [3.5, 2.5, 1, 2, -1.5, -1.5, 0, 1.5, 3, 4] },
  { id: 'classical', name: 'Classical', preampDb: 0, bands: [0, 0, 0, 0, 0, 0, -3, -3, -3, -4.5] },
  { id: 'bass', name: 'Bass Boost', preampDb: -2, bands: [7, 6, 4.5, 2.5, 1, 0, 0, 0, 0, 0] },
  { id: 'vocal', name: 'Vocal', preampDb: 0, bands: [-2.5, -2.5, -1.5, 1.5, 4, 4.5, 3, 1, 0, -1] },
  { id: 'club', name: 'Club', preampDb: -1, bands: [0, 0, 3, 4.5, 4.5, 4.5, 3, 0, 0, 0] },
];
