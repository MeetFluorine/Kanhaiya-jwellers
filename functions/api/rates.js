// Cloudflare Pages Function: official IBJA India rates, server-side.
// IBJA's own API needs a paid access token, and ibjarates.com has no CORS,
// so the browser cannot fetch it directly. This function fetches the public
// IBJA page (AM ~12:30 IST, PM ~18:30 IST, working days), parses the
// Purity | AM | PM table, and returns per-gram JSON. Edge-cached 30 min,
// so IBJA sees at most ~2 hits/hour from us regardless of visitors.
// No Supabase involvement: zero database egress.
//
// QA fix 31 Dec 2026 (live /api/rates was 502): the single fetch+parse
// had no fallback — one blocked request or one markup change killed the
// public rates. Now: several source URLs raced with browser-like
// headers and a per-source timeout, a tolerant parser (label variants,
// single-session tables, per-gram/per-10g/per-kg units), and a stale
// last-known-good copy served (ok:true, stale:true) when every source
// fails, so the site shows the last rate instead of nothing. Response
// shape unchanged: { ok, source, session, rates, fetchedAt }
// (+ stale:true only on the fallback path).
const SOURCES = [
  "https://ibjarates.com/",
  "https://www.ibjarates.com/",
  "https://ibjarates.com/index.php",
  "https://ibja.co/",
];
const CACHE_SECONDS = 1800;
const STALE_SECONDS = 7 * 24 * 3600; // last-known-good retention
const FETCH_TIMEOUT_MS = 6000;

const FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 " +
    "(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
  "Accept":
    "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-IN,en;q=0.9,hi;q=0.8",
  "Cache-Control": "no-cache",
};

// Normalise a raw table value to the IBJA convention (gold per 10 g,
// silver per 1 kg) whatever unit the page happened to print.
function normaliseGold(v) {
  if (v >= 40000 && v <= 300000) return v; // per 10 g
  if (v >= 4000 && v < 40000) return v * 10; // per gram
  return null;
}
function normaliseSilver(v) {
  if (v >= 40000 && v <= 600000) return v; // per 1 kg
  if (v >= 4000 && v < 40000) return v * 10; // per 100 g
  if (v >= 40 && v < 4000) return v * 1000; // per gram
  return null;
}

function parseIbja(html) {
  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/₹|Rs\.?/gi, " ")
    .replace(/,/g, "")
    .replace(/\s+/g, " ");

  // One purity row: label, then AM and (optionally) PM numbers. Label
  // variants cover the table as printed over time ("Gold 999",
  // "GOLD 999 (24K)", "24 Carat", ...). Number windows are bounded so
  // a missing PM cell cannot silently swallow the next row; the
  // plausibility + purity-ratio checks below catch column shifts.
  const row = (labels) => {
    for (const label of labels) {
      const m = text.match(
        new RegExp(
          label + "[^0-9]{0,24}([0-9]+(?:\\.[0-9]+)?)" +
            "(?:[^0-9]{0,12}([0-9]+(?:\\.[0-9]+)?))?",
          "i"
        )
      );
      if (m) {
        const am = parseFloat(m[1]);
        let pm = m[2] ? parseFloat(m[2]) : 0;
        // AM-only table: the "PM" capture can be the next row's purity
        // digits (916/750). A real PM rate is within ~half of AM.
        if (pm > 0 && pm < am * 0.5) pm = 0;
        return { am, pm };
      }
    }
    return null;
  };

  const g999 = row([
    "Gold\\s*999",
    "24\\s*(?:K|Carat|Karat)\\b[^0-9]{0,12}Gold",
    "Gold[^0-9]{0,12}24\\s*(?:K|Carat|Karat)",
  ]);
  const g916 = row([
    "Gold\\s*916",
    "22\\s*(?:K|Carat|Karat)\\b[^0-9]{0,12}Gold",
    "Gold[^0-9]{0,12}22\\s*(?:K|Carat|Karat)",
  ]);
  const g750 = row([
    "Gold\\s*750",
    "18\\s*(?:K|Carat|Karat)\\b[^0-9]{0,12}Gold",
    "Gold[^0-9]{0,12}18\\s*(?:K|Carat|Karat)",
  ]);
  const s999 = row(["Silver\\s*999", "Silver\\b"]);
  if (!g999 || !g916 || !g750 || !s999) return null;

  const pick = (r) => (r.pm > 0 ? r.pm : r.am); // PM (closing) wins once published
  const session = g999.pm > 0 ? "PM" : "AM";
  const gold24 = normaliseGold(pick(g999));
  const gold22 = normaliseGold(pick(g916));
  const gold18 = normaliseGold(pick(g750));
  const silverKg = normaliseSilver(pick(s999));
  if (!gold24 || !gold22 || !gold18 || !silverKg) return null;

  const perGram = (v, div) => Math.round((v / div) * 100) / 100;
  const rates = {
    k24: perGram(gold24, 10), // IBJA gold: per 10 g
    k22: perGram(gold22, 10),
    k18: perGram(gold18, 10),
    silver: perGram(silverKg, 1000), // IBJA silver: per 1 kg
  };
  // Plausibility guard: never publish a broken parse to the shop site.
  if (!(rates.k24 > 5000 && rates.k24 < 30000)) return null;
  if (!(rates.k22 > 0 && rates.k22 < rates.k24)) return null;
  if (!(rates.k18 > 0 && rates.k18 < rates.k22)) return null;
  if (!(rates.silver > 50 && rates.silver < 500)) return null;
  // Purity ratios: 22K ~91.6% and 18K ~75% of 24K (small tolerance
  // for IBJA rounding) — catches column-shifted parses.
  if (Math.abs(rates.k22 / rates.k24 - 0.916) > 0.03) return null;
  if (Math.abs(rates.k18 / rates.k24 - 0.75) > 0.03) return null;
  return { rates, session };
}

async function fetchSource(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { ...FETCH_HEADERS, Referer: "https://ibjarates.com/" },
      redirect: "follow",
      signal: ctrl.signal,
      cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true },
    });
    if (!res.ok) throw new Error("upstream " + res.status);
    const parsed = parseIbja(await res.text());
    if (!parsed) throw new Error("unparseable IBJA page");
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

export async function onRequestGet(context) {
  const cache = caches.default;
  const base = new URL("/api/rates", context.request.url).toString();
  const cacheKey = new Request(base);
  const staleKey = new Request(base + "?stale=1");
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  let payload = null;
  try {
    // Race the sources: first parseable page wins. Edge-cached 30 min,
    // so upstream sees at most one burst per cache window.
    const parsed = await Promise.any(SOURCES.map(fetchSource));
    payload = {
      ok: true,
      source: "IBJA (ibjarates.com)",
      session: parsed.session,
      rates: parsed.rates, // INR per gram, without GST/making
      fetchedAt: new Date().toISOString(),
    };
  } catch (e) {
    // Every source failed: serve the last known good rate (marked
    // stale) instead of a 502, if we have one.
    const stale = await cache.match(staleKey);
    if (stale) {
      const last = await stale.clone().json().catch(() => null);
      if (last && last.ok && last.rates) {
        payload = {
          ...last,
          stale: true,
          source: "IBJA (ibjarates.com) — last known rate",
        };
      }
    }
  }

  const body = JSON.stringify(
    payload || { ok: false, error: "IBJA rate unavailable" }
  );
  const response = new Response(body, {
    status: payload ? 200 : 502,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": payload
        ? payload.stale
          ? "public, max-age=300, s-maxage=300"
          : `public, max-age=${CACHE_SECONDS}, s-maxage=${CACHE_SECONDS}, stale-while-revalidate=3600`
        : "no-store",
    },
  });
  if (payload && !payload.stale) {
    context.waitUntil(cache.put(cacheKey, response.clone()));
    // Refresh the last-known-good copy with a long TTL.
    const staleCopy = new Response(body, {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control":
          `public, max-age=${STALE_SECONDS}, s-maxage=${STALE_SECONDS}`,
      },
    });
    context.waitUntil(cache.put(staleKey, staleCopy));
  }
  return response;
}

// Exported for local parser tests (ignored by Pages).
export const __test = { parseIbja, normaliseGold, normaliseSilver };
