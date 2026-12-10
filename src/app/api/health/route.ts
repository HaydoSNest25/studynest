// access: public on purpose (uptime check; reveals nothing private).
// Liveness check for the load balancer / uptime monitor. Reports nothing sensitive.
export function GET() {
  return Response.json({ status: "ok" });
}
