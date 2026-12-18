//! Motor SQL de solo lectura para el SQL Lab de Lakehouse Lab.
//!
//! Recibe tablas en memoria y una consulta, y devuelve el resultado en JSON.
//! El mismo binario WebAssembly se ejecuta en el navegador (práctica) y en el
//! servidor (comprobación de retos), por lo que ambos lados obtienen
//! exactamente el mismo resultado.

mod abi;
mod eval;
mod exec;
mod functions;
pub mod value;

use serde_json::{json, Map, Value as Json};
use sqlparser::ast::Statement;
use sqlparser::dialect::DatabricksDialect;
use sqlparser::parser::Parser;
use std::collections::HashMap;
use std::rc::Rc;

use exec::{Column, Ctx, Relation};
use value::Value;

/// Máximo de filas de cualquier relación intermedia o final.
pub const MAX_ROWS: usize = 100_000;
/// Presupuesto de trabajo (evaluaciones de filas y pares de join).
pub const MAX_WORK: u64 = 5_000_000;
/// Longitud máxima del SQL aceptado por el motor.
pub const MAX_SQL_CHARS: usize = 20_000;

/// Error con código estable para que la interfaz lo traduzca.
#[derive(Debug, Clone)]
pub struct EngineError {
    pub code: &'static str,
    pub detail: String,
}

impl EngineError {
    pub fn new(code: &'static str, detail: impl Into<String>) -> Self {
        Self { code, detail: detail.into() }
    }
}

pub type Result<T> = std::result::Result<T, EngineError>;

const WRITE_KEYWORDS: &[&str] = &[
    "INSERT", "UPDATE", "DELETE", "MERGE", "CREATE", "DROP", "ALTER", "TRUNCATE", "REPLACE", "COPY",
    "OPTIMIZE", "VACUUM", "GRANT", "REVOKE", "SET", "USE",
];

/// Punto de entrada: `{"tables": {...}, "sql": "..."}` → JSON de resultado.
pub fn run(request_json: &str) -> String {
    match run_inner(request_json) {
        Ok(relation) => success(&relation).to_string(),
        Err(error) => json!({ "ok": false, "error": { "code": error.code, "detail": error.detail } }).to_string(),
    }
}

fn success(relation: &Relation) -> Json {
    let columns: Vec<Json> = relation.columns.iter().map(|c| Json::String(c.display.clone())).collect();
    let rows: Vec<Json> = relation
        .rows
        .iter()
        .map(|row| Json::Array(row.iter().map(Value::to_json).collect()))
        .collect();
    json!({ "ok": true, "columns": columns, "rows": rows })
}

fn run_inner(request_json: &str) -> Result<Relation> {
    let request: Json = serde_json::from_str(request_json).map_err(|e| EngineError::new("INPUT", e.to_string()))?;
    let sql = request
        .get("sql")
        .and_then(Json::as_str)
        .ok_or_else(|| EngineError::new("INPUT", "falta 'sql'"))?;
    let tables = match request.get("tables") {
        Some(Json::Object(map)) => parse_tables(map)?,
        None => HashMap::new(),
        _ => return Err(EngineError::new("INPUT", "'tables' debe ser un objeto")),
    };
    execute(sql, tables)
}

fn parse_tables(map: &Map<String, Json>) -> Result<HashMap<String, Rc<Relation>>> {
    let mut tables = HashMap::new();
    for (name, table) in map {
        let columns = table
            .get("columns")
            .and_then(Json::as_array)
            .ok_or_else(|| EngineError::new("INPUT", format!("la tabla {name} no tiene 'columns'")))?;
        let columns: Vec<Column> = columns
            .iter()
            .map(|c| {
                c.as_str()
                    .map(|s| Column::new(None, s))
                    .ok_or_else(|| EngineError::new("INPUT", "los nombres de columna deben ser texto"))
            })
            .collect::<Result<_>>()?;
        let rows = table.get("rows").and_then(Json::as_array).cloned().unwrap_or_default();
        if rows.len() > MAX_ROWS {
            return Err(EngineError::new("ROW_LIMIT", name.clone()));
        }
        let mut parsed = Vec::with_capacity(rows.len());
        for row in rows {
            let cells = row
                .as_array()
                .ok_or_else(|| EngineError::new("INPUT", format!("fila inválida en {name}")))?;
            if cells.len() != columns.len() {
                return Err(EngineError::new("INPUT", format!("fila con {} celdas en {name}", cells.len())));
            }
            parsed.push(cells.iter().map(Value::from_json).collect::<Result<Vec<_>>>()?);
        }
        tables.insert(name.to_lowercase(), Rc::new(Relation { columns, rows: parsed }));
    }
    Ok(tables)
}

/// Ejecuta una única consulta de lectura sobre las tablas dadas.
pub fn execute(sql: &str, tables: HashMap<String, Rc<Relation>>) -> Result<Relation> {
    if sql.trim().is_empty() {
        return Err(EngineError::new("PARSE", "consulta vacía"));
    }
    if sql.chars().count() > MAX_SQL_CHARS {
        return Err(EngineError::new("INPUT", "consulta demasiado larga"));
    }
    let statements = Parser::parse_sql(&DatabricksDialect {}, sql).map_err(|e| EngineError::new("PARSE", e.to_string()))?;
    let statement = match statements.as_slice() {
        [single] => single,
        [] => return Err(EngineError::new("PARSE", "consulta vacía")),
        _ => return Err(EngineError::new("MULTIPLE_STATEMENTS", statements.len().to_string())),
    };
    match statement {
        Statement::Query(query) => {
            let ctx = Ctx::new(tables);
            let mut relation = exec::exec_query(query, &ctx)?;
            for column in &mut relation.columns {
                column.qualifier = None;
            }
            Ok(relation)
        }
        _ => {
            let first = sql.trim_start().split_whitespace().next().unwrap_or("").to_ascii_uppercase();
            if WRITE_KEYWORDS.contains(&first.as_str()) {
                Err(EngineError::new("READ_ONLY", first))
            } else {
                Err(EngineError::new("UNSUPPORTED", first))
            }
        }
    }
}
