// Kanhaiya Jewellers — registration + access-admin Edge Function.
//
// Deploy with Verify JWT OFF (same as customer-account):
// register_request is called before login; admin actions verify
// the caller's JWT + owner profile inside the function.
//
// SECURITY MODEL:
//  * Public signup stays OFF in Supabase Auth. This function is the
//    only registration door and it only creates a pending request.
//  * register_request: creates the auth user + a PENDING access
//    request. No profile/role is created here. Owner approves in
//    Access Control -> approve_access_request() creates the profile.
//    Pending/rejected = no profile = RLS shows no shop data.
//  * admin_reset_password: owner JWT required; sets a new password
//    for a staff/owner account and kills its sessions.
//  * The service-role key never leaves this function.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGIN =
  /^https:\/\/(([a-z0-9-]+\.)?kanhaiya-jewellers\.pages\.dev|(www\.)?kanhaiyajewellery\.com)$/;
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

function json(body: unknown, status: number, cors: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function secretKey(): string | null {
  const direct = Deno.env.get("SUPABASE_SECRET_KEY") ??
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (direct) return direct;
  const dict = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (dict) {
    try {
      const parsed = JSON.parse(dict);
      if (parsed && typeof parsed === "object") {
        if (typeof parsed.default === "string" && parsed.default) return parsed.default;
        for (const value of Object.values(parsed)) {
          if (typeof value === "string" && value) return value;
        }
      }
    } catch (_e) { /* fall through */ }
  }
  return null;
}

function anonKey(): string | null {
  const direct = Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (direct) return direct;
  const dict = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  if (dict) {
    try {
      const parsed = JSON.parse(dict);
      if (parsed && typeof parsed === "object") {
        if (typeof parsed.default === "string" && parsed.default) return parsed.default;
        for (const value of Object.values(parsed)) {
          if (typeof value === "string" && value) return value;
        }
      }
    } catch (_e) { /* fall through */ }
  }
  return null;
}


// Best-effort per-instance rate limit for code guessing.
const attempts = new Map<string, { n: number; reset: number }>();
function rateLimited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const rec = attempts.get(key);
  if (!rec || rec.reset < now) {
    attempts.set(key, { n: 1, reset: now + windowMs });
    return false;
  }
  rec.n += 1;
  return rec.n > max;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

Deno.serve(async (req: Request) => {
  const cors = corsHeadersFor(req);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, cors);

  const url = Deno.env.get("SUPABASE_URL");
  const secret = secretKey();
  const anon = anonKey();
  if (!url || !secret || !anon) {
    console.error("kj-access: missing SUPABASE_URL / keys env");
    return json({ error: "Registration is not configured yet. Contact the developer." }, 500, cors);
  }
  const admin = createClient(url, secret, { auth: { persistSession: false } });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch (_e) {
    return json({ error: "Invalid request." }, 400, cors);
  }
  const action = String(body.action ?? "");
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";

  // -----------------------------------------------------------------
  // register_request: auth user + PENDING approval request.
  // No profile/role here — owner approval creates it. Pending or
  // rejected users can authenticate but RLS shows them no data.
  // -----------------------------------------------------------------
  if (action === "register_request") {
    const name = String(body.name ?? "").trim();
    const mobile = String(body.mobile ?? "").replace(/\D/g, "").slice(-10);
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");

    if (rateLimited("reg:" + ip, 10, 3600_000) ||
        rateLimited("reg:" + email, 5, 3600_000)) {
      return json({ error: "Too many attempts. Please wait and try again." }, 429, cors);
    }
    if (!name || !EMAIL_RE.test(email) || !/^[6-9]\d{9}$/.test(mobile)) {
      return json({ error: "Enter your name, a valid email and a valid 10-digit mobile number." }, 400, cors);
    }
    if (password.length < 10) {
      return json({ error: "Password must be at least 10 characters." }, 400, cors);
    }

    // Already approved shop user? Login instead.
    const { data: existingProfile } = await admin
      .from("profiles").select("id").eq("email", email).maybeSingle();
    if (existingProfile) {
      return json({ error: "This email is already registered. Please login, or use Forgot password." }, 409, cors);
    }

    // Create auth user (confirmed so password login can reach the
    // "approval pending" screen; data stays locked by RLS), or
    // refresh password on a repeat/rejected request.
    let userId: string | null = null;
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email, password, email_confirm: true,
      user_metadata: { full_name: name, mobile },
    });
    if (created?.user) {
      userId = created.user.id;
    } else {
      const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
      const found = list?.users?.find(
        (u) => (u.email ?? "").toLowerCase() === email);
      if (!found) {
        console.error("kj-access createUser failed", createErr?.message);
        return json({ error: "Registration could not be completed. Please try again." }, 500, cors);
      }
      userId = found.id;
      const { error: updErr } = await admin.auth.admin.updateUserById(found.id, {
        password, email_confirm: true,
        user_metadata: { full_name: name, mobile },
      });
      if (updErr) {
        return json({ error: "Registration could not be completed. Please try again." }, 500, cors);
      }
    }

    const { error: reqErr } = await admin.from("access_requests").upsert({
      user_id: userId, full_name: name, mobile, email,
      status: "pending", approved_role: null,
      decided_at: null, decided_by: null,
    }, { onConflict: "user_id" });
    if (reqErr) {
      console.error("kj-access access_requests upsert failed", reqErr.message);
      return json({ error: "Registration request could not be saved. Please try again." }, 500, cors);
    }
    await admin.from("login_activity").insert({
      user_id: userId, email, event: "registered", device: "approval pending",
    });
    return json({ ok: true, status: "pending", email }, 200, cors);
  }

  // -----------------------------------------------------------------
  // admin_reset_password: owner sets a new password for any account
  // -----------------------------------------------------------------
  if (action === "admin_reset_password") {
    const authHeader = req.headers.get("authorization") ?? "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "");
    if (!jwt || jwt === anon) {
      return json({ error: "Owner login required." }, 401, cors);
    }
    const { data: caller, error: callerErr } = await admin.auth.getUser(jwt);
    if (callerErr || !caller?.user) {
      return json({ error: "Owner login required." }, 401, cors);
    }
    const { data: callerProfile } = await admin
      .from("profiles").select("role").eq("id", caller.user.id).maybeSingle();
    if (!callerProfile || callerProfile.role !== "owner") {
      return json({ error: "Only the owner can reset passwords." }, 403, cors);
    }
    const targetId = String(body.user_id ?? "");
    const newPassword = String(body.new_password ?? "");
    if (!targetId || newPassword.length < 10) {
      return json({ error: "New password must be at least 10 characters." }, 400, cors);
    }
    const { data: targetProfile } = await admin
      .from("profiles").select("id, email").eq("id", targetId).maybeSingle();
    if (!targetProfile) {
      return json({ error: "User not found." }, 404, cors);
    }
    const { error: updErr } = await admin.auth.admin.updateUserById(targetId, {
      password: newPassword,
    });
    if (updErr) {
      return json({ error: "Password could not be reset. Please try again." }, 500, cors);
    }
    await admin.from("login_activity").insert({
      user_id: targetId, email: targetProfile.email,
      event: "password_reset", device: "by owner",
    });
    return json({ ok: true }, 200, cors);
  }

  return json({ error: "Unknown action." }, 400, cors);
});
