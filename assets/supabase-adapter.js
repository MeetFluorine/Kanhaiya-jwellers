/* Kanhaiya Jewellers — live Supabase data layer (PostgREST + Auth via fetch).
   Egress rules (Store Issue lesson — never weaken):
   1. NO polling, NO realtime. Refresh only on user action.
   2. Every list: needed columns only + limit(50) cap enforced here.
   3. Never fetch full history on load; aggregates come from summary views.
   4. No photo blobs/base64 in rows; Storage thumbnails, original on click.
   5. Customer link goes through the customer-account Edge Function only.
   Largest single response by design: ~50 rows x ~300 bytes = ~15 KB. */
(function () {
  "use strict";
  const CFG = window.KJ_CONFIG || {};
  const SB = CFG.supabase || {};
  const PAGE = (CFG.limits && CFG.limits.pageSize) || 50;
  const SESSION_KEY = "kj_sb_session";

  function session() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch (e) { return null; }
  }
  function setSession(s) {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  }
  function headers(extra) {
    const s = session();
    return Object.assign({
      apikey: SB.anonKey,
      Authorization: "Bearer " + (s && s.access_token ? s.access_token : SB.anonKey),
      "Content-Type": "application/json"
    }, extra || {});
  }
  async function req(path, opts) {
    opts = opts || {};
    // Merge headers LAST so callers' extra headers can never wipe out the
    // apikey/Authorization defaults (that caused "No API key found in
    // request" on login: opts.headers replaced the computed headers).
    const init = Object.assign({}, opts, { headers: headers(opts.headers) });
    delete init.timeoutMs;
    // Hard timeout on EVERY request: a hung connection must surface as an
    // error the UI can retry, never as an endless Loading screen.
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), opts.timeoutMs || 20000) : null;
    if (ctrl) init.signal = ctrl.signal;
    let res, text;
    try {
      res = await fetch(SB.url + path, init);
      text = await res.text();
    } catch (e) {
      if (e && e.name === "AbortError") {
        const err = new Error("Server took too long to respond. Check the internet connection and tap Retry.");
        err.code = "timeout"; throw err;
      }
      const err = new Error("Could not reach the server. Check the internet connection and tap Retry.");
      err.code = "network"; err.cause = e; err.message += " Nothing was saved on the server."; throw err;
    } finally { if (timer) clearTimeout(timer); }
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch (e) { body = text; }
    if (!res.ok) {
      const msg = (body && (body.message || body.msg || body.error_description || body.error)) || ("Request failed (" + res.status + ")");
      const err = new Error(msg); err.status = res.status; throw err;
    }
    return body;
  }
  // Build a capped PostgREST query. limit is clamped to PAGE — callers cannot
  // accidentally pull a full table.
  function query(table, params) {
    const p = new URLSearchParams();
    Object.keys(params || {}).forEach(k => { if (params[k] !== undefined && params[k] !== null) p.set(k, params[k]); });
    const lim = Math.min(Number(p.get("limit") || PAGE), PAGE);
    p.set("limit", String(lim));
    return req("/rest/v1/" + table + "?" + p.toString());
  }
  // A write is only "saved" when the server returns the row. An empty
  // result (RLS filtered it, row gone) is an ERROR, never a success —
  // the UI must not show "saved" for a write that did not happen.
  function verified(table, r) {
    const row = Array.isArray(r) ? r[0] : r;
    if (!row || typeof row !== "object") {
      const err = new Error("Not saved: the server did not confirm the change to " +
        table + ". Check the record and try again; if it repeats, tell the developer.");
      err.code = "not_saved"; throw err;
    }
    return row;
  }
  function insert(table, row) {
    return req("/rest/v1/" + table, {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(row)
    }).then(r => verified(table, r));
  }
  function update(table, id, patch) {
    return req("/rest/v1/" + table + "?id=eq." + encodeURIComponent(id), {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(patch)
    }).then(r => verified(table, r));
  }

  window.KJ_API = {
    enabled: !!(SB.enabled && SB.url && SB.anonKey),
    pageSize: PAGE,
    session,
    async signIn(email, password) {
      const body = await req("/auth/v1/token?grant_type=password", {
        method: "POST",
        headers: { apikey: SB.anonKey, Authorization: "Bearer " + SB.anonKey },
        body: JSON.stringify({ email, password })
      });
      setSession({
        access_token: body.access_token,
        refresh_token: body.refresh_token,
        expires_at: body.expires_at,
        user: body.user ? { id: body.user.id, email: body.user.email } : null
      });
      return body.user;
    },
    // Local-only session clear (no network): used when the full-login
    // window expires or passcode attempts run out.
    clearSession() { setSession(null); },
    async signOut() {
      try { await req("/auth/v1/logout", { method: "POST" }); } catch (e) { /* local clear still applies */ }
      setSession(null);
    },
    // Send password-reset email. redirectTo must be allow-listed in
    // Supabase Auth URL settings; the email link returns to it with
    // #access_token=...&type=recovery in the hash fragment.
    requestPasswordReset(email, redirectTo) {
      const q = redirectTo ? "?redirect_to=" + encodeURIComponent(redirectTo) : "";
      return req("/auth/v1/recover" + q, {
        method: "POST",
        headers: { apikey: SB.anonKey, Authorization: "Bearer " + SB.anonKey },
        body: JSON.stringify({ email })
      });
    },
    // Set a new password using the recovery access token from the email link.
    updatePassword(accessToken, password) {
      return req("/auth/v1/user", {
        method: "PUT",
        headers: { apikey: SB.anonKey, Authorization: "Bearer " + accessToken },
        body: JSON.stringify({ password })
      });
    },
    // Adopt the recovery tokens as the live session after a password update,
    // so the owner lands straight in the admin panel.
    adoptSession(tokens) {
      setSession({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token || null,
        expires_at: tokens.expires_at || null,
        user: tokens.user || null
      });
      return session();
    },
    async refreshIfNeeded() {
      const s = session();
      if (!s || !s.refresh_token) return null;
      if (s.expires_at && s.expires_at * 1000 > Date.now() + 60000) return s;
      const body = await req("/auth/v1/token?grant_type=refresh_token", {
        method: "POST",
        headers: { apikey: SB.anonKey, Authorization: "Bearer " + SB.anonKey },
        body: JSON.stringify({ refresh_token: s.refresh_token })
      });
      setSession({
        access_token: body.access_token,
        refresh_token: body.refresh_token,
        expires_at: body.expires_at,
        user: body.user ? { id: body.user.id, email: body.user.email } : s.user
      });
      return session();
    },
    myProfile() {
      const s = session();
      if (!s || !s.user) return Promise.resolve(null);
      return query("profiles", { select: "id,full_name,role,must_change_password", id: "eq." + s.user.id, limit: 1 })
        .then(r => (r && r[0]) || null)
        .catch(() => query("profiles", { select: "id,full_name,role", id: "eq." + s.user.id, limit: 1 })
          .then(r => (r && r[0]) || null));
    },
    publicRates() {
      return query("public_rates", {
        select: "shop_name,address,whatsapp,mobile2,rate_24k,rate_22k,rate_18k,rate_silver,rate_updated_at",
        limit: 1
      }).then(r => (r && r[0]) || null);
    },
    list: query,
    insert,
    update,
    softDelete(table, id) { return update(table, id, { deleted_at: new Date().toISOString() }); },
    restore(table, id) { return update(table, id, { deleted_at: null }); },
    audit(action, entity, entityId, detail) {
      const s = session();
      if (!s || !s.user) return Promise.resolve();
      return insert("audit_log", {
        actor: s.user.id, action, entity,
        entity_id: entityId ? String(entityId) : null,
        detail: detail ? { note: String(detail) } : null
      }).catch(() => { /* audit must never block billing */ });
    },
    // Registration approval / Access Control (database/08 +
    // kj-access function). rpc() runs a Postgres function; approval,
    // login activity, force logout etc. are server-enforced there.
    rpc(name, args) {
      return req("/rest/v1/rpc/" + name, {
        method: "POST",
        body: JSON.stringify(args || {})
      });
    },
    // kj-access Edge Function. register_request creates a pending
    // approval request; admin actions send the owner session token.
    kjAccess(payload, withAuth) {
      const s = session();
      return req("/functions/v1/kj-access", {
        method: "POST",
        headers: {
          apikey: SB.anonKey,
          Authorization: "Bearer " + (withAuth && s && s.access_token ? s.access_token : SB.anonKey)
        },
        body: JSON.stringify(payload)
      });
    },
    // Change own password (logged-in user).
    changeOwnPassword(password) {
      const s = session();
      if (!s || !s.access_token) return Promise.reject(new Error("Please login again."));
      return req("/auth/v1/user", {
        method: "PUT",
        headers: { apikey: SB.anonKey, Authorization: "Bearer " + s.access_token },
        body: JSON.stringify({ password })
      });
    },
    customerAccount(token) {
      return req("/functions/v1/customer-account", {
        method: "POST",
        headers: { apikey: SB.anonKey, Authorization: "Bearer " + SB.anonKey },
        body: JSON.stringify({ token })
      });
    },
    // One invoice only (private link #/c/<token>/invoice/<no>): a few KB,
    // no PDF stored anywhere — the browser renders/downloads it locally.
    customerInvoice(token, invoiceNo) {
      return req("/functions/v1/customer-account", {
        method: "POST",
        headers: { apikey: SB.anonKey, Authorization: "Bearer " + SB.anonKey },
        body: JSON.stringify({ token, invoice_no: invoiceNo })
      });
    },
    // Owner-initiated backup export: sequential 50-row pages, needed tables.
    // Runs only on button click — never on a timer.
    async exportTable(table, select) {
      const rows = [];
      for (let from = 0; ; from += PAGE) {
        const page = await query(table, {
          select, order: "created_at.asc",
          offset: from, limit: PAGE
        });
        rows.push.apply(rows, page || []);
        if (!page || page.length < PAGE) break;
        if (rows.length > 20000) break; // safety stop; split export beyond this
      }
      return rows;
    }
  };
  // Back-compat marker for guardrail checks.
  window.KJ_SUPABASE_ADAPTER = { scopedQueriesOnly: true, polling: false, realtime: false, pageSize: PAGE, maxSingleResponseKB: 15 };
})();
