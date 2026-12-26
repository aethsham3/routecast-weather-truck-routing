"""Exact Spotter risk rules. Half-open boundaries documented in README."""

LEVELS = ["low", "moderate", "high", "severe", "no_travel"]
SCORE = {l: i + 1 for i, l in enumerate(LEVELS)}


def _band(v, cuts):
    # cuts ascending thresholds for moderate,high,severe,no_travel ; special top handled by caller for rain/snow >
    for i, c in enumerate(cuts):
        if v < c:
            return LEVELS[i]
    return "no_travel"


def wind_level(mph, load_lb=0):
    if mph >= 55:
        return "no_travel"
    if mph >= 45:
        return "no_travel" if load_lb > 30000 else "severe"
    if mph >= 35:
        return "severe" if load_lb > 40000 else "high"
    if mph >= 25:
        return "moderate"
    return "low"


def rain_level(x):
    if x > 1.00:
        return "no_travel"
    if x >= 0.50:
        return "severe"
    if x >= 0.25:
        return "high"
    if x >= 0.10:
        return "moderate"
    return "low"


def snow_level(x):
    if x > 3.0:
        return "no_travel"
    if x >= 2.0:
        return "severe"
    if x >= 1.0:
        return "high"
    if x >= 0.5:
        return "moderate"
    return "low"


def classify(wind, rain, snow, load_lb=0):
    # A known No Travel hazard stays No Travel even if another variable is
    # missing. Otherwise missing data is Unknown, never Low.
    known = []
    if wind is not None:
        known.append(("wind", wind_level(wind, load_lb)))
    if rain is not None:
        known.append(("rain", rain_level(rain)))
    if snow is not None:
        known.append(("snow", snow_level(snow)))
    for factor, level in known:
        if level == "no_travel":
            return level, factor
    if len(known) < 3:
        return None, None
    factor, level = max(known, key=lambda p: SCORE[p[1]])
    return level, factor


def layer_scores(wind, rain, snow, load_lb=0):
    """Heatmap layer scores 1..5 (Low..No Travel), 0 = Unknown.
    Wind layer is load-adjusted (same overlay as combined); rain/snow layers
    use only their own variable, so layers genuinely differ. Combined is the
    highest applicable risk and is Unknown (0) if any variable is missing."""
    w = SCORE[wind_level(wind, load_lb)] if wind is not None else 0
    r = SCORE[rain_level(rain)] if rain is not None else 0
    s = SCORE[snow_level(snow)] if snow is not None else 0
    combined = 5 if 5 in (w, r, s) else (max(w, r, s) if (w and r and s) else 0)
    return {"combined": combined, "wind": w, "rain": r, "snow": s}


def summarize(checkpoints):
    # checkpoints: dicts with segment_mi, risk (or None)
    miles = {l: 0.0 for l in LEVELS}
    weighted = 0.0
    total = 0.0
    unknown = 0.0
    unknown_count = 0
    no_travel_count = 0
    for c in checkpoints:
        if c.get("risk") == "no_travel":
            no_travel_count += 1
        if not c.get("risk"):
            unknown += float(c["segment_mi"])
            unknown_count += 1
            continue
        d = float(c["segment_mi"])
        miles[c["risk"]] += d
        weighted += SCORE[c["risk"]] * d
        total += d
    avg = round(weighted / total, 3) if total else None
    return {
        "miles_by_risk": {k: round(v, 1) for k, v in miles.items()},
        "no_travel_mi": round(miles["no_travel"], 1),
        "severe_mi": round(miles["severe"], 1),
        "high_mi": round(miles["high"], 1),
        "avg_risk": avg,
        "unknown_mi": round(unknown, 1),
        # Any No Travel or Unknown checkpoint makes the route ineligible, even a
        # destination checkpoint whose following segment is 0 mi.
        "eligible": bool(checkpoints) and no_travel_count == 0 and unknown_count == 0,
        "eligibility": (
            "eligible"
            if checkpoints and no_travel_count == 0 and unknown_count == 0
            else (
                "no_travel_and_unknown"
                if no_travel_count and unknown_count
                else "no_travel" if no_travel_count else "unknown_weather"
            )
        ),
    }


def rank(routes):
    """No-Travel eligibility first, then PDF order Severe, High, avg, duration."""

    def key(r):
        s = r["summary"]
        avg = s["avg_risk"] if s["avg_risk"] is not None else 99
        if s["eligible"]:
            return (0, s["severe_mi"], s["high_mi"], avg, r["duration_min"])
        # Ineligible routes: least No Travel exposure first, then least Unknown.
        return (
            1,
            s.get("no_travel_mi", 0),
            s.get("unknown_mi", 0),
            s["severe_mi"],
            s["high_mi"],
            avg,
            r["duration_min"],
        )

    return sorted(routes, key=key)
