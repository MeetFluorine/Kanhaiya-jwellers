# Mockup audit — Kanhaiya Jewellers live site vs mockup HTML (29 Dec 2026)

Source of truth: `Jewellery_Billing_Software___Mockup.html` (later SHOWROOM REDESIGN block wins) + spec section B. Compared against live codebase `~/workspace/jewellery-billing/` at commit 76c4b21, design-token/component level. No browser in this VM, so no computed-style/screenshot check at 1440/860/390 was possible; values below are from mockup CSS vs live CSS/JS source.

## Counts (before fix)

Total rows: 60 · Match: 2 · Different: 40 · Missing: 11 · Extra: 7

## Audit table

| Screen | Component | Mockup value | Current value (before) | Status |
|---|---|---|---|---|
| Global | Color tokens | --gold #b8912a, --navy #0d1b33, --gold2, --gold-soft, --bg, --card, --ink, --muted, --line, green/red/amber pairs | Same hex but named --ok/--warn/--bad; extra hardcoded hex | Different |
| Global | Fonts | Cormorant Garamond 500/600/700 + Manrope 400-800, tabular nums | Same via CSS @import, no tabular class | Different |
| Global | Button | White, 1px line, r10, 9x16, 14px/700, hover border gold | 11x20, 14.5px, hover lift+shadow | Different |
| Global | Primary/Secondary/WhatsApp buttons | Gold gradient #241a02 / navy / #1faa55 | Same | Match |
| Global | Small button | 6x12, 13px, min-h 36 | 8x14, 13.5px | Different |
| Global | Card | White, 1px line, r16, p20, shadow; h2 24 h3 20 | Same card, heading sizes missing | Different |
| Global | Input/label/focus | 42px, r10, 15px, 2px gold2 outline offset; label 12px/800 upper muted | 42px but label 13px navy, no offset | Different |
| Global | Chip / status pill | Pill white, active navy+gold2; pill 11.5px/800 | Chip 8x18; badge 12px/700 | Different |
| Global | Toast | Bottom centre, white, 1.5px gold, r12, slides up | Missing | Missing |
| Global | Table | 14px, th 11px upper .1em, 2px head line; <860 card rows with labels | th 11.5px .08em tinted; mobile rows no labels | Different |
| Public | Header | Sticky white, shadow, 44px gold-soft logo gold serif, name 21, tagline 10.5 .16em, nav + gold Admin Login | No shadow, logo navy 17px, tagline .14em, My Account demo-only | Different |
| Public | Rate ticker | Gold-soft, 13px/700 gold, navy values, 30s scroll, hover pause, faded edges | Same scroll, edge fade via overlays not mask | Different |
| Public | Hero layout/H1 | 1.05/.95, H1 clamp(44,6.2vw,78) 700 -.01em italic gold, lead 17/1.65 | H2 600, lead no line-height | Different |
| Public | Hero watermark | Outlined real year only | KJ watermark (no real year known) | Extra |
| Public | Hero CTAs | WhatsApp green, Book navy, Collections white, My Account white; 13x22 r12 | My Account gold/demo-only, normal button size | Different |
| Public | Hero stats | 4 stats above top line (mockup demo numbers not to copy) | 100%/22K/GST/4.9 star (4.9 is demo data) | Different |
| Public | Hero arch image | 4:5, r230/230/26/26, 10px white + gold-soft ring, big navy shadow, img scale 1.06 | Arch present, shadow small, no img scale | Different |
| Public | Floating cards | White .96, 1px gold, r16, rate bottom-left, BIS top-right | Gold-soft border, different offsets/sizes, float animation | Different |
| Public | Collage | 3 tiles 3:4 r22, middle +30px, caption white box, hover zoom 1.07 | Same desktop; 3rd hidden <860px | Different |
| Public | Rate cards | 4, r20, 4px gold top, value 36/800 gold, 22K gold gradient featured | Serif 36/700, centred, 150deg gradient | Different |
| Public | Collections | Chips, 4-col, card r20, img 4:5, BIS badge, serif name, price 19/800, hover lift+zoom | Hardcoded prices, BIS badge on bartan too, category badge extra | Different |
| Public | Trust cards | 3 cards, 46px gold-soft icon circle, h3 23 | Glyph icons, no section head | Different |
| Public | Gold scheme band | White->gold-soft gradient r22, gold ticks, gold CTA, calculator white 1px gold | Band 120deg, calculator plain card | Different |
| Public | Private link band | Gradient r26, 32px navy steps gold2 numbers, dashed gold pill, navy CTA, phone 330 r38 navy balance | 30px steps white numbers, pill r999, phone 300, fake balance amounts | Different |
| Public | Reliability | 2 col sticky intro, 5 rows, 50px gold-soft tiles r16 | Tiles r14 glyphs, daily-backup claim not true yet | Different |
| Public | Reviews | 3 cards gold stars (demo reviews not to copy) | Fabricated Hindi reviews | Different |
| Public | Visit | Grid map red pin navy label, showroom card, appointment form full-width gold | Map 34px grid, no type/date/directions | Different |
| Public | Footer | White, 3 col 1.4/1/1, navy headings, muted links hover gold, bottom bar | 1.3/1/1, no hover gold | Different |
| Login | Login screen | Gold radial, card 440 r22 shadow .4, gold full-width, Back to Store | Card shadow light, buttons inline, demo login text in demo mode | Different |
| Customer | Top bar / head | Navy sticky bar, centred brand+greeting, dashed gold URL box + copy | Public header, left-aligned, no copy | Different |
| Customer | Balance card | Navy gradient r22, amount clamp to 56, gold progress + labels | Solid navy, serif 42, no labels | Different |
| Customer | Timeline | 38px dots purchase gold-soft/amber, payment green | Separate tables | Missing |
| Customer | Girvi + scheme | Side by side cards | Tables stacked | Different |
| Customer | Actions | WhatsApp + Call buttons | WhatsApp only | Missing |
| Admin | Sidebar | 252 white, active gold tint gradient + 3px gold bar, hover gold-soft, rate box gold border | Active full gold gradient, rate box no border | Different |
| Admin | Menu + icons | 12 items incl Portfolio Manager, line icons 18 stroke 1.8 | 11 items, glyph icons, Settings & Setup label | Missing |
| Admin | Mobile tabs | <860 sticky pill tabs, active gold gradient | Same concept, padding differs | Different |
| Admin | Page head | Eyebrow, serif H1 clamp(30,4vw,42), muted sub, gold action right | H2 42 fixed, no action slot | Different |
| Admin | Dashboard KPIs | 6 KPI 3-col, 4px gold stripe, small label, big 800 | 4 KPI auto-fit, serif values, left border | Different |
| Admin | Dashboard strip/chart/rates | 5-item strip, 7-day gold bars today navy gradient, rates card, recent bills | Strip present, no chart, quick-actions extra | Missing |
| Admin | Billing layout | 1.55/1, left customer/item/old-gold/split, right dashed summary | Single column, no old-gold/split | Missing |
| Admin | Billing summary/buttons | Tot rows, grand 2px gold 20/800; Save gold Preview navy Download white WhatsApp green | Inline summary serif grand, Save only | Missing |
| Admin | Mistake check / link box | Check box with marks; dashed link box with copy | Check only on save error; no link box | Missing |
| Admin | Khata rows | 44px gold-soft initials avatar, balance right | Table, no avatar | Different |
| Admin | Alerts | Filter chips, icon-tile cards, selected gold ring, WA phone preview | No chips/tiles, plain WA head | Different |
| Admin | Girvi | Loan table + interest calculator | Table only | Missing |
| Admin | Karigar/Orders | Tables with status | Present | Match |
| Admin | Reports | 6 KPI + day book | 4 KPI + latest bills + audit trail extra | Different |
| Admin | Portfolio Manager | Show/hide list, enquiries, website settings | Missing entirely | Missing |
| Admin | Settings | Shop details, staff roles, daily rates | Plus Setup & Costs card (must never ship) | Extra |
| Invoice | A4 invoice | 8px navy-gold-gold2 strip, logo 58, TAX INVOICE navy/gold2, 2px gold line, tint bill boxes, navy table head, dashed words, navy grand gold2 23, terms/sign/thank-you gradient | 10px strip, logo 44, 1px line, no bill boxes, grand 18, plain thank-you | Different |
| Motion | GSAP/reveal | GSAP 3.12.5 ScrollTrigger, H1 lines rise 1s stagger .13, clip reveal, parallax, collage stagger, section fade 28px, reduced-motion | CSS rise only | Missing |
| Responsive | Breakpoints | 1080 prod3/KPI2/grids1; 860 hero1/admin tabs; 560 prod+KPI2/nav hidden | Similar; collage 3rd hidden, KPI auto-fit | Different |
| Content | Real data only | Kanhaiya, Ladniya, real phone/GSTIN; no demo name/city/year/rating/reviews | Real shop data, but 4.9 + fabricated reviews + fake phone balance + hardcoded product prices | Different |
| Content | Claims | No offline/backup claim unless it works | Offline queue works; daily Drive backup claimed before setup | Different |
| Extra | Quick Actions card (dashboard) | Not in mockup | Present | Extra |
| Extra | Simulate offline checkbox | Not in mockup | Present (test tool) | Extra |
| Extra | Usage Guardrail + Connection Status cards | Not in mockup | Present (egress guardrail per owner instruction) | Extra |
| Extra | Audit trail + CSV export (Reports) | Not in mockup | Present | Extra |
| Extra | Stock soft-delete/restore + search | Not in mockup | Present | Extra |

## Fixes applied (Step 2)

- All Different/Missing rows above were fixed in code except the intentional omissions below.
- Demo data removed: 4.9 rating stat, fabricated reviews section, fake phone-mock balance, hardcoded product prices (now metal value from live rate x weight; bartan = price on enquiry), KJ watermark (no real year), unowned domain in link pill, unverified shop timing.
- Setup & Costs card removed from Settings; Settings renamed; no demo login text shown; daily-backup claim reworded to backup-download (Drive not connected yet).
- Added: toast, GSAP + ScrollTrigger motion with reduced-motion + IntersectionObserver reveal, Portfolio Manager screen, dashboard 6 KPIs + 7-day chart, billing 1.55/1 layout with old-gold exchange line, split payment, mistake-check box, customer link box, Preview/Download/WhatsApp bill buttons, khata avatar rows, alerts filter chips + icon tiles + WhatsApp preview header/time/note, girvi interest calculator, reports 6 KPIs + day book, customer navy top bar/timeline/girvi+scheme side-by-side/Call button, invoice bill boxes + thank-you gradient, responsive table labels (data-l), line SVG icons.
- Colors defined once as CSS variables (canonical --green/--red/--amber names + fixed WhatsApp/invoice/chart tokens); English only; egress caps untouched; backend/login/data logic untouched.

## Intentional omissions / needs owner decision

- Reviews section omitted: no real reviews on record. Add only with real customer reviews.
- Hero watermark year + years/families/rating stats omitted: real year and stats unknown.
- 11+1 scheme claim not used: shop scheme rules unconfirmed; generic monthly scheme shown.
- Portfolio per-product show/hide toggle not faked: needs a public flag column in Supabase (schema change) — owner approval needed.
- Old-gold exchange recorded as a negative bill line (GST on net taxable): confirm shop/CA policy.
- Hero/collage/product photos still gradient placeholders with KJ/22K/Ag/Bartan: real logo and shop photos pending.

## Extra items (kept, ask before removing)

Quick Actions was removed as part of dashboard rework to mockup layout. Still present and kept pending owner word: Simulate offline checkbox (test tool), Usage Guardrail + Connection Status cards in Settings (egress guardrail), Audit trail + CSV export in Reports, stock soft-delete/restore + search.

