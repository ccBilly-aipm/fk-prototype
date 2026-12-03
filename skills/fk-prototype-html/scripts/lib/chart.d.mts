export function chartGeometry(points: readonly { value: number }[]): {
  width: number;
  height: number;
  zero: number;
  markers: { x: number; y: number }[];
  bars: { x: number; y: number; width: number; height: number }[];
};
