import { RISK } from "../constants";
import type { Route, View } from "../types";
import { shown } from "../utils";

export default function CheckpointTable({
  route,
  view,
  hour,
  dep,
}: {
  route: Route;
  view: View;
  hour: number;
  dep: string;
}) {
  return (
    <>
      <h3>
        Checkpoints — Route {route.label}{" "}
        <span className="small">
          ({view === "eta" ? "weather at ETA" : "forecast +" + hour + "h"})
        </span>
      </h3>
      <div className="tableWrap">
        <table>
          <thead>
            <tr>
              <th>Mi</th>
              <th>ETA</th>
              <th>Weather time</th>
              <th>Risk</th>
              <th>Wind mph</th>
              <th>Rain in/hr</th>
              <th>Snow in/hr</th>
            </tr>
          </thead>
          <tbody>
            {route.checkpoints.map((cp, i) => {
              const c = shown(route, cp, i, view, hour, dep);
              return (
                <tr key={i}>
                  <td>{c.distance_mi}</td>
                  <td>
                    {new Date(c.eta).toLocaleString([], {
                      weekday: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </td>
                  <td>
                    {c.wxTime
                      ? new Date(c.wxTime).toLocaleString([], {
                          weekday: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "—"}
                  </td>
                  <td>
                    {c.risk ? (
                      <span
                        className="chip"
                        style={{ background: RISK[c.risk].c }}
                      >
                        {RISK[c.risk].t}
                      </span>
                    ) : (
                      <span className="chip" style={{ background: "#64748B" }}>
                        Unknown
                      </span>
                    )}
                  </td>
                  <td>{c.wind_mph ?? "—"}</td>
                  <td>{c.rain_in_hr ?? "—"}</td>
                  <td>{c.snow_in_hr ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
