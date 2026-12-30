// Kanhaiya Jewellers and Bartan Dukan — runtime configuration
// Client-owned Supabase project: kanhaiya-jewellers (Mumbai, ap-south-1).
// Publishable key only — safe in browser code with RLS. Never service-role.
window.KJ_CONFIG = {
  shop: {
    name: "Kanhaiya Jewellers and Bartan Dukan",
    shortName: "Kanhaiya Jewellers",
    owner: "Kanhaiya Kumar",
    address: "Jaynagar Road, Ladniya (Madhubani), Bihar",
    gstin: "10KAJPK4627L1ZH",
    whatsapp: "9546544589",
    mobile2: "9572316690",
    logoText: "KJ",
    timing: "Open daily 8 AM – 10 PM"
  },
  supabase: {
    url: "https://hgpyuuvcokqksetnyntw.supabase.co",
    anonKey: "sb_publishable_TPJKpoVINb9sR9qpq0GZUg_1vcY9LYF",
    enabled: true
  },
  // Admin login: user ID can be shop mobile OR email. Both shop numbers
  // map to the owner login email; add staff entries in users[] if needed
  // ({mobile:"98...",email:"staff@..."}). Passcode quick unlock works
  // only on the same browser: after passcodeIdleMinutes idle (or Lock)
  // only the passcode is asked; after fullLoginHours, mobile/email +
  // password is required again. New browser always needs full login.
  login: {
    ownerEmail: "kanhaiya.jwellers.kj@gmail.com",
    users: [],
    passcodeIdleMinutes: 30,
    fullLoginHours: 12
  },
  backup: {
    googleDriveEnabled: false, // connect client's Google Drive during handover
    retentionDays: 30
  },
  // Egress guardrails (Store Issue lesson): hard caps, never remove.
  limits: {
    pageSize: 50,            // max rows per list query/render
    customerHistoryLimit: 50,// max bills/payments on customer link page
    photoMaxBytes: 102400,   // ~100 KB compressed original target
    photoMaxDimension: 1200, // px, longest side
    thumbMaxBytes: 25600,    // ~25 KB thumbnail target
    thumbMaxDimension: 400,
    polling: false           // never poll; refresh only on user action
  },
  // Auto gold/silver rate: official IBJA India rate via our own Cloudflare
  // Pages Function (/api/rates, edge-cached 30 min). Browser caches 60 min
  // in localStorage, fetches only on page load — never polls, never touches
  // Supabase. Owner saving a manual rate in admin overrides for that day.
  rates: {
    auto: true,
    endpoint: "/api/rates",
    refreshMinutes: 60,
    sourceLabel: "IBJA (ibjarates.com)"
  },
  // Production: live Supabase. Demo data only with explicit ?demo=1 in URL.
  demoMode: false
};
