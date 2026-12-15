export interface ParsedAudioMetadata {
  title: string | null;
  artist: string | null;
  album: string | null;
  year: string | null;
  genre: string | null;
  trackNumber: number | null;
  duration: number | null;
  bitrateKbps: number | null;
  sampleRateHz: number | null;
  channelMode: string | null;
  isVbr: boolean;
  coverArtUrl: string | null;
}

const ID3V1_GENRES = [
  'Blues', 'Classic Rock', 'Country', 'Dance', 'Disco', 'Funk', 'Grunge', 'Hip-Hop',
  'Jazz', 'Metal', 'New Age', 'Oldies', 'Other', 'Pop', 'R&B', 'Rap', 'Reggae', 'Rock',
  'Techno', 'Industrial', 'Alternative', 'Ska', 'Death Metal', 'Pranks', 'Soundtrack',
  'Euro-Techno', 'Ambient', 'Trip-Hop', 'Vocal', 'Jazz+Funk', 'Fusion', 'Trance',
  'Classical', 'Instrumental', 'Acid', 'House', 'Game', 'Sound Clip', 'Gospel', 'Noise',
  'AlternRock', 'Bass', 'Soul', 'Punk', 'Space', 'Meditative', 'Instrumental Pop',
  'Instrumental Rock', 'Ethnic', 'Gothic', 'Darkwave', 'Techno-Industrial', 'Electronic',
  'Pop-Folk', 'Eurodance', 'Dream', 'Southern Rock', 'Comedy', 'Cult', 'Gangsta',
  'Top 40', 'Christian Rap', 'Pop/Funk', 'Jungle', 'Native American', 'Cabaret',
  'New Wave', 'Psychadelic', 'Rave', 'Showtunes', 'Trailer', 'Lo-Fi', 'Tribal',
  'Acid Punk', 'Acid Jazz', 'Polka', 'Retro', 'Musical', 'Rock & Roll', 'Hard Rock',
];

const BITRATE_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const BITRATE_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const SAMPLE_RATE_V1 = [44100, 48000, 32000, 0];
const SAMPLE_RATE_V2 = [22050, 24000, 16000, 0];
const SAMPLE_RATE_V25 = [11025, 12000, 8000, 0];
const CHANNEL_MODES = ['Stereo', 'Joint Stereo', 'Dual Channel', 'Mono'];

function readSynchsafe(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function readUint24BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 16) | (bytes[offset + 1] << 8) | bytes[offset + 2];
}

function decodeText(bytes: Uint8Array, encoding: number): string {
  if (bytes.length === 0) return '';
  try {
    let decoderLabel = 'iso-8859-1';
    let slice = bytes;
    if (encoding === 0) {
      decoderLabel = 'iso-8859-1';
    } else if (encoding === 1) {
      if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
        decoderLabel = 'utf-16le';
        slice = bytes.subarray(2);
      } else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
        decoderLabel = 'utf-16be';
        slice = bytes.subarray(2);
      } else {
        decoderLabel = 'utf-16le';
      }
    } else if (encoding === 2) {
      decoderLabel = 'utf-16be';
    } else if (encoding === 3) {
      decoderLabel = 'utf-8';
    }
    const text = new TextDecoder(decoderLabel).decode(slice);
    return text.replace(/\0+$/g, '').trim();
  } catch {
    return '';
  }
}

function decodeLatin1(bytes: Uint8Array): string {
  let str = '';
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0) break;
    str += String.fromCharCode(bytes[i]);
  }
  return str.trim();
}

function parseGenreString(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return '';
  const match = /^\((\d+)\)(.*)$/.exec(cleaned);
  if (match) {
    const idx = parseInt(match[1], 10);
    const rest = match[2].trim();
    if (rest) return rest;
    return ID3V1_GENRES[idx] ?? cleaned;
  }
  if (/^\d+$/.test(cleaned)) {
    const idx = parseInt(cleaned, 10);
    return ID3V1_GENRES[idx] ?? cleaned;
  }
  return cleaned;
}

function parseApicFrame(payload: Uint8Array, isV22: boolean): string | null {
  if (payload.length < 10) return null;
  const encoding = payload[0];
  let pos = 1;
  let mime = 'image/jpeg';

  if (isV22) {
    const fmt = String.fromCharCode(payload[1], payload[2], payload[3]).toUpperCase();
    mime = fmt === 'PNG' ? 'image/png' : 'image/jpeg';
    pos = 4;
  } else {
    const mimeEnd = payload.indexOf(0, pos);
    if (mimeEnd === -1 || mimeEnd > pos + 64) return null;
    const rawMime = decodeLatin1(payload.subarray(pos, mimeEnd)).toLowerCase();
    if (rawMime.includes('png')) mime = 'image/png';
    else if (rawMime.includes('webp')) mime = 'image/webp';
    else if (rawMime.includes('gif')) mime = 'image/gif';
    else if (rawMime.startsWith('image/')) mime = rawMime;
    pos = mimeEnd + 1;
  }

  if (pos >= payload.length) return null;
  // Picture type byte
  pos += 1;

  // Skip description (null-terminated, 2-byte null for UTF-16)
  if (encoding === 1 || encoding === 2) {
    while (pos + 1 < payload.length) {
      if (payload[pos] === 0 && payload[pos + 1] === 0) {
        pos += 2;
        break;
      }
      pos += 2;
    }
  } else {
    const descEnd = payload.indexOf(0, pos);
    if (descEnd === -1) return null;
    pos = descEnd + 1;
  }

  if (pos >= payload.length - 8) return null;
  const imageBytes = payload.subarray(pos);
  // Sanity check for JPEG/PNG/GIF/WEBP magic bytes
  const isImage =
    (imageBytes[0] === 0xff && imageBytes[1] === 0xd8) ||
    (imageBytes[0] === 0x89 && imageBytes[1] === 0x50) ||
    (imageBytes[0] === 0x47 && imageBytes[1] === 0x49) ||
    (imageBytes[0] === 0x52 && imageBytes[1] === 0x49);

  if (!isImage) return null;
  const blob = new Blob([imageBytes.slice().buffer], { type: mime });
  return URL.createObjectURL(blob);
}

function parseMpegFrameInfo(
  bytes: Uint8Array,
  startOffset: number,
  fileSize: number,
): {
  bitrateKbps: number | null;
  sampleRateHz: number | null;
  channelMode: string | null;
  isVbr: boolean;
  estimatedDuration: number | null;
} {
  const limit = Math.min(bytes.length - 4, startOffset + 32768);
  for (let i = Math.max(0, startOffset); i < limit; i++) {
    if (bytes[i] !== 0xff || (bytes[i + 1] & 0xe0) !== 0xe0) continue;

    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    const b3 = bytes[i + 3];

    const versionBits = (b1 >> 3) & 0x03; // 00=2.5, 01=res, 10=2, 11=1
    const layerBits = (b1 >> 1) & 0x03; // 01=Layer III
    const bitrateIdx = (b2 >> 4) & 0x0f;
    const sampleRateIdx = (b2 >> 2) & 0x03;
    const padding = (b2 >> 1) & 0x01;
    const channelBits = (b3 >> 6) & 0x03;

    if (versionBits === 1 || layerBits !== 1 || bitrateIdx === 0 || bitrateIdx === 15 || sampleRateIdx === 3) {
      continue;
    }

    const isMpeg1 = versionBits === 3;
    const bitrate = isMpeg1 ? BITRATE_V1_L3[bitrateIdx] : BITRATE_V2_L3[bitrateIdx];
    const sampleRate =
      versionBits === 3
        ? SAMPLE_RATE_V1[sampleRateIdx]
        : versionBits === 2
          ? SAMPLE_RATE_V2[sampleRateIdx]
          : SAMPLE_RATE_V25[sampleRateIdx];

    if (!bitrate || !sampleRate) continue;

    // Verify next frame sync if inside buffer to avoid false positives
    const samplesPerFrame = isMpeg1 ? 1152 : 576;
    const frameLength = Math.floor(((isMpeg1 ? 144000 : 72000) * bitrate) / sampleRate) + padding;
    if (frameLength > 20 && i + frameLength + 2 < bytes.length) {
      const nextOk = bytes[i + frameLength] === 0xff && (bytes[i + frameLength + 1] & 0xe0) === 0xe0;
      if (!nextOk) continue;
    }

    // Check Xing / Info VBR header
    let isVbr = false;
    let totalFrames: number | null = null;
    const sideInfoSize = isMpeg1 ? (channelBits === 3 ? 17 : 32) : channelBits === 3 ? 9 : 17;
    const xingOffset = i + 4 + sideInfoSize;

    if (xingOffset + 12 < bytes.length) {
      const tag = String.fromCharCode(
        bytes[xingOffset],
        bytes[xingOffset + 1],
        bytes[xingOffset + 2],
        bytes[xingOffset + 3],
      );
      if (tag === 'Xing' || tag === 'Info') {
        isVbr = tag === 'Xing';
        const flags = readUint32BE(bytes, xingOffset + 4);
        if (flags & 0x01) {
          totalFrames = readUint32BE(bytes, xingOffset + 8);
        }
      }
    }

    const audioBytes = Math.max(0, fileSize - startOffset);
    let estimatedDuration: number | null = null;
    let effectiveBitrate = bitrate;

    if (totalFrames && totalFrames > 0) {
      estimatedDuration = (totalFrames * samplesPerFrame) / sampleRate;
      if (estimatedDuration > 0) {
        effectiveBitrate = Math.round((audioBytes * 8) / estimatedDuration / 1000);
      }
    } else if (bitrate > 0) {
      estimatedDuration = (audioBytes * 8) / (bitrate * 1000);
    }

    return {
      bitrateKbps: effectiveBitrate,
      sampleRateHz: sampleRate,
      channelMode: CHANNEL_MODES[channelBits] ?? 'Stereo',
      isVbr,
      estimatedDuration: estimatedDuration && Number.isFinite(estimatedDuration) ? estimatedDuration : null,
    };
  }

  return {
    bitrateKbps: null,
    sampleRateHz: null,
    channelMode: null,
    isVbr: false,
    estimatedDuration: null,
  };
}

export async function parseAudioFileMetadata(file: File): Promise<ParsedAudioMetadata> {
  const result: ParsedAudioMetadata = {
    title: null,
    artist: null,
    album: null,
    year: null,
    genre: null,
    trackNumber: null,
    duration: null,
    bitrateKbps: null,
    sampleRateHz: null,
    channelMode: null,
    isVbr: false,
    coverArtUrl: null,
  };

  try {
    const headerSlice = file.slice(0, Math.min(file.size, 65536));
    let bytes = new Uint8Array(await headerSlice.arrayBuffer());
    let audioDataOffset = 0;

    // Parse ID3v2 if present
    if (bytes.length >= 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
      const majorVersion = bytes[3];
      const tagSize = readSynchsafe(bytes, 6);
      const totalTagLength = 10 + tagSize;
      audioDataOffset = Math.min(file.size, totalTagLength);

      // Read full ID3v2 tag (capped at 2MB so large embedded covers still parse cleanly)
      const readLimit = Math.min(file.size, Math.max(totalTagLength + 16384, 65536), 2 * 1024 * 1024);
      if (readLimit > bytes.length) {
        bytes = new Uint8Array(await file.slice(0, readLimit).arrayBuffer());
      }

      const hasExtendedHeader = (bytes[5] & 0x40) !== 0;
      let offset = 10;
      const tagEnd = Math.min(bytes.length, 10 + tagSize);

      if (hasExtendedHeader && offset + 4 <= tagEnd) {
        const extSize =
          majorVersion === 4 ? readSynchsafe(bytes, offset) : readUint32BE(bytes, offset);
        offset += majorVersion === 4 ? extSize : 4 + extSize;
      }

      const isV22 = majorVersion === 2;
      const frameHeaderSize = isV22 ? 6 : 10;

      while (offset + frameHeaderSize <= tagEnd) {
        if (bytes[offset] === 0) break;

        let frameId = '';
        let frameSize = 0;

        if (isV22) {
          frameId = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2]);
          frameSize = readUint24BE(bytes, offset + 3);
        } else {
          frameId = String.fromCharCode(
            bytes[offset],
            bytes[offset + 1],
            bytes[offset + 2],
            bytes[offset + 3],
          );
          frameSize =
            majorVersion === 4
              ? readSynchsafe(bytes, offset + 4)
              : readUint32BE(bytes, offset + 4);
        }

        if (frameSize <= 0 || offset + frameHeaderSize + frameSize > bytes.length) break;

        const payload = bytes.subarray(
          offset + frameHeaderSize,
          offset + frameHeaderSize + frameSize,
        );

        const encoding = payload[0] ?? 0;
        if (frameId === 'TIT2' || frameId === 'TT2') {
          result.title = decodeText(payload.subarray(1), encoding) || result.title;
        } else if (frameId === 'TPE1' || frameId === 'TP1') {
          result.artist = decodeText(payload.subarray(1), encoding) || result.artist;
        } else if (frameId === 'TALB' || frameId === 'TAL') {
          result.album = decodeText(payload.subarray(1), encoding) || result.album;
        } else if (frameId === 'TYER' || frameId === 'TDRC' || frameId === 'TYE') {
          const rawYear = decodeText(payload.subarray(1), encoding);
          if (rawYear) result.year = rawYear.slice(0, 4);
        } else if (frameId === 'TCON' || frameId === 'TCO') {
          const rawGenre = decodeText(payload.subarray(1), encoding);
          if (rawGenre) result.genre = parseGenreString(rawGenre);
        } else if (frameId === 'TRCK' || frameId === 'TRK') {
          const rawTrack = decodeText(payload.subarray(1), encoding);
          const num = parseInt(rawTrack.split('/')[0], 10);
          if (!Number.isNaN(num) && num > 0) result.trackNumber = num;
        } else if (frameId === 'TLEN' || frameId === 'TLE') {
          const ms = parseInt(decodeText(payload.subarray(1), encoding), 10);
          if (!Number.isNaN(ms) && ms > 0) result.duration = ms / 1000;
        } else if ((frameId === 'APIC' || frameId === 'PIC') && !result.coverArtUrl) {
          result.coverArtUrl = parseApicFrame(payload, isV22);
        }

        offset += frameHeaderSize + frameSize;
      }
    }

    // Parse MPEG frame header for bitrate, sample rate, channel mode & duration estimate
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (ext === 'mp3' || file.type === 'audio/mpeg') {
      let mpegBytes = bytes;
      let searchOffset = audioDataOffset;
      if (audioDataOffset + 16384 > bytes.length && audioDataOffset < file.size) {
        const mpegSlice = file.slice(audioDataOffset, Math.min(file.size, audioDataOffset + 32768));
        mpegBytes = new Uint8Array(await mpegSlice.arrayBuffer());
        searchOffset = 0;
      }
      const mpeg = parseMpegFrameInfo(mpegBytes, searchOffset, file.size);
      result.bitrateKbps = mpeg.bitrateKbps;
      result.sampleRateHz = mpeg.sampleRateHz;
      result.channelMode = mpeg.channelMode;
      result.isVbr = mpeg.isVbr;
      if (!result.duration && mpeg.estimatedDuration) {
        result.duration = mpeg.estimatedDuration;
      }
    }

    // Fallback to ID3v1 at end of file if any core fields are missing
    if ((!result.title || !result.artist || !result.album) && file.size >= 128) {
      const tail = new Uint8Array(await file.slice(file.size - 128, file.size).arrayBuffer());
      if (tail[0] === 0x54 && tail[1] === 0x41 && tail[2] === 0x47) {
        if (!result.title) result.title = decodeLatin1(tail.subarray(3, 33)) || null;
        if (!result.artist) result.artist = decodeLatin1(tail.subarray(33, 63)) || null;
        if (!result.album) result.album = decodeLatin1(tail.subarray(63, 93)) || null;
        if (!result.year) result.year = decodeLatin1(tail.subarray(93, 97)) || null;
        if (!result.genre && tail[127] < ID3V1_GENRES.length) {
          result.genre = ID3V1_GENRES[tail[127]];
        }
        if (!result.trackNumber && tail[125] === 0 && tail[126] > 0) {
          result.trackNumber = tail[126];
        }
      }
    }
  } catch {
    // Gracefully fall back to filename-derived metadata
  }

  return result;
}

export function deriveFallbackTitle(fileName: string): { title: string; artist: string } {
  const withoutExt = fileName.replace(/\.[^/.]+$/, '');
  const clean = withoutExt.replace(/^\d{1,3}[\s._-]+/, '').trim();
  const dashSplit = clean.split(/\s+[-–—]\s+/);
  if (dashSplit.length >= 2) {
    return {
      artist: dashSplit[0].trim(),
      title: dashSplit.slice(1).join(' - ').trim(),
    };
  }
  return {
    artist: 'Unknown Artist',
    title: clean || withoutExt,
  };
}

export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '--:--';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
