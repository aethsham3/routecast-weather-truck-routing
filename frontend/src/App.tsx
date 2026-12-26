
import {useEffect,useMemo,useRef,useState} from "react";
import {MapContainer,TileLayer,Polyline,CircleMarker,Popup,useMap} from "react-leaflet";
const API=(import.meta as any).env?.VITE_API_BASE||"http://localhost:8000";
type Place={label:string;lat:number;lon:number};
type Layer="combined"|"wind"|"rain"|"snow";
type Cp={lat:number;lon:number;distance_mi:number;segment_mi:number;eta:string;weather_timestamp:string|null;wind_mph:number|null;gust_mph:number|null;rain_in_hr:number|null;snow_in_hr:number|null;risk:string|null;factor:string|null;risk_layers:Record<Layer,number>};
type Route={id:number;label:string;distance_mi:number;duration_min:number;arrival:string;geometry:[number,number][];checkpoints:Cp[];summary:any;hourly_risk:number[][];hourly_layers:Record<Layer,number[][]>;hourly_values:Record<string,(number|null)[][]>;provider:string;strategy?:string};
const RISK:Record<string,{c:string;t:string}>={low:{c:"#16A34A",t:"Low"},moderate:{c:"#EAB308",t:"Moderate"},high:{c:"#F97316",t:"High"},severe:{c:"#DC2626",t:"Severe"},no_travel:{c:"#7F1D1D",t:"No Travel"}};
const HEAT=["#64748B","#16A34A","#EAB308","#F97316","#DC2626","#7F1D1D"]; // 0=Unknown grey, never Low
const LEVELS=["low","moderate","high","severe","no_travel"];
const LAYERS:{id:Layer;label:string;unit:string;legend:[string,string][]}[]=[
 {id:"combined",label:"Combined Risk",unit:"highest of load-adjusted wind, rain, snow",
  legend:[["Low","#16A34A"],["Moderate","#EAB308"],["High","#F97316"],["Severe","#DC2626"],["No Travel","#7F1D1D"],["Unknown","#64748B"]]},
 {id:"wind",label:"Wind",unit:"mph, load-adjusted (>30k lb: 45+ = No Travel; >40k lb: 35+ = Severe)",
  legend:[["<25 mph","#16A34A"],["25–34","#EAB308"],["35–44","#F97316"],["45–54","#DC2626"],["≥55 No Travel","#7F1D1D"],["Unknown","#64748B"]]},
 {id:"rain",label:"Rain",unit:"inches/hour",
  legend:[["<0.10 in/hr","#16A34A"],["0.10–0.25","#EAB308"],["0.25–0.50","#F97316"],["0.50–1.00","#DC2626"],[">1.00 No Travel","#7F1D1D"],["Unknown","#64748B"]]},
 {id:"snow",label:"Snow",unit:"inches/hour",
  legend:[["<0.5 in/hr","#16A34A"],["0.5–1.0","#EAB308"],["1.0–2.0","#F97316"],["2.0–3.0","#DC2626"],[">3.0 No Travel","#7F1D1D"],["Unknown","#64748B"]]},
];
const ROUTEC=["#2563EB","#7C3AED","#0891B2"];
function Fit({routes}:{routes:Route[]}){
 const map=useMap();
 useEffect(()=>{ const t=setTimeout(()=>map.invalidateSize(),50); return ()=>clearTimeout(t); },[map]);
 useEffect(()=>{ if(routes.length){ const pts=routes.flatMap(r=>r.geometry); map.fitBounds(pts as any,{padding:[40,40]});}
  else map.setView([39.5,-98.35],4); },[routes,map]);
 return null;
}
function Autocomplete({label,value,set}:{label:string;value:Place|null;set:(p:Place|null)=>void}){
 const [q,setQ]=useState(value?.label||""); const [opts,setOpts]=useState<Place[]>([]);
 const [state,setState]=useState<"idle"|"searching"|"none"|"error">("idle");
 useEffect(()=>{ setQ(value?.label||"") },[value]);
 useEffect(()=>{ if(q.trim().length<3||q===value?.label){setOpts([]);setState("idle");return;}
  const ctl=new AbortController(); setState("searching");
  const t=setTimeout(()=>fetch(`${API}/api/geocode?q=${encodeURIComponent(q.trim())}`,{signal:ctl.signal})
   .then(r=>r.json()).then(d=>{const res=d.results||[];setOpts(res);setState(res.length?"idle":"none");})
   .catch(e=>{if(e.name!=="AbortError"){setOpts([]);setState("error");}}),350);
  return ()=>{clearTimeout(t);ctl.abort();}; },[q]);
 return <label className="field"><span>{label}</span>
  <input value={q} placeholder="City, state" autoComplete="off" onFocus={e=>e.target.select()}
   onChange={e=>{setQ(e.target.value);set(null);}}/>
  {(opts.length>0||state!=="idle")&&<div className="opts">
   {opts.map((o,i)=><button type="button" key={i} onClick={()=>{set(o);setOpts([]);setState("idle");}}>{o.label}</button>)}
   {state==="searching"&&<p className="optNote">Searching…</p>}
   {state==="none"&&<p className="optNote">No matches — try a city name, e.g. Denver</p>}
   {state==="error"&&<p className="optNote">Location search unavailable — try again</p>}
  </div>}
 </label>;
}
export default function App(){
 const tomorrow=new Date(Date.now()+864e5); tomorrow.setHours(8,0,0,0);
 const [origin,setOrigin]=useState<Place|null>({label:"Dallas, Texas, United States",lat:32.77,lon:-96.79});
 const [dest,setDest]=useState<Place|null>({label:"Chicago, Illinois, United States",lat:41.87,lon:-87.62});
 const [dep,setDep]=useState(tomorrow.toISOString().slice(0,16));
 const [load,setLoad]=useState(35000); const [spacing,setSpacing]=useState(25);
 const [routes,setRoutes]=useState<Route[]>([]); const [sel,setSel]=useState(0); const [rec,setRec]=useState<number|null>(null);
 const [expl,setExpl]=useState(""); const [warn,setWarn]=useState<string[]>([]); const [err,setErr]=useState("");
 const [routeCount,setRouteCount]=useState<number|null>(null);
 const [recStatus,setRecStatus]=useState<string>("recommended"); const planToken=useRef(0);
 const [loading,setLoading]=useState(false); const [hour,setHour]=useState(0); const [playing,setPlaying]=useState(false);
 const [heat,setHeat]=useState(true); const [showCp,setShowCp]=useState(true);
 const [heatMode,setHeatMode]=useState<Layer>("combined");
 const [view,setView]=useState<"eta"|"forecast">("eta"); // ETA View default; slider switches to forecast frames
 useEffect(()=>{ if(!playing)return; const t=setInterval(()=>setHour(h=>{if(h>=48){setPlaying(false);return 48;}return h+1;}),500); return ()=>clearInterval(t); },[playing]);
 async function plan(){
  if(!origin||!dest){setErr("Select origin and destination from suggestions.");return;}
  const token=++planToken.current;  // stale responses never overwrite newer results
  setLoading(true);setErr("");
  const body=JSON.stringify({origin,destination:dest,departure:new Date(dep).toISOString(),load_lb:load,spacing_mi:spacing});
  for(let attempt=0;attempt<2;attempt++){
   try{
    const r=await fetch(`${API}/api/plan`,{method:"POST",headers:{"Content-Type":"application/json"},body});
    const d=await r.json().catch(()=>({}));
    if(!r.ok) throw new Error(d.error||"Planning failed right now. Please try again in a moment.");
    if(token!==planToken.current) return;
    setRoutes(d.routes);setRec(d.recommended_route_id);setSel(d.recommended_route_id);
    setExpl(d.explanation);setWarn(d.meta?.warnings||[]);setRouteCount(d.meta?.route_count??d.routes.length);
    setRecStatus(d.meta?.recommendation_status||"recommended");
    setView("eta");setHour(0);setPlaying(false);setErr("");
    break;
   }catch(e:any){
    if(token!==planToken.current) return;
    const network=e instanceof TypeError;  // "Failed to fetch": backend waking / connection dropped
    if(network&&attempt===0){ await new Promise(res=>setTimeout(res,3000)); if(token!==planToken.current) return; continue; }
    setErr(network
     ? "Connection to the planner was interrupted (the free backend may be waking up). Tap Find safest route again."
     : (routes.length?`Update failed — showing previous results. ${e.message}`:e.message));
   }
  }
  if(token===planToken.current) setLoading(false);
 }
 const selected=routes.find(r=>r.id===sel);
 // Checkpoint weather shown: ETA View = weather at each checkpoint's own ETA;
 // forecast view = precomputed hourly frame at slider hour. No refetch either way.
 function shown(r:Route,c:Cp,i:number){
  if(view==="eta") return {...c,wxTime:c.weather_timestamp};
  const v=r.hourly_values,sc=r.hourly_layers;
  const score=sc.combined[i]?.[hour]||0;
  const factor=score? (["wind","rain","snow"] as Layer[]).reduce((a,b)=>(sc[b][i]?.[hour]||0)>(sc[a][i]?.[hour]||0)?b:a,"wind" as Layer):null;
  const t=new Date(dep); t.setHours(t.getHours()+hour);
  return {...c,wind_mph:v.wind_mph[i]?.[hour]??null,gust_mph:v.gust_mph[i]?.[hour]??null,
   rain_in_hr:v.rain_in_hr[i]?.[hour]??null,snow_in_hr:v.snow_in_hr[i]?.[hour]??null,
   risk:score?LEVELS[score-1]:null,factor,wxTime:score||v.wind_mph[i]?.[hour]!=null?t.toISOString():null};
 }
 const layerMeta=LAYERS.find(l=>l.id===heatMode)!;
 const sliderTime=useMemo(()=>{const d=new Date(dep);d.setHours(d.getHours()+hour);return d.toLocaleString();},[dep,hour]);
 return <div>
  <header className="top"><strong>ROUTECAST</strong><span>Weather-Aware Truck Routing</span><a href="#planner">Plan a route →</a></header>
  <section className="hero"><div>
   <p className="eyebrow">FOR TRUCK DRIVERS & DISPATCH</p>
   <h1>Choose the safest route, not just the fastest.</h1>
   <p>Up to 3 routes compared on weather at your actual arrival time at every checkpoint — wind, rain, snow and load weight.</p>
   <a className="cta" href="#planner">Plan my route →</a> <button className="ghost" disabled={loading} onClick={plan}>{loading?"Planning…":"See demo: Dallas → Chicago"}</button>
   <p className="small">Free data: OpenStreetMap • Photon • Open-Meteo + MET Norway fallback • OpenRouteService driving-hgv</p>
  </div><div className="heroCard"><h3>How it works</h3><ol>
   <li>Enter trip — origin, destination, departure, load</li>
   <li>Weather checked every 10 / 25 / 50 mi at your ETA</li>
   <li>Ranked: No-Travel eligibility, Severe miles, High miles, average risk, time</li></ol>
   <h3>Risk rules, in full</h3>
   <table><thead><tr><th></th><th>Low</th><th>Moderate</th><th>High</th><th>Severe</th><th>No Travel</th></tr></thead>
   <tbody><tr><td>Wind mph</td><td>&lt;25</td><td>25–34</td><td>35–44</td><td>45–54</td><td>≥55</td></tr>
   <tr><td>Rain in/hr</td><td>&lt;0.10</td><td>0.10–0.25</td><td>0.25–0.50</td><td>0.50–1.00</td><td>&gt;1.00</td></tr>
   <tr><td>Snow in/hr</td><td>&lt;0.5</td><td>0.5–1.0</td><td>1.0–2.0</td><td>2.0–3.0</td><td>&gt;3.0</td></tr></tbody></table>
   <p className="small">Load: ≥55 mph No Travel any load • 45–54 mph + &gt;30,000 lb No Travel • 35–44 mph + &gt;40,000 lb Severe</p>
  </div></section>

  <main id="planner" className="planner">
   <aside className="panel">
    <h2>Trip</h2>
    <Autocomplete label="Origin" value={origin} set={setOrigin}/>
    <Autocomplete label="Destination" value={dest} set={setDest}/>
    <label className="field"><span>Departure (your timezone)</span><input type="datetime-local" value={dep} onChange={e=>setDep(e.target.value)}/></label>
    <label className="field"><span>Load weight (lb)</span><input type="number" inputMode="numeric" min={0} max={80000} value={load} onChange={e=>setLoad(Number(e.target.value))}/></label>
    <div className="chips">{[0,20000,35000,45000].map(v=><button key={v} onClick={()=>setLoad(v)}>{v===0?"Empty":`${v/1000}k lb`}</button>)}</div>
    <div className="field"><span>Checkpoint spacing</span><div className="seg">{[10,25,50].map(v=><button key={v} className={spacing===v?"on":""} onClick={()=>setSpacing(v)}>{v} mi</button>)}</div></div>
    <button className="cta wide" disabled={loading} onClick={plan}>{loading?"Finding routes… checking weather…":"Find safest route"}</button>
    {err&&<div className="banner err">⚠ {err}</div>}
    {routeCount!==null&&routeCount<3&&<div className="banner warn" role="status"><strong>{routeCount} of 3 routes available.</strong> The HGV provider returned only {routeCount} distinct genuine truck route{routeCount===1?"":"s"} for this trip. We show exactly what exists — no route was copied or invented to fill the third slot.</div>}
    {warn.map((w,i)=><div key={i} className="banner warn">⚠ {w}</div>)}
    {expl&&<div className="rec"><strong>{recStatus==="recommended"?"★ Recommendation":recStatus==="none_no_travel"?"⛔ No safe route":"⚠ Provisional — weather incomplete"}</strong><p>{expl}</p></div>}
    {routes.map(r=><article key={r.id} className={`card ${sel===r.id?"sel":""}`} onClick={()=>setSel(r.id)}>
     <h3><span style={{color:ROUTEC[r.id]}}>●</span> Route {r.label} {rec===r.id&&<span className="badge">{recStatus==="recommended"?"★ RECOMMENDED":recStatus==="none_no_travel"?"⛔ NO SAFE ROUTE":"⚠ LEAST-RISK (PROVISIONAL)"}</span>}</h3>
     <p>{r.distance_mi} mi • {Math.floor(r.duration_min/60)}h {String(r.duration_min%60).padStart(2,"0")}m • Arrive {new Date(r.arrival).toLocaleString()}</p>
     {r.strategy&&<p className="small">HGV route type: {r.strategy}</p>}
     <p>No Travel {r.summary.no_travel_mi} mi • Severe {r.summary.severe_mi} mi • High {r.summary.high_mi} mi • Unknown {r.summary.unknown_mi} mi<br/>Avg risk {r.summary.avg_risk??"—"} • {r.checkpoints.length} checkpoints every {spacing} mi{r.summary.eligibility&&r.summary.eligibility!=="eligible"?` • ${r.summary.eligibility==="unknown_weather"?"weather incomplete":r.summary.eligibility.replaceAll("_"," ")}`:""}</p>
     <div className="bar">{Object.entries(r.summary.miles_by_risk).map(([k,v]:any)=>v>0&&<span key={k} title={`${RISK[k].t} ${v} mi`} style={{background:RISK[k].c,flex:v}}></span>)}{r.summary.unknown_mi>0&&<span title={`Unknown ${r.summary.unknown_mi} mi`} style={{background:"#64748B",flex:r.summary.unknown_mi}}></span>}</div>
     <p className="small">{[...Object.entries(r.summary.miles_by_risk).map(([k,v]:any)=>`${RISK[k].t} ${v} mi`),...(r.summary.unknown_mi>0?[`Unknown ${r.summary.unknown_mi} mi`]:[])].join(" • ")}</p>
    </article>)}
    {selected&&<><h3>Checkpoints — Route {selected.label} <span className="small">({view==="eta"?"weather at ETA":"forecast +"+hour+"h"})</span></h3><div className="tableWrap"><table>
     <thead><tr><th>Mi</th><th>ETA</th><th>Weather time</th><th>Risk</th><th>Wind mph</th><th>Rain in/hr</th><th>Snow in/hr</th></tr></thead>
     <tbody>{selected.checkpoints.map((cp,i)=>{const c=shown(selected,cp,i);return <tr key={i}><td>{c.distance_mi}</td><td>{new Date(c.eta).toLocaleString([],{weekday:"short",hour:"2-digit",minute:"2-digit"})}</td>
      <td>{c.wxTime?new Date(c.wxTime).toLocaleString([],{weekday:"short",hour:"2-digit",minute:"2-digit"}):"—"}</td>
      <td>{c.risk?<span className="chip" style={{background:RISK[c.risk].c}}>{RISK[c.risk].t}</span>:<span className="chip" style={{background:"#64748B"}}>Unknown</span>}</td>
      <td>{c.wind_mph??"—"}</td><td>{c.rain_in_hr??"—"}</td><td>{c.snow_in_hr??"—"}</td></tr>;})}</tbody></table></div></>}
   </aside>
   <section className="mapWrap">
    <div className="legend">
     <div className="seg" role="group" aria-label="Heatmap layer">{LAYERS.map(l=>
      <button key={l.id} aria-pressed={heatMode===l.id} className={heatMode===l.id?"on":""} onClick={()=>setHeatMode(l.id)}>{l.label}</button>)}</div>
     <div className="legendRow">{layerMeta.legend.map(([t,c])=><span key={t}><i style={{background:c}}></i>{t}</span>)}</div>
     <span className="small">{layerMeta.label}: {layerMeta.unit}</span>
     <label><input type="checkbox" checked={heat} onChange={e=>setHeat(e.target.checked)}/> Heatmap</label>
     <label><input type="checkbox" checked={showCp} onChange={e=>setShowCp(e.target.checked)}/> Checkpoints</label></div>
    <MapContainer center={[39.5,-98.35]} zoom={4} minZoom={3} maxBounds={[[15,-170],[72,-50]]} style={{height:"100%",minHeight:520}} scrollWheelZoom>
     <TileLayer attribution="© OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"/>
     <Fit routes={routes}/>
     {heat&&routes.flatMap(r=>r.checkpoints.map((c,i)=>{
       const score=view==="eta"?(c.risk_layers?.[heatMode]||0):(r.hourly_layers?.[heatMode]?.[i]?.[hour]||0);
       return <CircleMarker key={`h${r.id}-${i}`} center={[c.lat,c.lon]} radius={26}
       pathOptions={{color:HEAT[score],fillColor:HEAT[score],fillOpacity:.28,weight:0}}/>;}))}
     {routes.map(r=><Polyline key={r.id} positions={r.geometry} eventHandlers={{click:()=>setSel(r.id)}}
       pathOptions={{color:ROUTEC[r.id],weight:sel===r.id?6:4,opacity:sel===r.id?1:.45}}/>)}
     {showCp&&selected?.checkpoints.map((cp,i)=>{const c=shown(selected,cp,i);
      return <CircleMarker key={i} center={[c.lat,c.lon]} radius={c.risk==="no_travel"?9:6}
       pathOptions={{color:"#fff",weight:2,fillColor:c.risk?RISK[c.risk].c:"#64748B",fillOpacity:1}}>
       <Popup><strong>{c.distance_mi} mi from origin</strong><br/>
       {c.risk?`${RISK[c.risk].t} — driven by ${c.factor}`:"Unknown — forecast unavailable"}<br/>
       ETA {new Date(c.eta).toLocaleString()}<br/>
       Weather time {c.wxTime?new Date(c.wxTime).toLocaleString():"unavailable"} ({view==="eta"?"at ETA":"forecast +"+hour+"h"})<br/>
       Wind {c.wind_mph??"—"} mph (gusts {c.gust_mph??"—"})<br/>
       Rain {c.rain_in_hr??"—"} in/hr • Snow {c.snow_in_hr??"—"} in/hr<br/>Segment {c.segment_mi} mi</Popup>
      </CircleMarker>;})}
    </MapContainer>
    <div className="slider">
     <button className={view==="eta"?"etaBtn on":"etaBtn"} aria-pressed={view==="eta"}
      onClick={()=>{setView("eta");setPlaying(false);}}>ETA View</button>
     <button onClick={()=>{setView("forecast");setPlaying(!playing);}} aria-label="Play forecast">{playing?"⏸":"▶"}</button>
     <span>0h</span><input aria-label="Forecast hour" type="range" min={0} max={48} step={1} value={hour}
      onChange={e=>{setView("forecast");setHour(Number(e.target.value));}}/><span>48h</span>
     <strong>{view==="eta"?"Weather at each checkpoint ETA":`Forecast +${hour}h • ${sliderTime}`}</strong>
     <span className="small">{view==="eta"?"Heatmap + checkpoints show arrival-time weather. Move the slider for the 0–48h forecast.":"Heatmap + checkpoints show this forecast hour. ETA View restores arrival-time weather."}</span>
    </div>
   </section>
  </main>
  <footer>ROUTECAST • Data © OpenStreetMap contributors • Weather Open-Meteo (CC BY) • Built for Spotter assessment by Ahtasham Bhatti</footer>
 </div>;
}
