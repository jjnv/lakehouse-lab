use serde_json::{json, Value};

fn tables() -> Value {
    json!({
        "orders": {
            "columns": ["order_id", "customer_id", "amount", "status", "order_ts"],
            "rows": [
                [1, 10, 120.5, "paid", "2026-01-03 10:00:00"],
                [2, 11, 80, "paid", "2026-01-04 11:00:00"],
                [3, 10, 45.25, "refunded", "2026-01-05 09:30:00"],
                [4, 12, null, "pending", "2026-02-01 08:00:00"],
                [5, 99, 30, "paid", "2026-02-02 12:00:00"]
            ]
        },
        "customers": {
            "columns": ["customer_id", "name", "country"],
            "rows": [[10, "Ana", "ES"], [11, "Ben", "PT"], [12, "Chen", "ES"], [13, "Dee", null]]
        },
        "events": {
            "columns": ["event_id", "user_id", "ts"],
            "rows": [["e1", 1, "2026-01-01"], ["e1", 1, "2026-01-02"], ["e2", 2, "2026-01-01"]]
        }
    })
}

fn run(sql: &str) -> Value {
    let request = json!({ "tables": tables(), "sql": sql });
    serde_json::from_str(&lakehouse_sql::run(&request.to_string())).unwrap()
}

fn rows(sql: &str) -> Value {
    let result = run(sql);
    assert_eq!(result["ok"], true, "{sql} → {result}");
    result["rows"].clone()
}

fn error_code(sql: &str) -> String {
    let result = run(sql);
    assert_eq!(result["ok"], false, "{sql} debería fallar → {result}");
    result["error"]["code"].as_str().unwrap().to_string()
}

#[test]
fn select_where_order_limit() {
    assert_eq!(
        rows("SELECT order_id, amount FROM orders WHERE status = 'paid' ORDER BY amount DESC LIMIT 2"),
        json!([[1, 120.5], [2, 80]])
    );
    let result = run("SELECT order_id AS id, amount * 2 AS doubled FROM orders WHERE order_id = 2");
    assert_eq!(result["columns"], json!(["id", "doubled"]));
    assert_eq!(result["rows"], json!([[2, 160]]));
}

#[test]
fn nulls_sort_first_ascending_and_last_descending() {
    assert_eq!(rows("SELECT order_id FROM orders ORDER BY amount LIMIT 1"), json!([[4]]));
    assert_eq!(rows("SELECT order_id FROM orders ORDER BY amount DESC"), json!([[1], [2], [3], [5], [4]]));
}

#[test]
fn inner_and_left_joins() {
    assert_eq!(
        rows("SELECT o.order_id, c.name FROM orders o JOIN customers c ON o.customer_id = c.customer_id ORDER BY o.order_id"),
        json!([[1, "Ana"], [2, "Ben"], [3, "Ana"], [4, "Chen"]])
    );
    assert_eq!(
        rows("SELECT o.order_id FROM orders o LEFT JOIN customers c ON o.customer_id = c.customer_id WHERE c.customer_id IS NULL"),
        json!([[5]])
    );
    assert_eq!(
        rows("SELECT c.name FROM customers c LEFT ANTI JOIN orders o ON o.customer_id = c.customer_id"),
        json!([["Dee"]])
    );
}

#[test]
fn group_by_having_and_count_distinct() {
    assert_eq!(
        rows("SELECT country, COUNT(*) AS n FROM customers GROUP BY country HAVING COUNT(*) > 1"),
        json!([["ES", 2]])
    );
    assert_eq!(rows("SELECT COUNT(DISTINCT customer_id), SUM(amount), COUNT(amount) FROM orders"), json!([[4, 275.75, 4]]));
    assert_eq!(
        rows("SELECT status, ROUND(AVG(amount), 2) AS avg_amount FROM orders GROUP BY ALL ORDER BY status"),
        json!([["paid", 76.83], ["pending", null], ["refunded", 45.25]])
    );
    assert_eq!(rows("SELECT COUNT(*) FROM orders WHERE amount > 1000"), json!([[0]]));
    assert_eq!(error_code("SELECT status, amount FROM orders GROUP BY status"), "GROUP_BY");
}

#[test]
fn common_table_expressions() {
    assert_eq!(
        rows("WITH paid AS (SELECT * FROM orders WHERE status = 'paid') SELECT COUNT(*) AS n FROM paid"),
        json!([[3]])
    );
}

#[test]
fn window_functions_deduplicate() {
    assert_eq!(
        rows(
            "SELECT event_id, ts FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY event_id ORDER BY ts DESC) AS rn FROM events) WHERE rn = 1 ORDER BY event_id"
        ),
        json!([["e1", "2026-01-02"], ["e2", "2026-01-01"]])
    );
    assert_eq!(
        rows("SELECT event_id FROM events QUALIFY ROW_NUMBER() OVER (PARTITION BY event_id ORDER BY ts) = 1 ORDER BY 1"),
        json!([["e1"], ["e2"]])
    );
    assert_eq!(
        rows("SELECT order_id, SUM(amount) OVER (ORDER BY order_id ROWS BETWEEN 1 PRECEDING AND CURRENT ROW) FROM orders ORDER BY order_id LIMIT 3"),
        json!([[1, 120.5], [2, 200.5], [3, 125.25]])
    );
    assert_eq!(
        rows("SELECT customer_id, RANK() OVER (ORDER BY customer_id) FROM orders ORDER BY customer_id, order_id"),
        json!([[10, 1], [10, 1], [11, 3], [12, 4], [99, 5]])
    );
}

#[test]
fn scalar_functions() {
    assert_eq!(
        rows("SELECT CASE WHEN amount >= 100 THEN 'high' WHEN amount IS NULL THEN 'unknown' ELSE 'low' END, COALESCE(amount, 0), UPPER(status) FROM orders WHERE order_id IN (1, 4)"),
        json!([["high", 120.5, "PAID"], ["unknown", 0, "PENDING"]])
    );
    assert_eq!(
        rows("SELECT DATE_TRUNC('month', order_ts), DATEDIFF('2026-02-01', '2026-01-03'), CAST(order_ts AS DATE) FROM orders WHERE order_id = 1"),
        json!([["2026-01-01", 29, "2026-01-03"]])
    );
    assert_eq!(rows("SELECT name FROM customers WHERE name LIKE 'A%' OR name ILIKE 'b_n'"), json!([["Ana"], ["Ben"]]));
    assert_eq!(rows("SELECT MAX_BY(order_id, amount) FROM orders"), json!([[1]]));
}

#[test]
fn subqueries_and_set_operations() {
    assert_eq!(
        rows("SELECT name FROM customers WHERE customer_id IN (SELECT customer_id FROM orders WHERE status = 'paid') ORDER BY name"),
        json!([["Ana"], ["Ben"]])
    );
    assert_eq!(rows("SELECT customer_id FROM orders UNION SELECT customer_id FROM customers ORDER BY 1"), json!([[10], [11], [12], [13], [99]]));
}

#[test]
fn rejects_unsupported() {
    assert_eq!(error_code("INSERT INTO orders VALUES (6, 1, 1, 'x', 'y')"), "READ_ONLY");
    assert_eq!(error_code("DELETE FROM orders"), "READ_ONLY");
    assert_eq!(error_code("SELECT magic(amount) FROM orders"), "UNSUPPORTED");
    assert_eq!(error_code("SELECT nope FROM orders"), "UNKNOWN_COLUMN");
    assert_eq!(error_code("SELECT * FROM missing"), "UNKNOWN_TABLE");
    assert_eq!(error_code("SELEC 1"), "PARSE");
    assert_eq!(error_code("SELECT 1; SELECT 2"), "MULTIPLE_STATEMENTS");
    assert_eq!(error_code("SELECT current_date()"), "NON_DETERMINISTIC");
    assert_eq!(error_code("SELECT 1 / 0"), "DIVIDE_BY_ZERO");
    assert_eq!(error_code("SELECT customer_id FROM orders o JOIN customers c ON o.customer_id = c.customer_id"), "AMBIGUOUS_COLUMN");
}

#[test]
fn row_limit() {
    let big: Vec<Value> = (0..400).map(|i| json!([i])).collect();
    let request = json!({
        "tables": { "a": { "columns": ["x"], "rows": big.clone() }, "b": { "columns": ["y"], "rows": big } },
        "sql": "SELECT * FROM a CROSS JOIN b"
    });
    let result: Value = serde_json::from_str(&lakehouse_sql::run(&request.to_string())).unwrap();
    assert_eq!(result["error"]["code"], "ROW_LIMIT", "{result}");
}
