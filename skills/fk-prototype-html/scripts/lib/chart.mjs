// Shared by the workspace and the standalone HTML exporter.
export function chartGeometry(points) {
  const slotWidth = 100;
  const width = Math.max(1, points.length) * slotWidth;
  const height = 152;
  const values = points.map(({ value }) => value);
  const magnitude = values.reduce((max, value) => Math.max(max, Math.abs(value)), 0) || 1;
  const scaled = values.map((value) => value / magnitude);
  const min = scaled.reduce((lowest, value) => Math.min(lowest, value), 0);
  const max = scaled.reduce((highest, value) => Math.max(highest, value), 0);
  const y = (value) => 8 + (max - value) / (max - min || 1) * (height - 16);
  const zero = min === max ? height - 8 : y(0);
  const markers = scaled.map((value, index) => ({ x: (index + 0.5) * slotWidth, y: min === max ? zero : y(value) }));
  return {
    width, height, zero, markers,
    bars: markers.map((point) => ({ x: point.x - 21, y: Math.min(point.y, zero), width: 42, height: Math.abs(zero - point.y) })),
  };
}
