// Kanhaiya Jewellers — daily backup Edge Function (cron-ready).
// Calls kj_daily_backup_snapshot() (database/07_backup_history.sql)
// with the service-role key. Schedule it once a day from Supabase
// Dashboard > Edge Functions > Schedules, or any external cron, e.g.
// 23:30 IST. Protect it with a shared secret header:
//   x-backup-secret: <value of BACKUP_CRON_SECRET>
// Deploy with Verify JWT OFF (the secret header is the auth), and set
// secrets SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, BACKUP_CRON_SECRET
// in Dashboard > Edge Functions > Secrets. Never put these in code.
Deno.serve(async (req) => {
  const secret = Deno.env.get("BACKUP_CRON_SECRET") || "";
  if (!secret || req.headers.get("x-backup-secret") !== secret) {
    return new Response(JSON.stringify({ ok: false, error: "unauthorised" }),
      { status: 401, headers: { "Content-Type": "application/json" } });
  }
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !key) {
    return new Response(JSON.stringify({ ok: false, error: "secrets not set" }),
      { status: 500, headers: { "Content-Type": "application/json" } });
  }
  const res = await fetch(url + "/rest/v1/rpc/kj_daily_backup_snapshot", {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_source: "edge-cron" }),
  });
  const body = await res.text();
  return new Response(body, {
    status: res.status,
    headers: { "Content-Type": "application/json" },
  });
});
