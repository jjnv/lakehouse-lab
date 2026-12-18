//! Funciones escalares, agregados y funciones de ventana.

use sqlparser::ast::{Expr, Function, OrderBySort, WindowFrameBound, WindowFrameUnits, WindowSpec};
use std::cmp::Ordering;
use std::collections::{HashMap, HashSet};

use crate::eval::{eval, Scope};
use crate::exec::{function_args, Column, Ctx, Relation};
use crate::value::{compare, sort_cmp, Value};
use crate::{EngineError, Result};

const AGGREGATES: &[&str] = &[
    "count", "sum", "avg", "mean", "min", "max", "count_if", "max_by", "min_by", "any_value", "first", "last",
];

const NON_DETERMINISTIC: &[&str] = &[
    "current_date", "current_timestamp", "now", "rand", "random", "uuid", "curdate", "getdate",
];

fn lower_name(function: &Function) -> String {
    function.name.to_string().to_lowercase()
}

pub fn is_aggregate_call(function: &Function) -> bool {
    function.over.is_none() && AGGREGATES.contains(&lower_name(function).as_str())
}

/// Recorrido en preorden; si `visitor` devuelve `false` no desciende.
/// No entra en subconsultas (tienen su propio ámbito).
pub fn visit<'a>(expr: &'a Expr, visitor: &mut dyn FnMut(&'a Expr) -> bool) {
    if !visitor(expr) {
        return;
    }
    let mut go = |e: &'a Expr| visit(e, visitor);
    match expr {
        Expr::BinaryOp { left, right, .. } => {
            go(left);
            go(right);
        }
        Expr::UnaryOp { expr, .. }
        | Expr::Nested(expr)
        | Expr::IsNull(expr)
        | Expr::IsNotNull(expr)
        | Expr::IsTrue(expr)
        | Expr::IsNotTrue(expr)
        | Expr::IsFalse(expr)
        | Expr::IsNotFalse(expr)
        | Expr::Cast { expr, .. }
        | Expr::Extract { expr, .. }
        | Expr::Ceil { expr, .. }
        | Expr::Floor { expr, .. } => go(expr),
        Expr::IsDistinctFrom(a, b) | Expr::IsNotDistinctFrom(a, b) => {
            go(a);
            go(b);
        }
        Expr::Between { expr, low, high, .. } => {
            go(expr);
            go(low);
            go(high);
        }
        Expr::In { expr, target, .. } => {
            go(expr);
            if let sqlparser::ast::InTarget::List(list) = target {
                for e in list {
                    go(e);
                }
            }
        }
        Expr::Like { expr, pattern, .. } | Expr::ILike { expr, pattern, .. } => {
            go(expr);
            go(pattern);
        }
        Expr::Case { operand, conditions, else_result, .. } => {
            if let Some(o) = operand {
                go(o);
            }
            for when in conditions {
                go(&when.condition);
                go(&when.result);
            }
            if let Some(e) = else_result {
                go(e);
            }
        }
        Expr::Substring { expr, substring_from, substring_for, .. } => {
            go(expr);
            if let Some(e) = substring_from {
                go(e);
            }
            if let Some(e) = substring_for {
                go(e);
            }
        }
        Expr::Trim { expr, trim_what, .. } => {
            go(expr);
            if let Some(e) = trim_what {
                go(e);
            }
        }
        Expr::Position { expr, r#in } => {
            go(expr);
            go(r#in);
        }
        Expr::Function(function) => {
            if let Ok((args, _, _)) = function_args(&function.args) {
                for a in args {
                    go(a);
                }
            }
            if let Some(filter) = &function.filter {
                go(filter);
            }
        }
        _ => {}
    }
}

pub fn contains_aggregate(expr: &Expr) -> bool {
    let mut found = false;
    visit(expr, &mut |e| {
        if let Expr::Function(f) = e {
            if f.over.is_some() {
                return false;
            }
            if is_aggregate_call(f) {
                found = true;
                return false;
            }
        }
        true
    });
    found
}

// ---------------------------------------------------------------- agregados

pub fn call_aggregate(function: &Function, columns: &[Column], rows: &[Vec<Value>], members: &[usize], ctx: &Ctx) -> Result<Value> {
    aggregate_by_name(&lower_name(function), function, columns, rows, members, ctx)
}

fn aggregate_by_name(name: &str, function: &Function, columns: &[Column], rows: &[Vec<Value>], members: &[usize], ctx: &Ctx) -> Result<Value> {
    ctx.charge(members.len() as u64)?;
    let (args, distinct, wildcard) = function_args(&function.args)?;
    let evaluate = |expr: &Expr, i: usize| eval(expr, &Scope::row(columns, &rows[i]), ctx);

    let mut selected: Vec<usize> = Vec::with_capacity(members.len());
    for &i in members {
        if let Some(filter) = &function.filter {
            if evaluate(filter, i)?.truthy()? != Some(true) {
                continue;
            }
        }
        selected.push(i);
    }

    if name == "count" && (wildcard || args.is_empty()) {
        return Ok(Value::Int(selected.len() as i64));
    }
    if (name == "max_by" || name == "min_by") && args.len() == 2 {
        let mut best: Option<(Value, Value)> = None;
        for &i in &selected {
            let ordering = evaluate(args[1], i)?;
            if ordering.is_null() {
                continue;
            }
            let value = evaluate(args[0], i)?;
            let replace = match &best {
                None => true,
                Some((_, current)) => {
                    let cmp = compare(&ordering, current)?.unwrap_or(Ordering::Equal);
                    if name == "max_by" {
                        cmp == Ordering::Greater
                    } else {
                        cmp == Ordering::Less
                    }
                }
            };
            if replace {
                best = Some((value, ordering));
            }
        }
        return Ok(best.map(|(v, _)| v).unwrap_or(Value::Null));
    }
    if args.len() != 1 {
        return Err(EngineError::new("ARITY", name.to_string()));
    }
    let mut values = Vec::with_capacity(selected.len());
    for &i in &selected {
        values.push(evaluate(args[0], i)?);
    }
    if name == "count_if" {
        let mut count = 0;
        for v in &values {
            if v.truthy()? == Some(true) {
                count += 1;
            }
        }
        return Ok(Value::Int(count));
    }
    if name == "any_value" || name == "first" {
        return Ok(values.into_iter().next().unwrap_or(Value::Null));
    }
    if name == "last" {
        return Ok(values.into_iter().last().unwrap_or(Value::Null));
    }
    let mut values: Vec<Value> = values.into_iter().filter(|v| !v.is_null()).collect();
    if distinct {
        let mut seen = HashSet::new();
        values.retain(|v| seen.insert(v.group_key()));
    }
    match name {
        "count" => Ok(Value::Int(values.len() as i64)),
        "sum" => {
            if values.is_empty() {
                return Ok(Value::Null);
            }
            if values.iter().all(|v| matches!(v, Value::Int(_))) {
                let mut total: i64 = 0;
                let mut overflow = false;
                for v in &values {
                    if let Value::Int(i) = v {
                        match total.checked_add(*i) {
                            Some(t) => total = t,
                            None => overflow = true,
                        }
                    }
                }
                if !overflow {
                    return Ok(Value::Int(total));
                }
            }
            let mut total = 0.0;
            for v in &values {
                total += v.as_f64()?.unwrap_or(0.0);
            }
            Ok(Value::Float(total))
        }
        "avg" | "mean" => {
            if values.is_empty() {
                return Ok(Value::Null);
            }
            let mut total = 0.0;
            for v in &values {
                total += v.as_f64()?.unwrap_or(0.0);
            }
            Ok(Value::Float(total / values.len() as f64))
        }
        "min" | "max" => {
            let mut best: Option<Value> = None;
            for v in values {
                best = Some(match best {
                    None => v,
                    Some(current) => {
                        let cmp = compare(&v, &current)?.unwrap_or(Ordering::Equal);
                        let take = if name == "max" { cmp == Ordering::Greater } else { cmp == Ordering::Less };
                        if take {
                            v
                        } else {
                            current
                        }
                    }
                });
            }
            Ok(best.unwrap_or(Value::Null))
        }
        _ => Err(EngineError::new("UNSUPPORTED", name.to_string())),
    }
}

// ---------------------------------------------------------------- ventanas

fn constant_usize(expr: &Expr, ctx: &Ctx) -> Result<usize> {
    match eval(expr, &Scope::empty(), ctx)?.as_i64()? {
        Some(n) if n >= 0 => Ok(n as usize),
        _ => Err(EngineError::new("TYPE", "desplazamiento de ventana")),
    }
}

pub fn compute_window(function: &Function, spec: &WindowSpec, relation: &Relation, ctx: &Ctx) -> Result<Vec<Value>> {
    if spec.window_name.is_some() {
        return Err(EngineError::new("UNSUPPORTED", "ventana con nombre"));
    }
    let name = lower_name(function);
    let columns = &relation.columns;
    let rows = &relation.rows;
    let n_rows = rows.len();

    // Particiones en orden de aparición.
    let mut partitions: Vec<Vec<usize>> = Vec::new();
    let mut index: HashMap<String, usize> = HashMap::new();
    let mut order_keys: Vec<Vec<Value>> = Vec::with_capacity(n_rows);
    for (i, row) in rows.iter().enumerate() {
        let scope = Scope::row(columns, row);
        let key = spec
            .partition_by
            .iter()
            .map(|e| eval(e, &scope, ctx).map(|v| v.group_key()))
            .collect::<Result<Vec<_>>>()?
            .join("\u{1}");
        order_keys.push(spec.order_by.iter().map(|o| eval(&o.expr, &scope, ctx)).collect::<Result<Vec<_>>>()?);
        match index.get(&key) {
            Some(&p) => partitions[p].push(i),
            None => {
                index.insert(key, partitions.len());
                partitions.push(vec![i]);
            }
        }
    }
    let directions: Vec<(bool, bool)> = spec
        .order_by
        .iter()
        .map(|o| {
            let descending = matches!(o.options.sort, Some(OrderBySort::Desc));
            (descending, o.options.nulls_first.unwrap_or(!descending))
        })
        .collect();
    let compare_rows = |a: usize, b: usize| -> Ordering {
        for (k, (descending, nulls_first)) in directions.iter().enumerate() {
            let (x, y) = (&order_keys[a][k], &order_keys[b][k]);
            let mut ordering = sort_cmp(x, y, *nulls_first);
            if *descending && !x.is_null() && !y.is_null() {
                ordering = ordering.reverse();
            }
            if ordering != Ordering::Equal {
                return ordering;
            }
        }
        Ordering::Equal
    };

    let (args, _, _) = function_args(&function.args)?;
    let mut output = vec![Value::Null; n_rows];
    for partition in &mut partitions {
        partition.sort_by(|&a, &b| compare_rows(a, b));
        let n = partition.len();
        // Último par (empate de claves) de cada posición.
        let mut last_peer = vec![0; n];
        let mut end = n;
        for p in (0..n).rev() {
            if p + 1 < n && compare_rows(partition[p], partition[p + 1]) != Ordering::Equal {
                end = p + 1;
            }
            last_peer[p] = end - 1;
        }
        match name.as_str() {
            "row_number" => {
                for (p, &i) in partition.iter().enumerate() {
                    output[i] = Value::Int(p as i64 + 1);
                }
            }
            "rank" | "dense_rank" => {
                let mut rank = 0i64;
                let mut dense = 0i64;
                for p in 0..n {
                    if p == 0 || compare_rows(partition[p - 1], partition[p]) != Ordering::Equal {
                        rank = p as i64 + 1;
                        dense += 1;
                    }
                    output[partition[p]] = Value::Int(if name == "rank" { rank } else { dense });
                }
            }
            "lag" | "lead" => {
                if args.is_empty() || args.len() > 3 {
                    return Err(EngineError::new("ARITY", name));
                }
                let offset = args.get(1).map(|e| constant_usize(e, ctx)).transpose()?.unwrap_or(1);
                for p in 0..n {
                    let target = if name == "lag" { p.checked_sub(offset) } else { Some(p + offset).filter(|t| *t < n) };
                    let i = partition[p];
                    output[i] = match target {
                        Some(t) => eval(args[0], &Scope::row(columns, &rows[partition[t]]), ctx)?,
                        None => match args.get(2) {
                            Some(default) => eval(default, &Scope::row(columns, &rows[i]), ctx)?,
                            None => Value::Null,
                        },
                    };
                }
            }
            _ => {
                let frame_based = AGGREGATES.contains(&name.as_str()) || name == "first_value" || name == "last_value";
                if !frame_based {
                    return Err(EngineError::new("UNSUPPORTED", name));
                }
                for p in 0..n {
                    let (lo, hi) = frame_bounds(spec, p, n, last_peer[p], ctx)?;
                    let members: Vec<usize> = if lo <= hi && n > 0 { partition[lo..=hi].to_vec() } else { Vec::new() };
                    let value = match name.as_str() {
                        "first_value" | "last_value" => {
                            let pick = if name == "first_value" { members.first() } else { members.last() };
                            match (pick, args.first()) {
                                (Some(&i), Some(arg)) => eval(arg, &Scope::row(columns, &rows[i]), ctx)?,
                                (_, None) => return Err(EngineError::new("ARITY", name)),
                                _ => Value::Null,
                            }
                        }
                        _ => aggregate_by_name(&name, function, columns, rows, &members, ctx)?,
                    };
                    output[partition[p]] = value;
                }
            }
        }
    }
    Ok(output)
}

fn frame_bounds(spec: &WindowSpec, p: usize, n: usize, last_peer: usize, ctx: &Ctx) -> Result<(usize, usize)> {
    let last = n.saturating_sub(1);
    let Some(frame) = &spec.window_frame else {
        return Ok(if spec.order_by.is_empty() { (0, last) } else { (0, last_peer) });
    };
    let end_bound = frame.end_bound.clone().unwrap_or(WindowFrameBound::CurrentRow);
    match frame.units {
        WindowFrameUnits::Rows => {
            let bound = |b: &WindowFrameBound| -> Result<usize> {
                Ok(match b {
                    WindowFrameBound::CurrentRow => p,
                    WindowFrameBound::Preceding(None) => 0,
                    WindowFrameBound::Preceding(Some(e)) => p.saturating_sub(constant_usize(e, ctx)?),
                    WindowFrameBound::Following(None) => last,
                    WindowFrameBound::Following(Some(e)) => (p + constant_usize(e, ctx)?).min(last),
                })
            };
            let lo = bound(&frame.start_bound)?;
            let hi = bound(&end_bound)?;
            if lo > hi {
                return Ok((1, 0));
            }
            Ok((lo, hi))
        }
        WindowFrameUnits::Range => match (&frame.start_bound, &end_bound) {
            (WindowFrameBound::Preceding(None), WindowFrameBound::CurrentRow) => Ok((0, last_peer)),
            (WindowFrameBound::Preceding(None), WindowFrameBound::Following(None)) => Ok((0, last)),
            _ => Err(EngineError::new("UNSUPPORTED", "RANGE con desplazamiento")),
        },
        WindowFrameUnits::Groups => Err(EngineError::new("UNSUPPORTED", "GROUPS")),
    }
}

// ---------------------------------------------------------------- fechas

/// Devuelve (año, mes, día) si el texto empieza por `YYYY-MM-DD` válido.
pub fn date_part(text: &str) -> Option<(i64, i64, i64)> {
    let bytes = text.as_bytes();
    if bytes.len() < 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return None;
    }
    let y: i64 = text.get(0..4)?.parse().ok()?;
    let m: i64 = text.get(5..7)?.parse().ok()?;
    let d: i64 = text.get(8..10)?.parse().ok()?;
    if !(1..=12).contains(&m) || d < 1 || d > days_in_month(y, m) {
        return None;
    }
    if bytes.len() > 10 && !matches!(bytes[10], b' ' | b'T') {
        return None;
    }
    Some((y, m, d))
}

fn is_leap(y: i64) -> bool {
    (y % 4 == 0 && y % 100 != 0) || y % 400 == 0
}

fn days_in_month(y: i64, m: i64) -> i64 {
    match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if is_leap(y) => 29,
        _ => 28,
    }
}

/// Días desde 1970-01-01 (algoritmo de H. Hinnant).
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

fn format_date(y: i64, m: i64, d: i64) -> String {
    format!("{y:04}-{m:02}-{d:02}")
}

fn require_date(value: &Value) -> Result<Option<(i64, i64, i64)>> {
    let Some(text) = value.to_text() else { return Ok(None) };
    date_part(&text)
        .map(Some)
        .ok_or_else(|| EngineError::new("TYPE", format!("'{text}' no es una fecha")))
}

// ---------------------------------------------------------------- escalares

/// `%` = cualquier secuencia, `_` = un carácter.
pub fn like_match(text: &str, pattern: &str) -> bool {
    let t: Vec<char> = text.chars().collect();
    let p: Vec<char> = pattern.chars().collect();
    let (mut ti, mut pi) = (0, 0);
    let (mut star, mut mark) = (None, 0);
    while ti < t.len() {
        if pi < p.len() && (p[pi] == '_' || p[pi] == t[ti]) && p[pi] != '%' {
            ti += 1;
            pi += 1;
        } else if pi < p.len() && p[pi] == '%' {
            star = Some(pi);
            mark = ti;
            pi += 1;
        } else if let Some(s) = star {
            pi = s + 1;
            mark += 1;
            ti = mark;
        } else {
            return false;
        }
    }
    while pi < p.len() && p[pi] == '%' {
        pi += 1;
    }
    pi == p.len()
}

fn arity(name: &str, args: &[Value], min: usize, max: usize) -> Result<()> {
    if args.len() < min || args.len() > max {
        return Err(EngineError::new("ARITY", name.to_string()));
    }
    Ok(())
}

fn text_arg(v: &Value) -> Option<String> {
    v.to_text()
}

fn round_half_up(x: f64, digits: i64) -> f64 {
    let factor = 10f64.powi(digits as i32);
    (x * factor).round() / factor
}

pub fn call_scalar(name: &str, args: Vec<Value>) -> Result<Value> {
    if NON_DETERMINISTIC.contains(&name) {
        return Err(EngineError::new("NON_DETERMINISTIC", name.to_string()));
    }
    let any_null = args.iter().any(Value::is_null);
    Ok(match name {
        "coalesce" => args.into_iter().find(|v| !v.is_null()).unwrap_or(Value::Null),
        "ifnull" | "nvl" => {
            arity(name, &args, 2, 2)?;
            if args[0].is_null() { args[1].clone() } else { args[0].clone() }
        }
        "nullif" => {
            arity(name, &args, 2, 2)?;
            if compare(&args[0], &args[1])? == Some(Ordering::Equal) { Value::Null } else { args[0].clone() }
        }
        "isnull" => {
            arity(name, &args, 1, 1)?;
            Value::Bool(args[0].is_null())
        }
        "isnotnull" => {
            arity(name, &args, 1, 1)?;
            Value::Bool(!args[0].is_null())
        }
        "lower" | "lcase" | "upper" | "ucase" | "length" | "len" | "char_length" | "character_length" | "trim"
        | "ltrim" | "rtrim" | "initcap" | "reverse" => {
            arity(name, &args, 1, 1)?;
            let Some(s) = text_arg(&args[0]) else { return Ok(Value::Null) };
            match name {
                "lower" | "lcase" => Value::Str(s.to_lowercase()),
                "upper" | "ucase" => Value::Str(s.to_uppercase()),
                "trim" => Value::Str(s.trim().to_string()),
                "ltrim" => Value::Str(s.trim_start().to_string()),
                "rtrim" => Value::Str(s.trim_end().to_string()),
                "reverse" => Value::Str(s.chars().rev().collect()),
                "initcap" => Value::Str(
                    s.split(' ')
                        .map(|w| {
                            let mut c = w.chars();
                            match c.next() {
                                Some(f) => f.to_uppercase().collect::<String>() + &c.as_str().to_lowercase(),
                                None => String::new(),
                            }
                        })
                        .collect::<Vec<_>>()
                        .join(" "),
                ),
                _ => Value::Int(s.chars().count() as i64),
            }
        }
        "concat" => {
            if any_null {
                return Ok(Value::Null);
            }
            Value::Str(args.iter().filter_map(Value::to_text).collect())
        }
        "concat_ws" => {
            if args.is_empty() {
                return Err(EngineError::new("ARITY", name.to_string()));
            }
            let Some(sep) = text_arg(&args[0]) else { return Ok(Value::Null) };
            Value::Str(args[1..].iter().filter_map(Value::to_text).collect::<Vec<_>>().join(&sep))
        }
        "substring" | "substr" => {
            arity(name, &args, 2, 3)?;
            if any_null {
                return Ok(Value::Null);
            }
            let chars: Vec<char> = text_arg(&args[0]).unwrap_or_default().chars().collect();
            let len = chars.len() as i64;
            let pos = args[1].as_i64()?.unwrap_or(1);
            let start = if pos > 0 { pos - 1 } else if pos < 0 { (len + pos).max(0) } else { 0 };
            let count = match args.get(2) {
                Some(v) => v.as_i64()?.unwrap_or(0).max(0),
                None => len,
            };
            let end = (start + count).min(len);
            if start >= len || end <= start {
                Value::Str(String::new())
            } else {
                Value::Str(chars[start as usize..end as usize].iter().collect())
            }
        }
        "left" | "right" => {
            arity(name, &args, 2, 2)?;
            if any_null {
                return Ok(Value::Null);
            }
            let chars: Vec<char> = text_arg(&args[0]).unwrap_or_default().chars().collect();
            let n = (args[1].as_i64()?.unwrap_or(0).max(0) as usize).min(chars.len());
            Value::Str(if name == "left" { chars[..n].iter().collect() } else { chars[chars.len() - n..].iter().collect() })
        }
        "replace" => {
            arity(name, &args, 2, 3)?;
            if any_null {
                return Ok(Value::Null);
            }
            let s = text_arg(&args[0]).unwrap_or_default();
            let from = text_arg(&args[1]).unwrap_or_default();
            let to = args.get(2).and_then(text_arg).unwrap_or_default();
            if from.is_empty() { Value::Str(s) } else { Value::Str(s.replace(&from, &to)) }
        }
        "position" | "instr" | "locate" => {
            arity(name, &args, 2, 2)?;
            if any_null {
                return Ok(Value::Null);
            }
            // position/locate(subcadena, cadena); instr(cadena, subcadena).
            let (needle, haystack) = if name == "instr" { (&args[1], &args[0]) } else { (&args[0], &args[1]) };
            let haystack = text_arg(haystack).unwrap_or_default();
            let needle = text_arg(needle).unwrap_or_default();
            match haystack.find(&needle) {
                Some(byte) => Value::Int(haystack[..byte].chars().count() as i64 + 1),
                None => Value::Int(0),
            }
        }
        "round" => {
            arity(name, &args, 1, 2)?;
            if any_null {
                return Ok(Value::Null);
            }
            let digits = args.get(1).map(|v| v.as_i64()).transpose()?.flatten().unwrap_or(0);
            match &args[0] {
                Value::Int(i) if digits >= 0 => Value::Int(*i),
                Value::Int(i) => Value::Int(round_half_up(*i as f64, digits) as i64),
                other => Value::Float(round_half_up(other.as_f64()?.unwrap_or(0.0), digits)),
            }
        }
        "abs" | "floor" | "ceil" | "ceiling" | "sqrt" | "sign" | "signum" => {
            arity(name, &args, 1, 1)?;
            if any_null {
                return Ok(Value::Null);
            }
            match (name, &args[0]) {
                ("abs", Value::Int(i)) => Value::Int(i.abs()),
                ("floor" | "ceil" | "ceiling", Value::Int(i)) => Value::Int(*i),
                _ => {
                    let x = args[0].as_f64()?.unwrap_or(0.0);
                    match name {
                        "abs" => Value::Float(x.abs()),
                        "floor" => Value::Int(x.floor() as i64),
                        "ceil" | "ceiling" => Value::Int(x.ceil() as i64),
                        "sqrt" => {
                            if x < 0.0 {
                                Value::Null
                            } else {
                                Value::Float(x.sqrt())
                            }
                        }
                        _ => Value::Float(if x > 0.0 { 1.0 } else if x < 0.0 { -1.0 } else { 0.0 }),
                    }
                }
            }
        }
        "power" | "pow" | "mod" => {
            arity(name, &args, 2, 2)?;
            if any_null {
                return Ok(Value::Null);
            }
            if name == "mod" {
                if let (Value::Int(a), Value::Int(b)) = (&args[0], &args[1]) {
                    if *b == 0 {
                        return Err(EngineError::new("DIVIDE_BY_ZERO", "mod"));
                    }
                    return Ok(Value::Int(a % b));
                }
            }
            let a = args[0].as_f64()?.unwrap_or(0.0);
            let b = args[1].as_f64()?.unwrap_or(0.0);
            if name == "mod" {
                if b == 0.0 {
                    return Err(EngineError::new("DIVIDE_BY_ZERO", "mod"));
                }
                Value::Float(a % b)
            } else {
                Value::Float(a.powf(b))
            }
        }
        "greatest" | "least" => {
            let mut best: Option<Value> = None;
            for v in args.into_iter().filter(|v| !v.is_null()) {
                best = Some(match best {
                    None => v,
                    Some(current) => {
                        let cmp = compare(&v, &current)?.unwrap_or(Ordering::Equal);
                        let take = if name == "greatest" { cmp == Ordering::Greater } else { cmp == Ordering::Less };
                        if take {
                            v
                        } else {
                            current
                        }
                    }
                });
            }
            best.unwrap_or(Value::Null)
        }
        "year" | "month" | "day" | "dayofmonth" => {
            arity(name, &args, 1, 1)?;
            let Some((y, m, d)) = require_date(&args[0])? else { return Ok(Value::Null) };
            Value::Int(match name {
                "year" => y,
                "month" => m,
                _ => d,
            })
        }
        "to_date" | "date" => {
            arity(name, &args, 1, 1)?;
            let Some((y, m, d)) = require_date(&args[0])? else { return Ok(Value::Null) };
            Value::Str(format_date(y, m, d))
        }
        "date_trunc" | "trunc" => {
            arity(name, &args, 2, 2)?;
            // date_trunc(unidad, fecha) · trunc(fecha, unidad)
            let (unit, date) = if name == "date_trunc" { (&args[0], &args[1]) } else { (&args[1], &args[0]) };
            let Some((y, m, d)) = require_date(date)? else { return Ok(Value::Null) };
            let unit = text_arg(unit).unwrap_or_default().to_lowercase();
            match unit.as_str() {
                "year" | "yyyy" | "yy" => Value::Str(format_date(y, 1, 1)),
                "quarter" => Value::Str(format_date(y, (m - 1) / 3 * 3 + 1, 1)),
                "month" | "mon" | "mm" => Value::Str(format_date(y, m, 1)),
                "day" | "dd" => Value::Str(format_date(y, m, d)),
                other => return Err(EngineError::new("UNSUPPORTED", format!("{name}('{other}')"))),
            }
        }
        "datediff" => {
            arity(name, &args, 2, 2)?;
            let (Some(end), Some(start)) = (require_date(&args[0])?, require_date(&args[1])?) else {
                return Ok(Value::Null);
            };
            Value::Int(days_from_civil(end.0, end.1, end.2) - days_from_civil(start.0, start.1, start.2))
        }
        "date_add" | "date_sub" => {
            arity(name, &args, 2, 2)?;
            let Some((y, m, d)) = require_date(&args[0])? else { return Ok(Value::Null) };
            let Some(n) = args[1].as_i64()? else { return Ok(Value::Null) };
            let delta = if name == "date_add" { n } else { -n };
            let (y, m, d) = civil_from_days(days_from_civil(y, m, d) + delta);
            Value::Str(format_date(y, m, d))
        }
        other => return Err(EngineError::new("UNSUPPORTED", other.to_string())),
    })
}
