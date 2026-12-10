// The search map frame (D-025): price pins for rooms in a search, Airbnb-style. Each
// pin sits at the room's APPROXIMATE area (the same grid square students see on a
// room page), never the home itself. Rooms in the same square share one pin. Like
// /maps/area it runs in its own frame under Google's content policy and holds no
// personal data: only room ids, approximate points and weekly prices.
import { getCurrentUser } from "@/modules/auth/server";
import { parsePins } from "@/modules/maps/maps";
import { mapsBrowserKey } from "@/modules/maps/server";

export async function GET(request: Request) {
  const key = mapsBrowserKey();
  // Signed-in people only, so strangers can't use up our free map allowance.
  if (!key || !(await getCurrentUser())) return new Response("Not found", { status: 404 });
  const pins = parsePins(new URL(request.url).searchParams.get("p"));
  if (!pins.length) return new Response("Not found", { status: 404 });
  // Group rooms in the same approximate square into one pin.
  const groups = new Map<string, { lat: number; lng: number; rooms: { id: number; price: number }[] }>();
  for (const p of pins) {
    const k = `${p.lat},${p.lng}`;
    const g = groups.get(k) ?? { lat: p.lat, lng: p.lng, rooms: [] };
    g.rooms.push({ id: p.id, price: p.price });
    groups.set(k, g);
  }
  // Only numbers go into the page, so inlining the JSON is safe.
  const config = JSON.stringify([...groups.values()]).replace(/</g, "\\u003c");
  const html = `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="robots" content="noindex">
<style>
html,body,#m{height:100%;margin:0;font-family:system-ui,sans-serif}
.pin{position:absolute;transform:translate(-50%,-100%);background:#fff;color:#18181b;border:1px solid #d4d4d8;border-radius:999px;padding:4px 10px;font-weight:700;font-size:14px;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,.25);cursor:pointer}
.pin:hover,.pin:focus,.pin.open{background:#027D8E;color:#fff;border-color:#027D8E;outline:none}
.list{margin:0;padding:0;list-style:none;font-size:14px}.list a{color:#03636f;font-weight:600}
</style></head><body><div id="m"></div>
<script>
window.initMap=function(){
var groups=${config};
var fmt=function(c){return "$"+(c/100).toLocaleString("en-AU",{maximumFractionDigits:0})};
var map=new google.maps.Map(document.getElementById("m"),{mapTypeControl:false,streetViewControl:false,fullscreenControl:false,clickableIcons:false});
var bounds=new google.maps.LatLngBounds();
var info=new google.maps.InfoWindow();
function Pin(g){this.g=g;this.setMap(map);}
Pin.prototype=new google.maps.OverlayView();
Pin.prototype.onAdd=function(){
  var g=this.g,el=document.createElement("button");el.type="button";el.className="pin";
  var low=Math.min.apply(null,g.rooms.map(function(r){return r.price}));
  el.textContent=g.rooms.length>1?g.rooms.length+" rooms from "+fmt(low):fmt(low)+"/wk";
  el.setAttribute("aria-label",g.rooms.length>1?g.rooms.length+" rooms in this area, from "+fmt(low)+" a week":"Room in this area, "+fmt(low)+" a week. Open it.");
  el.addEventListener("click",function(e){e.stopPropagation();
    if(g.rooms.length===1){window.top.location.href="/rooms/"+g.rooms[0].id;return;}
    var ul=document.createElement("ul");ul.className="list";
    g.rooms.forEach(function(r){var li=document.createElement("li"),a=document.createElement("a");a.href="/rooms/"+r.id;a.target="_top";a.textContent=fmt(r.price)+" a week: view room";li.appendChild(a);ul.appendChild(li);});
    info.setContent(ul);info.setPosition({lat:g.lat,lng:g.lng});info.open(map);});
  this.el=el;this.getPanes().overlayMouseTarget.appendChild(el);};
Pin.prototype.draw=function(){var p=this.getProjection().fromLatLngToDivPixel(new google.maps.LatLng(this.g.lat,this.g.lng));this.el.style.left=p.x+"px";this.el.style.top=p.y+"px";};
Pin.prototype.onRemove=function(){this.el.remove();};
groups.forEach(function(g){new Pin(g);bounds.extend({lat:g.lat,lng:g.lng});});
if(groups.length===1){map.setCenter(bounds.getCenter());map.setZoom(14);}else{map.fitBounds(bounds,48);}
};
</script>
<script async src="https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&callback=initMap&region=AU&language=en-AU"></script>
</body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, max-age=300" } });
}
