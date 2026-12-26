import { Pause, Play } from "lucide-react";
import type { View } from "../types";
export default function ForecastControls({
  view,
  setView,
  hour,
  setHour,
  playing,
  setPlaying,
  sliderTime,
}: {
  view: View;
  setView: (v: View) => void;
  hour: number;
  setHour: (h: number) => void;
  playing: boolean;
  setPlaying: (p: boolean) => void;
  sliderTime: string;
}) {
  return (
    <div className="slider">
      <button
        className={view === "eta" ? "etaBtn on" : "etaBtn"}
        aria-pressed={view === "eta"}
        onClick={() => {
          setView("eta");
          setPlaying(false);
        }}
      >
        ETA
      </button>
      <button
        className="iconBtn"
        onClick={() => {
          setView("forecast");
          setPlaying(!playing);
        }}
        aria-label={playing ? "Pause forecast" : "Play forecast"}
      >
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <span className="sliderEnd">0h</span>
      <input
        aria-label="Forecast hour"
        type="range"
        min={0}
        max={48}
        step={1}
        value={hour}
        onChange={(e) => {
          setView("forecast");
          setHour(Number(e.target.value));
        }}
      />
      <span className="sliderEnd">48h</span>
      <strong className="sliderTime">
        {view === "eta"
          ? "Weather at checkpoint ETA"
          : `+${hour}h · ${sliderTime}`}
      </strong>
    </div>
  );
}
