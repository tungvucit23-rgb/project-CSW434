# DEMO_RICH — isolated rich demonstration

Continues `release/final-sprint` from `f2f3a3c`. The accepted baseline kit remains at `artifacts/demo-presentation/`; its export, APK, report and three-device checkpoint were copied to `artifacts/demo-rich/backup-f2f3a3c/`. Live emulator export was initially unavailable because the services were stopped. The latest existing export was copied before starting the isolated rich runtime. Three LDPlayer configuration files and fresh native UI checkpoints were also saved. No production data is used.

## Start and restore

Run `START_DEMO_RICH.bat` from the repository root. It selects `DEMO_DATASET=DEMO_RICH`, initializes separate storage, starts the emulator, verifies the fixtures and prepares exactly the three existing presentation devices. It does not cast votes, replace an approved itinerary or automatically begin a presentation.

The two datasets share the APK's loopback ports and therefore run one at a time. Stop the baseline services before starting rich. `STOP_DEMO_RICH.bat` exports the rich data before stopping its services. The existing baseline startup scripts then restore their own export. The baseline remains the default; no automatic promotion occurs. Keep both kits and their exports.

Rich runtime: `artifacts/demo-rich/runtime/`. Rich controller state, APK and native captures: `artifacts/demo-rich/presentation/`. The APK is unchanged because the changes are backend, data and rehearsal changes. It retains the accepted fingerprint. The actual Auth export/import preserved accounts and data but invalidated native refresh sessions after reopening; all three users were signed in again through the real APK UI and their UIDs verified. No sessions were injected.

For a deliberate new rehearsal, run `RESET_DEMO_RICH.bat` while rich services are running and the previous checkpoint is COMPLETE. It exports data, archives the checkpoint, creates a fresh three-member fixture with eleven prepared wishlist entries, and retains previous groups. It copies no plans or ballots and marks the new AI acceptance NOT_RUN/BLOCKED. A unique guarded run key prevents replaying a dispatched reset. `prepare-next.py --dry-run` validates the scope without changing the accepted fixture. Then run `scripts/demo-rich/rehearse.py` for the next ten scenes.

`scripts/demo-rich/rehearse.py` runs the ten existing native scenes in AUTO mode with a 450-second target. It refuses to overwrite a previous checkpoint. A diagnostic run with recovered failures is archived under `presentation/runs/diagnostic-rich/`; the final uninterrupted run is recorded separately. Do not re-run contributions or votes against a completed scenario. Inspect the persisted checkpoint first. `new-scenario.mts` creates a fresh fixture without copying any plans or votes, retains the old group, and refuses to create it twice.

## Fixture scope and truthfulness

The rich account set contains thirty distinct Auth Emulator identities and Firestore profiles, including the three original presentation accounts. Extra baseline accounts are preserved and counted separately in `acceptance.json`. Application-owned coloured initial avatars avoid third-party portraits. Community names are explicitly synthetic.

The established product supports **private group feedback**, not public ratings. The community fixture has 27 synthetic raters; the owner also belongs to that labelled fixture for inspection. The main trip always has exactly Minh Anh, Hoàng Nam and Thảo Vy. Community ratings never leak into that trip. Each `(group, place, user)` has one rating. Existing comment entities are reused. Synthetic text has DEMO prefixes and describes preferences or verification needs, not invented first-hand visits.

The corpus includes the retained diagnostic rich groups as well as the current main group. Read final counts from `artifacts/demo-rich/acceptance.json`. The final main scenario starts with eleven prepared wishlist entries and fifteen comments; live UI adds three destinations and one contextual comment. Prepared membership and preferences are labelled in scene 03 and are not described as live group creation. Contributions end at four owner, five Member A and five Member B destinations. Twenty excess synthetic community comments were soft-deleted through the existing author-checked business logic; their records and audit history remain, and the thirty-comment pagination fixture is intact. Final comment counts refer to active visible comments. Ratings from diagnostic groups are retained; the final main group does not inherit their scores.

Catalogue coverage stays at eighty Da Lat and forty Vung Tau destinations; fifteen retired Da Lat records remain in storage for historical references. The main scenario uses sourced Da Lat IDs only, excluding all seventeen unmatched Vung Tau markers. `catalogue-audit.json` records actual DTOs, images, descriptions and missing visitor information. Travel remains a labelled Haversine estimate, not road navigation. Ratings and distributions are calculated from stored votes, not UI constants.

Crazy House adult admission and opening hours were checked against its [official sightseeing page](https://crazyhouse.vn/tham-quan) on 8 December 2026. The admission condition is visitors at least 1.4 metres tall; it is not a total trip cost. Museum hours remain unknown because the [contact page](https://baotanglamdong.com.vn/contact) and [ticket page](https://baotanglamdong.com.vn/tickets) conflict. Zero values in that booking form are not treated as verified free admission. Enrichment is stored separately from refreshable seed fields and retained across seed refreshes.

Three actual archival photos (Hồ Xuân Hương, Ga Đà Lạt and Crazy House) have checked Wikimedia source pages and CC licences. Attribution and licence URLs are visible in destination descriptions. Exact original JPEG bytes are cached under `artifacts/demo-rich/photos/` and served only by the isolated rich emulator configuration; real 200/304 responses and byte hashes are recorded in `media-verification.json`. This avoids an external photo request during presentation. Other missing photos remain unknown. The data-quality marker protects these operator-enriched records from catalogue refreshes.

## Ten scenes, 7–8 minute target

1. Authenticate the three independent presentation identities.
2. Search/filter on all devices; inspect sourced places and the separately labelled community review fixture.
3. Inspect the prepared main group, three members and distinct saved preferences.
4. Show eleven prepared entries; each device adds one new destination through the UI. Observe member contributions on the owner's unchanged wishlist and send a live comment.
5. Only the owner runs Discovery and three Planner requests sequentially. Compare Nature and Sightseeing, Food and Cultural Experience, and Balanced Group Itinerary. The model chooses stops and schedules; aim for five to seven when feasible. The existing comparison UI displays two versions at a time, while history contains all three alternatives.
6. Hoàng Nam votes NO; Thảo Vy votes YES.
7. Minh Anh votes YES last; backend applies the two-of-three majority.
8. Trigger labelled DEMO rain; inspect the pending indoor adaptation without applying it.
9. Hoàng Nam creates, edits/reorders, saves revision two, reopens the app and reads the same itinerary. His prepared personal samples remain available.
10. Retain three open apps on dashboard, official route map and voting result.

## AI resilience and evidence

The configured `gemini-3.5-flash-lite` model was checked through authenticated provider metadata and actual inference. `provider-health.mts` saves sanitized diagnostics and never treats a small health response as Discovery/Planner acceptance. Current official [retry guidance](https://ai.google.dev/gemini-api/docs/troubleshooting) recommends bounded exponential backoff with jitter for transient failures; [model metadata](https://ai.google.dev/api/models) identifies supported generation methods.

Provider requests have at most three transport attempts, exponential backoff with jitter, a shared deadline and the existing concurrency limit of one. Permanent errors are not retried. An optional `GEMINI_FALLBACK_MODEL` is used only when its authenticated metadata advertises `generateContent`, within the same deadline. It is blank by default. RULE_BASED remains the explicit final fallback. A successful request records the actual returned model, request ID, status, timing, token usage and transport attempts; alternate-model evidence also retains preceding primary attempts.

Discovery now includes the persisted group wishlist along with preferences, budget, date, trip window and weather facts. Its cache includes the resulting wishlist and sourced visitor enrichment. The Balanced Planner request receives all fourteen wishlist candidates. Its response schema restricts destination IDs and neutral factual explanations; numeric visit options guide the model, and the unchanged validator checks the combined travel, opening windows, costs and weather. Time failures return exact rejected-visit constraints for the existing bounded repair attempt. Rich proposals and their explicit rule fallback are capped at seven stops. No provider architecture, majority rule or frontend layout is replaced.

Only native evidence of valid model results used by **both** workflows permits `REAL_AI_VERIFIED`: Discovery and the selected Planner itinerary must be genuine validated model output. This is feature acceptance, not a claim that every alternative came from AI. In the final run, B/C are Gemini and the selected C has five stops; A retains RULE_BASED after model validation failed. Scene 05 remains FALLBACK and no source label is changed. The original stricter report requiring all alternatives to be real AI is preserved as `presentation/acceptance-policy-before.json`. Controlled 503 tests demonstrate recovery policy, not a guarantee that Google will remain available. Native Discovery also records actual 503→200 recovery with valid output. No key, quota or outage cause is inferred from HTTP 503 alone.

## Verification and artifacts

- `acceptance.json`: actual counts, models, scene results, timing, APK digest and acceptance limits.
- `rating-verification-final.json`: independent per-group sum/count/average checks and corpus star distribution.
- `api-verification.json`: real emulator login, group isolation, personal samples and 20/10 comment pagination without overlap.
- `ui-pagination.json`: actual native older-comments control and first fixture comment observed after loading the older page.
- `media-verification.json`, `photo-provenance.json`: real licensed photo byte/cache checks and source attribution.
- `performance.json`: raw interleaved API timings for retained baseline and rich fixtures; first round excluded. This is not a controlled before/after native FPS or production-load measurement.
- `server-regression-final.log`, `targeted-regression-final.log`, `firestore-regression-final.log`, `provider-regression.log`, `controller-regression-final.log`, `typecheck-final.log`: scoped verification.
- `presentation/reset-safety-runtime.json`: actual reset on a disposable copy, source retained.
- `presentation/data-restore-runtime.json`: actual Auth/Firestore export/import readback of group, plans, votes and personal revision.
- `presentation/captures/` and `report-captures.json`: original APK screenshots. No generated interface images.

The academic report stays in the established `docs/report/` LaTeX workflow. Its formatter enforces twenty to thirty pages, preserves the SportHub typography and grids, and retains lecturer/submission placeholders for the user to fill. Native screenshots and measured evidence replace relevant historical captures; unrelated captures remain labelled historical. Cloud deployment and Firebase Performance Console acceptance remain outside this work.
