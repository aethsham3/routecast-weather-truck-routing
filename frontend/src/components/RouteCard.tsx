import { RISK } from "../constants";
import type { Route } from "../types";
import { fmtDateTime, fmtDuration } from "../utils";
export default function RouteCard({
  route: r,
  selected,
  recommended,
  recStatus,
  reason,
  onSelect,
}: {
  route: Route;
  selected: boolean;
  recommended: boolean;
  recStatus: string;
  reason?: string;
  onSelect: () => void;
}) {
  const s = r.summary;
  return (
    <button
      type="button"
      className={`routeRow ${selected ? "sel" : ""}`}
      onClick={onSelect}
      aria-pressed={selected}
    >
      <span className="routeLetter">{r.label}</span>
      <span className="routeMain">
        <span className="routeTop">
          <strong>{fmtDuration(r.duration_min)}</strong>
          <span>{r.distance_mi} mi</span>
          <span>Arr {fmtDateTime(r.arrival)}</span>
          {recommended && (
            <span className="recLabel">
              {recStatus === "recommended"
                ? "Recommended"
                : recStatus === "none_no_travel"
                  ? "No safe route"
                  : "Least-risk, provisional"}
            </span>
          )}
        </span>
        <span className="bar" aria-hidden="true">
          {Object.entries(s.miles_by_risk).map(
            ([k, v]: any) =>
              v > 0 && (
                <span
                  key={k}
                  title={`${RISK[k].t} ${v} mi`}
                  style={{ background: RISK[k].c, flex: v }}
                />
              ),
          )}
          {s.unknown_mi > 0 && (
            <span style={{ background: "#8A949E", flex: s.unknown_mi }} />
          )}
        </span>
        <span className="routeMeta">
          Severe {s.severe_mi} mi · High {s.high_mi} mi
          {s.no_travel_mi > 0 && <> · No Travel {s.no_travel_mi} mi</>}
          {s.unknown_mi > 0 && <> · Unknown {s.unknown_mi} mi</>}
          {r.strategy && <> · {r.strategy}</>}
        </span>
        {recommended && reason && <span className="routeReason">{reason}</span>}
      </span>
    </button>
  );
}
