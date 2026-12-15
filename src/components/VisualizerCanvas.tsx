import { useEffect, useRef } from 'react';
import { VisualizerMode } from '../types/audio';

interface VisualizerCanvasProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  mode: VisualizerMode;
  onModeChange?: (mode: VisualizerMode) => void;
  className?: string;
}

const MODE_LABELS: { id: VisualizerMode; label: string }[] = [
  { id: 'spectrum', label: 'Spectrum' },
  { id: 'oscilloscope', label: 'Oscilloscope' },
  { id: 'radial', label: 'Radial' },
  { id: 'waterfall', label: 'Spectrogram' },
];

export function VisualizerCanvas({
  analyser,
  isPlaying,
  mode,
  onModeChange,
  className = '',
}: VisualizerCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peaksRef = useRef<Float32Array>(new Float32Array(72));
  const peakHoldTimersRef = useRef<Float32Array>(new Float32Array(72));
  const waterfallCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const freqBuffer = analyser ? new Uint8Array(analyser.frequencyBinCount) : new Uint8Array(1024);
    const timeBuffer = analyser ? new Uint8Array(analyser.fftSize) : new Uint8Array(2048);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    const drawGrid = (w: number, h: number) => {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = 1;
      const rows = 4;
      for (let i = 1; i < rows; i++) {
        const y = Math.round((h / rows) * i) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      const cols = 8;
      for (let i = 1; i < cols; i++) {
        const x = Math.round((w / cols) * i) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
    };

    const drawSpectrum = (w: number, h: number, dpr: number) => {
      ctx.fillStyle = '#090B0F';
      ctx.fillRect(0, 0, w, h);
      drawGrid(w, h);

      const barCount = 56;
      const padX = 12 * dpr;
      const padY = 12 * dpr;
      const usableW = Math.max(1, w - padX * 2);
      const usableH = Math.max(1, h - padY * 2);
      const gap = Math.max(2 * dpr, usableW * 0.005);
      const barW = Math.max(2 * dpr, (usableW - gap * (barCount - 1)) / barCount);

      const segH = Math.max(2 * dpr, 3.5 * dpr);
      const segGap = Math.max(1 * dpr, 1.5 * dpr);
      const maxSegs = Math.max(4, Math.floor(usableH / (segH + segGap)));

      const binLen = freqBuffer.length;
      const peaks = peaksRef.current;
      const holdTimers = peakHoldTimersRef.current;

      for (let i = 0; i < barCount; i++) {
        // Logarithmic frequency mapping (20Hz -> 16kHz feel)
        const lowRatio = Math.pow(i / barCount, 1.85);
        const highRatio = Math.pow((i + 1) / barCount, 1.85);
        const startBin = Math.min(binLen - 1, Math.floor(lowRatio * binLen * 0.65));
        const endBin = Math.min(binLen, Math.max(startBin + 1, Math.floor(highRatio * binLen * 0.65)));

        let maxVal = 0;
        if (analyser && isPlaying) {
          for (let b = startBin; b < endBin; b++) {
            if (freqBuffer[b] > maxVal) maxVal = freqBuffer[b];
          }
        }
        const normalized = maxVal / 255;

        if (normalized >= peaks[i]) {
          peaks[i] = normalized;
          holdTimers[i] = 16;
        } else if (holdTimers[i] > 0) {
          holdTimers[i] -= 1;
        } else {
          peaks[i] = Math.max(0, peaks[i] - 0.018);
        }

        const activeSegs = Math.round(normalized * maxSegs);
        const x = padX + i * (barW + gap);

        for (let s = 0; s < maxSegs; s++) {
          const y = h - padY - (s + 1) * (segH + segGap) + segGap;
          const ratio = s / maxSegs;
          const isLit = s < activeSegs;

          if (!isLit) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
          } else if (ratio > 0.84) {
            ctx.fillStyle = '#EF4444'; // Peak crimson
          } else if (ratio > 0.62) {
            ctx.fillStyle = '#F59E0B'; // Warm amber
          } else {
            ctx.fillStyle = '#22C55E'; // Winamp phosphor green
          }
          ctx.fillRect(x, y, barW, segH);
        }

        // Peak hold cap
        if (peaks[i] > 0.02) {
          const peakSeg = Math.min(maxSegs - 1, Math.floor(peaks[i] * maxSegs));
          const peakY = h - padY - (peakSeg + 1) * (segH + segGap) + segGap;
          ctx.fillStyle = peaks[i] > 0.84 ? '#FCA5A5' : '#D9F99D';
          ctx.fillRect(x, peakY, barW, Math.max(2 * dpr, segH * 0.75));
        }
      }
    };

    const drawOscilloscope = (w: number, h: number, dpr: number) => {
      ctx.fillStyle = 'rgba(9, 11, 15, 0.38)';
      ctx.fillRect(0, 0, w, h);
      drawGrid(w, h);

      // Center zero line
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      // Zero-crossing trigger stabilization
      let triggerIndex = 0;
      if (analyser && isPlaying) {
        const searchLimit = Math.floor(timeBuffer.length / 2);
        for (let i = 1; i < searchLimit; i++) {
          if (timeBuffer[i - 1] < 128 && timeBuffer[i] >= 128) {
            triggerIndex = i;
            break;
          }
        }
      }

      const sliceLen = Math.min(768, timeBuffer.length - triggerIndex);
      ctx.lineWidth = 2 * dpr;
      ctx.strokeStyle = '#4ADE80';
      ctx.shadowColor = 'rgba(74, 222, 128, 0.45)';
      ctx.shadowBlur = 8 * dpr;
      ctx.beginPath();

      for (let i = 0; i < sliceLen; i++) {
        const x = (i / (sliceLen - 1)) * w;
        const sample = analyser && isPlaying ? (timeBuffer[triggerIndex + i] - 128) / 128 : 0;
        const y = h / 2 + sample * (h * 0.42);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    };

    const drawRadial = (w: number, h: number, dpr: number) => {
      ctx.fillStyle = 'rgba(9, 11, 15, 0.25)';
      ctx.fillRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const minDim = Math.min(w, h);
      const baseR = minDim * 0.21;

      // Bass energy drives inner ring pulse
      let bassSum = 0;
      if (analyser && isPlaying) {
        for (let i = 0; i < 16; i++) bassSum += freqBuffer[i];
      }
      const bassNorm = bassSum / (16 * 255);
      const innerR = baseR * (1 + bassNorm * 0.28);

      if (isPlaying) phaseRef.current += 0.004;

      // Subtle reference rings
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      for (const mult of [1, 1.45, 1.9]) {
        ctx.beginPath();
        ctx.arc(cx, cy, baseR * mult, 0, Math.PI * 2);
        ctx.stroke();
      }

      const spokes = 96;
      const maxExtend = minDim * 0.23;

      for (let i = 0; i < spokes; i++) {
        const binIdx = Math.floor(Math.pow(i / spokes, 1.45) * (freqBuffer.length * 0.55));
        const val = analyser && isPlaying ? freqBuffer[binIdx] / 255 : 0.04;
        const angle = (i / spokes) * Math.PI * 2 + phaseRef.current;

        const r1 = innerR;
        const r2 = innerR + val * maxExtend + 2 * dpr;

        const x1 = cx + Math.cos(angle) * r1;
        const y1 = cy + Math.sin(angle) * r1;
        const x2 = cx + Math.cos(angle) * r2;
        const y2 = cy + Math.sin(angle) * r2;

        ctx.strokeStyle = val > 0.72 ? '#F59E0B' : val > 0.35 ? '#4ADE80' : '#166534';
        ctx.lineWidth = Math.max(1.5 * dpr, (minDim / 180) * dpr);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Inner ring stroke
      ctx.strokeStyle = bassNorm > 0.45 ? '#F59E0B' : '#4ADE80';
      ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
      ctx.stroke();
    };

    const drawWaterfall = (w: number, h: number) => {
      if (!waterfallCanvasRef.current) {
        waterfallCanvasRef.current = document.createElement('canvas');
      }
      const wf = waterfallCanvasRef.current;
      if (wf.width !== w || wf.height !== h) {
        wf.width = w;
        wf.height = h;
        const wfCtx = wf.getContext('2d');
        if (wfCtx) {
          wfCtx.fillStyle = '#090B0F';
          wfCtx.fillRect(0, 0, w, h);
        }
      }
      const wfCtx = wf.getContext('2d');
      if (!wfCtx) return;

      if (isPlaying) {
        // Shift existing spectrogram 2px left
        wfCtx.drawImage(wf, -2, 0);
        const colW = 2;
        const x = w - colW;
        const bands = Math.min(256, Math.floor(h));
        const stepH = h / bands;

        for (let i = 0; i < bands; i++) {
          const binIdx = Math.min(
            freqBuffer.length - 1,
            Math.floor(Math.pow(i / bands, 1.7) * (freqBuffer.length * 0.65)),
          );
          const v = analyser ? freqBuffer[binIdx] / 255 : 0;
          const y = h - (i + 1) * stepH;

          if (v < 0.05) {
            wfCtx.fillStyle = '#090B0F';
          } else if (v < 0.35) {
            const alpha = (v / 0.35) * 0.7;
            wfCtx.fillStyle = `rgba(22, 101, 52, ${alpha.toFixed(2)})`;
          } else if (v < 0.68) {
            wfCtx.fillStyle = '#22C55E';
          } else if (v < 0.86) {
            wfCtx.fillStyle = '#F59E0B';
          } else {
            wfCtx.fillStyle = '#EF4444';
          }
          wfCtx.fillRect(x, y, colW, Math.ceil(stepH));
        }
      }

      ctx.drawImage(wf, 0, 0);
      drawGrid(w, h);
    };

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.width;
      const h = canvas.height;

      if (analyser && isPlaying) {
        analyser.getByteFrequencyData(freqBuffer);
        analyser.getByteTimeDomainData(timeBuffer);
      }

      if (mode === 'spectrum') {
        drawSpectrum(w, h, dpr);
      } else if (mode === 'oscilloscope') {
        drawOscilloscope(w, h, dpr);
      } else if (mode === 'radial') {
        drawRadial(w, h, dpr);
      } else {
        drawWaterfall(w, h);
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [analyser, isPlaying, mode]);

  return (
    <div className={`relative flex flex-col bg-[#090B0F] border border-[#262B38] rounded-lg overflow-hidden ${className}`}>
      {onModeChange && (
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#1E2330] bg-[#10131A]">
          <span className="text-xs font-medium text-[#94A3B8]">Audio Visualizer</span>
          <div className="flex items-center gap-1 p-0.5 bg-[#090B0F] border border-[#222734] rounded-md">
            {MODE_LABELS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onModeChange(item.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === item.id
                    ? 'bg-[#1D2330] text-[#4ADE80]'
                    : 'text-[#8B95A7] hover:text-[#E6E9F0]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="relative flex-1 min-h-[180px]">
        <canvas ref={canvasRef} className="w-full h-full block" />
        {!isPlaying && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="text-xs font-mono text-[#64748B] bg-[#090B0F]/80 px-3 py-1 rounded border border-[#1E2330]">
              {analyser ? 'Paused' : 'Select a track to visualize audio'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

interface MiniSpectrumCanvasProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  onClick?: () => void;
}

export function MiniSpectrumCanvas({ analyser, isPlaying, onClick }: MiniSpectrumCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = 112 * dpr;
    canvas.height = 36 * dpr;

    const freqData = analyser ? new Uint8Array(analyser.frequencyBinCount) : new Uint8Array(256);
    let rafId = 0;

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#06080B';
      ctx.fillRect(0, 0, w, h);

      if (analyser && isPlaying) {
        analyser.getByteFrequencyData(freqData);
      }

      const bars = 18;
      const gap = 2 * dpr;
      const barW = (w - gap * (bars + 1)) / bars;

      for (let i = 0; i < bars; i++) {
        const bin = Math.floor(Math.pow(i / bars, 1.7) * (freqData.length * 0.55));
        const val = analyser && isPlaying ? freqData[bin] / 255 : 0;
        const barH = Math.max(2 * dpr, val * (h - 6 * dpr));
        const x = gap + i * (barW + gap);
        const y = h - 3 * dpr - barH;

        ctx.fillStyle = val > 0.78 ? '#F59E0B' : '#4ADE80';
        ctx.fillRect(x, y, barW, barH);
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [analyser, isPlaying]);

  return (
    <button
      type="button"
      onClick={onClick}
      title="Cycle visualizer mode"
      className="block rounded border border-[#232938] bg-[#06080B] p-0.5 hover:border-[#4ADE80]/50 transition-colors cursor-pointer shrink-0"
    >
      <canvas ref={canvasRef} className="w-[112px] h-[36px] block" />
    </button>
  );
}
