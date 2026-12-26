import { useEffect, useState } from "react";
import { API } from "../constants";
import type { Place } from "../types";

export default function Autocomplete({
  label,
  value,
  set,
}: {
  label: string;
  value: Place | null;
  set: (p: Place | null) => void;
}) {
  const [q, setQ] = useState(value?.label || "");
  const [opts, setOpts] = useState<Place[]>([]);
  const [state, setState] = useState<"idle" | "searching" | "none" | "error">(
    "idle",
  );
  useEffect(() => {
    setQ(value?.label || "");
  }, [value]);
  useEffect(() => {
    if (q.trim().length < 3 || q === value?.label) {
      setOpts([]);
      setState("idle");
      return;
    }
    const ctl = new AbortController();
    setState("searching");
    const t = setTimeout(
      () =>
        fetch(`${API}/api/geocode?q=${encodeURIComponent(q.trim())}`, {
          signal: ctl.signal,
        })
          .then((r) => r.json())
          .then((d) => {
            const res = d.results || [];
            setOpts(res);
            setState(res.length ? "idle" : "none");
          })
          .catch((e) => {
            if (e.name !== "AbortError") {
              setOpts([]);
              setState("error");
            }
          }),
      350,
    );
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q]);
  return (
    <label className="field">
      <span>{label}</span>
      <input
        value={q}
        placeholder="City, state"
        autoComplete="off"
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setQ(e.target.value);
          set(null);
        }}
      />
      {(opts.length > 0 || state !== "idle") && (
        <div className="opts">
          {opts.map((o, i) => (
            <button
              type="button"
              key={i}
              onClick={() => {
                set(o);
                setOpts([]);
                setState("idle");
              }}
            >
              {o.label}
            </button>
          ))}
          {state === "searching" && <p className="optNote">Searching…</p>}
          {state === "none" && (
            <p className="optNote">No matches — try a city name, e.g. Denver</p>
          )}
          {state === "error" && (
            <p className="optNote">Location search unavailable — try again</p>
          )}
        </div>
      )}
    </label>
  );
}
