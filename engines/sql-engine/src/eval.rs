//! Evaluación de expresiones escalares sobre una fila, un grupo o una ventana.

use sqlparser::ast::{
    BinaryOperator, CastKind, DataType, DateTimeField, Expr, Ident, InTarget, TrimWhereField, UnaryOperator,
    Value as SqlValue,
};
use std::cmp::Ordering;
use std::collections::HashMap;

use crate::exec::{Column, Ctx};
use crate::functions::{call_aggregate, call_scalar, date_part, is_aggregate_call, like_match};
use crate::value::{compare, Value};
use crate::{EngineError, Result};

/// Contexto de agregación de un grupo.
pub struct Group<'a> {
    pub rows: &'a [Vec<Value>],
    pub members: &'a [usize],
    pub exprs: &'a [Expr],
    pub keys: &'a [Value],
}

/// Ámbito de evaluación: columnas visibles, fila actual y, opcionalmente,
/// grupo (para agregados) o valores de ventana precalculados.
pub struct Scope<'a> {
    pub columns: &'a [Column],
    pub row: &'a [Value],
    pub group: Option<Group<'a>>,
    pub windows: Option<(&'a HashMap<String, Vec<Value>>, usize)>,
}

impl<'a> Scope<'a> {
    pub fn empty() -> Scope<'static> {
        Scope { columns: &[], row: &[], group: None, windows: None }
    }

    pub fn row(columns: &'a [Column], row: &'a [Value]) -> Scope<'a> {
        Scope { columns, row, group: None, windows: None }
    }

    pub fn with_windows(mut self, windows: &'a HashMap<String, Vec<Value>>, index: usize) -> Self {
        self.windows = Some((windows, index));
        self
    }

    pub fn with_group(mut self, rows: &'a [Vec<Value>], members: &'a [usize], exprs: &'a [Expr], keys: &'a [Value]) -> Self {
        self.group = Some(Group { rows, members, exprs, keys });
        self
    }
}

/// Resuelve un identificador (simple o calificado) a un índice de columna.
pub fn resolve(columns: &[Column], parts: &[Ident]) -> Result<usize> {
    let names: Vec<String> = parts.iter().map(|p| p.value.to_lowercase()).collect();
    let display = parts.iter().map(|p| p.value.as_str()).collect::<Vec<_>>().join(".");
    let matches: Vec<usize> = match names.as_slice() {
        [name] => columns.iter().enumerate().filter(|(_, c)| &c.name == name).map(|(i, _)| i).collect(),
        [.., qualifier, name] => columns
            .iter()
            .enumerate()
            .filter(|(_, c)| &c.name == name && c.qualifier.as_deref() == Some(qualifier.as_str()))
            .map(|(i, _)| i)
            .collect(),
        [] => Vec::new(),
    };
    match matches.as_slice() {
        [single] => Ok(*single),
        [] => Err(EngineError::new("UNKNOWN_COLUMN", display)),
        _ => Err(EngineError::new("AMBIGUOUS_COLUMN", display)),
    }
}

fn identifier_parts(expr: &Expr) -> Option<&[Ident]> {
    match expr {
        Expr::Identifier(ident) => Some(std::slice::from_ref(ident)),
        Expr::CompoundIdentifier(parts) => Some(parts),
        _ => None,
    }
}

fn column_value(scope: &Scope, parts: &[Ident]) -> Result<Value> {
    let index = resolve(scope.columns, parts)?;
    if let Some(group) = &scope.group {
        // Solo se permiten columnas agrupadas fuera de un agregado.
        for (i, expr) in group.exprs.iter().enumerate() {
            if let Some(group_parts) = identifier_parts(expr) {
                if resolve(scope.columns, group_parts).ok() == Some(index) {
                    return Ok(group.keys[i].clone());
                }
            }
        }
        let display = parts.iter().map(|p| p.value.as_str()).collect::<Vec<_>>().join(".");
        return Err(EngineError::new("GROUP_BY", display));
    }
    Ok(scope.row.get(index).cloned().unwrap_or(Value::Null))
}

pub fn literal(value: &SqlValue) -> Result<Value> {
    Ok(match value {
        SqlValue::Number(text, _) => {
            if text.contains(['.', 'e', 'E']) {
                Value::Float(text.parse().map_err(|_| EngineError::new("PARSE", text.clone()))?)
            } else {
                match text.parse::<i64>() {
                    Ok(i) => Value::Int(i),
                    Err(_) => Value::Float(text.parse().map_err(|_| EngineError::new("PARSE", text.clone()))?),
                }
            }
        }
        SqlValue::SingleQuotedString(s)
        | SqlValue::DoubleQuotedString(s)
        | SqlValue::EscapedStringLiteral(s)
        | SqlValue::TripleSingleQuotedString(s)
        | SqlValue::TripleDoubleQuotedString(s)
        | SqlValue::SingleQuotedRawStringLiteral(s)
        | SqlValue::DoubleQuotedRawStringLiteral(s)
        | SqlValue::NationalStringLiteral(s) => Value::Str(s.clone()),
        SqlValue::Boolean(b) => Value::Bool(*b),
        SqlValue::Null => Value::Null,
        other => return Err(EngineError::new("UNSUPPORTED", other.to_string())),
    })
}

fn and(a: Option<bool>, b: Option<bool>) -> Option<bool> {
    match (a, b) {
        (Some(false), _) | (_, Some(false)) => Some(false),
        (Some(true), Some(true)) => Some(true),
        _ => None,
    }
}

fn or(a: Option<bool>, b: Option<bool>) -> Option<bool> {
    match (a, b) {
        (Some(true), _) | (_, Some(true)) => Some(true),
        (Some(false), Some(false)) => Some(false),
        _ => None,
    }
}

fn bool_value(b: Option<bool>) -> Value {
    b.map(Value::Bool).unwrap_or(Value::Null)
}

fn arithmetic(op: &BinaryOperator, left: &Value, right: &Value) -> Result<Value> {
    if left.is_null() || right.is_null() {
        return Ok(Value::Null);
    }
    if let (Value::Int(a), Value::Int(b)) = (left, right) {
        let result = match op {
            BinaryOperator::Plus => a.checked_add(*b),
            BinaryOperator::Minus => a.checked_sub(*b),
            BinaryOperator::Multiply => a.checked_mul(*b),
            BinaryOperator::Modulo => {
                if *b == 0 {
                    return Err(EngineError::new("DIVIDE_BY_ZERO", "%"));
                }
                a.checked_rem(*b)
            }
            _ => None,
        };
        if let Some(value) = result {
            return Ok(Value::Int(value));
        }
    }
    let a = left.as_f64()?.unwrap_or(0.0);
    let b = right.as_f64()?.unwrap_or(0.0);
    Ok(Value::Float(match op {
        BinaryOperator::Plus => a + b,
        BinaryOperator::Minus => a - b,
        BinaryOperator::Multiply => a * b,
        BinaryOperator::Divide => {
            if b == 0.0 {
                return Err(EngineError::new("DIVIDE_BY_ZERO", "/"));
            }
            a / b
        }
        BinaryOperator::Modulo => {
            if b == 0.0 {
                return Err(EngineError::new("DIVIDE_BY_ZERO", "%"));
            }
            a % b
        }
        _ => unreachable!("operador aritmético"),
    }))
}

fn comparison(op: &BinaryOperator, left: &Value, right: &Value) -> Result<Value> {
    let Some(ordering) = compare(left, right)? else {
        return Ok(Value::Null);
    };
    Ok(Value::Bool(match op {
        BinaryOperator::Eq => ordering == Ordering::Equal,
        BinaryOperator::NotEq => ordering != Ordering::Equal,
        BinaryOperator::Lt => ordering == Ordering::Less,
        BinaryOperator::LtEq => ordering != Ordering::Greater,
        BinaryOperator::Gt => ordering == Ordering::Greater,
        BinaryOperator::GtEq => ordering != Ordering::Less,
        _ => unreachable!("operador de comparación"),
    }))
}

fn null_safe_equal(left: &Value, right: &Value) -> Result<bool> {
    Ok(match (left.is_null(), right.is_null()) {
        (true, true) => true,
        (true, false) | (false, true) => false,
        _ => compare(left, right)? == Some(Ordering::Equal),
    })
}

/// Convierte un valor al tipo indicado por CAST.
pub fn cast(value: Value, data_type: &DataType) -> Result<Value> {
    if value.is_null() {
        return Ok(Value::Null);
    }
    let name = data_type.to_string().to_ascii_uppercase();
    let base = name.split(['(', ' ']).next().unwrap_or("").to_string();
    Ok(match base.as_str() {
        "INT" | "INTEGER" | "BIGINT" | "SMALLINT" | "TINYINT" | "LONG" | "SHORT" | "BYTE" => {
            Value::Int(value.as_i64()?.unwrap_or(0))
        }
        "DOUBLE" | "FLOAT" | "REAL" | "DECIMAL" | "NUMERIC" | "DEC" | "FLOAT64" | "FLOAT4" | "FLOAT8" => {
            let f = value.as_f64()?.unwrap_or(0.0);
            match data_type {
                DataType::Decimal(sqlparser::ast::ExactNumberInfo::PrecisionAndScale(_, scale))
                | DataType::Numeric(sqlparser::ast::ExactNumberInfo::PrecisionAndScale(_, scale)) => {
                    let factor = 10f64.powi(*scale as i32);
                    Value::Float((f * factor).round() / factor)
                }
                _ => Value::Float(f),
            }
        }
        "STRING" | "VARCHAR" | "CHAR" | "TEXT" => Value::Str(value.to_text().unwrap_or_default()),
        "BOOLEAN" | "BOOL" => bool_value(value.truthy()?),
        "DATE" => {
            let text = value.to_text().unwrap_or_default();
            if date_part(&text).is_none() {
                return Err(EngineError::new("TYPE", format!("'{text}' no es una fecha")));
            }
            Value::Str(text.chars().take(10).collect())
        }
        "TIMESTAMP" | "TIMESTAMP_NTZ" | "DATETIME" => {
            let text = value.to_text().unwrap_or_default();
            if date_part(&text).is_none() {
                return Err(EngineError::new("TYPE", format!("'{text}' no es una marca de tiempo")));
            }
            Value::Str(if text.len() == 10 { format!("{text} 00:00:00") } else { text.replace('T', " ") })
        }
        _ => return Err(EngineError::new("UNSUPPORTED", name)),
    })
}

fn in_list(value: &Value, candidates: impl Iterator<Item = Result<Value>>, negated: bool) -> Result<Value> {
    if value.is_null() {
        return Ok(Value::Null);
    }
    let mut saw_null = false;
    for candidate in candidates {
        let candidate = candidate?;
        match compare(value, &candidate)? {
            Some(Ordering::Equal) => return Ok(Value::Bool(!negated)),
            None => saw_null = true,
            _ => {}
        }
    }
    Ok(if saw_null { Value::Null } else { Value::Bool(negated) })
}

pub fn eval(expr: &Expr, scope: &Scope, ctx: &Ctx) -> Result<Value> {
    // En un grupo, una expresión idéntica a una clave de GROUP BY toma su valor.
    if let Some(group) = &scope.group {
        if let Some(i) = group.exprs.iter().position(|g| g == expr) {
            return Ok(group.keys[i].clone());
        }
    }
    match expr {
        Expr::Identifier(ident) => column_value(scope, std::slice::from_ref(ident)),
        Expr::CompoundIdentifier(parts) => column_value(scope, parts),
        Expr::Value(value) => literal(&value.value),
        Expr::Nested(inner) => eval(inner, scope, ctx),
        Expr::TypedString(typed) => {
            let text = match &typed.value.value {
                SqlValue::SingleQuotedString(s) | SqlValue::DoubleQuotedString(s) => s.clone(),
                other => other.to_string(),
            };
            cast(Value::Str(text), &typed.data_type)
        }
        Expr::BinaryOp { left, op, right } => match op {
            BinaryOperator::And => {
                let l = eval(left, scope, ctx)?.truthy()?;
                if l == Some(false) {
                    return Ok(Value::Bool(false));
                }
                Ok(bool_value(and(l, eval(right, scope, ctx)?.truthy()?)))
            }
            BinaryOperator::Or => {
                let l = eval(left, scope, ctx)?.truthy()?;
                if l == Some(true) {
                    return Ok(Value::Bool(true));
                }
                Ok(bool_value(or(l, eval(right, scope, ctx)?.truthy()?)))
            }
            BinaryOperator::Plus
            | BinaryOperator::Minus
            | BinaryOperator::Multiply
            | BinaryOperator::Divide
            | BinaryOperator::Modulo => arithmetic(op, &eval(left, scope, ctx)?, &eval(right, scope, ctx)?),
            BinaryOperator::Eq
            | BinaryOperator::NotEq
            | BinaryOperator::Lt
            | BinaryOperator::LtEq
            | BinaryOperator::Gt
            | BinaryOperator::GtEq => comparison(op, &eval(left, scope, ctx)?, &eval(right, scope, ctx)?),
            BinaryOperator::Spaceship => Ok(Value::Bool(null_safe_equal(&eval(left, scope, ctx)?, &eval(right, scope, ctx)?)?)),
            BinaryOperator::StringConcat => {
                let l = eval(left, scope, ctx)?;
                let r = eval(right, scope, ctx)?;
                Ok(match (l.to_text(), r.to_text()) {
                    (Some(a), Some(b)) => Value::Str(a + &b),
                    _ => Value::Null,
                })
            }
            other => Err(EngineError::new("UNSUPPORTED", other.to_string())),
        },
        Expr::UnaryOp { op, expr } => {
            let value = eval(expr, scope, ctx)?;
            match op {
                UnaryOperator::Not | UnaryOperator::BangNot => Ok(bool_value(value.truthy()?.map(|b| !b))),
                UnaryOperator::Minus => match value {
                    Value::Null => Ok(Value::Null),
                    Value::Int(i) => Ok(Value::Int(-i)),
                    other => Ok(Value::Float(-other.as_f64()?.unwrap_or(0.0))),
                },
                UnaryOperator::Plus => Ok(value),
                other => Err(EngineError::new("UNSUPPORTED", other.to_string())),
            }
        }
        Expr::IsNull(inner) => Ok(Value::Bool(eval(inner, scope, ctx)?.is_null())),
        Expr::IsNotNull(inner) => Ok(Value::Bool(!eval(inner, scope, ctx)?.is_null())),
        Expr::IsTrue(inner) => Ok(Value::Bool(eval(inner, scope, ctx)?.truthy()? == Some(true))),
        Expr::IsNotTrue(inner) => Ok(Value::Bool(eval(inner, scope, ctx)?.truthy()? != Some(true))),
        Expr::IsFalse(inner) => Ok(Value::Bool(eval(inner, scope, ctx)?.truthy()? == Some(false))),
        Expr::IsNotFalse(inner) => Ok(Value::Bool(eval(inner, scope, ctx)?.truthy()? != Some(false))),
        Expr::IsDistinctFrom(a, b) => Ok(Value::Bool(!null_safe_equal(&eval(a, scope, ctx)?, &eval(b, scope, ctx)?)?)),
        Expr::IsNotDistinctFrom(a, b) => Ok(Value::Bool(null_safe_equal(&eval(a, scope, ctx)?, &eval(b, scope, ctx)?)?)),
        Expr::Between { expr, negated, low, high } => {
            let value = eval(expr, scope, ctx)?;
            let low = comparison(&BinaryOperator::GtEq, &value, &eval(low, scope, ctx)?)?.truthy()?;
            let high = comparison(&BinaryOperator::LtEq, &value, &eval(high, scope, ctx)?)?.truthy()?;
            let result = and(low, high);
            Ok(bool_value(if *negated { result.map(|b| !b) } else { result }))
        }
        Expr::In { expr, target, negated, .. } => {
            let value = eval(expr, scope, ctx)?;
            match target {
                InTarget::List(list) => in_list(&value, list.iter().map(|e| eval(e, scope, ctx)), *negated),
                InTarget::Subquery(query) => {
                    let relation = ctx.subquery(query)?;
                    if relation.columns.len() != 1 {
                        return Err(EngineError::new("COLUMN_COUNT", "IN (subconsulta)"));
                    }
                    in_list(&value, relation.rows.iter().map(|r| Ok(r[0].clone())), *negated)
                }
                _ => Err(EngineError::new("UNSUPPORTED", "IN")),
            }
        }
        Expr::Like { negated, any, expr, pattern, escape_char } => {
            if *any || escape_char.is_some() {
                return Err(EngineError::new("UNSUPPORTED", "LIKE ANY/ESCAPE"));
            }
            Ok(like(&eval(expr, scope, ctx)?, &eval(pattern, scope, ctx)?, false, *negated))
        }
        Expr::ILike { negated, any, expr, pattern, escape_char } => {
            if *any || escape_char.is_some() {
                return Err(EngineError::new("UNSUPPORTED", "ILIKE ANY/ESCAPE"));
            }
            Ok(like(&eval(expr, scope, ctx)?, &eval(pattern, scope, ctx)?, true, *negated))
        }
        Expr::Case { operand, conditions, else_result, .. } => {
            let operand = operand.as_ref().map(|o| eval(o, scope, ctx)).transpose()?;
            for when in conditions {
                let matched = match &operand {
                    Some(value) => compare(value, &eval(&when.condition, scope, ctx)?)? == Some(Ordering::Equal),
                    None => eval(&when.condition, scope, ctx)?.truthy()? == Some(true),
                };
                if matched {
                    return eval(&when.result, scope, ctx);
                }
            }
            match else_result {
                Some(e) => eval(e, scope, ctx),
                None => Ok(Value::Null),
            }
        }
        Expr::Cast { kind, expr, data_type, format } => {
            if format.is_some() {
                return Err(EngineError::new("UNSUPPORTED", "CAST FORMAT"));
            }
            let value = eval(expr, scope, ctx)?;
            match kind {
                CastKind::TryCast | CastKind::SafeCast => Ok(cast(value, data_type).unwrap_or(Value::Null)),
                _ => cast(value, data_type),
            }
        }
        Expr::Extract { field, expr, .. } => {
            let value = eval(expr, scope, ctx)?;
            let Some(text) = value.to_text() else { return Ok(Value::Null) };
            let Some((y, m, d)) = date_part(&text) else {
                return Err(EngineError::new("TYPE", format!("'{text}' no es una fecha")));
            };
            Ok(Value::Int(match field {
                DateTimeField::Year | DateTimeField::Years => y,
                DateTimeField::Month | DateTimeField::Months => m,
                DateTimeField::Day | DateTimeField::Days => d,
                other => return Err(EngineError::new("UNSUPPORTED", format!("EXTRACT {other}"))),
            }))
        }
        Expr::Ceil { expr, .. } => call_scalar("ceil", vec![eval(expr, scope, ctx)?]),
        Expr::Floor { expr, .. } => call_scalar("floor", vec![eval(expr, scope, ctx)?]),
        Expr::Substring { expr, substring_from, substring_for, .. } => {
            let mut args = vec![eval(expr, scope, ctx)?];
            args.push(match substring_from {
                Some(e) => eval(e, scope, ctx)?,
                None => Value::Int(1),
            });
            if let Some(e) = substring_for {
                args.push(eval(e, scope, ctx)?);
            }
            call_scalar("substring", args)
        }
        Expr::Trim { trim_where, trim_what, expr, trim_characters } => {
            if trim_characters.is_some() {
                return Err(EngineError::new("UNSUPPORTED", "TRIM(..., chars)"));
            }
            let value = eval(expr, scope, ctx)?;
            let what = trim_what.as_ref().map(|e| eval(e, scope, ctx)).transpose()?;
            let Some(text) = value.to_text() else { return Ok(Value::Null) };
            let chars: Vec<char> = match what {
                Some(v) => v.to_text().unwrap_or_default().chars().collect(),
                None => vec![' ', '\t', '\n', '\r'],
            };
            let trimmed = match trim_where {
                Some(TrimWhereField::Leading) => text.trim_start_matches(chars.as_slice()),
                Some(TrimWhereField::Trailing) => text.trim_end_matches(chars.as_slice()),
                _ => text.trim_matches(chars.as_slice()),
            };
            Ok(Value::Str(trimmed.to_string()))
        }
        Expr::Position { expr, r#in } => {
            let needle = eval(expr, scope, ctx)?;
            let haystack = eval(r#in, scope, ctx)?;
            call_scalar("position", vec![needle, haystack])
        }
        Expr::Function(function) => {
            if function.over.is_some() {
                let key = expr.to_string();
                return match scope.windows.and_then(|(map, index)| map.get(&key).map(|v| v[index].clone())) {
                    Some(value) => Ok(value),
                    None => Err(EngineError::new("UNSUPPORTED", "ventana en este contexto")),
                };
            }
            if is_aggregate_call(function) {
                return match &scope.group {
                    Some(group) => call_aggregate(function, scope.columns, group.rows, group.members, ctx),
                    None => Err(EngineError::new("GROUP_BY", function.name.to_string())),
                };
            }
            if function.filter.is_some() || !function.within_group.is_empty() {
                return Err(EngineError::new("UNSUPPORTED", "FILTER/WITHIN GROUP"));
            }
            let name = function.name.to_string().to_lowercase();
            let (args, _, _) = crate::exec::function_args(&function.args)?;
            // IF y COALESCE evalúan de forma perezosa.
            if name == "if" || name == "iff" {
                if args.len() != 3 {
                    return Err(EngineError::new("ARITY", name));
                }
                return if eval(args[0], scope, ctx)?.truthy()? == Some(true) {
                    eval(args[1], scope, ctx)
                } else {
                    eval(args[2], scope, ctx)
                };
            }
            let values = args.iter().map(|a| eval(a, scope, ctx)).collect::<Result<Vec<_>>>()?;
            call_scalar(&name, values)
        }
        Expr::Subquery(query) => {
            let relation = ctx.subquery(query)?;
            if relation.columns.len() != 1 {
                return Err(EngineError::new("COLUMN_COUNT", "subconsulta escalar"));
            }
            match relation.rows.len() {
                0 => Ok(Value::Null),
                1 => Ok(relation.rows[0][0].clone()),
                _ => Err(EngineError::new("SCALAR_SUBQUERY", relation.rows.len().to_string())),
            }
        }
        Expr::Exists { subquery, negated } => {
            let relation = ctx.subquery(subquery)?;
            Ok(Value::Bool(relation.rows.is_empty() == *negated))
        }
        Expr::Wildcard(_) | Expr::QualifiedWildcard(..) => Err(EngineError::new("UNSUPPORTED", "*")),
        other => Err(EngineError::new("UNSUPPORTED", short(other))),
    }
}

fn short(expr: &Expr) -> String {
    let text = expr.to_string();
    text.chars().take(40).collect()
}

fn like(value: &Value, pattern: &Value, case_insensitive: bool, negated: bool) -> Value {
    let (Some(text), Some(pat)) = (value.to_text(), pattern.to_text()) else {
        return Value::Null;
    };
    let matched = if case_insensitive {
        like_match(&text.to_lowercase(), &pat.to_lowercase())
    } else {
        like_match(&text, &pat)
    };
    Value::Bool(matched != negated)
}
