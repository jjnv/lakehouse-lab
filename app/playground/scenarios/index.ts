import type { LocalizedScenario } from "../domain/types";
import { autoLoaderSchemaDrift } from "./auto-loader-schema-drift";
import { broadcastScd2Fanout } from "./broadcast-scd2-fanout";
import { cdcSequenceTies } from "./cdc-sequence-ties";
import { dataSkewJoin } from "./data-skew";
import { expectationsSilentDrop } from "./expectations-silent-drop";
import { finopsIdleAllPurpose } from "./finops-idle-all-purpose";
import { jobOverlapConcurrency } from "./job-overlap-concurrency";
import { kafkaHotPartition } from "./kafka-hot-partition";
import { mergeNotIdempotent } from "./merge-not-idempotent";
import { orchestrationRetryEffects } from "./orchestration-retry";
import { piiCtasMaskBypass } from "./pii-ctas-mask-bypass";
import { sqlWarehouseQueue } from "./sql-warehouse-queue";
import { streamingStateGrowth } from "./streaming-state-growth";
import { ucPermissionsRunAs } from "./uc-permissions";

/** Versión del catálogo de escenarios. Cambia cuando se añaden o modifican escenarios. */
export const PLAYGROUND_CATALOG_VERSION = "playground-2026.11.1";

/** Ordenado por área (del dato que entra al dato que se sirve) y, dentro de cada área, por dificultad. */
export const PLAYGROUND_SCENARIOS: readonly LocalizedScenario[] = [
  autoLoaderSchemaDrift,
  kafkaHotPartition,
  streamingStateGrowth,
  cdcSequenceTies,
  mergeNotIdempotent,
  expectationsSilentDrop,
  sqlWarehouseQueue,
  dataSkewJoin,
  broadcastScd2Fanout,
  finopsIdleAllPurpose,
  ucPermissionsRunAs,
  piiCtasMaskBypass,
  orchestrationRetryEffects,
  jobOverlapConcurrency,
];

export function scenarioById(id: string): LocalizedScenario | undefined {
  return PLAYGROUND_SCENARIOS.find((scenario) => scenario.definition.id === id);
}
