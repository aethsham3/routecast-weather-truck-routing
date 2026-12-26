// Highlight is an inclusive checkpoint index range [start, end] so a
// grouped timeline row identifies its entire range on the map.
export type Highlight = [number, number] | null;
export function isHighlighted(highlight: Highlight, i: number): boolean {
  return highlight !== null && i >= highlight[0] && i <= highlight[1];
}
