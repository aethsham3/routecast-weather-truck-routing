import { useEffect, useMemo } from "react";
import L from "leaflet";
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import { LAYERS, RISK, ROUTEC } from "../constants";
import type { Layer, Route, View } from "../types";
import { heatSegments, shown } from "../utils";

function Fit({ routes }: { routes: Route[] }) {
  const map = useMap();
  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 50);
    return () => clearTimeout(t);
  }, [map]);
  useEffect(() => {
    if (routes.length)
      map.fitBounds(routes.flatMap((r) => r.geometry) as any, {
        padding: [40, 40],
      });
    else map.setView([39.5, -98.35], 4);
  }, [routes, map]);
  return null;
}

export default function MapView({
  routes,
  selected,
  sel,
  setSel,
  heat,
  setHeat,
  showCp,
  setShowCp,
  heatMode,
  setHeatMode,
  view,
  hour,
  dep,
}: {
  routes: Route[];
  selected?: Route;
  sel: number;
  setSel: (id: number) => void;
  heat: boolean;
  setHeat: (b: boolean) => void;
  showCp: boolean;
  setShowCp: (b: boolean) => void;
  heatMode: Layer;
  setHeatMode: (l: Layer) => void;
  view: View;
  hour: number;
  dep: string;
}) {
  const layerMeta = LAYERS.find((l) => l.id === heatMode)!;
  // Canvas renderer: hundreds of corridor segments stay smooth while sliding.
  const canvas = useMemo(() => L.canvas({ padding: 0.5 }), []);
  const band = useMemo(
    () =>
      heat && selected ? heatSegments(selected, heatMode, view, hour) : [],
    [heat, selected, heatMode, view, hour],
  );
  return (
    <section className="mapWrap">
      <div className="legend">
        <div className="seg" role="group" aria-label="Heatmap layer">
          {LAYERS.map((l) => (
            <button
              key={l.id}
              aria-pressed={heatMode === l.id}
              className={heatMode === l.id ? "on" : ""}
              onClick={() => setHeatMode(l.id)}
            >
              {l.label}
            </button>
          ))}
        </div>
        <div className="legendRow">
          {layerMeta.legend.map(([t, c]) => (
            <span key={t}>
              <i style={{ background: c }} />
              {t}
            </span>
          ))}
        </div>
        <span className="small">
          {layerMeta.label}: {layerMeta.unit}
          {selected ? ` • corridor band: Route ${selected.label} only` : ""}
        </span>
        <label>
          <input
            type="checkbox"
            checked={heat}
            onChange={(e) => setHeat(e.target.checked)}
          />{" "}
          Heatmap
        </label>
        <label>
          <input
            type="checkbox"
            checked={showCp}
            onChange={(e) => setShowCp(e.target.checked)}
          />{" "}
          Checkpoints
        </label>
      </div>
      <MapContainer
        center={[39.5, -98.35]}
        zoom={4}
        minZoom={3}
        maxBounds={[
          [15, -170],
          [72, -50],
        ]}
        style={{ height: "100%", minHeight: 320 }}
        scrollWheelZoom
        preferCanvas
      >
        <TileLayer
          attribution="© OpenStreetMap contributors"
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Fit routes={routes} />
        {band.map((s, i) => (
          <Polyline
            key={`band-${i}`}
            positions={s.positions}
            renderer={canvas}
            pathOptions={{
              color: s.color,
              weight: 22,
              opacity: 0.32,
              lineCap: "round",
              lineJoin: "round",
            }}
          />
        ))}
        {routes.map((r) => (
          <Polyline
            key={r.id}
            positions={r.geometry}
            eventHandlers={{ click: () => setSel(r.id) }}
            pathOptions={{
              color: ROUTEC[r.id],
              weight: sel === r.id ? 6 : 4,
              opacity: sel === r.id ? 1 : 0.45,
            }}
          />
        ))}
        {showCp &&
          selected?.checkpoints.map((cp, i) => {
            const c = shown(selected, cp, i, view, hour, dep);
            return (
              <CircleMarker
                key={i}
                center={[c.lat, c.lon]}
                radius={c.risk === "no_travel" ? 9 : 6}
                pathOptions={{
                  color: "#fff",
                  weight: 2,
                  fillColor: c.risk ? RISK[c.risk].c : "#64748B",
                  fillOpacity: 1,
                }}
              >
                <Popup>
                  <strong>{c.distance_mi} mi from origin</strong>
                  <br />
                  {c.risk
                    ? `${RISK[c.risk].t} — driven by ${c.factor}`
                    : "Unknown — forecast unavailable"}
                  <br />
                  ETA {new Date(c.eta).toLocaleString()}
                  <br />
                  Weather time{" "}
                  {c.wxTime
                    ? new Date(c.wxTime).toLocaleString()
                    : "unavailable"}
                  ({view === "eta" ? "at ETA" : "forecast +" + hour + "h"})
                  <br />
                  Wind {c.wind_mph ?? "—"} mph (gusts {c.gust_mph ?? "—"})<br />
                  Rain {c.rain_in_hr ?? "—"} in/hr • Snow {c.snow_in_hr ?? "—"}{" "}
                  in/hr
                  <br />
                  Segment {c.segment_mi} mi
                </Popup>
              </CircleMarker>
            );
          })}
      </MapContainer>
    </section>
  );
}
