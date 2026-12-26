import type { Layer } from "./types";
export const API =
  (import.meta as any).env?.VITE_API_BASE || "http://localhost:8000";
export const RISK: Record<string, { c: string; t: string }> = {
  low: { c: "#16A34A", t: "Low" },
  moderate: { c: "#EAB308", t: "Moderate" },
  high: { c: "#F97316", t: "High" },
  severe: { c: "#DC2626", t: "Severe" },
  no_travel: { c: "#7F1D1D", t: "No Travel" },
};
export const HEAT = [
  "#64748B",
  "#16A34A",
  "#EAB308",
  "#F97316",
  "#DC2626",
  "#7F1D1D",
];
export const LEVELS = ["low", "moderate", "high", "severe", "no_travel"];
export const LAYERS: {
  id: Layer;
  label: string;
  unit: string;
  legend: [string, string][];
}[] = [
  {
    id: "combined",
    label: "Combined Risk",
    unit: "highest of load-adjusted wind, rain, snow",
    legend: [
      ["Low", "#16A34A"],
      ["Moderate", "#EAB308"],
      ["High", "#F97316"],
      ["Severe", "#DC2626"],
      ["No Travel", "#7F1D1D"],
      ["Unknown", "#64748B"],
    ],
  },
  {
    id: "wind",
    label: "Wind",
    unit: "mph, load-adjusted (>30k lb: 45+ = No Travel; >40k lb: 35+ = Severe)",
    legend: [
      ["<25 mph", "#16A34A"],
      ["25–34", "#EAB308"],
      ["35–44", "#F97316"],
      ["45–54", "#DC2626"],
      ["≥55 No Travel", "#7F1D1D"],
      ["Unknown", "#64748B"],
    ],
  },
  {
    id: "rain",
    label: "Rain",
    unit: "inches/hour (rain + showers)",
    legend: [
      ["<0.10 in/hr", "#16A34A"],
      ["0.10–0.25", "#EAB308"],
      ["0.25–0.50", "#F97316"],
      ["0.50–1.00", "#DC2626"],
      [">1.00 No Travel", "#7F1D1D"],
      ["Unknown", "#64748B"],
    ],
  },
  {
    id: "snow",
    label: "Snow",
    unit: "inches/hour",
    legend: [
      ["<0.5 in/hr", "#16A34A"],
      ["0.5–1.0", "#EAB308"],
      ["1.0–2.0", "#F97316"],
      ["2.0–3.0", "#DC2626"],
      [">3.0 No Travel", "#7F1D1D"],
      ["Unknown", "#64748B"],
    ],
  },
];
export const ROUTEC = ["#2563EB", "#7C3AED", "#0891B2"];
