import { RISK, ROUTEC } from "../constants";
import type { Route } from "../types";

export default function RouteCard({
  route: r,
  selected,
  recommended,
  recStatus,
  spacing,
  onSelect,
}: {
  route: Route;
  selected: boolean;
  recommended: boolean;
  recStatus: string;
  spacing: number;
  onSelect: () => void;
}) {
  return (
    <article className={`card ${selected ? "sel" : ""}`} onClick={onSelect}>
      <h3>
        <span style={{ color: ROUTEC[r.id] }}>●</span> Route {r.label}{" "}
        {recommended && (
          <span className="badge">
            {recStatus === "recommended"
              ? "★ RECOMMENDED"
              : recStatus === "none_no_travel"
                ? "⛔ NO SAFE ROUTE"
                : "⚠ LEAST-RISK (PROVISIONAL)"}
          </span>
        )}
      </h3>
      <p>
        {r.distance_mi} mi • {Math.floor(r.duration_min / 60)}h{" "}
        {String(r.duration_min % 60).padStart(2, "0")}m • Arrive{" "}
        {new Date(r.arrival).toLocaleString()}
      </p>
      {r.strategy && <p className="small">HGV route type: {r.strategy}</p>}
      <p>
        No Travel {r.summary.no_travel_mi} mi • Severe {r.summary.severe_mi} mi
        • High {r.summary.high_mi} mi • Unknown {r.summary.unknown_mi} mi
        <br />
        Avg risk {r.summary.avg_risk ?? "—"} • {r.checkpoints.length}{" "}
        checkpoints every {spacing} mi
        {r.summary.eligibility && r.summary.eligibility !== "eligible"
          ? ` • ${r.summary.eligibility === "unknown_weather" ? "weather incomplete" : r.summary.eligibility.replaceAll("_", " ")}`
          : ""}
      </p>
      <div className="bar">
        {Object.entries(r.summary.miles_by_risk).map(
          ([k, v]: any) =>
            v > 0 && (
              <span
                key={k}
                title={`${RISK[k].t} ${v} mi`}
                style={{ background: RISK[k].c, flex: v }}
              />
            ),
        )}
        {r.summary.unknown_mi > 0 && (
          <span
            title={`Unknown ${r.summary.unknown_mi} mi`}
            style={{ background: "#64748B", flex: r.summary.unknown_mi }}
          />
        )}
      </div>
      <p className="small">
        {[
          ...Object.entries(r.summary.miles_by_risk).map(
            ([k, v]: any) => `${RISK[k].t} ${v} mi`,
          ),
          ...(r.summary.unknown_mi > 0
            ? [`Unknown ${r.summary.unknown_mi} mi`]
            : []),
        ].join(" • ")}
      </p>
    </article>
  );
}
