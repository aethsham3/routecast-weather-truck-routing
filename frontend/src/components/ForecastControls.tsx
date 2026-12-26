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
        ETA View
      </button>
      <button
        onClick={() => {
          setView("forecast");
          setPlaying(!playing);
        }}
        aria-label="Play forecast"
      >
        {playing ? "⏸" : "▶"}
      </button>
      <span>0h</span>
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
      <span>48h</span>
      <strong>
        {view === "eta"
          ? "Weather at each checkpoint ETA"
          : `Forecast +${hour}h • ${sliderTime}`}
      </strong>
      <span className="small">
        {view === "eta"
          ? "Heatmap + checkpoints show arrival-time weather. Move the slider for the 0–48h forecast."
          : "Heatmap + checkpoints show this forecast hour. ETA View restores arrival-time weather."}
      </span>
    </div>
  );
}
