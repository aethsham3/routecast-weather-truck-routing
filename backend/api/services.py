import math, os, time, requests
from datetime import datetime, timedelta, timezone
from django.conf import settings
from .risk import classify, summarize, rank, SCORE, layer_scores
UA={"User-Agent":"ROUTECAST-SpotterAssessment/1.0"}
ORS_URL="https://api.heigit.org/openrouteservice/v2/directions/driving-hgv/geojson"
class RoutingUnavailable(Exception): pass
MI=1609.344
_cache={}
def _cached(key,ttl,fn):
 now=time.time(); hit=_cache.get(key)
 if hit and hit[0]>now: return hit[1]
 val=fn(); _cache[key]=(now+ttl,val); return val
def _get_retry(url,params,timeout=15,attempts=3):
 # Retry only transient 429/5xx with capped backoff; honour Retry-After.
 last=None
 for i in range(attempts):
  try:
   r=requests.get(url,params=params,headers=UA,timeout=timeout)
  except requests.RequestException as e:
   last=e
   if i<attempts-1: time.sleep(min(2**i,4)); continue
   raise
  if r.status_code==429 or r.status_code>=500:
   last=r
   if i<attempts-1:
    wait=min(float(r.headers.get("Retry-After") or 2**i),5)
    time.sleep(max(wait,0.5)); continue
  return r
 return last
def geocode(q):
 q=q.strip()
 def fetch():
  # Primary: Open-Meteo geocoding (city search, free, no key) — reliable for
  # plain city names like "Denver" where Photon returned poor/no matches.
  out=[]; seen=set()
  try:
   r=_get_retry("https://geocoding-api.open-meteo.com/v1/search",
    {"name":q,"count":10,"language":"en","format":"json"},timeout=10)
   if r is not None and r.status_code==200:
    for x in r.json().get("results") or []:
     label=", ".join(str(x[k]) for k in ("name","admin1","country") if x.get(k))
     if label.lower() in seen: continue
     seen.add(label.lower()); out.append({"label":label,"lat":x["latitude"],"lon":x["longitude"]})
  except Exception:
   out=[]
  if not out:
   # Fallback: Photon / OpenStreetMap for non-city places.
   r=_get_retry("https://photon.komoot.io/api/",{"q":q,"limit":10,"lang":"en"},timeout=10)
   if r is None or r.status_code!=200: raise RuntimeError("Location search unavailable right now. Try again in a moment.")
   for f in r.json().get("features",[]):
    pr=f["properties"]; lon,lat=f["geometry"]["coordinates"]
    label=", ".join(str(pr[k]) for k in ("name","city","state","country") if pr.get(k))
    if not label or label.lower() in seen: continue
    seen.add(label.lower()); out.append({"label":label,"lat":lat,"lon":lon})
  # Exact city-name matches first (Denver -> Denver, Colorado before suburbs).
  ql=q.lower()
  out.sort(key=lambda o:0 if o["label"].split(",")[0].strip().lower()==ql else 1)
  return out[:6]
 return _cached(("geocode",q.lower()),3600,fetch)
def _ors_call(key,body):
 r=requests.post(ORS_URL,json=body,headers={**UA,"Authorization":key},timeout=25)
 if r.status_code in (401,403): raise RoutingUnavailable(f"HGV routing unavailable: ORS authorization/quota error ({r.status_code}). Check free key/quota.")
 if r.status_code==429: raise RoutingUnavailable("HGV routing unavailable: ORS quota/rate limit (429).")
 return r
def _parse_features(data,strategy="alternative"):
 routes=[]
 for f in data.get("features",[]):
  s=f["properties"]["summary"]; geom=[[c[1],c[0]] for c in f["geometry"]["coordinates"]]
  if len(geom)<2 or s["distance"]<=0: continue
  routes.append({"distance_mi":s["distance"],"duration_min":s["duration"]/60,"geometry":geom,
   "provider":f"OpenRouteService (HeiGIT) driving-hgv ({strategy})","strategy":strategy})
 return routes
def _cells(geom):
 # ~2 km grid cells (geometry is [lat,lon]); shared-cell fraction measures corridor overlap
 return {(round(a/0.02),round(b/0.02)) for a,b in geom}
def route_overlap(a,b):
 ca,cb=_cells(a["geometry"]),_cells(b["geometry"])
 return len(ca&cb)/min(len(ca),len(cb)) if ca and cb else 1.0
def _dedupe(routes,threshold=0.98):
 # Reject duplicates / near-identical corridors (>98% shared cells), keep first (best strategy order)
 out=[]
 for route in routes:
  if any(route_overlap(route,kept)>threshold for kept in out): continue
  out.append(route)
 return out
def _select_distinct(routes,count=3):
 # Greedy max-diversity: start with first route, then add route with lowest max-overlap to chosen
 pool=_dedupe(routes)
 if len(pool)<=count: return pool
 chosen=[pool.pop(0)]
 while pool and len(chosen)<count:
  nxt=min(pool,key=lambda r:max(route_overlap(r,c) for c in chosen))
  chosen.append(nxt); pool.remove(nxt)
 return chosen
def _ors_routes(o,d):
 key=settings.ORS_API_KEY
 if not key: raise RoutingUnavailable("HGV routing unavailable: ORS_API_KEY not configured in backend environment. No car-routing fallback is used for truck recommendations.")
 coords=[[o["lon"],o["lat"]],[d["lon"],d["lat"]]]
 body={"coordinates":coords,"alternative_routes":{"target_count":3,"share_factor":0.6,"weight_factor":1.6},"instructions":False,"units":"mi"}
 r=_ors_call(key,body)
 candidates=[]
 if r.status_code==200:
  candidates=_parse_features(r.json(),"alternative routes")
  routes=_select_distinct(candidates,3)
  if len(routes)>=3: return routes
  # Native alternatives can contain near-duplicates (verified Dallas-Fort Worth:
  # two alternatives share 100% of ~2km corridor cells). Fill from the strategy
  # pool below instead of presenting a duplicate as a third route.
 elif r.status_code!=400:
  raise RoutingUnavailable(f"HGV routing unavailable: ORS error {r.status_code}: {r.text[:200]}")
 # Hosted ORS alternatives are limited to ~100 km (error 2004). For longer trips,
 # request genuine, distinct HGV routes by documented routing strategy.
 # Each is a real driving-hgv route; duplicates are removed, never fabricated.
 # Pool of documented HGV strategies; extra strategies only if first three
 # do not yield 3 distinct corridors (saves free quota). All driving-hgv.
 strategies=[("recommended",{}),("shortest",{"preference":"shortest"}),
             ("avoid highways",{"options":{"avoid_features":["highways"]}}),
             ("avoid tollways",{"options":{"avoid_features":["tollways"]}}),
             ("avoid highways+tollways",{"options":{"avoid_features":["highways","tollways"]}})]
 routes=list(candidates)
 for name,extra in strategies:
  if len(_dedupe(routes))>=3: break
  rr=_ors_call(key,{"coordinates":coords,"instructions":False,"units":"mi",**extra})
  if rr.status_code!=200:
   raise RoutingUnavailable(f"HGV routing unavailable: ORS error {rr.status_code}: {rr.text[:200]}")
  routes.extend(_parse_features(rr.json(),name))
 routes=_select_distinct(routes,3)
 if not routes: raise RoutingUnavailable("HGV routing unavailable: ORS returned no valid HGV routes.")
 return routes
def haversine(a,b):
 R=3958.8; p1,p2=math.radians(a[0]),math.radians(b[0])
 dp=math.radians(b[0]-a[0]); dl=math.radians(b[1]-a[1])
 h=math.sin(dp/2)**2+math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
 return 2*R*math.asin(math.sqrt(h))
def sample(route,spacing):
 geom=route["geometry"]; total=route["distance_mi"]
 # cumulative distance scaled to provider distance
 cum=[0.0]
 for i in range(1,len(geom)): cum.append(cum[-1]+haversine(geom[i-1],geom[i]))
 scale=total/cum[-1] if cum[-1] else 1
 cum=[c*scale for c in cum]
 targets=[]; x=0.0
 while x<total: targets.append(x); x+=spacing
 if targets[-1]!=total: targets.append(total)
 pts=[]; j=0
 for t in targets:
  while j<len(cum)-2 and cum[j+1]<t: j+=1
  seg=(cum[j+1]-cum[j]) or 1; f=max(0,min(1,(t-cum[j])/seg))
  lat=geom[j][0]+(geom[j+1][0]-geom[j][0])*f; lon=geom[j][1]+(geom[j+1][1]-geom[j][1])*f
  pts.append({"lat":round(lat,5),"lon":round(lon,5),"distance_mi":round(t,1)})
 for i,p in enumerate(pts):
  nxt=pts[i+1]["distance_mi"] if i+1<len(pts) else total
  p["segment_mi"]=round(max(0,nxt-p["distance_mi"]),1)
 return pts
def weather(points,start=None,end=None):
 # Open-Meteo multi-coordinate batching with:
 #  - one request per up-to-100 locations (was 50) and only the date range
 #    actually needed (was a full 7-day forecast for every checkpoint),
 #    which is what triggered free-tier 429s on long routes;
 #  - an in-process TTL cache so overlapping/repeat checkpoints cost nothing;
 #  - retry with backoff on 429/5xx;
 #  - graceful degradation: a chunk that still fails yields Unknown weather
 #    for those checkpoints instead of failing the whole plan.
 start=start or datetime.now(timezone.utc)
 end=end or (start+timedelta(hours=49))
 sd=start.astimezone(timezone.utc).date().isoformat()
 ed=end.astimezone(timezone.utc).date().isoformat()
 keys=[(round(p["lat"],3),round(p["lon"],3),sd,ed) for p in points]
 out=[None]*len(points); todo={}
 now=time.time()
 for i,k in enumerate(keys):
  hit=_cache.get(("wx",)+k)
  if hit and hit[0]>now: out[i]=hit[1]
  else: todo.setdefault(k,[]).append(i)
 uniq=list(todo)
 for j in range(0,len(uniq),100):
  chunk=uniq[j:j+100]
  params={"latitude":",".join(str(k[0]) for k in chunk),
   "longitude":",".join(str(k[1]) for k in chunk),
   "hourly":"wind_speed_10m,wind_gusts_10m,rain,snowfall",
   "wind_speed_unit":"mph","precipitation_unit":"inch","timezone":"UTC",
   "start_date":sd,"end_date":ed}
  series=None
  try:
   r=_get_retry("https://api.open-meteo.com/v1/forecast",params,timeout=30)
   if r is not None and r.status_code==200:
    data=r.json(); series=data if isinstance(data,list) else [data]
    if len(series)!=len(chunk): series=None
  except Exception:
   series=None
  for n,k in enumerate(chunk):
   val=series[n] if series else {"hourly":{"time":[]},"_unavailable":True}
   if series: _cache[("wx",)+k]=(now+1800,val)
   for i in todo[k]: out[i]=val
 return out
def at_hour(series,when):
 times=(series.get("hourly") or {}).get("time") or []
 if not times: return None
 # nearest hour floor
 key=when.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:00")
 if key not in times: return None
 i=times.index(key); h=series["hourly"]
 # Partial nulls stay None per-variable: that layer is Unknown, never Low.
 return [h["wind_speed_10m"][i],h["wind_gusts_10m"][i],h["rain"][i],h["snowfall"][i]]
def plan_trip(origin,dest,departure,load_lb,spacing):
 routes=_ors_routes(origin,dest)  # HGV only, no car-routing fallback
 if not routes: raise ValueError("No route found")
 warnings=[]
 if len(routes)==1:
  warnings.append("Only 1 genuine HGV route exists for this trip in the routing provider — showing it alone. No alternative was fabricated; the recommendation is this route only if it is weather-eligible.")
 elif len(routes)==2:
  warnings.append("Only 2 distinct genuine HGV routes exist for this trip — showing both. A third route was not fabricated, so the recommendation compares these two only.")
 elif len(routes)<3:
  warnings.append(f"Only {len(routes)} distinct route(s) found for this trip — showing all that exist.")
 # Geometry distinctness evidence: pairwise shared-corridor fraction (~2 km cells).
 overlaps=[]
 for i in range(len(routes)):
  for j in range(i+1,len(routes)):
   ov=round(route_overlap(routes[i],routes[j]),3)
   overlaps.append({"routes":[chr(65+i),chr(65+j)],"shared_corridor_fraction":ov})
   if ov>0.85:
    warnings.append(f"Routes {chr(65+i)} and {chr(65+j)} share {round(ov*100)}% of their corridor — they are distinct HGV routes from the provider, but this trip has fewer than three fully separate truck corridors. No detour was forced.")
 all_pts=[]; per=[]
 for route in routes:
  pts=sample(route,spacing); per.append(pts); all_pts.extend(pts)
 wx_end=departure+timedelta(hours=max(49,max(r["duration_min"] for r in routes)/60+1))
 series=weather(all_pts,start=departure,end=wx_end)
 if any(s.get("_unavailable") for s in series):
  warnings.append("Weather provider rate limit: some checkpoints show Unknown weather (never treated as Low). Routes are still shown; try again in a few minutes for full weather.")
 idx=0; result=[]
 for ri,route in enumerate(routes):
  pts=per[ri]; cps=[]
  layers={"combined":[],"wind":[],"rain":[],"snow":[]}
  values={"wind_mph":[],"gust_mph":[],"rain_in_hr":[],"snow_in_hr":[]}
  for p in pts:
   eta=departure+timedelta(minutes=route["duration_min"]*(p["distance_mi"]/route["distance_mi"] if route["distance_mi"] else 0))
   s=series[idx]; idx+=1
   vals=at_hour(s,eta)
   if vals:
    wind,gust,rain,snow=vals; risk,factor=classify(wind,rain,snow,load_lb)
    # Forecast hour actually matched for this checkpoint ETA (nearest floor hour, UTC)
    wx_time=eta.astimezone(timezone.utc).replace(minute=0,second=0,microsecond=0).isoformat()
   else:
    wind=gust=rain=snow=None; risk=factor=None; wx_time=None
   cps.append({**p,"eta":eta.isoformat(),"weather_timestamp":wx_time,
    "wind_mph":wind,"gust_mph":gust,"rain_in_hr":rain,"snow_in_hr":snow,
    "risk":risk,"factor":factor,"risk_layers":layer_scores(wind,rain,snow,load_lb)})
   # Precomputed 0-48h frames per layer + raw values: slider/layer switching
   # in the frontend needs no further weather requests.
   rows={k:[] for k in layers}; vrows={k:[] for k in values}
   for h in range(49):
    v=at_hour(s,departure+timedelta(hours=h))
    sc=layer_scores(v[0],v[2],v[3],load_lb) if v else {"combined":0,"wind":0,"rain":0,"snow":0}
    for k in layers: rows[k].append(sc[k])
    for k,val in zip(values, v if v else [None,None,None,None]):
     vrows[k].append(round(val,3) if isinstance(val,(int,float)) else None)
   for k in layers: layers[k].append(rows[k])
   for k in values: values[k].append(vrows[k])
  summary=summarize(cps)
  # simplify geometry for display, keep <=800 pts
  geom=route["geometry"]; step=max(1,len(geom)//800)
  result.append({"id":ri,"label":chr(65+ri),"distance_mi":round(route["distance_mi"],1),
   "duration_min":round(route["duration_min"]),"arrival":(departure+timedelta(minutes=route["duration_min"])).isoformat(),
   "geometry":geom[::step],"checkpoints":cps,"summary":summary,"hourly_risk":layers["combined"],"hourly_layers":layers,"hourly_values":values,"provider":route["provider"],"strategy":route.get("strategy","")})
 ranked=rank(result); best=ranked[0]
 if not any(r["summary"]["eligible"] for r in result):
  warnings.append("No safe route available: all routes have No Travel segments — consider delaying departure.")
 explanation=(f"Route {best['label']} recommended: {best['summary']['no_travel_mi']} No Travel mi, "
  f"{best['summary']['severe_mi']} Severe mi, {best['summary']['high_mi']} High mi, avg risk {best['summary']['avg_risk']}, "
  f"{best['duration_min']} min. Ranking: No-Travel eligibility, then fewest Severe miles, fewest High miles, lowest average risk, shortest time.")
 return {"routes":result,"recommended_route_id":best["id"],"explanation":explanation,
  "meta":{"warnings":warnings,"route_count":len(result),"route_count_requested":3,
   "pairwise_overlap":overlaps,
   "heatmap_layers":{"combined":"Highest of load-adjusted wind, rain and snow risk","wind":"Load-adjusted wind risk (mph)","rain":"Rain risk (in/hr)","snow":"Snow risk (in/hr)","unknown_score":0},
   "forecast_frames":"hourly_layers/hourly_values[checkpoint][0..48] precomputed from departure; checkpoint weather uses each checkpoint ETA",
   "providers":{"geocoding":"Photon / OpenStreetMap","routing":result[0]["provider"],"weather":"Open-Meteo","map":"OpenStreetMap"}}}
