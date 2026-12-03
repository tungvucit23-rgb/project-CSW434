import { config } from "../config.js";
import { sqlCatalogue } from "./catalogue/sql.js";
import { firestoreCatalogue } from "./catalogue/firestore.js";
import type { CatalogueRepository } from "./catalogue/types.js";
import { sqlGroups } from "./groups/sql.js";
import { firestoreGroups } from "./groups/firestore.js";
import type { GroupsRepository } from "./groups/types.js";
import { sqlCollaboration } from "./collaboration/sql.js";
import { firestoreCollaboration } from "./collaboration/firestore.js";
import { sqlWeather } from "./weather/sql.js";
import { firestoreWeather } from "./weather/firestore.js";
import { sqlPlans } from "./plans/sql.js";
import { firestorePlans } from "./plans/firestore.js";
import type { PlansRepository } from "./plans/types.js";
import { firestoreAiExecutions, sqlAiExecutions, type AiExecutionsRepository } from "./ai/executions.js";
import { firestoreProfiles, sqlProfiles, type ProfilesRepository } from "./users/profiles.js";
import type { WeatherRepository } from "./weather/types.js";
import type { CollaborationRepository } from "./collaboration/types.js";

/**
 * Repository selection by FIRESTORE_DOMAINS: `catalogue` and `core`. Default: legacy SQL.
 */
export const catalogue = (): CatalogueRepository =>
  config.firestoreDomains.has("catalogue") ? firestoreCatalogue : sqlCatalogue;

export const usesFirestore = () => config.firestoreDomains.size > 0;

/**
 * `core` = groups, collaboration, plans/voting, weather and AI audit. They share transactions
 * (a vote updates the group's current plan; editing a group stales its proposals; weather
 * alerts create proposals), so they switch to Firestore together — one cutover, no dual-write.
 * Enabled with FIRESTORE_DOMAINS=catalogue,core (needs AUTH_PROVIDER=firebase).
 */
const core = () => config.firestoreDomains.has("core");
export const usesFirestoreCore = core;
export const groups = (): GroupsRepository => (core() ? firestoreGroups : sqlGroups);
export const collaboration = (): CollaborationRepository => (core() ? firestoreCollaboration : sqlCollaboration);
export const weatherStore = (): WeatherRepository => (core() ? firestoreWeather : sqlWeather);
export const plans = (): PlansRepository => (core() ? firestorePlans : sqlPlans);
export const aiExecutions = (): AiExecutionsRepository => (core() ? firestoreAiExecutions : sqlAiExecutions);
/** User profiles follow `core`: Firestore views read names from users/{uid}. */
export const profiles = (): ProfilesRepository => (core() ? firestoreProfiles : sqlProfiles);
