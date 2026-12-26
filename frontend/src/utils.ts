import { HEAT, LEVELS } from "./constants";
import type { Cp, Layer, Route, View } from "./types";

export { isHighlighted, type Highlight } from "./highlight";

// datetime-local values are local wall-clock time, never UTC ISO strings.
export function toLocalInputValue(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function defaultDeparture(): string {
  const d = new Date(Date.now() + 864e5);
  d.setHours(8, 0, 0, 0);
  return toLocalInputValue(d);
}
// Checkpoint weather shown: ETA View = weather at each checkpoint's own ETA;
// forecast view = precomputed hourly frame at slider hour. No refetch either way.
export function shown(
  route: Route,
  c: Cp,
  i: number,
  view: View,
  hour: number,
  dep: string,
) {
  if (view === "eta") return { ...c, wxTime: c.weather_timestamp };
  const v = route.hourly_values,
    sc = route.hourly_layers;
  const score = sc.combined[i]?.[hour] || 0;
  const factor = score
    ? (["wind", "rain", "snow"] as Layer[]).reduce(
        (a, b) => ((sc[b][i]?.[hour] || 0) > (sc[a][i]?.[hour] || 0) ? b : a),
        "wind" as Layer,
      )
    : null;
  const t = new Date(dep);
  t.setHours(t.getHours() + hour);
  return {
    ...c,
    wind_mph: v.wind_mph[i]?.[hour] ?? null,
    gust_mph: v.gust_mph[i]?.[hour] ?? null,
    rain_in_hr: v.rain_in_hr[i]?.[hour] ?? null,
    snow_in_hr: v.snow_in_hr[i]?.[hour] ?? null,
    risk: score ? LEVELS[score - 1] : null,
    factor,
    wxTime: score || v.wind_mph[i]?.[hour] != null ? t.toISOString() : null,
  };
}
function haversineMi(a: [number, number], b: [number, number]): number {
  const R = 3958.8,
    rad = Math.PI / 180;
  const dp = (b[0] - a[0]) * rad,
    dl = (b[1] - a[1]) * rad;
  const h =
    Math.sin(dp / 2) ** 2 +
    Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function blend(score: number): string {
  // Smooth colour between adjacent risk bands; Unknown (0) stays grey.
  if (score <= 0) return HEAT[0];
  const lo = Math.max(1, Math.min(5, Math.floor(score))),
    hi = Math.min(5, lo + 1),
    f = score - lo;
  const rgb = (hex: string) =>
    [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const a = rgb(HEAT[lo]),
    b = rgb(HEAT[hi]);
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * f)).join(",")})`;
}
export type HeatSegment = { positions: [number, number][]; color: string };
// Continuous corridor band for the selected route only: every geometry
// segment coloured by risk interpolated between neighbouring checkpoints.
export function heatSegments(
  route: Route,
  mode: Layer,
  view: View,
  hour: number,
): HeatSegment[] {
  const scores = route.checkpoints.map((c, i) =>
    view === "eta"
      ? c.risk_layers?.[mode] || 0
      : route.hourly_layers?.[mode]?.[i]?.[hour] || 0,
  );
  const cum = [0];
  for (let i = 1; i < route.geometry.length; i++)
    cum.push(
      cum[i - 1] + haversineMi(route.geometry[i - 1], route.geometry[i]),
    );
  const scale = cum[cum.length - 1]
    ? route.distance_mi / cum[cum.length - 1]
    : 1;
  const scoreAt = (mi: number): number => {
    const cps = route.checkpoints;
    if (!cps.length) return 0;
    if (mi <= cps[0].distance_mi) return scores[0];
    for (let i = 1; i < cps.length; i++) {
      if (mi <= cps[i].distance_mi) {
        const span = cps[i].distance_mi - cps[i - 1].distance_mi || 1;
        const f = (mi - cps[i - 1].distance_mi) / span;
        // Unknown next to known: hold the known score until the midpoint,
        // then grey — never blend grey into a fake Low.
        if (!scores[i - 1] || !scores[i])
          return f < 0.5 ? scores[i - 1] : scores[i];
        return scores[i - 1] + (scores[i] - scores[i - 1]) * f;
      }
    }
    return scores[scores.length - 1];
  };
  const out: HeatSegment[] = [];
  for (let i = 1; i < route.geometry.length; i++) {
    const mid = ((cum[i - 1] + cum[i]) / 2) * scale;
    out.push({
      positions: [route.geometry[i - 1], route.geometry[i]],
      color: blend(scoreAt(mid)),
    });
  }
  return out;
}

export function fmtDuration(min: number): string {
  return `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, "0")}m`;
}
export function fmtDateTime(s: string): string {
  return new Date(s).toLocaleString([], {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}
export function fmtFull(s: string): string {
  return new Date(s).toLocaleString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
