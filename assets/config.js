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
    timing: "10:00 AM - 8:00 PM (confirm with client)"
  },
  supabase: {
    url: "https://hgpyuuvcokqksetnyntw.supabase.co",
    anonKey: "sb_publishable_TPJKpoVINb9sR9qpq0GZUg_1vcY9LYF",
    enabled: true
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
  // Production: live Supabase. Demo data only with explicit ?demo=1 in URL.
  demoMode: false
};
