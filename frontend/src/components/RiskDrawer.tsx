import { X } from "lucide-react";
export default function RiskDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="drawerBackdrop" onClick={onClose}>
      <aside
        className="drawer"
        role="dialog"
        aria-label="Risk rules"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawerHead">
          <h2>Risk rules</h2>
          <button
            className="ghost"
            onClick={onClose}
            aria-label="Close risk rules"
          >
            <X size={18} />
          </button>
        </div>
        <p>
          Weather is checked at every checkpoint at your estimated arrival time.
          Checkpoint risk is the worst of wind, rain and snow after the load
          overlay.
        </p>
        <table>
          <thead>
            <tr>
              <th></th>
              <th>Low</th>
              <th>Moderate</th>
              <th>High</th>
              <th>Severe</th>
              <th>No Travel</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Wind mph</td>
              <td>&lt;25</td>
              <td>25–34</td>
              <td>35–44</td>
              <td>45–54</td>
              <td>≥55</td>
            </tr>
            <tr>
              <td>Rain in/hr</td>
              <td>&lt;0.10</td>
              <td>0.10–0.25</td>
              <td>0.25–0.50</td>
              <td>0.50–1.00</td>
              <td>&gt;1.00</td>
            </tr>
            <tr>
              <td>Snow in/hr</td>
              <td>&lt;0.5</td>
              <td>0.5–1.0</td>
              <td>1.0–2.0</td>
              <td>2.0–3.0</td>
              <td>&gt;3.0</td>
            </tr>
          </tbody>
        </table>
        <p className="small">
          Rain is rain + showers for the hour covering your ETA.
        </p>
        <h3>Load rules</h3>
        <ul>
          <li>≥55 mph → No Travel for any load</li>
          <li>45–54 mph + &gt;30,000 lb → No Travel</li>
          <li>35–44 mph + &gt;40,000 lb → Severe</li>
        </ul>
        <h3>Ranking</h3>
        <p>
          Eligible routes first (no No Travel or Unknown checkpoint), then
          fewest Severe miles, fewest High miles, lowest average risk, shortest
          time.
        </p>
        <p className="small">
          Data: OpenStreetMap • Open-Meteo geocoding/weather with MET Norway
          fallback • OpenRouteService driving-hgv.
        </p>
      </aside>
    </div>
  );
}
