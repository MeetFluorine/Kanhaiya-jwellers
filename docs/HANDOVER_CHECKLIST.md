# Handover Checklist — Kanhaiya Jewellers

Before final handover, test and tick every item with the client:

- [ ] Every button/page: bill, print, WhatsApp, stock deduction, khata update
- [ ] Phone and computer both
- [ ] Wrong data test: empty weight, zero qty/rate, wrong HSN, over-payment — bill must stop
- [ ] Internet off test: bill saves offline, syncs later, no duplicate
- [ ] Speed: page opens in 2-3 seconds on shop internet
- [ ] Security: no data without login; staff cannot see owner-only settings/reports actions
- [ ] Backup downloaded and restore tested in front of client
- [ ] Customer link opened from WhatsApp; balance matches khata
- [ ] Daily rate update by owner; showroom ticker changes
- [ ] Demo logins/data removed; real stock/customers/rates entered
- [ ] One-page handover sheet given: shop Gmail, where to login, domain renewal date,
      software link, owner password location, support contact
- [ ] Written clarity: data is client's, code is developer's, maintenance terms,
      WhatsApp API (if chosen) is paid per message by client
- [ ] 15-minute staff training: make bill, receive khata payment, send WhatsApp bill

## Live setup checklist (29 Dec 2026)
- [x] Supabase project created in client account (kanhaiya-jewellers, Mumbai), schema applied
- [x] Site wired to live Supabase, demo mode off (`?demo=1` only)
- [ ] Run `database/02_rls_policies.sql` in SQL Editor (confirm ref hgpyuuvcokqksetnyntw)
- [ ] Create owner Auth user + owner profiles row; final password set with client
- [ ] Deploy `customer-account` Edge Function; test a real customer link
- [ ] Owner sets today's rates; showroom ticker verified
- [ ] Test bill end-to-end on live DB (create → print → WhatsApp → khata → soft-delete test data)
- [ ] Domain connect (last step, chandan's decision)
- [ ] Logo/photos/timing, opening stock + khata import, Drive backup authorisation
