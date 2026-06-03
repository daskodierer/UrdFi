export type CategoryPieSlice = {
  color: string;
  label: string;
  value: number;
};

// Hand-rolled donut: each slice is a full circle whose stroke is dashed to one
// segment, offset by the running total. Rotated -90deg so it starts at 12
// o'clock. No charting dependency.
export function CategoryPie({
  centerLabel,
  centerSubLabel,
  size = 200,
  slices,
  thickness = 26,
}: {
  centerLabel?: string;
  centerSubLabel?: string;
  size?: number;
  slices: CategoryPieSlice[];
  thickness?: number;
}) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const radius = (size - thickness) / 2;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;
  // Precompute each slice's arc length and its start offset (prefix sum) so the
  // render body stays pure — no mutable accumulator (React Compiler friendly).
  const lengths = slices.map((slice) =>
    total > 0 ? (slice.value / total) * circumference : 0,
  );
  const segments = slices.map((slice, index) => ({
    color: slice.color,
    label: slice.label,
    length: lengths[index],
    offset: lengths.slice(0, index).reduce((sum, value) => sum + value, 0),
  }));

  return (
    <svg
      aria-label="Spending by category"
      height={size}
      role="img"
      viewBox={`0 0 ${size} ${size}`}
      width={size}
    >
      <circle
        className="stroke-muted"
        cx={center}
        cy={center}
        fill="none"
        r={radius}
        strokeWidth={thickness}
      />
      <g transform={`rotate(-90 ${center} ${center})`}>
        {segments.map((segment) => (
          <circle
            cx={center}
            cy={center}
            fill="none"
            key={segment.label}
            r={radius}
            stroke={segment.color}
            strokeDasharray={`${segment.length} ${circumference - segment.length}`}
            strokeDashoffset={-segment.offset}
            strokeWidth={thickness}
          />
        ))}
      </g>
      {centerLabel ? (
        <text
          className="fill-foreground text-sm font-semibold"
          dominantBaseline="middle"
          textAnchor="middle"
          x={center}
          y={centerSubLabel ? center - 6 : center}
        >
          {centerLabel}
        </text>
      ) : null}
      {centerSubLabel ? (
        <text
          className="fill-muted-foreground text-[10px]"
          dominantBaseline="middle"
          textAnchor="middle"
          x={center}
          y={center + 12}
        >
          {centerSubLabel}
        </text>
      ) : null}
    </svg>
  );
}
