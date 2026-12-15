import { RotateCcw } from 'lucide-react';
import { EQ_LABELS, EQ_PRESETS } from '../types/audio';

interface EqualizerPanelProps {
  enabled: boolean;
  preampDb: number;
  bands: number[];
  activePresetId: string;
  onToggleEnabled: () => void;
  onPreampChange: (db: number) => void;
  onBandChange: (index: number, db: number) => void;
  onApplyPreset: (presetId: string) => void;
  expanded?: boolean;
}

export function EqualizerPanel({
  enabled,
  preampDb,
  bands,
  activePresetId,
  onToggleEnabled,
  onPreampChange,
  onBandChange,
  onApplyPreset,
  expanded = false,
}: EqualizerPanelProps) {
  // Build SVG curve path connecting all 10 EQ bands
  const svgPoints = bands.map((db, idx) => {
    const x = (idx / (bands.length - 1)) * 100;
    const y = ((12 - db) / 24) * 100;
    return `${x},${y}`;
  });

  return (
    <section
      aria-label="10-Band Graphic Equalizer"
      className="bg-[#14171F] border border-[#262B38] rounded-lg p-4 sm:p-5 flex flex-col gap-4"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">
            10-Band Equalizer
          </h3>
          <button
            type="button"
            onClick={onToggleEnabled}
            aria-pressed={enabled}
            className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              enabled
                ? 'bg-[#166534]/35 border-[#22C55E]/60 text-[#4ADE80]'
                : 'bg-[#1B1F2A] border-[#282E3D] text-[#64748B] hover:text-[#CBD5E1]'
            }`}
          >
            {enabled ? 'EQ On' : 'Bypassed'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="eq-preset-select" className="text-xs text-[#64748B]">
            Preset
          </label>
          <select
            id="eq-preset-select"
            value={activePresetId}
            onChange={(e) => onApplyPreset(e.target.value)}
            className="bg-[#0B0D11] border border-[#262B38] rounded px-2.5 py-1 text-xs text-[#E2E8F0] focus:outline-none focus:border-[#4ADE80] cursor-pointer"
          >
            {EQ_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
            {activePresetId === 'custom' && <option value="custom">Custom</option>}
          </select>

          <button
            type="button"
            onClick={() => onApplyPreset('flat')}
            title="Reset all bands to 0 dB"
            className="p-1.5 rounded bg-[#1B1F2A] border border-[#282E3D] text-[#94A3B8] hover:text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* EQ Fader Rack */}
      <div className={`relative bg-[#0B0D11] border border-[#222734] rounded-md p-3 sm:p-4 ${expanded ? 'py-6' : ''}`}>
        <div className="flex items-stretch gap-3 sm:gap-4">
          {/* Preamp Column */}
          <div className="flex flex-col items-center gap-2 pr-3 sm:pr-4 border-r border-[#1E2330] shrink-0">
            <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
              {preampDb > 0 ? `+${preampDb.toFixed(0)}` : preampDb.toFixed(0)} dB
            </span>
            <div className={`relative flex items-center justify-center w-7 ${expanded ? 'h-48' : 'h-28'}`}>
              <div className="w-1 h-full bg-[#1E2433] rounded-full relative">
                <div
                  className="absolute left-0 right-0 bottom-1/2 bg-[#F59E0B] rounded-full transition-all"
                  style={{
                    height: `${(Math.abs(preampDb) / 12) * 50}%`,
                    bottom: preampDb >= 0 ? '50%' : `${50 - (Math.abs(preampDb) / 12) * 50}%`,
                  }}
                />
              </div>
              <input
                type="range"
                aria-label="Preamp gain dB"
                min={-12}
                max={12}
                step={0.5}
                value={preampDb}
                onChange={(e) => onPreampChange(parseFloat(e.target.value))}
                onDoubleClick={() => onPreampChange(0)}
                style={{
                  writingMode: 'vertical-lr',
                  direction: 'rtl',
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>
            <span className="font-mono text-[11px] text-[#F59E0B]">PRE</span>
          </div>

          {/* 10 Frequency Bands */}
          <div className="relative flex-1 grid grid-cols-10 gap-1 sm:gap-2">
            {/* Subtle EQ curve overlay behind sliders */}
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
              className={`pointer-events-none absolute inset-x-3 top-6 ${expanded ? 'h-48' : 'h-28'} w-[calc(100%-1.5rem)] opacity-35`}
            >
              <line x1="0" y1="50" x2="100" y2="50" stroke="#334155" strokeWidth="0.6" strokeDasharray="2 2" />
              <polyline
                fill="none"
                stroke={enabled ? '#4ADE80' : '#64748B'}
                strokeWidth="1.5"
                points={svgPoints.join(' ')}
              />
            </svg>

            {bands.map((db, idx) => {
              const fillPct = (Math.abs(db) / 12) * 50;
              return (
                <div key={EQ_LABELS[idx]} className="flex flex-col items-center gap-2 z-10">
                  <span className="font-mono text-[10px] sm:text-[11px] text-[#94A3B8] tabular-nums whitespace-nowrap">
                    {db > 0 ? `+${db % 1 === 0 ? db : db.toFixed(1)}` : db % 1 === 0 ? db : db.toFixed(1)}
                  </span>

                  <div className={`relative flex items-center justify-center w-full ${expanded ? 'h-48' : 'h-28'}`}>
                    <div className="w-1.5 h-full bg-[#1E2433] rounded-full relative overflow-hidden">
                      <div
                        className={`absolute left-0 right-0 transition-all ${
                          enabled ? 'bg-[#22C55E]' : 'bg-[#475569]'
                        }`}
                        style={{
                          height: `${fillPct}%`,
                          bottom: db >= 0 ? '50%' : `${50 - fillPct}%`,
                        }}
                      />
                    </div>

                    {/* Thumb indicator */}
                    <div
                      className={`pointer-events-none absolute w-3.5 h-2 rounded-xs border border-[#0B0D11] transition-all ${
                        enabled ? 'bg-[#E2E8F0]' : 'bg-[#64748B]'
                      }`}
                      style={{
                        bottom: `calc(${((db + 12) / 24) * 100}% - 4px)`,
                      }}
                    />

                    <input
                      type="range"
                      aria-label={`${EQ_LABELS[idx]} Hz band gain`}
                      min={-12}
                      max={12}
                      step={0.5}
                      value={db}
                      onChange={(e) => onBandChange(idx, parseFloat(e.target.value))}
                      onDoubleClick={() => onBandChange(idx, 0)}
                      title={`${EQ_LABELS[idx]} Hz: ${db > 0 ? '+' : ''}${db} dB (double-click to reset)`}
                      style={{
                        writingMode: 'vertical-lr',
                        direction: 'rtl',
                      }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>

                  <span className="font-mono text-[10px] sm:text-[11px] text-[#64748B] whitespace-nowrap">
                    {EQ_LABELS[idx]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {expanded && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {EQ_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onApplyPreset(preset.id)}
              className={`px-3 py-1.5 rounded text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activePresetId === preset.id
                  ? 'bg-[#1D2330] border-[#4ADE80]/60 text-[#4ADE80]'
                  : 'bg-[#0F1218] border-[#242937] text-[#94A3B8] hover:text-white'
              }`}
            >
              {preset.name}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
