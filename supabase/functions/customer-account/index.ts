// Kanhaiya Jewellers — customer unique-link lookup (Supabase Edge Function).
//
// Accepts a customer's long public_token (POST JSON { token } ONLY —
// GET was removed in the 31 Dec 2026 QA fix: tokens must never
// travel in URLs, where they land in logs/history. The shop
// client already POSTs, so no client change is needed.)
// looks it up server-side with the service-role key, and returns ONLY that one
// customer's account summary. With { token, invoice_no } it returns ONLY that
// one invoice (items + payments) for the private invoice link
// (#/c/<token>/invoice/<no>) — a few KB, no PDF is stored anywhere; the
// customer's browser renders and downloads the PDF locally.
// Customers/invoices are never opened to anon/RLS
// for this; the token is the credential, so keep links private.
//
// Deploy note: callers should send the anon/publishable key in the apikey /
// Authorization headers (standard supabase-js functions.invoke does this), or
// deploy with --no-verify-jwt if the public page calls it bare. The secret /
// service-role key is auto-provided to Edge Functions (see secretKey() below
// for the env names, which differ on newer projects) and must never be
// exposed to the browser.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// CORS restricted to the shop site (QA fix: was "*"). Cloudflare Pages
// preview deployments (<hash>.kanhaiya-jewellers.pages.dev) and local
// dev are allowed; any other Origin gets NO Access-Control-Allow-Origin
// header, so browsers block the read. CORS is not the auth (the token
// is), but there is no reason to let arbitrary sites call this.
const ALLOWED_ORIGIN =
  /^https:\/\/([a-z0-9-]+\.)?kanhaiya-jewellers\.pages\.dev$/;
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

function corsHeadersFor(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (ALLOWED_ORIGIN.test(origin) || LOCAL_ORIGIN.test(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

const MIN_TOKEN_LENGTH = 32;
const RATE_LIMIT_MAX = 30; // requests per window, per IP
const RATE_LIMIT_WINDOW_MS = 60_000; // 1 minute
const LIST_LIMIT = 50; // latest invoices / payments / girvi / schemes
const TOTALS_PAGE = 1000; // fallback totals page size (see totals RPC)

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
  cors: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      ...extraHeaders,
      "Content-Type": "application/json",
      // Private account data: never let a browser/proxy cache it.
      "Cache-Control": "no-store",
    },
  });
}

/** Postgres numeric can arrive as number or string; normalise to number|null. */
function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Resolve the secret / service-role key from Edge Function env.
 * Newer Supabase projects expose SUPABASE_SECRET_KEYS (a JSON dictionary)
 * and mark SUPABASE_SERVICE_ROLE_KEY deprecated, so try, in order:
 * SUPABASE_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY, then parse
 * SUPABASE_SECRET_KEYS JSON (default / first string value).
 */
function secretKey(): string | null {
  const direct =
    Deno.env.get("SUPABASE_SECRET_KEY") ??
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (direct) return direct;

  const dict = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (dict) {
    try {
      const parsed = JSON.parse(dict);
      if (parsed && typeof parsed === "object") {
        if (typeof parsed.default === "string" && parsed.default) {
          return parsed.default;
        }
        for (const value of Object.values(parsed)) {
          if (typeof value === "string" && value) return value;
        }
      }
    } catch (err) {
      console.error("customer-account: SUPABASE_SECRET_KEYS parse failed", err);
    }
  }
  return null;
}

function clientIp(req: Request): string {
  // cf-connecting-ip / x-real-ip are set by the platform edge and
  // cannot be spoofed by the caller. x-forwarded-for's FIRST entry is
  // caller-controlled (QA: rate limit was bypassable by rotating it);
  // only the LAST entry was appended by a trusted proxy.
  const trusted =
    req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip");
  if (trusted) return trusted.trim();
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded.split(",").map((h) => h.trim()).filter(Boolean);
    if (hops.length > 0) return hops[hops.length - 1];
  }
  return "unknown";
}

// ---------------------------------------------------------------------------
// Rate limiting (in-memory, per IP only).
// Best-effort only: state is per function instance and resets on cold start,
// which is fine as a brake on token-guessing / scraping, not a hard quota.
// ---------------------------------------------------------------------------

const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

async function rateLimitKey(ip: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(ip),
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
}

/** Returns seconds to wait if the caller is over the limit, else null. */
async function checkRateLimit(
  ip: string,
  token: string,
): Promise<number | null> {
  const now = Date.now();

  // Opportunistic cleanup so the map cannot grow without bound.
  if (rateLimitBuckets.size > 5000) {
    for (const [key, bucket] of rateLimitBuckets) {
      if (bucket.resetAt <= now) rateLimitBuckets.delete(key);
    }
  }

  const key = await rateLimitKey(ip);
  const bucket = rateLimitBuckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return null;
  }

  bucket.count += 1;
  if (bucket.count > RATE_LIMIT_MAX) {
    return Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
  }
  return null;
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

Deno.serve(async (req: Request): Promise<Response> => {
  const cors = corsHeadersFor(req);
  const respond = (
    body: unknown,
    status = 200,
    extra: Record<string, string> = {},
  ) => jsonResponse(body, status, extra, cors);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  // POST only (QA fix): the token is a credential and must never be
  // accepted in a URL query string.
  if (req.method !== "POST") {
    return respond({ error: "Method not allowed" }, 405, {
      "Allow": "POST, OPTIONS",
    });
  }
  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > 4096) {
    return respond({ error: "Invalid request" }, 413);
  }

  // --- Extract token: POST { token, invoice_no? } -------------------------
  let token: unknown = null;
  let invoiceNo: unknown = null;
  try {
    const body = await req.json();
    token = body?.token;
    invoiceNo = body?.invoice_no;
  } catch {
    return respond({ error: "Invalid request" }, 400);
  }
  if (invoiceNo !== null && invoiceNo !== undefined &&
      (typeof invoiceNo !== "string" || !invoiceNo.trim() || invoiceNo.length > 40)) {
    return respond({ error: "Invalid request" }, 400);
  }

  if (typeof token !== "string" || token.trim().length < MIN_TOKEN_LENGTH ||
      token.trim().length > 200) {
    return respond({ error: "Invalid request" }, 400);
  }
  token = token.trim();

  // --- Rate limit (per IP) --------------------------------------------------
  const retryAfter = await checkRateLimit(clientIp(req));
  if (retryAfter !== null) {
    return respond({ error: "Too many requests" }, 429, {
      "Retry-After": String(retryAfter),
    });
  }

  // --- Service-role client (server-side only) -------------------------------
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = secretKey();
  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      "customer-account: missing SUPABASE_URL / secret key env",
    );
    return respond({ error: "Server error" }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // --- Look up the customer by token ---------------------------------------
  const { data: customer, error: customerError } = await supabase
    .from("customers")
    .select("id,name,phone,address")
    .eq("public_token", token)
    .is("deleted_at", null)
    .maybeSingle();

  if (customerError) {
    console.error("customer-account: customer lookup failed", customerError);
    return respond({ error: "Server error" }, 500);
  }

  // Generic 404: same response whether the token is unknown or the customer
  // was deleted — no enumeration hints.
  if (!customer) {
    return respond({ error: "Not found" }, 404);
  }

  const customerId = customer.id;

  // --- Invoice mode: one invoice for this customer only --------------------
  if (typeof invoiceNo === "string" && invoiceNo.trim()) {
    const { data: invoice, error: invoiceError } = await supabase
      .from("invoices")
      .select(
        "id,invoice_no,customer_name,customer_phone,customer_address," +
          "taxable_amount,cgst_amount,sgst_amount,round_off,grand_total," +
          "amount_paid,payment_mode,status,created_at",
      )
      .eq("customer_id", customerId)
      .eq("invoice_no", invoiceNo.trim())
      .is("deleted_at", null)
      .in("status", ["issued", "cancelled"])
      .maybeSingle();

    if (invoiceError) {
      console.error("customer-account: invoice lookup failed", invoiceError);
      return respond({ error: "Server error" }, 500);
    }
    if (!invoice) {
      return respond({ error: "Not found" }, 404);
    }

    const [itemsResult, invoicePaymentsResult] = await Promise.all([
      supabase
        .from("invoice_items")
        .select(
          "stock_item_id,description,hsn,qty,rate,weight_grams,purity," +
            "making_charge,making_percent,wastage_percent,wastage_charge,hallmark_charge,gst_percent,amount,huid",
        )
        .eq("invoice_id", invoice.id)
        .limit(50),
      supabase
        .from("payments")
        .select("amount,mode,created_at")
        .eq("customer_id", customerId)
        .eq("invoice_id", invoice.id)
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .limit(50),
    ]);

    if (itemsResult.error || invoicePaymentsResult.error) {
      console.error(
        "customer-account: invoice detail query failed",
        itemsResult.error ?? invoicePaymentsResult.error,
      );
      return respond({ error: "Server error" }, 500);
    }

    // HUID lives on the stock tag; fetch only the tagged pieces on this bill.
    const stockIds = [
      ...new Set(
        (itemsResult.data ?? [])
          .map((item) => item.stock_item_id)
          .filter((id) => typeof id === "string" && id),
      ),
    ];
    const huidByStockId = new Map<string, string>();
    if (stockIds.length > 0) {
      const { data: stockRows, error: stockError } = await supabase
        .from("stock_items")
        .select("id,huid")
        .in("id", stockIds)
        .limit(50);
      if (stockError) {
        console.error("customer-account: stock HUID query failed", stockError);
        return respond({ error: "Server error" }, 500);
      }
      for (const row of stockRows ?? []) {
        if (row.huid) huidByStockId.set(row.id, row.huid);
      }
    }

    return respond({
      customer: {
        name: customer.name,
        phone: customer.phone,
        address: customer.address,
      },
      invoice: {
        invoice_no: invoice.invoice_no,
        customer_name: invoice.customer_name,
        customer_phone: invoice.customer_phone,
        customer_address: invoice.customer_address,
        taxable_amount: toNumber(invoice.taxable_amount),
        cgst_amount: toNumber(invoice.cgst_amount),
        sgst_amount: toNumber(invoice.sgst_amount),
        round_off: toNumber(invoice.round_off),
        grand_total: toNumber(invoice.grand_total),
        amount_paid: toNumber(invoice.amount_paid),
        payment_mode: invoice.payment_mode,
        status: invoice.status,
        created_at: invoice.created_at,
        items: (itemsResult.data ?? []).map((item) => ({
          description: item.description,
          hsn: item.hsn,
          qty: toNumber(item.qty),
          rate: toNumber(item.rate),
          weight_grams: toNumber(item.weight_grams),
          purity: item.purity,
          making_charge: toNumber(item.making_charge),
          making_percent: toNumber((item as any).making_percent),
          wastage_percent: toNumber((item as any).wastage_percent),
          wastage_charge: toNumber((item as any).wastage_charge),
          hallmark_charge: toNumber((item as any).hallmark_charge),
          gst_percent: toNumber(item.gst_percent),
          amount: toNumber(item.amount),
          // Item's own HUID first, stock-tag HUID as fallback.
          huid: (item as any).huid ||
            (item.stock_item_id
              ? huidByStockId.get(item.stock_item_id) ?? null
              : null),
        })),
      },
      payments: (invoicePaymentsResult.data ?? []).map((pay) => ({
        amount: toNumber(pay.amount),
        mode: pay.mode,
        created_at: pay.created_at,
      })),
    });
  }

  // --- Scoped reads for this customer only (all capped) ---------------------
  // Girvi is deliberately NOT queried: it is hidden from the customer
  // link and the response field stays [].
  const [
    invoicesResult,
    paymentsResult,
    schemesResult,
    vouchersResult,
    totalsResult,
  ] = await Promise.all([
    // Latest invoices. Drafts are internal and never shown; cancelled ones
    // are included (with status) so the customer can see they were cancelled.
    supabase
      .from("invoices")
      .select("id,invoice_no,created_at,taxable_amount,cgst_amount,sgst_amount,round_off,grand_total,amount_paid,payment_mode,status")
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .in("status", ["issued", "cancelled"])
      .order("created_at", { ascending: false })
      .limit(LIST_LIMIT),
    supabase
      .from("payments")
      .select("amount,mode,note,created_at,invoice_id")
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(LIST_LIMIT),
    supabase
      .from("gold_schemes")
      .select("monthly_amount,months_total,months_paid,next_due_date,status")
      .eq("customer_id", customerId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(LIST_LIMIT),
    // Old-gold vouchers: balance the customer can still spend.
    supabase
      .from("old_gold_vouchers")
      .select("voucher_no,amount,balance,status,created_at")
      .eq("customer_id", customerId)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(LIST_LIMIT),
    // Totals as a DB aggregate (QA fix: summing up to 1000 fetched
    // rows silently truncated long-lived khata accounts). RPC is
    // service-role only; see database/06_qa_fix_pack.sql. If the SQL
    // has not been run yet this errors and we fall back to paging
    // below — never to a truncated sum.
    supabase.rpc("customer_account_totals", { p_customer_id: customerId }),
  ]);

  const queryError =
    invoicesResult.error ??
    paymentsResult.error ??
    schemesResult.error;
  if (queryError) {
    console.error("customer-account: account query failed", queryError);
    return respond({ error: "Server error" }, 500);
  }
  // Vouchers are additive: if the table/RPC pack is not live yet, the
  // account page must still work — log and return an empty list.
  if (vouchersResult.error) {
    console.error("customer-account: vouchers query failed", vouchersResult.error);
  }

  const invoiceRows = invoicesResult.data ?? [];

  // --- Line items for just those invoices -----------------------------------
  const itemsByInvoiceId = new Map<
    string,
    { description: string; hsn: string | null; qty: number | null; rate: number | null; weight_grams: number | null; purity: string | null; making_charge: number | null; gst_percent: number | null; amount: number | null }[]
  >();

  if (invoiceRows.length > 0) {
    const { data: itemRows, error: itemsError } = await supabase
      .from("invoice_items")
      .select("invoice_id,description,hsn,qty,rate,weight_grams,purity,making_charge,making_percent,wastage_percent,wastage_charge,hallmark_charge,gst_percent,amount,huid")
      .in(
        "invoice_id",
        invoiceRows.map((inv) => inv.id),
      )
      .limit(500);

    if (itemsError) {
      console.error("customer-account: invoice items query failed", itemsError);
      return respond({ error: "Server error" }, 500);
    }

    for (const item of itemRows ?? []) {
      const list = itemsByInvoiceId.get(item.invoice_id) ?? [];
      list.push({
        description: item.description,
        hsn: item.hsn,
        qty: toNumber(item.qty),
        rate: toNumber(item.rate),
        weight_grams: toNumber(item.weight_grams),
        purity: item.purity,
        making_charge: toNumber(item.making_charge), making_percent: toNumber((item as any).making_percent), wastage_percent: toNumber((item as any).wastage_percent), wastage_charge: toNumber((item as any).wastage_charge), hallmark_charge: toNumber((item as any).hallmark_charge), huid: (item as any).huid ?? "",
        gst_percent: toNumber(item.gst_percent),
        amount: toNumber(item.amount),
      });
      itemsByInvoiceId.set(item.invoice_id, list);
    }
  }

  // --- Totals / balance -------------------------------------------------------
  let totalPurchases: number | null = null;
  let totalPaid: number | null = null;
  if (!totalsResult.error && totalsResult.data) {
    totalPurchases = toNumber((totalsResult.data as any).total_purchases);
    totalPaid = toNumber((totalsResult.data as any).total_paid);
  } else {
    if (totalsResult.error) {
      console.error(
        "customer-account: totals RPC failed, paging fallback",
        totalsResult.error,
      );
    }
    // Fallback until 06_qa_fix_pack.sql is run: page through ALL rows
    // (single numeric column, ordered for stable paging) instead of
    // truncating at 1000. Capped at 100 pages as a runaway guard.
    const sumAll = async (
      table: string,
      column: string,
      issuedOnly: boolean,
    ): Promise<number | null> => {
      let sum = 0;
      for (let page = 0; page < 100; page++) {
        let q = supabase
          .from(table)
          .select(column)
          .eq("customer_id", customerId)
          .is("deleted_at", null);
        if (issuedOnly) q = q.eq("status", "issued");
        const { data, error } = await q
          .order("created_at", { ascending: true })
          .range(page * TOTALS_PAGE, page * TOTALS_PAGE + TOTALS_PAGE - 1);
        if (error) {
          console.error("customer-account: totals fallback failed", error);
          return null;
        }
        const rows = (data ?? []) as unknown as Record<string, unknown>[];
        for (const row of rows) sum += toNumber(row[column]) ?? 0;
        if (rows.length < TOTALS_PAGE) return round2(sum);
      }
      return round2(sum);
    };
    [totalPurchases, totalPaid] = await Promise.all([
      sumAll("invoices", "grand_total", true),
      sumAll("payments", "amount", false),
    ]);
  }
  if (totalPurchases === null || totalPaid === null) {
    return respond({ error: "Server error" }, 500);
  }
  totalPurchases = round2(totalPurchases);
  totalPaid = round2(totalPaid);
  const balance = round2(totalPurchases - totalPaid);

  // --- Response: only this customer, only the fields below ------------------
  return respond({
    customer: {
      name: customer.name,
      phone: customer.phone,
      address: customer.address,
    },
    balance,
    totalPurchases,
    totalPaid,
    invoices: invoiceRows.map((inv) => ({
      invoice_no: inv.invoice_no,
      created_at: inv.created_at,
      taxable_amount: toNumber(inv.taxable_amount),
      cgst_amount: toNumber(inv.cgst_amount),
      sgst_amount: toNumber(inv.sgst_amount),
      round_off: toNumber(inv.round_off),
      payment_mode: inv.payment_mode,
      grand_total: toNumber(inv.grand_total),
      amount_paid: toNumber(inv.amount_paid),
      status: inv.status,
      items: itemsByInvoiceId.get(inv.id) ?? [],
    })),
    payments: (paymentsResult.data ?? []).map((pay) => ({
      amount: toNumber(pay.amount),
      mode: pay.mode,
      note: pay.note,
      created_at: pay.created_at,
      invoice_id: pay.invoice_id,
    })),
    girvi: [],
    vouchers: (vouchersResult.error ? [] : vouchersResult.data ?? []).map(
      (v) => ({
        voucher_no: v.voucher_no,
        amount: toNumber(v.amount),
        balance: toNumber(v.balance),
        status: v.status,
        created_at: v.created_at,
      }),
    ),
    schemes: (schemesResult.data ?? []).map((s) => ({
      monthly_amount: toNumber(s.monthly_amount),
      months_total: toNumber(s.months_total),
      months_paid: toNumber(s.months_paid),
      next_due_date: s.next_due_date,
      status: s.status,
    })),
  });
});
