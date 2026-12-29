// Production Supabase access pattern — scoped/light queries ONLY.
// Written after the Store Issue egress incident (5-minute polling fetching
// 17.7 MB per hit = ~95% of 1.485 GB/day). Rules that must never be broken:
//   1. NO polling, NO realtime subscriptions. Refresh only on user action.
//   2. Every list: needed columns only + .limit(50) or .range() pagination.
//   3. Never fetch full history on page load. Date-range / one-customer only.
//   4. Never select photo blobs/base64. Photos live in Supabase Storage;
//      lists use thumbnail URL, original loads only on click.
//   5. Customer link page: Edge Function only, returns ONE customer, capped.
// Largest single response by design: ~50 rows x ~300 bytes = ~15 KB.
//
// Example queries (with @supabase/supabase-js client `sb`):
//   // Public showroom rates (one tiny row):
//   sb.from('public_rates').select('rate_24k,rate_22k,rate_18k,rate_silver,rate_updated_at').single()
//   // Dashboard: today only, needed columns:
//   sb.from('invoices').select('id,invoice_no,customer_name,grand_total,amount_paid,created_at')
//     .gte('created_at', startOfTodayIST).is('deleted_at', null)
//     .order('created_at',{ascending:false}).limit(50)
//   // Dashboard KPIs: use count/head or a small aggregate RPC, never pull rows to sum in browser.
//   // Billing customer picker: search-as-you-type, max 20:
//   sb.from('customers').select('id,name,phone').ilike('name', '%'+q+'%')
//     .is('deleted_at', null).limit(20)
//   // Stock list: paginated, thumbnail URL only (no original, no blob):
//   sb.from('stock_items').select('id,sku,name,category,purity,hsn,qty,rate,gst_percent,photo_thumb_url')
//     .is('deleted_at', null).order('created_at',{ascending:false}).range(from, from+49)
//   // Khata list: paginated; balance from aggregate RPC/view, not full invoice history.
//   // One customer khata: capped latest 50:
//   sb.from('invoices').select('invoice_no,grand_total,amount_paid,created_at')
//     .eq('customer_id', customerId).is('deleted_at', null)
//     .order('created_at',{ascending:false}).limit(50)
//   // Alerts (manual open only, never on a timer): due within 7 days / low stock only:
//   sb.from('gold_schemes').select('customer_name,monthly_amount,next_due_date')
//     .eq('status','active').lte('next_due_date', in7Days).limit(50)
//   sb.from('stock_items').select('name,qty').lte('qty',2).is('deleted_at',null).limit(50)
//   // Reports: explicit date range chosen by owner, exported server-side or
//   // paginated; default view = current month summary aggregate only.
//
// Photos (Supabase Storage bucket `product-photos`):
//   - Compress in browser BEFORE upload: original <= ~100 KB (max 1200px),
//     thumbnail <= ~25 KB (max 400px). See compressPhoto() in app.js.
//   - Upload with cacheControl: '31536000' so browsers/CDN cache for 1 year;
//     file names must be unique per upload (uuid) since cached files are immutable.
//   - Showroom/collections: thumbnails only. Original only on click/zoom.
//
// Customer unique link: Edge Function `customer-account` with the token;
// returns only that customer, latest 50 bills + 50 payments, rate-limited.
// Never query customers/invoices as anon from the browser.
//
// Backup: nightly export must be gzip-compressed JSON (see Reports backup).
// Year-1 full backup ~8 MB raw -> ~1 MB gzipped; nightly = ~30 MB/month egress.
// Prefer weekly full + daily changes-only if data grows; retention 30 days.
window.KJ_SUPABASE_ADAPTER = {
  scopedQueriesOnly: true,
  polling: false,
  realtime: false,
  pageSize: 50,
  maxSingleResponseKB: 15
};
