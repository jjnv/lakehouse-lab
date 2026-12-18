/**
 * Soluciones de referencia del SQL Lab. Solo servidor.
 *
 * No importes este módulo desde componentes cliente: las soluciones no deben
 * llegar al navegador. El servidor ejecuta la referencia y la consulta del
 * usuario con el mismo motor WASM y compara los resultados.
 */
const REFERENCE_SQL: Record<string, string> = {
  "revenue-by-country": `
    SELECT c.country, SUM(o.amount) AS revenue
    FROM orders o JOIN customers c ON o.customer_id = c.customer_id
    WHERE o.status = 'paid'
    GROUP BY c.country
    ORDER BY revenue DESC`,
  "monthly-revenue": `
    SELECT DATE_TRUNC('month', order_ts) AS month, SUM(amount) AS revenue
    FROM orders
    WHERE status = 'paid'
    GROUP BY 1
    ORDER BY 1`,
  "orphan-orders": `
    SELECT o.order_id, o.customer_id
    FROM orders o LEFT ANTI JOIN customers c ON o.customer_id = c.customer_id`,
  "null-safe-average": `
    SELECT p.category, ROUND(AVG(COALESCE(o.amount, 0)), 2) AS avg_amount
    FROM orders o JOIN products p ON o.product_id = p.product_id
    GROUP BY p.category`,
  "top-product-per-category": `
    WITH units AS (
      SELECT p.category, p.name AS product_name, SUM(o.quantity) AS units
      FROM orders o JOIN products p ON o.product_id = p.product_id
      WHERE o.status = 'paid'
      GROUP BY p.category, p.name
    )
    SELECT category, product_name, units
    FROM units
    QUALIFY ROW_NUMBER() OVER (PARTITION BY category ORDER BY units DESC) = 1`,
  "dedupe-bronze": `
    SELECT event_id, device_id, ingest_ts
    FROM bronze_events
    QUALIFY ROW_NUMBER() OVER (PARTITION BY event_id ORDER BY ingest_ts DESC) = 1`,
  "quality-filter": `
    SELECT device_id, COUNT(DISTINCT event_id) AS valid_readings
    FROM bronze_events
    WHERE event_type = 'reading' AND temperature BETWEEN -40 AND 85
    GROUP BY device_id`,
  "incremental-watermark": `
    SELECT event_id, ingest_ts
    FROM bronze_events
    WHERE ingest_ts > (SELECT last_ingest_ts FROM ingest_watermark WHERE pipeline = 'silver_events')`,
  "cdc-latest-state": `
    SELECT customer_id, email, tier
    FROM customer_changes
    QUALIFY ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY seq DESC) = 1 AND op <> 'D'`,
};

export function referenceSqlFor(challengeId: string): string | null {
  return Object.hasOwn(REFERENCE_SQL, challengeId) ? REFERENCE_SQL[challengeId] : null;
}
