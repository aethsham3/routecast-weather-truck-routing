"""Exact Spotter risk rules. Half-open boundaries documented in README."""
LEVELS=["low","moderate","high","severe","no_travel"]
SCORE={l:i+1 for i,l in enumerate(LEVELS)}
def _band(v,cuts):
 # cuts ascending thresholds for moderate,high,severe,no_travel ; special top handled by caller for rain/snow > 
 for i,c in enumerate(cuts):
  if v<c: return LEVELS[i]
 return "no_travel"
def wind_level(mph,load_lb=0):
 if mph>=55: return "no_travel"
 if mph>=45: return "no_travel" if load_lb>30000 else "severe"
 if mph>=35: return "severe" if load_lb>40000 else "high"
 if mph>=25: return "moderate"
 return "low"
def rain_level(x):
 if x>1.00: return "no_travel"
 if x>=0.50: return "severe"
 if x>=0.25: return "high"
 if x>=0.10: return "moderate"
 return "low"
def snow_level(x):
 if x>3.0: return "no_travel"
 if x>=2.0: return "severe"
 if x>=1.0: return "high"
 if x>=0.5: return "moderate"
 return "low"
def classify(wind,rain,snow,load_lb=0):
 # Unknown weather is never Low: any missing variable makes combined unknown.
 if wind is None or rain is None or snow is None: return None,None
 parts=[("wind",wind_level(wind,load_lb)),("rain",rain_level(rain)),("snow",snow_level(snow))]
 factor,level=max(parts,key=lambda p:SCORE[p[1]])
 return level,factor
def layer_scores(wind,rain,snow,load_lb=0):
 """Heatmap layer scores 1..5 (Low..No Travel), 0 = Unknown.
 Wind layer is load-adjusted (same overlay as combined); rain/snow layers
 use only their own variable, so layers genuinely differ. Combined is the
 highest applicable risk and is Unknown (0) if any variable is missing."""
 w=SCORE[wind_level(wind,load_lb)] if wind is not None else 0
 r=SCORE[rain_level(rain)] if rain is not None else 0
 s=SCORE[snow_level(snow)] if snow is not None else 0
 combined=max(w,r,s) if (w and r and s) else 0
 return {"combined":combined,"wind":w,"rain":r,"snow":s}
def summarize(checkpoints):
 # checkpoints: dicts with segment_mi, risk (or None)
 miles={l:0.0 for l in LEVELS}; weighted=0.0; total=0.0; unknown=0.0
 for c in checkpoints:
  if not c.get("risk"): unknown+=float(c["segment_mi"]); continue
  d=float(c["segment_mi"]); miles[c["risk"]]+=d; weighted+=SCORE[c["risk"]]*d; total+=d
 avg=round(weighted/total,3) if total else None
 return {"miles_by_risk":{k:round(v,1) for k,v in miles.items()},
  "no_travel_mi":round(miles["no_travel"],1),"severe_mi":round(miles["severe"],1),
  "high_mi":round(miles["high"],1),"avg_risk":avg,
  "unknown_mi":round(unknown,1),"eligible":miles["no_travel"]==0 and unknown==0 and total>0,
  # Unknown (missing data) is not No Travel (known dangerous weather).
  "eligibility":("eligible" if miles["no_travel"]==0 and unknown==0 and total>0 else
   "no_travel_and_unknown" if miles["no_travel"]>0 and unknown>0 else
   "no_travel" if miles["no_travel"]>0 else "unknown_weather")}
def rank(routes):
 """No-Travel eligibility first, then PDF order Severe, High, avg, duration."""
 def key(r):
  s=r["summary"]
  return (0 if s["eligible"] else 1, s["severe_mi"], s["high_mi"],
          s["avg_risk"] if s["avg_risk"] is not None else 99, r["duration_min"])
 return sorted(routes,key=key)
