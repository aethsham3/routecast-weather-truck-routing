import { useEffect, useRef } from "react";
import { AlertTriangle, ArrowRight, Loader2, Pencil } from "lucide-react";
import type { Place, Route, View } from "../types";
import { fmtDateTime, fmtDuration, type Highlight } from "../utils";
import Autocomplete from "./Autocomplete";
import CheckpointTable from "./CheckpointTable";
import RouteCard from "./RouteCard";

export type Sheet = "peek" | "half" | "full";
export default function TripPanel(p: {
  origin: Place | null;
  setOrigin: (p: Place | null) => void;
  dest: Place | null;
  setDest: (p: Place | null) => void;
  dep: string;
  setDep: (s: string) => void;
  load: number;
  setLoad: (n: number) => void;
  spacing: number;
  setSpacing: (n: number) => void;
  loading: boolean;
  loadingLong: boolean;
  plan: () => void;
  err: string;
  warn: string[];
  routes: Route[];
  sel: number;
  setSel: (id: number) => void;
  rec: number | null;
  recStatus: string;
  routeCount: number | null;
  selected?: Route;
  view: View;
  hour: number;
  sheet: Sheet;
  setSheet: (s: Sheet) => void;
  formOpen: boolean;
  setFormOpen: (b: boolean) => void;
  highlight: Highlight;
  setHighlight: (h: Highlight) => void;
}) {
  const recRoute = p.routes.find((r) => r.id === p.rec);
  const reason = recRoute
    ? p.recStatus === "recommended"
      ? `Route ${recRoute.label} is safest: ${recRoute.summary.severe_mi} Severe mi, ${recRoute.summary.high_mi} High mi, ${fmtDuration(recRoute.duration_min)}.`
      : p.recStatus === "none_no_travel"
        ? "Every route has a No Travel segment. Do not dispatch until conditions change."
        : `Weather is incomplete, so Route ${recRoute.label} is only the least-risk option, not a certified safe route.`
    : "";
  const fallback = p.warn.find((w) =>
    /MET|fallback|rate limit|Open-Meteo/i.test(w),
  );
  const otherWarn = p.warn.filter((w) => w !== fallback);
  const short = (s: string) => s.split(",")[0];
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [p.routes]);
  const cycle = () =>
    p.setSheet(
      p.sheet === "peek" ? "half" : p.sheet === "half" ? "full" : "peek",
    );
  return (
    <aside className={`panel sheet-${p.sheet}`}>
      <button
        className="sheetHandle"
        aria-expanded={p.sheet !== "peek"}
        aria-label="Resize trip panel"
        onClick={cycle}
      >
        <span className="grab" />
        <span>
          {p.sheet === "peek" && recRoute
            ? `Route ${recRoute.label} · ${fmtDuration(recRoute.duration_min)} · ${recRoute.distance_mi} mi`
            : "Trip & routes"}
        </span>
      </button>
      <div className="panelBody" ref={bodyRef}>
        {p.routes.length > 0 && !p.formOpen ? (
          <div className="tripSummary">
            <span className="tripLine">
              <strong>{p.origin ? short(p.origin.label) : ""}</strong>
              <ArrowRight size={14} />
              <strong>{p.dest ? short(p.dest.label) : ""}</strong>
            </span>
            <span className="small">
              {fmtDateTime(new Date(p.dep).toISOString())} ·{" "}
              {p.load.toLocaleString()} lb · every {p.spacing} mi
            </span>
            <button
              type="button"
              className="linkBtn"
              onClick={() => {
                p.setFormOpen(true);
                if (p.sheet === "peek") p.setSheet("half");
              }}
            >
              <Pencil size={14} /> Edit
            </button>
          </div>
        ) : (
          <form
            className="tripForm"
            onSubmit={(e) => {
              e.preventDefault();
              p.plan();
            }}
          >
            <h2>Trip</h2>
            <Autocomplete label="Origin" value={p.origin} set={p.setOrigin} />
            <Autocomplete label="Destination" value={p.dest} set={p.setDest} />
            <div className="formGrid">
              <label className="field">
                <span>Departure (local)</span>
                <input
                  type="datetime-local"
                  value={p.dep}
                  onChange={(e) => p.setDep(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Load (lb)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={80000}
                  value={p.load}
                  onChange={(e) => p.setLoad(Number(e.target.value))}
                />
              </label>
            </div>
            <div className="chips">
              {[0, 20000, 35000, 45000].map((v) => (
                <button
                  type="button"
                  key={v}
                  className={p.load === v ? "on" : ""}
                  onClick={() => p.setLoad(v)}
                >
                  {v === 0 ? "Empty" : `${v / 1000}k lb`}
                </button>
              ))}
            </div>
            <div className="field">
              <span>Checkpoint spacing</span>
              <div className="seg">
                {[10, 25, 50].map((v) => (
                  <button
                    type="button"
                    key={v}
                    className={p.spacing === v ? "on" : ""}
                    onClick={() => p.setSpacing(v)}
                  >
                    {v} mi
                  </button>
                ))}
              </div>
            </div>
            <button className="cta wide" disabled={p.loading} type="submit">
              {p.loading ? (
                <>
                  <Loader2 size={16} className="spin" />{" "}
                  {p.loadingLong
                    ? "Server waking — still planning…"
                    : "Finding routes, checking weather…"}
                </>
              ) : (
                "Find safest route"
              )}
            </button>
          </form>
        )}
        {p.err && (
          <div className="banner err" role="alert">
            <AlertTriangle size={16} /> {p.err}
          </div>
        )}
        {p.routes.length > 0 && (
          <>
            <section className="routesBlock">
              <div className="sectionHead">
                <h2>Routes</h2>
                <span className="small">HGV · tap to compare</span>
              </div>

              {p.routeCount !== null && p.routeCount < 3 && (
                <p className="noticeLine">
                  {p.routeCount} of 3 routes available — no route was invented
                  to fill the slot.
                </p>
              )}
              {fallback && (
                <p className="noticeLine">
                  Weather: MET Norway fallback (primary rate-limited).
                </p>
              )}
              {otherWarn.map((w, i) => (
                <p className="noticeLine" key={i}>
                  {w}
                </p>
              ))}
              <div className="routeList">
                {p.routes.map((r) => (
                  <RouteCard
                    key={r.id}
                    route={r}
                    selected={p.sel === r.id}
                    recommended={p.rec === r.id}
                    recStatus={p.recStatus}
                    reason={p.rec === r.id ? reason : undefined}
                    onSelect={() => {
                      p.setSel(r.id);
                      p.setHighlight(null);
                    }}
                  />
                ))}
              </div>
            </section>
            {p.selected && (
              <CheckpointTable
                route={p.selected}
                view={p.view}
                hour={p.hour}
                dep={p.dep}
                highlight={p.highlight}
                setHighlight={p.setHighlight}
              />
            )}
          </>
        )}
        {p.routes.length === 0 && !p.loading && (
          <div className="emptyState">
            <h2>No route planned yet</h2>
            <p>
              Enter a trip and choose Find safest route. Three HGV options will
              be compared by weather risk at each checkpoint ETA.
            </p>
          </div>
        )}
        {p.loading && p.routes.length === 0 && (
          <div className="emptyState" role="status">
            <Loader2 size={20} className="spin" />
            <p>
              {p.loadingLong
                ? "The free server is waking up. This can take about a minute."
                : "Checking HGV routes and weather at checkpoint ETAs…"}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
