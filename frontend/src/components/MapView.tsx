import { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import { ChevronDown, ChevronUp, Layers } from "lucide-react";
import {
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import { LAYERS, RISK } from "../constants";
import type { Layer, Route, View } from "../types";
import { heatSegments, isHighlighted, shown, type Highlight } from "../utils";

function Fit({ routes, sheet }: { routes: Route[]; sheet: string }) {
  const map = useMap();
  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 60);
    return () => clearTimeout(t);
  }, [map, sheet]);
  useEffect(() => {
    if (routes.length) {
      const mobile = window.innerWidth <= 700;
      map.fitBounds(routes.flatMap((r) => r.geometry) as any, {
        paddingTopLeft: [24, 64],
        paddingBottomRight: mobile
          ? [70, sheet === "peek" ? 190 : 260]
          : [70, 175],
      });
    } else map.setView([39.5, -98.35], 4);
  }, [routes, map, sheet]);
  return null;
}
const labelIcon = (t: string, sel: boolean) =>
  L.divIcon({
    className: "routeLabelWrap",
    html: `<span class="routeLabel ${sel ? "sel" : ""}">${t}</span>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
const endIcon = (t: string) =>
  L.divIcon({
    className: "routeLabelWrap",
    html: `<span class="endLabel">${t}</span>`,
    iconSize: [54, 20],
    iconAnchor: [27, 10],
  });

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
  highlight,
  sheet,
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
  highlight: Highlight;
  sheet: string;
}) {
  const layerMeta = LAYERS.find((l) => l.id === heatMode)!;
  const canvas = useMemo(() => L.canvas({ padding: 0.5 }), []);
  const band = useMemo(
    () =>
      heat && selected ? heatSegments(selected, heatMode, view, hour) : [],
    [heat, selected, heatMode, view, hour],
  );
  const [legendOpen, setLegendOpen] = useState(() => window.innerWidth > 700);
  const mid = (r: Route) => r.geometry[Math.floor(r.geometry.length / 2)];
  return (
    <section className="mapWrap">
      <div className="layerSwitch" role="group" aria-label="Heatmap layer">
        <Layers size={14} aria-hidden="true" />
        {LAYERS.map((l) => (
          <button
            key={l.id}
            aria-pressed={heatMode === l.id}
            className={heatMode === l.id ? "on" : ""}
            onClick={() => setHeatMode(l.id)}
          >
            {l.label.replace(" Risk", "")}
          </button>
        ))}
      </div>
      <div className={`legend ${legendOpen ? "open" : ""}`}>
        <button
          type="button"
          className="legendHead"
          aria-expanded={legendOpen}
          onClick={() => setLegendOpen(!legendOpen)}
        >
          <span>{layerMeta.label} legend</span>
          {legendOpen ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </button>
        {legendOpen && (
          <>
            <div className="legendRow">
              {layerMeta.legend.map(([t, c]) => (
                <span key={t}>
                  <i style={{ background: c }} />
                  {t}
                </span>
              ))}
            </div>
            <span className="small">
              {layerMeta.unit}
              {selected ? ` · band: Route ${selected.label}` : ""}
            </span>
            <div className="legendToggles">
              <label>
                <input
                  type="checkbox"
                  checked={heat}
                  onChange={(e) => setHeat(e.target.checked)}
                />{" "}
                Heat band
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
          </>
        )}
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
        <Fit routes={routes} sheet={sheet} />
        {band.map((s, i) => (
          <Polyline
            key={`band-${i}`}
            positions={s.positions}
            renderer={canvas}
            pathOptions={{
              color: s.color,
              weight: 20,
              opacity: 0.34,
              lineCap: "round",
              lineJoin: "round",
            }}
          />
        ))}
        {routes
          .filter((r) => r.id !== sel)
          .map((r) => (
            <Polyline
              key={r.id}
              positions={r.geometry}
              eventHandlers={{ click: () => setSel(r.id) }}
              pathOptions={{ color: "#6B7684", weight: 3, opacity: 0.85 }}
            >
              <Tooltip sticky>Route {r.label} — select</Tooltip>
            </Polyline>
          ))}
        {selected && (
          <Polyline
            positions={selected.geometry}
            pathOptions={{ color: "#0F4C5C", weight: 4, opacity: 1 }}
          />
        )}
        {routes.map((r) => (
          <Marker
            key={`lbl-${r.id}`}
            position={mid(r)}
            icon={labelIcon(r.label, sel === r.id)}
            eventHandlers={{ click: () => setSel(r.id) }}
          />
        ))}
        {selected && (
          <>
            <Marker position={selected.geometry[0]} icon={endIcon("Origin")} />
            <Marker
              position={selected.geometry[selected.geometry.length - 1]}
              icon={endIcon("Destination")}
            />
          </>
        )}
        {selected && highlight && highlight[1] > highlight[0] && (
          <Polyline
            positions={selected.checkpoints
              .slice(highlight[0], highlight[1] + 1)
              .map((cp) => [cp.lat, cp.lon] as [number, number])}
            pathOptions={{ color: "#17212B", weight: 7, opacity: 0.55 }}
          />
        )}
        {showCp &&
          selected?.checkpoints.map((cp, i) => {
            const c = shown(selected, cp, i, view, hour, dep);
            const hl = isHighlighted(highlight, i);
            return (
              <CircleMarker
                key={i}
                center={[c.lat, c.lon]}
                radius={hl ? 10 : c.risk === "no_travel" ? 8 : 5}
                pathOptions={{
                  color: hl ? "#17212B" : "#fff",
                  weight: hl ? 3 : 2,
                  fillColor: c.risk ? RISK[c.risk].c : "#8A949E",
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
                    : "unavailable"}{" "}
                  ({view === "eta" ? "at ETA" : "forecast +" + hour + "h"})
                  <br />
                  Wind {c.wind_mph ?? "—"} mph (gusts {c.gust_mph ?? "—"})<br />
                  Rain {c.rain_in_hr ?? "—"} in/hr · Snow {c.snow_in_hr ?? "—"}{" "}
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
