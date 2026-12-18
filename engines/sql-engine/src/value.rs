//! Valores escalares del motor y sus reglas de comparación, coerción y JSON.

use serde_json::{Number, Value as Json};
use std::cmp::Ordering;

use crate::EngineError;

/// Valor SQL. Las fechas y marcas de tiempo se guardan como texto ISO 8601,
/// que se ordena correctamente de forma lexicográfica.
#[derive(Clone, Debug)]
pub enum Value {
    Null,
    Bool(bool),
    Int(i64),
    Float(f64),
    Str(String),
}

impl Value {
    pub fn is_null(&self) -> bool {
        matches!(self, Value::Null)
    }

    pub fn from_json(json: &Json) -> Result<Value, EngineError> {
        Ok(match json {
            Json::Null => Value::Null,
            Json::Bool(b) => Value::Bool(*b),
            Json::Number(n) => {
                if let Some(i) = n.as_i64() {
                    Value::Int(i)
                } else if let Some(f) = n.as_f64() {
                    Value::Float(f)
                } else {
                    return Err(EngineError::new("INPUT", "número fuera de rango"));
                }
            }
            Json::String(s) => Value::Str(s.clone()),
            _ => return Err(EngineError::new("INPUT", "las celdas deben ser escalares")),
        })
    }

    pub fn to_json(&self) -> Json {
        match self {
            Value::Null => Json::Null,
            Value::Bool(b) => Json::Bool(*b),
            Value::Int(i) => Json::Number((*i).into()),
            Value::Float(f) => Number::from_f64(round_float(*f)).map(Json::Number).unwrap_or(Json::Null),
            Value::Str(s) => Json::String(s.clone()),
        }
    }

    /// Valor numérico para aritmética; `None` si es nulo.
    pub fn as_f64(&self) -> Result<Option<f64>, EngineError> {
        match self {
            Value::Null => Ok(None),
            Value::Int(i) => Ok(Some(*i as f64)),
            Value::Float(f) => Ok(Some(*f)),
            Value::Bool(b) => Ok(Some(if *b { 1.0 } else { 0.0 })),
            Value::Str(s) => s
                .trim()
                .parse::<f64>()
                .map(Some)
                .map_err(|_| EngineError::new("TYPE", format!("'{s}' no es numérico"))),
        }
    }

    pub fn as_i64(&self) -> Result<Option<i64>, EngineError> {
        match self {
            Value::Null => Ok(None),
            Value::Int(i) => Ok(Some(*i)),
            Value::Float(f) => Ok(Some(f.trunc() as i64)),
            Value::Bool(b) => Ok(Some(i64::from(*b))),
            Value::Str(s) => {
                let trimmed = s.trim();
                if let Ok(i) = trimmed.parse::<i64>() {
                    Ok(Some(i))
                } else {
                    trimmed
                        .parse::<f64>()
                        .map(|f| Some(f.trunc() as i64))
                        .map_err(|_| EngineError::new("TYPE", format!("'{s}' no es un entero")))
                }
            }
        }
    }

    /// Verdad SQL de tres valores: `None` representa UNKNOWN.
    pub fn truthy(&self) -> Result<Option<bool>, EngineError> {
        match self {
            Value::Null => Ok(None),
            Value::Bool(b) => Ok(Some(*b)),
            Value::Int(i) => Ok(Some(*i != 0)),
            Value::Float(f) => Ok(Some(*f != 0.0)),
            Value::Str(s) => match s.to_ascii_lowercase().as_str() {
                "true" => Ok(Some(true)),
                "false" => Ok(Some(false)),
                _ => Err(EngineError::new("TYPE", format!("'{s}' no es booleano"))),
            },
        }
    }

    /// Texto para funciones de cadena y concatenación.
    pub fn to_text(&self) -> Option<String> {
        match self {
            Value::Null => None,
            Value::Bool(b) => Some(if *b { "true".into() } else { "false".into() }),
            Value::Int(i) => Some(i.to_string()),
            Value::Float(f) => Some(format_float(*f)),
            Value::Str(s) => Some(s.clone()),
        }
    }

    /// Clave canónica para agrupar, deduplicar y particionar.
    pub fn group_key(&self) -> String {
        match self {
            Value::Null => "\u{0}N".into(),
            Value::Bool(b) => format!("\u{0}B{b}"),
            Value::Int(i) => format!("\u{0}F{}", *i as f64),
            Value::Float(f) => format!("\u{0}F{}", round_float(*f)),
            Value::Str(s) => format!("\u{0}S{s}"),
        }
    }
}

/// Redondea a 10 decimales para evitar ruido binario en resultados.
pub fn round_float(f: f64) -> f64 {
    if !f.is_finite() {
        return f;
    }
    let factor = 1e10;
    (f * factor).round() / factor
}

fn format_float(f: f64) -> String {
    let rounded = round_float(f);
    if rounded.fract() == 0.0 && rounded.abs() < 1e15 {
        format!("{rounded:.1}")
    } else {
        rounded.to_string()
    }
}

fn is_numeric(v: &Value) -> bool {
    matches!(v, Value::Int(_) | Value::Float(_))
}

/// Compara dos valores no nulos con coerción numérica cuando un lado es número.
/// Devuelve `None` si alguno es nulo.
pub fn compare(a: &Value, b: &Value) -> Result<Option<Ordering>, EngineError> {
    if a.is_null() || b.is_null() {
        return Ok(None);
    }
    match (a, b) {
        (Value::Int(x), Value::Int(y)) => Ok(Some(x.cmp(y))),
        (Value::Str(x), Value::Str(y)) => Ok(Some(x.cmp(y))),
        (Value::Bool(x), Value::Bool(y)) => Ok(Some(x.cmp(y))),
        _ if is_numeric(a) || is_numeric(b) => {
            let x = a.as_f64()?.unwrap_or(0.0);
            let y = b.as_f64()?.unwrap_or(0.0);
            Ok(Some(x.partial_cmp(&y).unwrap_or(Ordering::Equal)))
        }
        _ => {
            let x = a.to_text().unwrap_or_default();
            let y = b.to_text().unwrap_or_default();
            Ok(Some(x.cmp(&y)))
        }
    }
}

/// Orden total para ORDER BY y funciones de ventana. Los nulos se colocan
/// según `nulls_first`.
pub fn sort_cmp(a: &Value, b: &Value, nulls_first: bool) -> Ordering {
    match (a.is_null(), b.is_null()) {
        (true, true) => Ordering::Equal,
        (true, false) => {
            if nulls_first {
                Ordering::Less
            } else {
                Ordering::Greater
            }
        }
        (false, true) => {
            if nulls_first {
                Ordering::Greater
            } else {
                Ordering::Less
            }
        }
        _ => compare(a, b).ok().flatten().unwrap_or(Ordering::Equal),
    }
}
