import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { RISK } from "../constants";
import type { Route, View } from "../types";
import { fmtDateTime, isHighlighted, shown, type Highlight } from "../utils";

export default function CheckpointTable({
  route,
  view,
  hour,
  dep,
  highlight,
  setHighlight,
}: {
  route: Route;
  view: View;
  hour: number;
  dep: string;
  highlight: Highlight;
  setHighlight: (h: Highlight) => void;
}) {
  const [full, setFull] = useState(false);
  const rows = route.checkpoints.map((cp, i) => ({
    i,
    c: shown(route, cp, i, view, hour, dep),
  }));
  // Group consecutive Low checkpoints into one timeline row.
  const groups: {
    start: number;
    end: number;
    risk: string | null;
    cause: string;
  }[] = [];
  for (const { i, c } of rows) {
    const last = groups[groups.length - 1];
    if (c.risk === "low" && last && last.risk === "low" && last.end === i - 1) {
      last.end = i;
    } else
      groups.push({ start: i, end: i, risk: c.risk, cause: c.factor || "" });
  }
  const chip = (risk: string | null) => (
    <span
      className="chip"
      style={{ background: risk ? RISK[risk].c : "#8A949E" }}
    >
      {risk ? RISK[risk].t : "Unknown"}
    </span>
  );
  return (
    <section className="timeline">
      <h3>
        Route {route.label} timeline{" "}
        <span className="small">
          {view === "eta" ? "weather at ETA" : "forecast +" + hour + "h"}
        </span>
      </h3>
      <div className="tlList">
        {groups.map((g) => {
          const a = rows[g.start].c,
            z = rows[g.end].c;
          const cause =
            g.risk === "low" ? "" : g.risk ? ` · ${g.cause}` : " · no forecast";
          return (
            <button
              type="button"
              key={g.start}
              className={`tlRow ${highlight !== null && highlight[0] === g.start && highlight[1] === g.end ? "hl" : ""}`}
              onClick={() => setHighlight([g.start, g.end])}
            >
              <span
                className="tlDot"
                style={{ background: g.risk ? RISK[g.risk].c : "#8A949E" }}
              />
              <span className="tlMi">
                {g.start === g.end
                  ? `${a.distance_mi} mi`
                  : `${a.distance_mi}–${z.distance_mi} mi`}
              </span>
              <span className="tlEta">
                {fmtDateTime(a.eta)}
                {g.start !== g.end && <> – {fmtDateTime(z.eta)}</>}
              </span>
              {chip(g.risk)}
              <span className="tlCause">{cause}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className="linkBtn"
        aria-expanded={full}
        onClick={() => setFull(!full)}
      >
        {full ? <ChevronDown size={16} /> : <ChevronRight size={16} />} Full
        checkpoint data
      </button>
      {full && (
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
              {rows.map(({ i, c }) => (
                <tr
                  key={i}
                  className={isHighlighted(highlight, i) ? "hl" : ""}
                  onClick={() => setHighlight([i, i])}
                >
                  <td>{c.distance_mi}</td>
                  <td>{fmtDateTime(c.eta)}</td>
                  <td>{c.wxTime ? fmtDateTime(c.wxTime) : "—"}</td>
                  <td>{chip(c.risk)}</td>
                  <td>{c.wind_mph ?? "—"}</td>
                  <td>{c.rain_in_hr ?? "—"}</td>
                  <td>{c.snow_in_hr ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
