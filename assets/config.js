// Kanhaiya Jewellers and Bartan Dukan — runtime configuration
// Fill these ONLY after the client-owned Supabase project is created.
// Never put a service-role key here. Browser code uses the publishable/anon key + RLS.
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
    url: "",        // e.g. https://<client-project-ref>.supabase.co
    anonKey: "",    // publishable / anon key only
    enabled: false  // set true after schema.sql + RLS + auth users are ready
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
  demoMode: true // localStorage demo until Supabase is connected; turn off for production
};
