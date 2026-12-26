import { useEffect, useMemo, useRef, useState } from "react";
import ForecastControls from "./components/ForecastControls";
import MapView from "./components/MapView";
import RiskDrawer from "./components/RiskDrawer";
import TripPanel from "./components/TripPanel";
import { API } from "./constants";
import type { Layer, Place, Route, View } from "./types";
import { defaultDeparture } from "./utils";

export default function App() {
  const [origin, setOrigin] = useState<Place | null>({
    label: "Dallas, Texas, United States",
    lat: 32.77,
    lon: -96.79,
  });
  const [dest, setDest] = useState<Place | null>({
    label: "Chicago, Illinois, United States",
    lat: 41.87,
    lon: -87.62,
  });
  const [dep, setDep] = useState(defaultDeparture);
  const [load, setLoad] = useState(35000);
  const [spacing, setSpacing] = useState(25);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [sel, setSel] = useState(0);
  const [rec, setRec] = useState<number | null>(null);
  const [expl, setExpl] = useState("");
  const [warn, setWarn] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [routeCount, setRouteCount] = useState<number | null>(null);
  const [recStatus, setRecStatus] = useState("recommended");
  const planToken = useRef(0);
  const [loading, setLoading] = useState(false);
  const [hour, setHour] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [heat, setHeat] = useState(true);
  const [showCp, setShowCp] = useState(true);
  const [heatMode, setHeatMode] = useState<Layer>("combined");
  const [view, setView] = useState<View>("eta");
  const [drawer, setDrawer] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(() => window.innerWidth > 900);

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(
      () =>
        setHour((h) => {
          if (h >= 48) {
            setPlaying(false);
            return 48;
          }
          return h + 1;
        }),
      500,
    );
    return () => clearInterval(t);
  }, [playing]);

  async function plan() {
    if (!origin || !dest) {
      setErr("Select origin and destination from suggestions.");
      return;
    }
    const token = ++planToken.current;
    setLoading(true);
    setErr("");
    const body = JSON.stringify({
      origin,
      destination: dest,
      departure: new Date(dep).toISOString(),
      load_lb: load,
      spacing_mi: spacing,
    });
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await fetch(`${API}/api/plan`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok)
          throw new Error(
            d.error ||
              "Planning failed right now. Please try again in a moment.",
          );
        if (token !== planToken.current) return;
        setRoutes(d.routes);
        setRec(d.recommended_route_id);
        setSel(d.recommended_route_id);
        setExpl(d.explanation);
        setWarn(d.meta?.warnings || []);
        setRouteCount(d.meta?.route_count ?? d.routes.length);
        setRecStatus(d.meta?.recommendation_status || "recommended");
        setView("eta");
        setHour(0);
        setPlaying(false);
        setErr("");
        break;
      } catch (e: any) {
        if (token !== planToken.current) return;
        const network = e instanceof TypeError;
        if (network && attempt === 0) {
          await new Promise((res) => setTimeout(res, 3000));
          if (token !== planToken.current) return;
          continue;
        }
        setErr(
          network
            ? "Connection to the planner was interrupted (the free backend may be waking up). Tap Find safest route again."
            : routes.length
              ? `Update failed — showing previous results. ${e.message}`
              : e.message,
        );
      }
    }
    if (token === planToken.current) setLoading(false);
  }

  const selected = routes.find((r) => r.id === sel);
  const sliderTime = useMemo(() => {
    const d = new Date(dep);
    d.setHours(d.getHours() + hour);
    return d.toLocaleString();
  }, [dep, hour]);

  return (
    <div className="app">
      <header className="top">
        <strong>ROUTECAST</strong>
        <span>Weather-Aware Truck Routing</span>
        <button className="ghost topBtn" onClick={() => setDrawer(true)}>
          Risk rules
        </button>
      </header>
      <main className="planner">
        <TripPanel
          origin={origin}
          setOrigin={setOrigin}
          dest={dest}
          setDest={setDest}
          dep={dep}
          setDep={setDep}
          load={load}
          setLoad={setLoad}
          spacing={spacing}
          setSpacing={setSpacing}
          loading={loading}
          plan={plan}
          err={err}
          warn={warn}
          expl={expl}
          routes={routes}
          sel={sel}
          setSel={setSel}
          rec={rec}
          recStatus={recStatus}
          routeCount={routeCount}
          selected={selected}
          view={view}
          hour={hour}
          sheetOpen={sheetOpen}
          setSheetOpen={setSheetOpen}
        />
        <div className="mapCol">
          <MapView
            routes={routes}
            selected={selected}
            sel={sel}
            setSel={setSel}
            heat={heat}
            setHeat={setHeat}
            showCp={showCp}
            setShowCp={setShowCp}
            heatMode={heatMode}
            setHeatMode={setHeatMode}
            view={view}
            hour={hour}
            dep={dep}
          />
          <ForecastControls
            view={view}
            setView={setView}
            hour={hour}
            setHour={setHour}
            playing={playing}
            setPlaying={setPlaying}
            sliderTime={sliderTime}
          />
        </div>
      </main>
      <RiskDrawer open={drawer} onClose={() => setDrawer(false)} />
    </div>
  );
}
