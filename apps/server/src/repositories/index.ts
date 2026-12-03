import { config } from "../config.js";
import { sqlCatalogue } from "./catalogue/sql.js";
import { firestoreCatalogue } from "./catalogue/firestore.js";
import type { CatalogueRepository } from "./catalogue/types.js";
import { sqlGroups } from "./groups/sql.js";
import type { GroupsRepository } from "./groups/types.js";
import { sqlCollaboration } from "./collaboration/sql.js";
import { sqlWeather } from "./weather/sql.js";
import { sqlPlans } from "./plans/sql.js";
import type { PlansRepository } from "./plans/types.js";
import { sqlAiExecutions, type AiExecutionsRepository } from "./ai/executions.js";
import type { WeatherRepository } from "./weather/types.js";
import type { CollaborationRepository } from "./collaboration/types.js";

/**
 * Repository selection. Each domain moves to Firestore in its own PR and is enabled
 * with FIRESTORE_DOMAINS (e.g. FIRESTORE_DOMAINS=catalogue). Default: legacy SQL.
 */
export const catalogue = (): CatalogueRepository =>
  config.firestoreDomains.has("catalogue") ? firestoreCatalogue : sqlCatalogue;

export const usesFirestore = () => config.firestoreDomains.size > 0;

/**
 * Groups, collaboration and voting share transactions (a vote updates the group's current
 * plan; editing a group stales its proposals), so they switch to Firestore together as the
 * `core` domain once Backend plan stage 8 (Voting) is done — one cutover, no dual-write.
 * Until then the Firestore implementation (./groups/firestore.ts) is exercised by the
 * emulator tests only.
 */
export const groups = (): GroupsRepository => sqlGroups;
export const collaboration = (): CollaborationRepository => sqlCollaboration;
/** True once the `core` domain (groups + collaboration + voting) runs on Firestore. */
export const usesFirestoreCore = () => false;
/** Weather storage; joins the `core` switch (its alerts and notifications live under groups). */
export const weatherStore = (): WeatherRepository => sqlWeather;
/** Plans and their electorate (stage 6 commit, stage 8 voting); part of `core`. */
export const plans = (): PlansRepository => sqlPlans;
/** AI execution audit log; follows `core` (planner runs reference groups). */
export const aiExecutions = (): AiExecutionsRepository => sqlAiExecutions;
