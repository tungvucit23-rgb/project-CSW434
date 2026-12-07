# Real AI setup and acceptance

Backend providers: `OPENAI`, `GEMINI`, `RULE_BASED`. Copy `apps/server/.env.ai.local.example` to `apps/server/.env.ai.local` and set the selected provider's key locally. The secret file is ignored by Git. Process environment overrides the file. Do not use EXPO_PUBLIC variables for provider keys. START_DEMO now reads this server-only file; stop/save the managed demo before restarting to reload it. Existing automation endpoints and the legacy LLM/RULE_BASED engine enum remain compatible.

Candidate model: `gemini-3.5-flash-lite`. Official model documentation and pricing were checked on 7 December 2026. Account-specific model listing and generation are separate checks. Run `node scripts/ai-preflight.mjs` from root: output contains names/status only, never the key. Model listing does not prove remaining free quota. Official documentation: https://aistudio.google.com/docs/models/gemini-3.5-flash-lite ; https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite ; https://aistudio.google.com/api-reference/generate-content .

Both workflows call the selected model with structured JSON output. Discovery asks the model to choose and rank database IDs and select grounded explanation facts. Planner asks it to choose destinations, order and visit times using source constraints and weather facts. Individually feasible visit options are provided, rather than a prebuilt complete schedule; the model selects and combines them subject to travel gaps. Local-minute annotations remove UTC ambiguity. The model receives a rejected candidate and concrete constraints for one repair attempt. No rejected JSON is relabelled as model success. The existing business validators still check IDs, cost, windows, travel, overlapping weather, fact references and explanation claims.

At most two attempts, each at most AI_TIMEOUT_MS (default 25 seconds; capped at 30), with 500 ms bounded retry delay. Global per-process model concurrency defaults to one. Duplicate planner requests for the same actor/input share a pending operation. Only leaders can generate group proposals. Other members receive persisted proposals and Socket.IO updates; they need not call AI. Metadata `ai` records provider, actual response model when returned, elapsed time, validation outcome and a sanitized provider status. The legacy engine remains LLM for valid model output; the mobile UI uses ai.provider to display GEMINI or OPENAI. Fallback is explicitly RULE_BASED.

## Commands

- `node scripts/ai-preflight.mjs`: authenticated model listing, no generation claim.
- `node scripts/ai-acceptance.mjs`: real provider journeys on isolated API port 4022 and a temporary group. Requires running demo Auth/Firestore. Calls are sequential with 12-second spacing. It cleans up its own group. A small saved personal test itinerary is retained as business persistence evidence.
- `node scripts/ai-acceptance.mjs --planner-only`: narrower group/personal acceptance. Its report remains BLOCKED for the full matrix because other scenarios were not run.
- `node scripts/ai-acceptance.mjs --infeasible-only`: valid late-window Discovery and Planner requests; checks safe empty results and NO_FEASIBLE_PLAN rejection, not just invalid request syntax.
- `node scripts/ai-failure-check.mjs`: actual Google rejection using an intentionally invalid fixture credential in a separate port 4023 process; confirms labelled fallback. Does not modify the real key.
- `node scripts/ai-android-data.mjs`: prepares the separate AI Gemini Demo group with two sourced wishlist places; keeps existing groups.
- `node scripts/ai-scene-check.mjs`: reads persisted metadata for native-created plans.

Artifacts go under artifacts/ai and are ignored. Offline unit/HTTP-double tests verify adapters and fallback but must never count as live model acceptance. Run regression with AI_PROVIDER=RULE_BASED to avoid spending provider quota; use AI_PROVIDER=OPENAI explicitly for the existing local OpenAI contract harness.

## Presenter integration boundary

The five-device Presenter Mode script has not been supplied in this workspace. Keep its selectors and API contracts intact. When it becomes available, only the leader scene should trigger Planner, await a non-busy state and check `ai.provider` plus `ai.validation=VALID`; members await the proposal event and then vote. Never mark a fallback as a real-AI scene success. The two-attempt server limit bounds loading; cancellation/error branches should continue with an explicitly labelled fallback or pause the scene for the presenter.

Earlier mixed/six-place model responses failed timing, weather-interval or explanation checks and correctly fell back. Gemini 3.8 Flash returned actual 503, 429 and timeouts in this account's trial and is not selected. A listed model is not a reliability guarantee. Do not claim five-device acceptance or REAL AI VERIFIED solely from the narrower API run.
