interface SliderRowProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  onChange: (value: number) => void;
}

export function SliderRow({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  suffix = '%',
  onChange,
}: SliderRowProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-[#CBD2DC]">{label}</span>
        <span className="font-mono text-xs text-[#98A0AD] tabular-nums">
          {Math.round(value)}{suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider"
        aria-label={label}
      />
    </div>
  );
}
