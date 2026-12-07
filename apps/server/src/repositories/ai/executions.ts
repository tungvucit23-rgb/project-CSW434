import { createHash } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { db } from "../../db.js";
import { json } from "../../utils.js";
import { col, SCHEMA_VERSION } from "../firestore/common.js";

/**
 * Audit record of one AI attempt (Backend plan stage 6, DB plan §18). Holds sanitized
 * input facts, the validated or rejected output and redacted reason codes; never network
 * error text, request URLs or keys. Not exposed through the API.
 */
export type AiExecution = {
  id: string;
  groupId: string | null;
  userId: string | null;
  task: "INITIAL" | "RAIN_CHANGE" | "DISCOVERY";
  model: string | null;
  promptVersion: string;
  inputFacts: unknown;
  provider?: string;
  ai?: import('../../ai-provider.js').AiEvidence;
  output: unknown | null;
  validationErrors: string[];
  attemptNo: number;
  status: "VALID" | "INVALID";
  engine: "LLM" | "RULE_BASED";
  demoRunId: string | null;
};
export interface AiExecutionsRepository {
  readonly kind: "sql" | "firestore";
  record(run: AiExecution): Promise<void>;
}

export const sqlAiExecutions: AiExecutionsRepository = {
  kind: "sql",
  /** The legacy llm_runs table needs a group: personal discovery runs are only kept in the new schema. */
  async record(r) {
    if (!r.groupId || r.task === "DISCOVERY") return;
    await db.query(
      `INSERT INTO llm_runs(id,group_id,task,model,prompt_version,input_json,output_json,validation_errors,attempt_no,status,demo_run_id)
       VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9,$10,$11)`,
      [r.id, r.groupId, r.task, r.model, r.promptVersion, json(r.inputFacts), r.output == null ? null : json(r.output), json(r.validationErrors), r.attemptNo, r.status, r.demoRunId],
    );
  },
};

/** Inputs above this size keep only their checksum (document limit 1 MiB; no archive storage yet). */
export const AI_PAYLOAD_BUDGET = 400_000;
/** JSON round-trip: drops undefined and functions, turns Dates into strings (Firestore-safe). */
const plain = (v: unknown) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
function bounded(value: unknown) {
  const text = JSON.stringify(value ?? null);
  if (Buffer.byteLength(text) <= AI_PAYLOAD_BUDGET) return plain(value);
  return { omitted: true, bytes: Buffer.byteLength(text), sha256: createHash("sha256").update(text).digest("hex") };
}

export const firestoreAiExecutions: AiExecutionsRepository = {
  kind: "firestore",
  async record(r) {
    await col("aiExecutions").doc(r.id).create({
      groupId: r.groupId,
      userId: r.userId,
      task: r.task,
      model: r.model,
      provider: r.provider ?? null,
      ...(r.ai ? {ai:r.ai} : {}),
      promptVersion: r.promptVersion,
      inputFacts: bounded(r.inputFacts),
      output: r.output == null ? null : bounded(r.output),
      validationErrors: r.validationErrors.map((e) => String(e).slice(0, 1000)),
      attemptNo: r.attemptNo,
      status: r.status,
      engine: r.engine,
      demoRunId: r.demoRunId,
      createdAt: Timestamp.now(),
      schemaVersion: SCHEMA_VERSION,
    });
  },
};
