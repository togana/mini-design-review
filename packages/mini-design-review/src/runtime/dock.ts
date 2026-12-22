export const DOCK_SLOTS = [
  "top-left",
  "top",
  "top-right",
  "bottom-left",
  "bottom",
  "bottom-right",
] as const;

export type DockSlot = (typeof DOCK_SLOTS)[number];

export const parseSlot = (value: unknown): DockSlot =>
  DOCK_SLOTS.includes(value as DockSlot) ? (value as DockSlot) : "bottom";

export function nearestSlot(
  x: number,
  y: number,
  width: number,
  height: number,
): DockSlot {
  const row = y < height / 2 ? "top" : "bottom";
  if (x < width / 3) return `${row}-left`;
  if (x > (width * 2) / 3) return `${row}-right`;
  return row;
}
