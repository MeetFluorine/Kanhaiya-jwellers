# Kanhaiya Jewellers and Bartan Dukan — Billing & Showroom (Phase 1)

Client: **Kanhaiya Jewellers and Bartan Dukan** (jewellery + utensils/bartan)  
Owner: Kanhaiya Kumar  
Address: Jaynagar Road, Ladniya (Madhubani), Bihar  
GSTIN: 10KAJPK4627L1ZH  
WhatsApp: 9546544589 · Mobile: 9572316690  
Logo: KJ monogram (recreated as text logo until client gives logo file)

## What is built

- **Public showroom** (`index.html` → `#/`): light mode, English only, animated rate ticker,
  24K/22K/18K/silver rate cards, collections (bridal/daily gold, silver, bartan),
  WhatsApp enquiry/visit, reliability section, shop details, My Account demo.
- **Admin** (`#/admin`): login (owner/staff demo), dashboard, GST billing, stock,
  customers/khata, girvi, gold scheme, karigar, orders/repair, alerts & WhatsApp,
  reports/backup/restore, settings & setup/costs.
- **Billing** matches/improves the paper Tax Invoice: Invoice No, Date, Name, Address,
  Description / HSN Code / Qty / Rate / Amount, TOTAL, CGST, SGST (paper bill prints
  "SCST"), G. TOTAL, amount in words, Auth. Signature. Plus weight/purity for jewellery,
  stock deduction, mistake-check, A4 print, WhatsApp click-to-chat bill with customer link.
- **Customer unique link** (`#/c/<long-secret-token>`): no login; udhaar balance,
  purchases, payments vs pending, girvi and scheme. Token must stay secret.
- **Reliability**: offline bill queue + sync with idempotency key, validation/mistake-check,
  soft delete + restore, audit trail, backup JSON download + restore import,
  phone + computer responsive, simple counter UI.
- **Database**: `database/schema.sql` for client-owned Supabase (RLS, soft delete,
  audit log, public rates view, customer-link Edge Function design note).

## Run / preview locally

```bash
cd ~/workspace/jewellery-billing
python3 -m http.server 8080
# open http://localhost:8080/
```

Demo logins (remove before production): `owner / demo123`, `staff / demo123`.
Demo data is stored in browser localStorage (`kj_db_v1`). Reset by clearing site data.

## Ownership model (agreed setup)

- **Data = client's. Code = developer's.**
- Code stays in chandan's private GitHub repo. Client gets software use, not source code.
  Put this in writing before handover (use rights, maintenance/updates by developer).
- Supabase, Cloudflare and domain are created in the **client's** name/account.
- Developer is invited as team member for setup/maintenance; no password sharing.

## Setup steps (handover)

1. **Client Gmail**: create/confirm a shop Gmail with the client, e.g. shop-name based.
   All client accounts use this email. Client keeps the password.
2. **Supabase (client account)**: sign up with shop Gmail → new project (confirm project
   name before running SQL) → SQL editor → run `database/schema.sql` → create Auth users
   (owner + staff) → add rows in `profiles` with roles → tighten RLS policies per table
   (pattern is in schema comments) → copy project URL + publishable/anon key into
   `assets/config.js`, set `supabase.enabled=true`, `demoMode=false`.
   Never put the service-role key in browser code.
3. **Customer link Edge Function**: implement `customer-account` in Supabase Edge
   Functions per schema note (token lookup server-side, return only that customer,
   rate-limit). Do not open customers/invoices tables to anon.
4. **Domain (client's name)**: client chooses name (need 2-3 options from client),
   `.in` approx. ₹750–900/year at Indian registrars (confirm live price before paying).
   Domain is client's property.
5. **Cloudflare (client account)**: connect domain, deploy this static site
   (Pages/Workers), connect developer's private GitHub repo for deploys if desired —
   client sees live site only, not code. Enable HTTPS.
6. **Google Drive backup (client's Drive)**: client authorises Drive once at handover;
   daily night backup file to client's Drive, 30-day retention. Until connected,
   use Reports → Download Backup manually. Test restore before handover.
7. **Go-live checks**: remove demo logins/data, enter real rates/stock/customers,
   test bill → print → WhatsApp → customer link → khata payment on phone + computer,
   test offline bill + sync, test backup restore, confirm GST %/HSN with client's CA.

## Egress / storage guardrails (Store Issue lesson — do not weaken)

Decision 29 Dec 2026: client goes on **Supabase** (AWS Amplify dropped —
Aadhaar verification blocker). Condition: no heavy storage/database/egress
like the Store Issue incident, where 5-minute polling fetching full entries
with base64 attachments (17.7 MB/hit, 288 hits/day) burned ~1.485 GB/day.

Built-in protections in this codebase:

- **No polling, no realtime.** Data refreshes only on user action. Alerts are
  manual click-to-chat (free); automatic WhatsApp API is a paid add-on.
- **Scoped queries only** (`assets/supabase-adapter.js`): needed columns,
  current period / one customer, every list capped at 50 rows. Largest single
  response by design ~15 KB (vs 17.7 MB per hit in the incident).
- **Photos:** compressed in browser before upload — original ~100 KB max
  (1200px), thumbnail ~25 KB (400px), `compressPhoto()` in `app.js`.
  Lists/showroom show thumbnails; original loads only on click. Storage
  uploads use `cacheControl: 31536000` (1-year browser/CDN cache), unique
  file names. Never store base64 photos in database rows.
- **Customer link:** Edge Function returns one customer only, latest
  50 bills + 50 payments, rate-limited. Light payload (~5-8 KB typical).
- **Backup:** gzip-compressed JSON (manual backup already does this;
  nightly Drive backup must too). Year-1 full backup ~8 MB raw -> ~1 MB gz.
- **PDFs** generated on demand (print), never stored per bill.

### Monthly usage estimate — one shop (20-30 bills/day)

| Use | Estimate/month |
|---|---|
| Admin + billing API (scoped, 50-row caps) | ~25 MB |
| Customer account links (~25/day) | ~6 MB |
| Showroom visitors (~50/day, thumbnails, mostly cached) | ~90 MB |
| Photo originals viewed on click | ~30 MB |
| Nightly compressed backup | ~30 MB |
| **Total egress** | **~180 MB vs 5 GB free limit (~4%)** |

Headroom: even 10x traffic stays under half the free limit. Database growth
~30 MB/year (9,000+ bills/year incl. items/indexes/audit) vs 500 MB free —
15+ years. Photo storage: 500 items x ~125 KB = ~62 MB vs 1 GB free.

### Monthly guardrail check (owner/developer, 2 minutes)

Supabase dashboard -> Usage. Healthy: egress < 500 MB/month, database
< 100 MB, storage < 200 MB. If egress crosses 2.5 GB (half the limit),
investigate before it grows — check for any new polling/full-table fetch.
Same note is shown in-app under Settings & Setup -> Usage Guardrail.

## Still needed from client

- Domain name choices (.in/.com) and in whose name (recommend owner/shop).
- Logo file (KJ) and shop/collection photos; showroom timing; testimonials if any.
- Gold/silver rate source: who updates daily, from where.
- Opening stock list (item, purity, weight, qty, rate, HSN) and customer/khata opening balances.
- Confirm: making-charge style, wastage, old-gold exchange rules, HUID practice,
  girvi interest, scheme rules, bill print size/printer, Hindi/English UI preference.
- Commercial: agreed price, advance, timeline (requirement sheet section L).

## Live wiring status (29 Dec 2026)

- Supabase project **kanhaiya-jewellers** (ref `hgpyuuvcokqksetnyntw`, Mumbai
  ap-south-1) created in the client account; `database/schema.sql` applied.
- `assets/config.js` wired to the live project (publishable key), demo off.
  Demo data only with explicit `?demo=1` in the URL.
- Real data layer in `assets/supabase-adapter.js` (PostgREST + Auth, 50-row
  caps enforced in the adapter). Admin login = Supabase Auth email/password;
  role from `profiles`. Billing/stock/khata/girvi/scheme/karigar/orders/rates
  write through to Supabase; offline bills queue on device and sync from
  Reports (idempotency via `client_offline_id`). Khata/report totals come
  from aggregate views, never full-history pulls.
- **Pending dashboard steps (browser, client account):**
  1. Run `database/02_rls_policies.sql` in SQL Editor (confirm project ref
     `hgpyuuvcokqksetnyntw` first). Until then anon rates + staff data are
     blocked by design (verified 401).
  2. Create owner Auth user `kanhaiya.jwellers.kj@gmail.com` (Authentication
     → Users → Add user, temporary password), then re-run the last block of
     `02_rls_policies.sql` to insert the owner `profiles` row. Chandan sets
     the final owner password with the client at handover — never in chat.
  3. Deploy Edge Function `customer-account` from
     `supabase/functions/customer-account/index.ts` (dashboard → Edge
     Functions → Deploy, or `supabase functions deploy customer-account`).
     It uses the auto-provided `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`.
  4. Owner logs in once and sets today's rates (Settings) so the showroom
     ticker shows real rates.
- **Remaining handover items:** domain connect LAST (chandan's decision),
  real logo/photos, shop timing, opening stock + khata balances import,
  Google Drive backup authorisation by client, owner password handover,
  staff user creation, price/advance confirmation.
