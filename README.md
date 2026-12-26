# ROUTECAST — Weather-Aware Truck Routing
Spotter AI Full Stack Developer assessment by **Ahtasham Bhatti**.

React + TypeScript (Vite) frontend, Django + DRF backend. Helps a truck driver choose the safest route based on weather, load weight and travel time.

## Features
- Origin/destination autocomplete (Photon/OpenStreetMap), departure, load weight (lb), checkpoint spacing 10/25/50 mi
- Up to 3 route alternatives from a routing API (see provider note)
- Weather sampled at checkpoints using estimated arrival time at each checkpoint (Open-Meteo hourly, mph/inch)
- Exact risk rules (below), load overlay, recommendation with explanation
- Leaflet/OpenStreetMap map: all routes, checkpoint dots coloured by risk at ETA, popups, route summary cards, checkpoint table
- Weather heatmap along corridor with 4 modes — Combined Risk (default, highest of load-adjusted wind/rain/snow), Wind (mph, load-adjusted), Rain (in/hr), Snow (in/hr) — each with its own legend/units; Unknown is grey, never Low. Layer switching uses precomputed frames, no refetch
- 0–48 hour forecast slider (Play/Pause) + **ETA View** button: ETA View shows weather at each checkpoint's own estimated arrival time (checkpoint ETA + matched weather timestamp in popup/table); moving the slider switches heatmap and checkpoints to that forecast hour, ETA View restores arrival-time weather
- Honest banners: fewer than 3 routes, no safe route, forecast unavailable

## Risk rules (exact)
| Condition | Low | Moderate | High | Severe | No Travel |
|---|---|---|---|---|---|
| Wind mph | <25 | 25–34 | 35–44 | 45–54 | ≥55 |
| Rain in/hr | <0.10 | 0.10–0.25 | 0.25–0.50 | 0.50–1.00 | >1.00 |
| Snow in/hr | <0.5 | 0.5–1.0 | 1.0–2.0 | 2.0–3.0 | >3.0 |

Load: ≥55 mph No Travel any load; 45–54 mph + >30,000 lb No Travel; 35–44 mph + >40,000 lb Severe.

Boundaries are half-open: 25.0 mph = Moderate, 0.25 in/hr = High, 1.00 in/hr rain = Severe (No Travel is >1.00), 3.0 in/hr snow = Severe. Checkpoint risk = worst of wind/rain/snow after load overlay; contributing factor shown. Sustained wind classifies, gusts displayed only.

Recommendation: routes with No Travel segments are not eligible as the safe recommendation; eligible routes rank by 1) fewest Severe miles 2) fewest High miles 3) lowest distance-weighted average risk (Low=1…No Travel=5) 4) shortest travel time. If none eligible, UI says "No safe route available".

## Providers (all free)
- Geocoding: Photon (komoot), OpenStreetMap data, no key
- Weather: Open-Meteo primary (no key, hourly wind/gust/rain/snowfall mph/inch, UTC), reduced to 25-location batches, exact hour window, 0.1° grid dedupe + 1h cache; on persistent 429 (shared hosting IPs) automatic fallback to MET Norway Locationforecast 2.0 (free, no key, 0.25° grid, wind m/s→mph, precipitation liquid mm/hr split rain/snow by symbol, snow depth at standard 10:1 ratio). Unknown weather is missing data, never Low and never No Travel: if no route is eligible only because of Unknown miles, the UI shows a least-risk provisional option, not a certified recommendation
- Map: Leaflet + OpenStreetMap tiles
- Routing: OpenRouteService (HeiGIT, `https://api.heigit.org`) `driving-hgv` only, free key in backend env `ORS_API_KEY` (never frontend/Git). No car-routing fallback: without a key the API returns a clear HGV-unavailable error. Verified 2026-12-26: Dallas→Fort Worth returned 3 distinct HGV alternatives (32.0/32.0/36.6 mi); Dallas→Chicago alternative-routes request fails with ORS error 2004 (alternatives limited to 100 km), so long trips request three genuine distinct HGV routes by strategy (recommended / shortest / avoid-highways: 925.8 mi/1091 min, 913.2/1445, 970.9/1125 in testing), duplicates/near-identical corridors (>98% shared ~2km grid cells) rejected, most-diverse 3 selected from a strategy pool (recommended/shortest/avoid-highways, then avoid-tollways / avoid-highways+tollways only if needed) and strategy labelled. Verified long pairs 2026-12-26: Dallas→Chicago 3 distinct (overlap recommended–shortest 0.729, recommended–avoid-highways 0.007), Houston→Atlanta 3 distinct (0.028 / 0.319), Denver→Salt Lake City 3 HGV routes but shortest shares 0.965 corridor with recommended (only 2 under a strict 0.85 overlap bar) — reported honestly, never fabricated. ORS avoid-polygons also limited (150 km) so cannot force long detours. ORS HGV avoids tagged restrictions only; it is not a legal truck-route guarantee. Load weight drives the weather risk rules per spec; it is not sent as gross vehicle weight to routing (cargo ≠ GVW).

## Run locally
Backend:
```bash
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python manage.py test api
.venv/bin/python manage.py runserver 8000
```
Frontend:
```bash
cd frontend && npm install && npm run dev   # http://localhost:5173
```
Set `VITE_API_BASE` if backend is not http://localhost:8000. Backend env (see `.env.example`): `ORS_API_KEY` (required for HGV routing), `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=0`, `ALLOWED_HOSTS`.

API: `GET /api/health`, `GET /api/geocode?q=`, `POST /api/plan {origin:{label,lat,lon},destination,departure ISO with timezone,load_lb,spacing_mi}`

## Deploy (free)
`render.yaml` defines Render free static frontend + free Django web service (sleeps after inactivity, ~1 min wake). Set frontend `VITE_API_BASE` to backend URL and backend `ORS_API_KEY` (free ORS key, dashboard-entered, never committed). Deployment is on hold until HGV/three-route verification is accepted.

Route-count honesty: API `meta` reports `route_count`/`route_count_requested` and pairwise corridor overlap; 1- or 2-route trips and high-overlap pairs (>85% shared corridor, e.g. Denver→Salt Lake City recommended/shortest share 96.5% on US-40) are flagged in UI warnings — a third route is never fabricated or forced via invented waypoints. Native alternatives containing near-duplicates (Dallas→Fort Worth) are filled from the HGV strategy pool. Full evidence: `../route-provider-feasibility.md`.

## Tests
39 Django tests cover every wind/rain/snow boundary, load rules (30,000/40,000 strict >), worst-factor, distance-weighted average, No-Travel eligibility ranking, geometry distinctness, 1/2/3-route plan integration, high-overlap flagging, and provider error handling, heatmap layer scores (own-variable, load-adjusted wind, Unknown), ETA checkpoint weather matching vs departure-anchored hourly frames, and unknown forecast frames.

## Limitations / future work
No accounts, traffic, rest breaks, vehicle dimensions/hazmat, or legal truck restrictions. ETA interpolates provider duration by distance. Forecast unavailable checkpoints are grey and excluded from averages, never shown as Low.
