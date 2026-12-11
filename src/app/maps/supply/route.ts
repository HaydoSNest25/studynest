// The supply heat map for Admin > Supply by town. A circle per town, sized by how much
// is happening there and coloured by the gap between students looking and live places.
// Staff with the "campuses" job only (and their authenticator app on). Holds only town
// names, counts and town-centre points rounded to about 1 km: no people or homes.
import { getDb } from "@/db";
import { AU_STATES, type AuState } from "@/lib/au-states";
import { areaAnalytics, filterAreas, GAP_LABEL } from "@/modules/admin/supply-analytics";
import { getCurrentUser } from "@/modules/auth/server";
import { mapsBrowserKey } from "@/modules/maps/server";
import { hasPermission } from "@/modules/security/permissions";

const COLOUR = { shortage: "#b91c1c", tight: "#d97706", balanced: "#027d8e", surplus: "#2563eb", no_demand: "#71717a" } as const;

export async function GET(request: Request) {
  const key = mapsBrowserKey();
  const user = await getCurrentUser();
  if (!key || !user?.hasAuthenticator || !(await hasPermission(getDb(), user, "campuses"))) return new Response("Not found", { status: 404 });
  const raw = new URL(request.url).searchParams.get("state");
  const state = raw && (AU_STATES as readonly string[]).includes(raw) ? (raw as AuState) : undefined;
  const areas = filterAreas(await areaAnalytics(getDb()), { state }).filter((a) => a.lat != null && a.lng != null && a.placesLive + a.studentsLooking + a.hostsPipeline + a.hostsApproved > 0);
  const points = areas.map((a) => ({
    t: a.town,
    lat: a.lat,
    lng: a.lng,
    p: a.placesLive,
    s: a.studentsLooking,
    h: a.hostsApproved + a.hostsPipeline,
    c: COLOUR[a.status],
    l: GAP_LABEL[a.status],
  }));
  // Escape "<" so town names typed by hosts can't close the script tag.
  const config = JSON.stringify(points).replace(/</g, "\\u003c");
  const html = `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="robots" content="noindex">
<style>html,body,#m{height:100%;margin:0;font-family:system-ui,sans-serif}.tip{font-size:13px;line-height:1.5}.tip b{font-size:14px}</style>
</head><body><div id="m"></div>
<script>
window.initMap=function(){
var pts=${config};
var map=new google.maps.Map(document.getElementById("m"),{center:{lat:-28.5,lng:134},zoom:4,mapTypeControl:false,streetViewControl:false,fullscreenControl:true,clickableIcons:false,
  styles:[{featureType:"poi",stylers:[{visibility:"off"}]},{featureType:"transit",stylers:[{visibility:"off"}]}]});
var info=new google.maps.InfoWindow(),bounds=new google.maps.LatLngBounds();
pts.forEach(function(p){
  var size=Math.max(1,p.p+p.s+p.h);
  var c=new google.maps.Circle({map:map,center:{lat:p.lat,lng:p.lng},radius:2500+Math.sqrt(size)*2500,fillColor:p.c,fillOpacity:.45,strokeColor:p.c,strokeOpacity:.9,strokeWeight:2,clickable:true});
  bounds.extend({lat:p.lat,lng:p.lng});
  c.addListener("click",function(){
    var d=document.createElement("div");d.className="tip";
    var b=document.createElement("b");b.textContent=p.t;d.appendChild(b);
    [p.l,p.s+" students looking",p.p+" places live",p.h+" hosts (approved or signing up)"].forEach(function(x){var r=document.createElement("div");r.textContent=x;d.appendChild(r);});
    info.setContent(d);info.setPosition(c.getCenter());info.open(map);});
});
if(pts.length===1){map.setCenter(bounds.getCenter());map.setZoom(10);}else if(pts.length>1){map.fitBounds(bounds,40);}
};
</script>
<script async src="https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&callback=initMap&region=AU&language=en-AU"></script>
</body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } });
}
