import type { Place, Route, View } from "../types";
import Autocomplete from "./Autocomplete";
import CheckpointTable from "./CheckpointTable";
import RouteCard from "./RouteCard";

export default function TripPanel(props: {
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
  plan: () => void;
  err: string;
  warn: string[];
  expl: string;
  routes: Route[];
  sel: number;
  setSel: (id: number) => void;
  rec: number | null;
  recStatus: string;
  routeCount: number | null;
  selected?: Route;
  view: View;
  hour: number;
  sheetOpen: boolean;
  setSheetOpen: (b: boolean) => void;
}) {
  const p = props;
  return (
    <aside className={`panel ${p.sheetOpen ? "sheetOpen" : ""}`}>
      <button
        className="sheetHandle"
        aria-expanded={p.sheetOpen}
        onClick={() => p.setSheetOpen(!p.sheetOpen)}
      >
        {p.sheetOpen ? "▾ Trip & routes" : "▴ Trip & routes"}
      </button>
      <div className="panelBody">
        <h2>Trip</h2>
        <Autocomplete label="Origin" value={p.origin} set={p.setOrigin} />
        <Autocomplete label="Destination" value={p.dest} set={p.setDest} />
        <label className="field">
          <span>Departure (your timezone)</span>
          <input
            type="datetime-local"
            value={p.dep}
            onChange={(e) => p.setDep(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Load weight (lb)</span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={80000}
            value={p.load}
            onChange={(e) => p.setLoad(Number(e.target.value))}
          />
        </label>
        <div className="chips">
          {[0, 20000, 35000, 45000].map((v) => (
            <button key={v} onClick={() => p.setLoad(v)}>
              {v === 0 ? "Empty" : `${v / 1000}k lb`}
            </button>
          ))}
        </div>
        <div className="field">
          <span>Checkpoint spacing</span>
          <div className="seg">
            {[10, 25, 50].map((v) => (
              <button
                key={v}
                className={p.spacing === v ? "on" : ""}
                onClick={() => p.setSpacing(v)}
              >
                {v} mi
              </button>
            ))}
          </div>
        </div>
        <button className="cta wide" disabled={p.loading} onClick={p.plan}>
          {p.loading
            ? "Finding routes… checking weather…"
            : "Find safest route"}
        </button>
        {p.err && <div className="banner err">⚠ {p.err}</div>}
        {p.routeCount !== null && p.routeCount < 3 && (
          <div className="banner warn" role="status">
            <strong>{p.routeCount} of 3 routes available.</strong> The HGV
            provider returned only {p.routeCount} distinct genuine truck route
            {p.routeCount === 1 ? "" : "s"} for this trip. We show exactly what
            exists — no route was copied or invented to fill the third slot.
          </div>
        )}
        {p.warn.map((w, i) => (
          <div key={i} className="banner warn">
            ⚠ {w}
          </div>
        ))}
        {p.expl && (
          <div className="rec">
            <strong>
              {p.recStatus === "recommended"
                ? "★ Recommendation"
                : p.recStatus === "none_no_travel"
                  ? "⛔ No safe route"
                  : "⚠ Provisional — weather incomplete"}
            </strong>
            <p>{p.expl}</p>
          </div>
        )}
        {p.routes.map((r) => (
          <RouteCard
            key={r.id}
            route={r}
            selected={p.sel === r.id}
            recommended={p.rec === r.id}
            recStatus={p.recStatus}
            spacing={p.spacing}
            onSelect={() => p.setSel(r.id)}
          />
        ))}
        {p.selected && (
          <CheckpointTable
            route={p.selected}
            view={p.view}
            hour={p.hour}
            dep={p.dep}
          />
        )}
      </div>
    </aside>
  );
}
