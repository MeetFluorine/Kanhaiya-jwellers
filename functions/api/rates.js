// Cloudflare Pages Function: official IBJA India rates, server-side.
// IBJA's own API needs a paid access token, and ibjarates.com has no CORS,
// so the browser cannot fetch it directly. This function fetches the public
// IBJA page (AM ~12:30 IST, PM ~18:30 IST, working days), parses the
// Purity | AM | PM table, and returns per-gram JSON. Edge-cached 30 min,
// so IBJA sees at most ~2 hits/hour from us regardless of visitors.
// No Supabase involvement: zero database egress.
const SOURCE = "https://ibjarates.com/";
const CACHE_SECONDS = 1800;

function parseIbja(html) {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/,/g, "")
    .replace(/\s+/g, " ");
  const row = (label) => {
    const m = text.match(new RegExp(label + "\\s+([0-9]+(?:\\.[0-9]+)?)\\s+([0-9]+(?:\\.[0-9]+)?)"));
    if (!m) return null;
    const am = parseFloat(m[1]), pm = parseFloat(m[2]);
    return { am, pm };
  };
  const g999 = row("Gold 999"), g916 = row("Gold 916"), g750 = row("Gold 750"), s999 = row("Silver 999");
  if (!g999 || !g916 || !g750 || !s999) return null;
  const pick = (r) => (r.pm > 0 ? r.pm : r.am); // PM (closing) wins once published
  const session = g999.pm > 0 ? "PM" : "AM";
  const perGram = (v, div) => Math.round((v / div) * 100) / 100;
  const rates = {
    k24: perGram(pick(g999), 10),   // IBJA gold: per 10 g
    k22: perGram(pick(g916), 10),
    k18: perGram(pick(g750), 10),
    silver: perGram(pick(s999), 1000) // IBJA silver: per 1 kg
  };
  // Plausibility guard: never publish a broken parse to the shop site.
  if (!(rates.k24 > 5000 && rates.k24 < 30000)) return null;
  if (!(rates.k22 > 0 && rates.k22 < rates.k24)) return null;
  if (!(rates.k18 > 0 && rates.k18 < rates.k22)) return null;
  if (!(rates.silver > 50 && rates.silver < 500)) return null;
  return { rates, session };
}

export async function onRequestGet(context) {
  const cache = caches.default;
  const cacheKey = new Request(new URL("/api/rates", context.request.url).toString());
  const hit = await cache.match(cacheKey);
  if (hit) return hit;
  let payload = null;
  try {
    const res = await fetch(SOURCE, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; KanhaiyaJewellersRateBot/1.0)" },
      cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true }
    });
    if (res.ok) {
      const parsed = parseIbja(await res.text());
      if (parsed) {
        payload = {
          ok: true,
          source: "IBJA (ibjarates.com)",
          session: parsed.session,
          rates: parsed.rates, // INR per gram, without GST/making
          fetchedAt: new Date().toISOString()
        };
      }
    }
  } catch (e) { /* fall through to 502; client falls back to owner rate */ }
  const body = JSON.stringify(payload || { ok: false, error: "IBJA rate unavailable" });
  const response = new Response(body, {
    status: payload ? 200 : 502,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": payload
        ? `public, max-age=${CACHE_SECONDS}, s-maxage=${CACHE_SECONDS}, stale-while-revalidate=3600`
        : "no-store"
    }
  });
  if (payload) context.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}
