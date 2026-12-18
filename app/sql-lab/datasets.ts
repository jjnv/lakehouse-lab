/**
 * Datasets sintéticos y deterministas del SQL Lab. No proceden de ningún
 * sistema real: están diseñados para practicar problemas típicos de
 * ingeniería de datos (huérfanos, nulos, reentregas, datos tardíos, CDC).
 */
import type { SqlTable, SqlTables, SqlValue } from "./types";

export type DatasetId = "retail" | "streaming" | "cdc";
export const DATASET_IDS: readonly DatasetId[] = ["retail", "streaming", "cdc"];

const customers: SqlTable = {
  columns: ["customer_id", "name", "country", "signup_date", "email"],
  rows: [
    [1, "Ana García", "ES", "2025-03-02", "ana@example.com"],
    [2, "Ben Silva", "PT", "2025-04-11", "ben@example.com"],
    [3, "Chloé Martin", "FR", "2025-05-20", "chloe@example.com"],
    [4, "Diego López", "ES", "2025-06-01", "DIEGO@Example.com"],
    [5, "Elena Rossi", "IT", "2025-06-15", "elena@example.com"],
    [6, "Farid Haddad", "FR", "2025-07-07", "farid@example.com"],
    [7, "Greta Weber", "DE", "2025-08-19", "greta@example.com"],
    [8, "Hugo Costa", "PT", "2025-09-03", "hugo@example.com"],
    [9, "Inés Romero", "ES", "2025-10-28", "ines@example.com"],
    [10, "Jonas Becker", "DE", "2025-11-12", "jonas@example.com"],
    [11, "Kai Müller", null, "2025-12-01", "kai@example.com"],
    [12, "Lucía Navarro", "ES", "2026-01-09", null],
  ],
};

const productRows: [number, string, string, number][] = [
  [101, "Humidity sensor", "iot", 19.5],
  [102, "Edge gateway", "iot", 149],
  [103, "Smart meter", "iot", 89],
  [104, "Lakehouse course", "training", 59],
  [105, "Spark workshop", "training", 120],
  [106, "Data catalog seat", "software", 35],
  [107, "Pipeline monitor", "software", 49],
  [108, "Storage add-on", "software", 12],
];

const products: SqlTable = {
  columns: ["product_id", "name", "category", "unit_price"],
  rows: productRows,
};

/** [cliente, producto, unidades, estado, marca de tiempo]; los pendientes no tienen importe. */
const orderSpecs: [number, number, number, "paid" | "refunded" | "pending", string][] = [
  [1, 104, 1, "paid", "2026-01-03 09:12:00"],
  [2, 101, 4, "paid", "2026-01-04 10:05:00"],
  [3, 105, 1, "paid", "2026-01-06 16:40:00"],
  [4, 102, 1, "refunded", "2026-01-07 11:20:00"],
  [5, 106, 3, "paid", "2026-01-09 08:55:00"],
  [1, 107, 2, "paid", "2026-01-12 13:30:00"],
  [6, 103, 2, "paid", "2026-01-15 17:45:00"],
  [999, 104, 1, "paid", "2026-01-18 12:00:00"],
  [7, 108, 10, "paid", "2026-01-21 09:00:00"],
  [8, 101, 6, "pending", "2026-01-25 19:10:00"],
  [9, 105, 2, "paid", "2026-02-02 10:30:00"],
  [10, 102, 2, "paid", "2026-02-03 15:15:00"],
  [2, 106, 1, "refunded", "2026-02-05 09:45:00"],
  [3, 104, 3, "paid", "2026-02-08 18:20:00"],
  [11, 101, 5, "paid", "2026-02-11 07:50:00"],
  [5, 103, 1, "pending", "2026-02-14 14:00:00"],
  [6, 107, 4, "paid", "2026-02-17 16:05:00"],
  [777, 108, 3, "paid", "2026-02-19 11:11:00"],
  [12, 105, 1, "paid", "2026-02-22 20:30:00"],
  [4, 101, 8, "paid", "2026-02-26 08:15:00"],
  [7, 102, 1, "paid", "2026-03-01 09:30:00"],
  [8, 104, 2, "paid", "2026-03-04 12:45:00"],
  [9, 106, 6, "paid", "2026-03-06 10:10:00"],
  [1, 103, 3, "paid", "2026-03-09 15:35:00"],
  [10, 108, 5, "refunded", "2026-03-11 17:00:00"],
  [2, 105, 1, "paid", "2026-03-14 09:20:00"],
  [3, 101, 2, "pending", "2026-03-17 13:55:00"],
  [12, 107, 1, "paid", "2026-03-20 18:40:00"],
  [5, 102, 1, "paid", "2026-03-24 11:25:00"],
  [6, 104, 1, "paid", "2026-03-28 16:50:00"],
];

const priceOf = new Map(productRows.map(([id, , , price]) => [id, price]));

const orders: SqlTable = {
  columns: ["order_id", "customer_id", "product_id", "quantity", "amount", "status", "order_ts"],
  rows: orderSpecs.map(([customer, product, quantity, status, ts], index): SqlValue[] => [
    5001 + index,
    customer,
    product,
    quantity,
    status === "pending" ? null : Math.round(quantity * (priceOf.get(product) ?? 0) * 100) / 100,
    status,
    ts,
  ]),
};

/** [event_id, device_id, tipo, temperatura, hora del evento, hora de ingesta] el 2026-03-01. */
const eventSpecs: [string, string, "reading" | "heartbeat", number | null, string, string][] = [
  ["ev-001", "dev-01", "reading", 21.4, "10:00:00", "10:00:05"],
  ["ev-002", "dev-02", "reading", 19.8, "10:00:10", "10:00:12"],
  ["ev-003", "dev-01", "heartbeat", null, "10:01:00", "10:01:01"],
  ["ev-004", "dev-03", "reading", 999, "10:01:30", "10:01:31"],
  ["ev-002", "dev-02", "reading", 19.8, "10:00:10", "10:03:40"],
  ["ev-005", "dev-04", "reading", 23.1, "10:02:00", "10:02:02"],
  ["ev-006", "dev-02", "reading", null, "10:02:30", "10:02:31"],
  ["ev-007", "dev-01", "reading", 21.9, "10:03:00", "10:03:01"],
  ["ev-008", "dev-03", "reading", 18.2, "10:03:30", "10:03:33"],
  ["ev-005", "dev-04", "reading", 23.1, "10:02:00", "10:04:10"],
  ["ev-009", "dev-04", "reading", -60, "10:04:00", "10:04:02"],
  ["ev-010", "dev-02", "reading", 20.3, "10:04:30", "10:04:31"],
  ["ev-011", "dev-01", "reading", 22.6, "09:58:00", "10:05:20"],
  ["ev-012", "dev-03", "heartbeat", null, "10:05:00", "10:05:02"],
  ["ev-013", "dev-04", "reading", 24, "10:05:30", "10:05:31"],
  ["ev-007", "dev-01", "reading", 21.9, "10:03:00", "10:06:00"],
  ["ev-014", "dev-02", "reading", 20.9, "10:06:00", "10:06:04"],
  ["ev-015", "dev-03", "reading", 17.6, "10:06:30", "10:06:35"],
  ["ev-016", "dev-01", "reading", 85.5, "10:07:00", "10:07:01"],
  ["ev-017", "dev-04", "reading", 24.4, "10:07:30", "10:07:33"],
];

const bronzeEvents: SqlTable = {
  columns: ["event_id", "device_id", "event_type", "temperature", "event_ts", "ingest_ts"],
  rows: eventSpecs.map(([id, device, type, temperature, eventTime, ingestTime]) => [
    id,
    device,
    type,
    temperature,
    `2026-03-01 ${eventTime}`,
    `2026-03-01 ${ingestTime}`,
  ]),
};

const ingestWatermark: SqlTable = {
  columns: ["pipeline", "last_ingest_ts"],
  rows: [
    ["silver_events", "2026-03-01 10:05:00"],
    ["gold_device_stats", "2026-03-01 09:00:00"],
  ],
};

const customerChanges: SqlTable = {
  columns: ["customer_id", "op", "email", "tier", "seq", "change_ts"],
  rows: [
    [1, "I", "a1@old.example", "bronze", 1, "2026-03-01 08:00:00"],
    [2, "I", "b2@example.com", "silver", 2, "2026-03-01 08:05:00"],
    [3, "I", "c3@example.com", "bronze", 3, "2026-03-01 08:10:00"],
    [1, "U", "a1@new.example", "bronze", 4, "2026-03-01 09:00:00"],
    [3, "U", "c3@example.com", "gold", 9, "2026-03-01 11:30:00"],
    [3, "U", "c3@example.com", "silver", 5, "2026-03-01 09:40:00"],
    [1, "U", "a1@new.example", "gold", 7, "2026-03-01 11:00:00"],
    [2, "D", null, null, 8, "2026-03-01 11:10:00"],
    [4, "I", "d4@example.com", "gold", 10, "2026-03-01 12:00:00"],
    [5, "I", "e5@example.com", "silver", 11, "2026-03-01 12:10:00"],
    [5, "U", "e5@corp.example", "silver", 13, "2026-03-01 12:40:00"],
    [5, "U", "e5@corp-old.example", "silver", 12, "2026-03-01 12:30:00"],
    [6, "I", "f6@example.com", "bronze", 14, "2026-03-01 13:00:00"],
    [6, "D", null, null, 15, "2026-03-01 13:05:00"],
    [6, "I", "f6@example.com", "silver", 16, "2026-03-01 13:20:00"],
  ],
};

export const DATASETS: Record<DatasetId, SqlTables> = {
  retail: { customers, products, orders },
  streaming: { bronze_events: bronzeEvents, ingest_watermark: ingestWatermark },
  cdc: { customer_changes: customerChanges },
};

export function datasetTables(id: DatasetId): SqlTables {
  return DATASETS[id];
}
