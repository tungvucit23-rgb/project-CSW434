# Three-device speaker cues

Keep the controller in Presenter mode. Each scene stops after its business checks finish. Explain the visible result, then press Next Scene. The ten scene budgets total seven minutes; hardware and provider response times remain variable. These cues describe intended behavior; runtime evidence decides acceptance.

| Scene | Target | Short English cue |
|---|---:|---|
| 01 — Authentication | 20 s | “These are three independent users: Minh Anh, Hoàng Nam, and Thảo Vy. Each device has its own Firebase UID and login session, connected to our shared backend.” |
| 02 — Discovery | 40 s | “The owner sees eighty destinations in Da Lat. Nam searches for nature in Vietnamese, while Vy searches for cafés. All three devices use the same catalogue stored in Firestore.” |
| 03 — Group | 45 s | “Minh Anh creates a trip with a valid date and a budget of five hundred thousand dong per person. Nam and Vy accept separate invitations and save their preferences. The group now has exactly three members.” |
| 04 — Wishlist | 45 s | “The owner keeps this wishlist open. Nam adds Xuan Huong Lake and a Vietnamese comment. Vy adds Lam Dong Museum as an indoor option. Their contributions appear here without a manual refresh.” |
| 05 — Real AI | 90 s | “Only the owner calls AI Discovery and the itinerary planner. The model ranks real destination IDs and proposes structured schedules using our trip constraints. The backend validates the output. Please check the displayed provider; RULE_BASED means fallback, not a successful real AI request.” |
| 06 — Voting | 30 s | “All three users are looking at the same proposal. Nam votes no and Vy votes yes. The owner sees one yes, one no, and one pending vote. This is not approved yet.” |
| 07 — Approval | 30 s | “The owner now votes yes. Two of three votes form a majority, so the backend automatically applies this itinerary. We can see its timeline, its map, and the approval notification on separate devices.” |
| 08 — Rain | 45 s | “This rain scenario is clearly labelled DEMO. Members receive the weather alert, and the owner gets a proposal with an indoor alternative. It still needs a vote; the approved itinerary stays unchanged.” |
| 09 — Persistence | 60 s | “Nam creates a personal itinerary, adds a destination, changes the order, and saves revision two. We close and reopen the application, then read the same itinerary from Firestore. The group itinerary is unaffected.” |
| 10 — Showcase | 15 s | “The three devices now show the same approved trip: the group overview, the official map, and the two-to-one voting result. We preserve screenshots, logs, and a database snapshot for verification.” |

If AI falls back: “The provider is unavailable in this run. The application continues safely with a labelled rule-based fallback. We are not claiming real AI verification for this run.”

If a scene fails: “We will pause here and inspect the saved state before retrying. A skipped scene is not recorded as passed.”
