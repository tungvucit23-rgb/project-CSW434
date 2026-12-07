# Real AI acceptance — 7 December 2026

Status: REAL AI VERIFIED for Discovery and Planner on the local API and one LDPlayer. Five-device Presenter acceptance remains BLOCKED pending the automation source.

Provider: GEMINI. Configured and returned model: gemini-3.5-flash-lite. The authenticated models endpoint listed this model. Source integration also retains OPENAI and explicit RULE_BASED. Server-only settings are in apps/server/.env.ai.local (ignored); the tracked template is apps/server/.env.ai.local.example. No key is included here.

Clone-readable evidence: [sanitized API run records and native approval](REAL_AI_RESULTS.json), [native Discovery capture](../report/assets/screenshots/23_recommendationsResult.png), [native Planner capture](../report/assets/screenshots/30_itineraryMap.png), [approved Gemini proposal](../report/assets/screenshots/40_vote.png). Complete local logs remain under ignored artifacts/ai.

## Executed evidence

- Real Discovery requests passed for nature, food/cafes, low and high budgets, mixed group preferences and simulated rain/indoor inputs. The model selects/ranks grounded IDs and explanation facts. Weather is still labelled DEMO when simulated.
- Native Android Discovery displayed GEMINI, the model name, 4481 ms and three members' aggregated preferences on the release APK. Screenshot: artifacts/demo/native/ai-discovery-result.png.
- Actual group and personal Planner requests persisted valid model-chosen schedules in Firestore on a two-place wishlist. Latest targeted run: group 3506 ms server execution, personal 1609 ms. See artifacts/ai/planner-options.log. These are real model calls, not provider doubles.
- Final native Discovery displayed GEMINI and 4569 ms. Final native Planner generated a valid two-stop proposal in 2117 ms: dalat-03 followed by dalat-01. Screenshots: artifacts/ai/emulator-5554-discovery.png and artifacts/ai/emulator-5554-planner.png.
- That same native-generated Gemini proposal was approved with two YES votes out of three: leader on LDPlayer and a member in an independent browser. Firestore readback confirmed APPROVED and the matching official plan ID. See artifacts/ai/approval.json and artifacts/demo/native/ai-approved.png. Earlier failed proposals remain recorded as stale fallback attempts.
- A real Google rejection with intentionally invalid fixture credentials produced HTTP 400 internally and a successful, labelled RULE_BASED API result. See artifacts/ai/provider-failure.json. Actual 503, 429 and timeout failures were also observed during the rejected Gemini 3.8 trial.
- Earlier model answers failed summary, timing, weather-fact interval or approved explanation rules. They were not accepted as model successes. In particular, six-place and earlier native group trials fell back. Visit options and concrete repair feedback were added without changing the business validator. A successful small-wishlist trial is not a claim that every future generation succeeds.

## Regression evidence

The final complete sequential run (`artifacts/ai/acceptance-complete.log`, timestamped real-acceptance JSON) recorded seven of eight real generations as valid; food received Gemini 3.5 HTTP 503 and correctly fell back. Its aggregate remains BLOCKED for an all-pass matrix. Food had genuinely passed earlier. Valid late-window requests separately returned empty Discovery candidates and Planner HTTP 422 / NO_FEASIBLE_PLAN. The earlier HTTP 400 caused by an out-of-schema start hour is retained as historical request-validation evidence, not business-infeasibility proof.

| Latest complete-run case | Result | Server execution |
|---|---|---|
| Nature | GEMINI / VALID | 2719 ms |
| Food | RULE_BASED after HTTP 503; earlier real Gemini PASS | 4589 ms fallback; earlier 3593 ms |
| Low budget | GEMINI / VALID | 2823 ms |
| High budget | GEMINI / VALID | 3196 ms |
| Mixed preferences | GEMINI / VALID | 3252 ms |
| Rain / indoor | GEMINI / VALID, simulated weather | 2219 ms |
| Group Planner | GEMINI / VALID | 1630 ms |
| Personal Planner | GEMINI / VALID | 1514 ms |
| Infeasible Discovery | HTTP 200, zero candidates, no model call | 2 ms |
| Infeasible Planner | HTTP 422, NO_FEASIBLE_PLAN | Not a model success |

112 server unit tests and 87 mobile tests passed. Firestore 48 and Firebase Auth 8 passed on dedicated test emulators: 255 unit/emulator passes total. Four existing OpenAI and eight Discovery HTTP contract tests passed with explicitly labelled local doubles. TypeScript passed for both workspaces. These offline/contract tests do not count as real AI calls. The SQL/Firestore parity fixture now copies the same plan's AI metadata instead of comparing unlike proposals.

## Acceptance boundary

The full real-provider matrix retains case-level results in artifacts/ai. Safe-empty/rejected infeasible inputs are not counted as model generations. Group generation is leader-only, shared pending operations prevent duplicate clicks, and provider concurrency defaults to one per backend process. Members receive persisted plans and Socket.IO events rather than generating plans themselves.

Five-device automation/Presenter Mode source has not been supplied; the user will provide its path later. No five-device success is claimed. Native Discovery, native Planner and follow-up cross-client approval are verified in the scope above. Case evidence spans several real runs; the earlier full-matrix run retained a group fallback and was not retroactively relabelled as an all-pass run. Successful two-place schedules do not establish six-place reliability or production readiness.
