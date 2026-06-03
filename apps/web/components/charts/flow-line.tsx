export type FlowLineSeries = {
  color: string;
  label: string;
  values: number[];
};

// Hand-rolled multi-series line chart. SVG polylines over a shared x/y scale,
// with a baseline + max gridline and first/last x labels. No dependency.
export function FlowLineChart({
  formatValue = (value) => String(Math.round(value)),
  height = 220,
  labels,
  series,
  width = 640,
}: {
  formatValue?: (value: number) => string;
  height?: number;
  labels?: string[];
  series: FlowLineSeries[];
  width?: number;
}) {
  const padding = { bottom: 26, left: 60, right: 16, top: 12 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const length = Math.max(0, ...series.map((item) => item.values.length));
  const maxValue = Math.max(
    1,
    ...series.flatMap((item) => item.values),
  );

  const x = (index: number) =>
    padding.left +
    (length <= 1 ? innerWidth / 2 : (index / (length - 1)) * innerWidth);
  const y = (value: number) =>
    padding.top + innerHeight - (value / maxValue) * innerHeight;

  const baseline = y(0);
  const topline = y(maxValue);

  return (
    <svg
      aria-label="Income versus expense over time"
      height={height}
      role="img"
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
    >
      {/* gridlines */}
      <line
        className="stroke-border"
        x1={padding.left}
        x2={width - padding.right}
        y1={baseline}
        y2={baseline}
      />
      <line
        className="stroke-border"
        strokeDasharray="3 3"
        x1={padding.left}
        x2={width - padding.right}
        y1={topline}
        y2={topline}
      />
      {/* y-axis labels */}
      <text
        className="fill-muted-foreground text-[10px]"
        dominantBaseline="middle"
        textAnchor="end"
        x={padding.left - 8}
        y={baseline}
      >
        {formatValue(0)}
      </text>
      <text
        className="fill-muted-foreground text-[10px]"
        dominantBaseline="middle"
        textAnchor="end"
        x={padding.left - 8}
        y={topline}
      >
        {formatValue(maxValue)}
      </text>
      {/* series */}
      {series.map((item) =>
        item.values.length > 0 ? (
          <polyline
            fill="none"
            key={item.label}
            points={item.values
              .map((value, index) => `${x(index)},${y(value)}`)
              .join(" ")}
            stroke={item.color}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
          />
        ) : null,
      )}
      {/* x-axis labels (first / last) */}
      {labels && labels.length > 0 ? (
        <>
          <text
            className="fill-muted-foreground text-[10px]"
            textAnchor="start"
            x={padding.left}
            y={height - 8}
          >
            {labels[0]}
          </text>
          <text
            className="fill-muted-foreground text-[10px]"
            textAnchor="end"
            x={width - padding.right}
            y={height - 8}
          >
            {labels[labels.length - 1]}
          </text>
        </>
      ) : null}
    </svg>
  );
}
