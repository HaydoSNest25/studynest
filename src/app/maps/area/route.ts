// The map frame: a tiny page that draws circles on a Google map. It runs in its own
// frame with Google's content policy (see next.config.ts), so the rest of the site
// stays strict. It holds no personal data: it draws only what the page asks for.
import { getCurrentUser } from "@/modules/auth/server";
import { mapsBrowserKey } from "@/modules/maps/server";

const num = (v: string | null, min: number, max: number) => {
  const n = Number(v);
  return v !== null && Number.isFinite(n) && n >= min && n <= max ? n : null;
};

export async function GET(request: Request) {
  const key = mapsBrowserKey();
  // Signed-in people only, so strangers can't use up our free map allowance.
  if (!key || !(await getCurrentUser())) return new Response("Not found", { status: 404 });
  const q = new URL(request.url).searchParams;
  const lat = num(q.get("lat"), -44, -9);
  const lng = num(q.get("lng"), 112, 154);
  const r = num(q.get("r"), 10, 5000);
  const exactLat = num(q.get("elat"), -44, -9);
  const exactLng = num(q.get("elng"), 112, 154);
  if (lat === null || lng === null || r === null) return new Response("Not found", { status: 404 });
  const circles = [{ lat, lng, radius: r, exact: false }];
  if (exactLat !== null && exactLng !== null) circles.push({ lat: exactLat, lng: exactLng, radius: 25, exact: true });
  // Values are numbers checked above and the key matches a strict pattern, so JSON is safe to inline.
  const config = JSON.stringify({ center: { lat, lng }, circles }).replace(/</g, "\\u003c");
  const html = `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="robots" content="noindex">
<style>html,body,#m{height:100%;margin:0}</style></head><body><div id="m"></div>
<script>
window.initMap=function(){var c=${config};var map=new google.maps.Map(document.getElementById("m"),{center:c.center,zoom:14,mapTypeControl:false,streetViewControl:false,fullscreenControl:false,clickableIcons:false});
c.circles.forEach(function(x){new google.maps.Circle({map:map,center:{lat:x.lat,lng:x.lng},radius:x.radius,strokeColor:"#027D8E",strokeWeight:x.exact?3:2,fillColor:"#027D8E",fillOpacity:x.exact?0.6:0.15});});};
</script>
<script async src="https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&callback=initMap&region=AU&language=en-AU"></script>
</body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, max-age=300" } });
}
