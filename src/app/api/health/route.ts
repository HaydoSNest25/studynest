// Liveness check for the load balancer / uptime monitor. Reports nothing sensitive.
export function GET() {
  return Response.json({ status: "ok" });
}
