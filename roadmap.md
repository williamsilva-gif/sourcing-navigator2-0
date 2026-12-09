# Rate Audit
- [x] Honest "Verificar conexão": synchronous diagnosis (no fake queue/PENDING), sanitized URLs, temp-link rejection, edit keeps credential, tenant-scoped connection writes, Booking.com blocked for campaigns. Real login test still needs a login-only adapter + dedicated job type (docs/rate-loading/connection-test.md).

# Raio & Proximidade
- [x] Isolated TA-master fixed-pair DRIVE/WALK diagnostic: authenticated two-call action, sanitized per-mode responses and Maps links implemented; 265 tests, scoped lint and automatic build passed, authenticated desktop/mobile control visibility verified. Live Google remains unverified: user must click once on an authorized preview; no diagnostic calls or job writes performed.
- [x] Updated 631-office primary source: mapped temporary full XLSX/CSV import (optional hotels), replace not merge historical sources; 251 tests/scoped lint/build passed, authenticated synthetic 631 + real 393 UI/export/reload verified. Actual updated office file awaits user upload; no writes, Google or publication.
- [x] Cruzamento 10 km: isolated read-only completed sheet sources, optional temporary supplements, all pairs/global nearest and four-sheet Excel; authenticated 393×666 QA yielded 17,045 pairs (388/603 apt), reload/download/synthetic supplement verified; 247 tests and scoped lint/build passed. Full lint has preexisting issues; no Google, legacy writes or publishing.
- [x] New-file blank-coordinate reprocessing: scored Google candidates, bounded office/store POI/postal fallback, lossless CSV enrichment; 235 tests, scoped lint/build OK, authenticated synthetic import/export/reload checked. No Google calls, historical writes or publication; full lint has preexisting issues.
- [x] Sheet batch row-error isolation, bounded retries, atomic completion/reload normalization and one-click final export; authenticated 393-row job normalized without Google calls, rows/counters/original preserved and historical partial job unchanged.
- [x] Sheet-only missing hotel CEP exception: strict unique Places validation; 90 tests, lint/build OK and authenticated preview/read-only Hilton QA. Historical review retained because full Places/search evidence is not saved; zero new Google calls or legacy changes.
- [x] Independent spreadsheet geolocation: TA/tenant jobs and private originals, confirmed XLSX/CSV mapping, bounded explicit-start Google batches, partial exports; 64 tests/scoped lint/automatic build OK, authenticated synthetic upload/export/filter/pause/reopen and mobile QA. Live Maps remains unverified; no real batch or publication.
- [ ] Catalog-first coordinates: conservative address/city/geographic matching, persistent authenticated batches, candidate review/audit, counters/exports and real-job UI QA.
- [x] Real Claro continuation: SELECT and authenticated read-only reopen verified 397/666/135/28, paused 0/1198; establishment fallback/provenance, city RN, full-state UF bug and retry monitoring implemented; 33 tests/lint passed. TA master/staff confirmed in existing SQL helper; no migration needed.
- [x] Isolated tenant-scoped schema, authenticated batch/checkpoints and conservative geocoding implemented.
- [x] XLSX/CSV mapping, dashboard, comparisons, inverse ranking and Excel export implemented; synthetic authenticated import/filter/export/reopen checked.
- [x] Synthetic rule tests, authenticated UI verification and documented live Google limitations.
- [ ] Live Google geocoding/Place/Routes and full 397 processing — blocked by sandbox live-Maps prohibition; real entities now imported directly into database, originals not archived in storage.

# Tax Impact Check — Phase 1
- [x] Definitive Deloitte original-analysis QA: totals/Comfort/matching/export/reopen verified; missing-volume export zero corrected. Comfort has no volume base; projection tested on covered program. Existing core lint issues documented.
- [x] Final QA: verified latest real monthly volume totals, dynamic provenance UI/exports and preserved unknown mix.
- [x] Final QA: authenticated Atlantica/Quality filters, downloads/reopen, focused tests and precise documentation.
- [x] v1.1 per-night tax hypotheses, objective negotiation rules and persisted analysis assumptions.
- [x] Historical XLSX/CSV volume import, weighted ADR, seasonality/projection and explicit mix; synthetic 13,279-row upload saved under TA only.
- [x] Daily official-source fetch/cache and database lease; browser cannot forge verified status. Live TCU not validated; Senate definitive rate not confirmed, safe warning preserved.
- [x] Filtered PDF/Excel downloads exercised authenticated, original comparison reopened and assumptions persisted.
- [x] Focused tests, lint and automated build signal; actual scope and limitations in docs/tax-impact-v11.md.
- [x] Real Deloitte monthly aggregate analytics validation; original byte/upload provenance still unavailable.
- [ ] Definitive Senate resolution verification — blocked: applicable published resolution not confirmed; UI/export remain unverified.
- [x] Isolated tenant/TA-authorized schema and private originals.
- [x] XLSX sheet/header detection, explicit mapping, previews and validation.
- [x] Deterministic matching/comparison and immutable saved revisions.
- [x] Dedicated navigation, tenant-scoped analysis list and filtered results.
- [x] Unit/security tests and authenticated end-to-end preview check.
- [x] Report actual capabilities and remaining tax/export work; do not publish.- [x] QA/regressão Fase 1: fixture Deloitte 2026 (valores reais transcritos), correções de parser/status, aviso de mesmo ano; 89/89 testes, tsgo e build OK.
- [x] Demo real E2E: análise "DEMO SIMULADA — Deloitte 2026 vs 2027" (f09b2fae) no tenant Deloitte, 2 uploads reais 472+472, revisão v1 (331488b9): 466 matched, 6 novos, 6 removidos, Arco-Íris 400→448 (+12%). Fix TIC: seletores baseline/proposta auto-preenchem após salvar importação.
- [x] Demo E2E no tenant Travel Academy: análise "DEMO Deloitte | 2026 vs 2027 | SIMULAÇÃO" (1f016230), 2 XLSX 100% simulados gerados no ambiente, 472+472 linhas, revisão v1 (28433258): 466 matched, 6 novos, 6 removidos, 411 comparáveis single, 29 flutuantes, Arco-Íris 400→448 (+12%). Verificado na UI com filtros.

# Rate Audit
- [x] QA 09/12/2026: worker preserves observed offer (RATE_NOT_FOUND vs HOTEL_NOT_FOUND), fail-safe comparator, Infotravel no invented basis/code; vitest 282/282, worker node --test 15/15, typecheck OK. See docs/rate-loading/QA-2026-12-09.md.
- [x] UX /implementacao 09/12/2026: AppShell (menu, header, mobile menu), TA Central Rate Audit with in-page client picker, action-oriented client dashboard ("Sem dados", coverage = verified/eligible), portal form defaults generic-obt + empty URL.
- [ ] Real Infotravel POC — blocked: external browser worker, OBT URL/SSO, authorized credentials, MFA/CAPTCHA, on-portal field validation.
- [ ] Public-vs-corporate distinction when contract has no rate code/plan.

# Admin
- [x] Persistência de Módulos/Funcionalidades: Workspace TA salvo por usuário, hidratação do contexto ativo/editado, bloqueio durante carga, rollback com aviso; 17 testes novos, verificado na prévia do draft (ligar Implementação → reload mantém).
