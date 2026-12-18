/**
 * Retos públicos del SQL Lab. Las soluciones de referencia NO viven aquí:
 * están en `challenges-private.ts`, que solo importa el servidor.
 */
import type { Locale } from "../i18n/config";
import type { DatasetId } from "./datasets";

export type SqlChallengeLevel = "foundation" | "intermediate" | "advanced";

export type SqlChallenge = {
  id: string;
  datasetId: DatasetId;
  level: SqlChallengeLevel;
  /** Si el orden de las filas forma parte de la respuesta. */
  ordered: boolean;
  /** Columnas esperadas, en orden. */
  columns: string[];
  starter: string;
  lesson: { href: string; label: Record<Locale, string> };
  copy: Record<Locale, { title: string; prompt: string; hints: string[] }>;
};

export const SQL_CHALLENGES: SqlChallenge[] = [
  {
    id: "revenue-by-country",
    datasetId: "retail",
    level: "foundation",
    ordered: true,
    columns: ["country", "revenue"],
    starter: "SELECT *\nFROM orders\nLIMIT 10",
    lesson: { href: "/curso/arquitectura-medallion-calidad-y-modelado", label: { es: "Arquitectura medallion y modelado", en: "Medallion architecture and modeling" } },
    copy: {
      es: {
        title: "Ingresos por país",
        prompt: "Calcula los ingresos de los pedidos pagados (status = 'paid') por país del cliente, de mayor a menor. Los pedidos cuyo cliente no existe no cuentan; los clientes sin país forman su propio grupo (NULL).",
        hints: ["Une orders y customers por customer_id con un INNER JOIN.", "Agrupa por country y ordena por SUM(amount) descendente."],
      },
      en: {
        title: "Revenue by country",
        prompt: "Compute revenue from paid orders (status = 'paid') by customer country, highest first. Orders whose customer does not exist do not count; customers without a country form their own group (NULL).",
        hints: ["Join orders and customers on customer_id with an INNER JOIN.", "Group by country and sort by SUM(amount) descending."],
      },
    },
  },
  {
    id: "monthly-revenue",
    datasetId: "retail",
    level: "foundation",
    ordered: true,
    columns: ["month", "revenue"],
    starter: "SELECT order_ts, amount, status\nFROM orders\nLIMIT 10",
    lesson: { href: "/curso/arquitectura-medallion-calidad-y-modelado", label: { es: "Arquitectura medallion y modelado", en: "Medallion architecture and modeling" } },
    copy: {
      es: {
        title: "Ingresos mensuales",
        prompt: "Devuelve los ingresos de pedidos pagados por mes en orden cronológico. Usa DATE_TRUNC('month', order_ts) para obtener el mes.",
        hints: ["DATE_TRUNC('month', order_ts) devuelve el primer día del mes.", "Puedes agrupar y ordenar por posición: GROUP BY 1 ORDER BY 1."],
      },
      en: {
        title: "Monthly revenue",
        prompt: "Return paid-order revenue per month in chronological order. Use DATE_TRUNC('month', order_ts) to get the month.",
        hints: ["DATE_TRUNC('month', order_ts) returns the first day of the month.", "You can group and sort by position: GROUP BY 1 ORDER BY 1."],
      },
    },
  },
  {
    id: "orphan-orders",
    datasetId: "retail",
    level: "foundation",
    ordered: false,
    columns: ["order_id", "customer_id"],
    starter: "SELECT customer_id\nFROM customers",
    lesson: { href: "/curso/expectations-cuarentena-y-event-logs", label: { es: "Expectations, cuarentena y event logs", en: "Expectations, quarantine and event logs" } },
    copy: {
      es: {
        title: "Pedidos huérfanos",
        prompt: "Detecta los pedidos cuyo customer_id no existe en customers: son candidatos a cuarentena. Devuelve el pedido y el cliente que falta.",
        hints: ["Un LEFT JOIN con WHERE c.customer_id IS NULL encuentra filas sin pareja.", "Databricks también admite LEFT ANTI JOIN."],
      },
      en: {
        title: "Orphan orders",
        prompt: "Find orders whose customer_id does not exist in customers: they are quarantine candidates. Return the order and the missing customer.",
        hints: ["A LEFT JOIN with WHERE c.customer_id IS NULL finds rows without a match.", "Databricks also supports LEFT ANTI JOIN."],
      },
    },
  },
  {
    id: "null-safe-average",
    datasetId: "retail",
    level: "intermediate",
    ordered: false,
    columns: ["category", "avg_amount"],
    starter: "SELECT o.order_id, o.amount, p.category\nFROM orders o\nJOIN products p ON o.product_id = p.product_id",
    lesson: { href: "/curso/dataframes-transformaciones-y-datos-complejos", label: { es: "DataFrames y transformaciones", en: "DataFrames and transformations" } },
    copy: {
      es: {
        title: "Medias sin perder los nulos",
        prompt: "Calcula el importe medio por categoría de producto contando los pedidos pendientes (amount NULL) como 0. Redondea a 2 decimales.",
        hints: ["AVG ignora los NULL: conviértelos antes con COALESCE(amount, 0).", "ROUND(valor, 2) redondea a dos decimales."],
      },
      en: {
        title: "Averages without dropping nulls",
        prompt: "Compute the average amount per product category counting pending orders (NULL amount) as 0. Round to 2 decimals.",
        hints: ["AVG ignores NULLs: convert them first with COALESCE(amount, 0).", "ROUND(value, 2) rounds to two decimals."],
      },
    },
  },
  {
    id: "top-product-per-category",
    datasetId: "retail",
    level: "intermediate",
    ordered: false,
    columns: ["category", "product_name", "units"],
    starter: "SELECT p.category, p.name, o.quantity\nFROM orders o\nJOIN products p ON o.product_id = p.product_id\nWHERE o.status = 'paid'",
    lesson: { href: "/curso/dataframes-transformaciones-y-datos-complejos", label: { es: "DataFrames y transformaciones", en: "DataFrames and transformations" } },
    copy: {
      es: {
        title: "Producto estrella por categoría",
        prompt: "Para cada categoría, encuentra el producto con más unidades vendidas en pedidos pagados. Devuelve la categoría, el nombre del producto y las unidades.",
        hints: ["Primero suma unidades por categoría y producto (puedes usar WITH).", "Después ROW_NUMBER() OVER (PARTITION BY category ORDER BY units DESC) y QUALIFY … = 1."],
      },
      en: {
        title: "Top product per category",
        prompt: "For each category, find the product with the most units sold in paid orders. Return the category, product name, and units.",
        hints: ["First sum units per category and product (you can use WITH).", "Then ROW_NUMBER() OVER (PARTITION BY category ORDER BY units DESC) and QUALIFY … = 1."],
      },
    },
  },
  {
    id: "dedupe-bronze",
    datasetId: "streaming",
    level: "intermediate",
    ordered: false,
    columns: ["event_id", "device_id", "ingest_ts"],
    starter: "SELECT event_id, COUNT(*) AS copies\nFROM bronze_events\nGROUP BY event_id\nHAVING COUNT(*) > 1",
    lesson: { href: "/curso/estado-ventanas-watermarks-y-datos-tardios", label: { es: "Estado, ventanas y watermarks", en: "State, windows and watermarks" } },
    copy: {
      es: {
        title: "Deduplicar bronze → silver",
        prompt: "El bus reentrega eventos: algunos event_id aparecen varias veces en bronze. Construye la vista silver con una sola fila por event_id, quedándote con la ingesta más reciente.",
        hints: ["Numera las copias con ROW_NUMBER() OVER (PARTITION BY event_id ORDER BY ingest_ts DESC).", "Filtra la primera con QUALIFY o con una subconsulta y WHERE rn = 1."],
      },
      en: {
        title: "Deduplicate bronze → silver",
        prompt: "The bus redelivers events: some event_id values appear several times in bronze. Build the silver view with a single row per event_id, keeping the most recent ingestion.",
        hints: ["Number the copies with ROW_NUMBER() OVER (PARTITION BY event_id ORDER BY ingest_ts DESC).", "Keep the first one with QUALIFY or with a subquery and WHERE rn = 1."],
      },
    },
  },
  {
    id: "quality-filter",
    datasetId: "streaming",
    level: "foundation",
    ordered: false,
    columns: ["device_id", "valid_readings"],
    starter: "SELECT event_type, temperature\nFROM bronze_events",
    lesson: { href: "/curso/expectations-cuarentena-y-event-logs", label: { es: "Expectations, cuarentena y event logs", en: "Expectations, quarantine and event logs" } },
    copy: {
      es: {
        title: "Lecturas válidas por dispositivo",
        prompt: "Cuenta las lecturas válidas por dispositivo: event_type = 'reading' y temperatura no nula entre -40 y 85 (incluidos). Cuenta eventos únicos, no copias reentregadas.",
        hints: ["BETWEEN -40 AND 85 descarta también los NULL.", "COUNT(DISTINCT event_id) ignora las reentregas."],
      },
      en: {
        title: "Valid readings per device",
        prompt: "Count valid readings per device: event_type = 'reading' and a non-null temperature between -40 and 85 (inclusive). Count unique events, not redelivered copies.",
        hints: ["BETWEEN -40 AND 85 also discards NULLs.", "COUNT(DISTINCT event_id) ignores redeliveries."],
      },
    },
  },
  {
    id: "incremental-watermark",
    datasetId: "streaming",
    level: "advanced",
    ordered: false,
    columns: ["event_id", "ingest_ts"],
    starter: "SELECT *\nFROM ingest_watermark",
    lesson: { href: "/curso/auto-loader-y-lakeflow-connect", label: { es: "Auto Loader y Lakeflow Connect", en: "Auto Loader and Lakeflow Connect" } },
    copy: {
      es: {
        title: "Carga incremental con watermark",
        prompt: "Selecciona solo las filas de bronze ingeridas después del último watermark del pipeline 'silver_events' guardado en ingest_watermark. Fíjate en ingest_ts, no en event_ts: los eventos tardíos también deben entrar.",
        hints: ["Lee el watermark con una subconsulta escalar.", "Compara con > para no reprocesar la fila del propio watermark."],
      },
      en: {
        title: "Incremental load with a watermark",
        prompt: "Select only the bronze rows ingested after the last watermark of the 'silver_events' pipeline stored in ingest_watermark. Use ingest_ts, not event_ts: late events must be included too.",
        hints: ["Read the watermark with a scalar subquery.", "Compare with > so the watermark row itself is not reprocessed."],
      },
    },
  },
  {
    id: "cdc-latest-state",
    datasetId: "cdc",
    level: "advanced",
    ordered: false,
    columns: ["customer_id", "email", "tier"],
    starter: "SELECT *\nFROM customer_changes\nORDER BY customer_id, seq",
    lesson: { href: "/curso/change-data-feed-cdc-auto-cdc-y-scd", label: { es: "Change Data Feed, CDC y SCD", en: "Change Data Feed, CDC and SCD" } },
    copy: {
      es: {
        title: "Estado actual desde CDC",
        prompt: "Aplica el feed de cambios: obtén el estado actual de cada cliente según el cambio con mayor seq (no el orden de llegada). Los clientes cuyo último cambio es un borrado (op = 'D') no deben aparecer.",
        hints: ["El orden de llegada no es fiable: ordena por seq.", "Quédate con la última versión por cliente y descarta las que sean op = 'D'."],
      },
      en: {
        title: "Current state from CDC",
        prompt: "Apply the change feed: get each customer's current state from the change with the highest seq (not arrival order). Customers whose last change is a delete (op = 'D') must not appear.",
        hints: ["Arrival order is not reliable: sort by seq.", "Keep the latest version per customer and drop those with op = 'D'."],
      },
    },
  },
];

export function sqlChallengeById(id: string): SqlChallenge | undefined {
  return SQL_CHALLENGES.find((challenge) => challenge.id === id);
}
