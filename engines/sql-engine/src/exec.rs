//! Ejecución de consultas: FROM/JOIN, WHERE, GROUP BY, ventanas, QUALIFY,
//! proyección, DISTINCT, ORDER BY, LIMIT, CTE y operaciones de conjunto.

use sqlparser::ast::{
    Distinct, Expr, FunctionArg, FunctionArgExpr, FunctionArguments, GroupByExpr, Join, JoinConstraint, JoinOperator,
    LimitClause, ObjectName, ObjectNamePart, OrderBy, OrderByExpr, OrderByKind, OrderBySort, Query, Select,
    SelectItem, SelectItemQualifiedWildcardKind, SetExpr, SetOperator, SetQuantifier, TableFactor, TableWithJoins,
    Value as SqlValue, WildcardAdditionalOptions, WindowType,
};
use std::cell::{Cell, RefCell};
use std::cmp::Ordering;
use std::collections::HashMap;
use std::rc::Rc;

use crate::eval::{eval, Scope};
use crate::functions::{compute_window, contains_aggregate};
use crate::value::{sort_cmp, Value};
use crate::{EngineError, Result, MAX_ROWS, MAX_WORK};

#[derive(Clone, Debug)]
pub struct Column {
    /// Calificador en minúsculas (alias de tabla), si existe.
    pub qualifier: Option<String>,
    /// Nombre en minúsculas para resolver identificadores.
    pub name: String,
    /// Nombre tal y como se muestra.
    pub display: String,
}

impl Column {
    pub fn new(qualifier: Option<String>, display: &str) -> Self {
        Self { qualifier, name: display.to_lowercase(), display: display.to_string() }
    }
}

#[derive(Clone, Debug, Default)]
pub struct Relation {
    pub columns: Vec<Column>,
    pub rows: Vec<Vec<Value>>,
}

/// Contexto compartido: catálogo visible (tablas + CTE), presupuesto de
/// trabajo y caché de subconsultas no correlacionadas.
#[derive(Clone)]
pub struct Ctx {
    pub tables: HashMap<String, Rc<Relation>>,
    work: Rc<Cell<u64>>,
    pub subqueries: Rc<RefCell<HashMap<usize, Rc<Relation>>>>,
}

impl Ctx {
    pub fn new(tables: HashMap<String, Rc<Relation>>) -> Self {
        Self { tables, work: Rc::new(Cell::new(0)), subqueries: Rc::new(RefCell::new(HashMap::new())) }
    }

    fn with_table(&self, name: String, relation: Relation) -> Ctx {
        let mut next = self.clone();
        next.tables.insert(name, Rc::new(relation));
        next
    }

    /// Descuenta trabajo; falla con `ROW_LIMIT` si la consulta es demasiado costosa.
    pub fn charge(&self, units: u64) -> Result<()> {
        let total = self.work.get().saturating_add(units);
        self.work.set(total);
        if total > MAX_WORK {
            return Err(EngineError::new("ROW_LIMIT", "trabajo"));
        }
        Ok(())
    }

    /// Ejecuta (una sola vez) una subconsulta no correlacionada.
    pub fn subquery(&self, query: &Query) -> Result<Rc<Relation>> {
        let key = query as *const Query as usize;
        if let Some(found) = self.subqueries.borrow().get(&key) {
            return Ok(found.clone());
        }
        let relation = Rc::new(exec_query(query, self)?);
        self.subqueries.borrow_mut().insert(key, relation.clone());
        Ok(relation)
    }
}

fn check_rows(count: usize) -> Result<()> {
    if count > MAX_ROWS {
        return Err(EngineError::new("ROW_LIMIT", count.to_string()));
    }
    Ok(())
}

fn unsupported(what: &str) -> EngineError {
    EngineError::new("UNSUPPORTED", what)
}

pub fn exec_query(query: &Query, ctx: &Ctx) -> Result<Relation> {
    if query.fetch.is_some() || !query.locks.is_empty() || query.for_clause.is_some() {
        return Err(unsupported("FETCH/FOR"));
    }
    if query.settings.is_some() || query.format_clause.is_some() || !query.pipe_operators.is_empty() {
        return Err(unsupported("SETTINGS/FORMAT/|>"));
    }
    let mut ctx = ctx.clone();
    if let Some(with) = &query.with {
        if with.recursive {
            return Err(unsupported("WITH RECURSIVE"));
        }
        for cte in &with.cte_tables {
            let mut relation = exec_query(&cte.query, &ctx)?;
            check_rows(relation.rows.len())?;
            rename_columns(&mut relation, &cte.alias.columns.iter().map(|c| c.name.value.clone()).collect::<Vec<_>>())?;
            ctx = ctx.with_table(cte.alias.name.value.to_lowercase(), relation);
        }
    }
    let limit = limit_values(query.limit_clause.as_ref(), &ctx)?;
    match query.body.as_ref() {
        SetExpr::Select(select) => exec_select(select, query.order_by.as_ref(), limit, &ctx),
        body => {
            let relation = exec_set_expr(body, &ctx)?;
            finish_output(relation, query.order_by.as_ref(), limit, &ctx)
        }
    }
}

fn rename_columns(relation: &mut Relation, names: &[String]) -> Result<()> {
    if names.is_empty() {
        return Ok(());
    }
    if names.len() != relation.columns.len() {
        return Err(EngineError::new("COLUMN_COUNT", format!("{} != {}", names.len(), relation.columns.len())));
    }
    for (column, name) in relation.columns.iter_mut().zip(names) {
        *column = Column::new(column.qualifier.clone(), name);
    }
    Ok(())
}

fn exec_set_expr(body: &SetExpr, ctx: &Ctx) -> Result<Relation> {
    match body {
        SetExpr::Select(select) => exec_select(select, None, (None, 0), ctx),
        SetExpr::Query(query) => exec_query(query, ctx),
        SetExpr::Values(values) => {
            let mut rows = Vec::with_capacity(values.rows.len());
            let width = values.rows.first().map(|r| r.content.len()).unwrap_or(0);
            for row in &values.rows {
                if row.content.len() != width {
                    return Err(EngineError::new("COLUMN_COUNT", "VALUES"));
                }
                let scope = Scope::empty();
                rows.push(row.content.iter().map(|e| eval(e, &scope, ctx)).collect::<Result<Vec<_>>>()?);
            }
            check_rows(rows.len())?;
            let columns = (1..=width).map(|i| Column::new(None, &format!("col{i}"))).collect();
            Ok(Relation { columns, rows })
        }
        SetExpr::SetOperation { left, op, set_quantifier, right } => {
            let left = exec_set_expr(left, ctx)?;
            let right = exec_set_expr(right, ctx)?;
            if left.columns.len() != right.columns.len() {
                return Err(EngineError::new("COLUMN_COUNT", format!("{} != {}", left.columns.len(), right.columns.len())));
            }
            let all = match set_quantifier {
                SetQuantifier::All => true,
                SetQuantifier::Distinct | SetQuantifier::None => false,
                _ => return Err(unsupported("BY NAME")),
            };
            ctx.charge((left.rows.len() + right.rows.len()) as u64)?;
            let key = |row: &Vec<Value>| row.iter().map(Value::group_key).collect::<Vec<_>>().join("\u{1}");
            let rows = match op {
                SetOperator::Union => {
                    let mut rows = left.rows;
                    rows.extend(right.rows);
                    if all {
                        rows
                    } else {
                        dedupe(rows)
                    }
                }
                SetOperator::Intersect | SetOperator::Except | SetOperator::Minus => {
                    if all {
                        return Err(unsupported("INTERSECT/EXCEPT ALL"));
                    }
                    let right_keys: std::collections::HashSet<String> = right.rows.iter().map(key).collect();
                    let keep_present = matches!(op, SetOperator::Intersect);
                    dedupe(left.rows.into_iter().filter(|row| right_keys.contains(&key(row)) == keep_present).collect())
                }
            };
            check_rows(rows.len())?;
            let columns = left.columns.into_iter().map(|c| Column::new(None, &c.display)).collect();
            Ok(Relation { columns, rows })
        }
        _ => Err(EngineError::new("READ_ONLY", "DML")),
    }
}

fn dedupe(rows: Vec<Vec<Value>>) -> Vec<Vec<Value>> {
    let mut seen = std::collections::HashSet::new();
    rows.into_iter()
        .filter(|row| seen.insert(row.iter().map(Value::group_key).collect::<Vec<_>>().join("\u{1}")))
        .collect()
}

type Limit = (Option<usize>, usize);

fn limit_values(clause: Option<&LimitClause>, ctx: &Ctx) -> Result<Limit> {
    let constant = |expr: &Expr| -> Result<usize> {
        let value = eval(expr, &Scope::empty(), ctx)?;
        match value.as_i64()? {
            Some(n) if n >= 0 => Ok(n as usize),
            _ => Err(EngineError::new("TYPE", "LIMIT/OFFSET")),
        }
    };
    match clause {
        None => Ok((None, 0)),
        Some(LimitClause::LimitOffset { limit, offset, limit_by }) => {
            if !limit_by.is_empty() {
                return Err(unsupported("LIMIT BY"));
            }
            let limit = limit.as_ref().map(constant).transpose()?;
            let offset = offset.as_ref().map(|o| constant(&o.value)).transpose()?.unwrap_or(0);
            Ok((limit, offset))
        }
        Some(LimitClause::OffsetCommaLimit { offset, limit }) => Ok((Some(constant(limit)?), constant(offset)?)),
    }
}

// ---------------------------------------------------------------- FROM / JOIN

fn table_key(name: &ObjectName) -> Result<(String, String)> {
    let parts: Vec<String> = name
        .0
        .iter()
        .map(|part| match part {
            ObjectNamePart::Identifier(ident) => Ok(ident.value.to_lowercase()),
            ObjectNamePart::Function(_) => Err(unsupported("tabla-función")),
        })
        .collect::<Result<_>>()?;
    let last = parts.last().cloned().unwrap_or_default();
    Ok((parts.join("."), last))
}

fn qualify(relation: &Relation, qualifier: &str) -> Relation {
    Relation {
        columns: relation
            .columns
            .iter()
            .map(|c| Column { qualifier: Some(qualifier.to_string()), name: c.name.clone(), display: c.display.clone() })
            .collect(),
        rows: relation.rows.clone(),
    }
}

fn table_factor(factor: &TableFactor, ctx: &Ctx) -> Result<Relation> {
    match factor {
        TableFactor::Table { name, alias, args, version, sample, .. } => {
            if args.is_some() || version.is_some() || sample.is_some() {
                return Err(unsupported("TABLESAMPLE/VERSION/args"));
            }
            let (full, last) = table_key(name)?;
            let relation = ctx
                .tables
                .get(&full)
                .or_else(|| ctx.tables.get(&last))
                .ok_or_else(|| EngineError::new("UNKNOWN_TABLE", name.to_string()))?
                .clone();
            let qualifier = alias.as_ref().map(|a| a.name.value.to_lowercase()).unwrap_or(last);
            let mut relation = qualify(&relation, &qualifier);
            if let Some(alias) = alias {
                rename_columns(&mut relation, &alias.columns.iter().map(|c| c.name.value.clone()).collect::<Vec<_>>())?;
            }
            Ok(relation)
        }
        TableFactor::Derived { lateral, subquery, alias, sample } => {
            if *lateral || sample.is_some() {
                return Err(unsupported("LATERAL"));
            }
            let relation = exec_query(subquery, ctx)?;
            let qualifier = alias.as_ref().map(|a| a.name.value.to_lowercase()).unwrap_or_else(|| "subquery".into());
            let mut relation = qualify(&relation, &qualifier);
            if let Some(alias) = alias {
                rename_columns(&mut relation, &alias.columns.iter().map(|c| c.name.value.clone()).collect::<Vec<_>>())?;
            }
            Ok(relation)
        }
        TableFactor::NestedJoin { table_with_joins, alias } => {
            let relation = from_item(table_with_joins, ctx)?;
            Ok(match alias {
                Some(alias) => qualify(&relation, &alias.name.value.to_lowercase()),
                None => relation,
            })
        }
        _ => Err(unsupported("FROM")),
    }
}

fn from_item(item: &TableWithJoins, ctx: &Ctx) -> Result<Relation> {
    let mut relation = table_factor(&item.relation, ctx)?;
    for join in &item.joins {
        relation = apply_join(relation, join, ctx)?;
    }
    Ok(relation)
}

#[derive(Clone, Copy, PartialEq)]
enum JoinKind {
    Inner,
    Left,
    Right,
    Full,
    Cross,
    Semi,
    Anti,
}

fn apply_join(left: Relation, join: &Join, ctx: &Ctx) -> Result<Relation> {
    let right = table_factor(&join.relation, ctx)?;
    let (kind, constraint) = match &join.join_operator {
        JoinOperator::Join(c) | JoinOperator::Inner(c) => (JoinKind::Inner, Some(c)),
        JoinOperator::Left(c) | JoinOperator::LeftOuter(c) => (JoinKind::Left, Some(c)),
        JoinOperator::Right(c) | JoinOperator::RightOuter(c) => (JoinKind::Right, Some(c)),
        JoinOperator::FullOuter(c) => (JoinKind::Full, Some(c)),
        JoinOperator::CrossJoin(c) => (JoinKind::Cross, Some(c)),
        JoinOperator::Semi(c) | JoinOperator::LeftSemi(c) => (JoinKind::Semi, Some(c)),
        JoinOperator::Anti(c) | JoinOperator::LeftAnti(c) => (JoinKind::Anti, Some(c)),
        _ => return Err(unsupported("JOIN")),
    };
    join_relations(left, right, kind, constraint, ctx)
}

fn join_relations(left: Relation, right: Relation, kind: JoinKind, constraint: Option<&JoinConstraint>, ctx: &Ctx) -> Result<Relation> {
    let pairs = (left.rows.len() as u64).saturating_mul(right.rows.len() as u64);
    ctx.charge(pairs)?;
    let mut columns = left.columns.clone();
    columns.extend(right.columns.iter().cloned());

    // Condición de emparejamiento.
    let using: Vec<(usize, usize)>;
    let on: Option<&Expr>;
    match constraint {
        Some(JoinConstraint::On(expr)) => {
            on = Some(expr);
            using = Vec::new();
        }
        Some(JoinConstraint::Using(names)) => {
            on = None;
            using = names
                .iter()
                .map(|name| {
                    let (_, col) = table_key(name)?;
                    let l = left.columns.iter().position(|c| c.name == col);
                    let r = right.columns.iter().position(|c| c.name == col);
                    match (l, r) {
                        (Some(l), Some(r)) => Ok((l, r)),
                        _ => Err(EngineError::new("UNKNOWN_COLUMN", col)),
                    }
                })
                .collect::<Result<_>>()?;
        }
        Some(JoinConstraint::None) | None => {
            if !matches!(kind, JoinKind::Cross | JoinKind::Inner) {
                return Err(EngineError::new("PARSE", "JOIN sin ON"));
            }
            on = None;
            using = Vec::new();
        }
        Some(JoinConstraint::Natural) => return Err(unsupported("NATURAL JOIN")),
        Some(_) => return Err(unsupported("JOIN USING alias")),
    }

    let width_left = left.columns.len();
    let width_right = right.columns.len();
    let mut rows = Vec::new();
    let mut right_matched = vec![false; right.rows.len()];
    let mut combined = Vec::with_capacity(width_left + width_right);
    for l in &left.rows {
        let mut matched = false;
        for (ri, r) in right.rows.iter().enumerate() {
            combined.clear();
            combined.extend(l.iter().cloned());
            combined.extend(r.iter().cloned());
            let is_match = if let Some(expr) = on {
                let scope = Scope::row(&columns, &combined);
                eval(expr, &scope, ctx)?.truthy()? == Some(true)
            } else if !using.is_empty() {
                using.iter().all(|(li, rj)| {
                    crate::value::compare(&l[*li], &r[*rj]).ok().flatten() == Some(Ordering::Equal)
                })
            } else {
                true
            };
            if is_match {
                matched = true;
                right_matched[ri] = true;
                match kind {
                    JoinKind::Semi | JoinKind::Anti => break,
                    _ => {
                        rows.push(combined.clone());
                        check_rows(rows.len())?;
                    }
                }
            }
        }
        match kind {
            JoinKind::Semi if matched => rows.push(l.clone()),
            JoinKind::Anti if !matched => rows.push(l.clone()),
            JoinKind::Left | JoinKind::Full if !matched => {
                let mut row = l.clone();
                row.extend(std::iter::repeat_n(Value::Null, width_right));
                rows.push(row);
                check_rows(rows.len())?;
            }
            _ => {}
        }
    }
    if matches!(kind, JoinKind::Right | JoinKind::Full) {
        for (ri, r) in right.rows.iter().enumerate() {
            if !right_matched[ri] {
                let mut row: Vec<Value> = std::iter::repeat_n(Value::Null, width_left).collect();
                row.extend(r.iter().cloned());
                rows.push(row);
                check_rows(rows.len())?;
            }
        }
    }
    if matches!(kind, JoinKind::Semi | JoinKind::Anti) {
        return Ok(Relation { columns: left.columns, rows });
    }
    Ok(Relation { columns, rows })
}

fn build_from(from: &[TableWithJoins], ctx: &Ctx) -> Result<Relation> {
    let Some((first, rest)) = from.split_first() else {
        return Ok(Relation { columns: Vec::new(), rows: vec![Vec::new()] });
    };
    let mut relation = from_item(first, ctx)?;
    for item in rest {
        let right = from_item(item, ctx)?;
        relation = join_relations(relation, right, JoinKind::Cross, None, ctx)?;
    }
    Ok(relation)
}

// ---------------------------------------------------------------- SELECT

enum Projection<'a> {
    Column(usize, String),
    Expr(&'a Expr, String, bool),
}

impl Projection<'_> {
    fn name(&self) -> &str {
        match self {
            Projection::Column(_, name) | Projection::Expr(_, name, _) => name,
        }
    }
}

pub fn expr_name(expr: &Expr) -> String {
    match expr {
        Expr::Identifier(ident) => ident.value.clone(),
        Expr::CompoundIdentifier(parts) => parts.last().map(|p| p.value.clone()).unwrap_or_default(),
        Expr::Nested(inner) => expr_name(inner),
        other => other.to_string(),
    }
}

fn wildcard_columns(columns: &[Column], qualifier: Option<&str>, options: &WildcardAdditionalOptions) -> Result<Vec<usize>> {
    if options.opt_ilike.is_some() || options.opt_exclude.is_some() || options.opt_replace.is_some() || options.opt_rename.is_some() {
        return Err(unsupported("opciones de *"));
    }
    let excluded: Vec<String> = options
        .opt_except
        .as_ref()
        .map(|except| {
            std::iter::once(&except.first_element)
                .chain(except.additional_elements.iter())
                .map(|i| i.value.to_lowercase())
                .collect()
        })
        .unwrap_or_default();
    let selected: Vec<usize> = columns
        .iter()
        .enumerate()
        .filter(|(_, c)| qualifier.is_none_or(|q| c.qualifier.as_deref() == Some(q)))
        .filter(|(_, c)| !excluded.contains(&c.name))
        .map(|(i, _)| i)
        .collect();
    if let Some(q) = qualifier {
        if selected.is_empty() && !columns.iter().any(|c| c.qualifier.as_deref() == Some(q)) {
            return Err(EngineError::new("UNKNOWN_TABLE", q.to_string()));
        }
    }
    Ok(selected)
}

fn projections<'a>(select: &'a Select, columns: &[Column]) -> Result<Vec<Projection<'a>>> {
    let mut items = Vec::new();
    for item in &select.projection {
        match item {
            SelectItem::UnnamedExpr(expr) => items.push(Projection::Expr(expr, expr_name(expr), false)),
            SelectItem::ExprWithAlias { expr, alias } => items.push(Projection::Expr(expr, alias.value.clone(), true)),
            SelectItem::Wildcard(options) => {
                for i in wildcard_columns(columns, None, options)? {
                    items.push(Projection::Column(i, columns[i].display.clone()));
                }
            }
            SelectItem::QualifiedWildcard(SelectItemQualifiedWildcardKind::ObjectName(name), options) => {
                let (_, last) = table_key(name)?;
                for i in wildcard_columns(columns, Some(&last), options)? {
                    items.push(Projection::Column(i, columns[i].display.clone()));
                }
            }
            _ => return Err(unsupported("SELECT")),
        }
    }
    Ok(items)
}

/// Origen de cada clave de ordenación.
enum OrderSource<'a> {
    Output(usize),
    Expr(&'a Expr),
}

struct OrderKey<'a> {
    source: OrderSource<'a>,
    descending: bool,
    nulls_first: bool,
}

fn order_exprs(order_by: Option<&OrderBy>) -> Result<&[OrderByExpr]> {
    match order_by {
        None => Ok(&[]),
        Some(OrderBy { kind: OrderByKind::Expressions(exprs), .. }) => Ok(exprs),
        Some(_) => Err(unsupported("ORDER BY ALL")),
    }
}

fn literal_ordinal(expr: &Expr) -> Option<usize> {
    match expr {
        Expr::Value(v) => match &v.value {
            SqlValue::Number(n, _) => n.parse::<usize>().ok(),
            _ => None,
        },
        _ => None,
    }
}

fn order_keys<'a>(exprs: &'a [OrderByExpr], items: &[Projection]) -> Result<Vec<OrderKey<'a>>> {
    exprs
        .iter()
        .map(|o| {
            if o.with_fill.is_some() {
                return Err(unsupported("WITH FILL"));
            }
            let descending = matches!(o.options.sort, Some(OrderBySort::Desc));
            if matches!(o.options.sort, Some(OrderBySort::Using(_))) {
                return Err(unsupported("ORDER BY USING"));
            }
            // Spark: ASC → NULLS FIRST, DESC → NULLS LAST.
            let nulls_first = o.options.nulls_first.unwrap_or(!descending);
            let source = if let Some(n) = literal_ordinal(&o.expr) {
                if n == 0 || n > items.len() {
                    return Err(EngineError::new("ORDINAL", n.to_string()));
                }
                OrderSource::Output(n - 1)
            } else if let Expr::Identifier(ident) = &o.expr {
                let wanted = ident.value.to_lowercase();
                match items.iter().position(|p| matches!(p, Projection::Expr(_, name, true) if name.to_lowercase() == wanted)) {
                    Some(i) => OrderSource::Output(i),
                    None => OrderSource::Expr(&o.expr),
                }
            } else {
                OrderSource::Expr(&o.expr)
            };
            Ok(OrderKey { source, descending, nulls_first })
        })
        .collect()
}

fn compare_keys(a: &[Value], b: &[Value], keys: &[OrderKey]) -> Ordering {
    for (i, key) in keys.iter().enumerate() {
        let ordering = sort_cmp(&a[i], &b[i], key.nulls_first);
        let ordering = if key.descending {
            // Invertimos el orden de valores, pero respetamos la posición de nulos.
            match (a[i].is_null(), b[i].is_null()) {
                (false, false) => ordering.reverse(),
                _ => ordering,
            }
        } else {
            ordering
        };
        if ordering != Ordering::Equal {
            return ordering;
        }
    }
    Ordering::Equal
}

/// Una fila de salida con sus claves de ordenación.
struct Produced {
    values: Vec<Value>,
    keys: Vec<Value>,
}

fn finalize(mut produced: Vec<Produced>, keys: &[OrderKey], distinct: bool, limit: Limit, names: Vec<String>) -> Result<Relation> {
    if !keys.is_empty() {
        produced.sort_by(|a, b| compare_keys(&a.keys, &b.keys, keys));
    }
    let mut rows: Vec<Vec<Value>> = produced.into_iter().map(|p| p.values).collect();
    if distinct {
        rows = dedupe(rows);
    }
    let (limit, offset) = limit;
    let rows: Vec<Vec<Value>> = rows.into_iter().skip(offset).take(limit.unwrap_or(usize::MAX)).collect();
    let columns = names.iter().map(|n| Column::new(None, n)).collect();
    Ok(Relation { columns, rows })
}

fn finish_output(relation: Relation, order_by: Option<&OrderBy>, limit: Limit, ctx: &Ctx) -> Result<Relation> {
    let exprs = order_exprs(order_by)?;
    let names: Vec<String> = relation.columns.iter().map(|c| c.display.clone()).collect();
    let items: Vec<Projection> = names.iter().enumerate().map(|(i, n)| Projection::Column(i, n.clone())).collect();
    let keys = order_keys(exprs, &items)?;
    let mut produced = Vec::with_capacity(relation.rows.len());
    for row in &relation.rows {
        let scope = Scope::row(&relation.columns, row);
        let key_values = keys
            .iter()
            .map(|k| match k.source {
                OrderSource::Output(i) => Ok(row[i].clone()),
                OrderSource::Expr(e) => eval(e, &scope, ctx),
            })
            .collect::<Result<Vec<_>>>()?;
        produced.push(Produced { values: row.clone(), keys: key_values });
    }
    finalize(produced, &keys, false, limit, names)
}

fn check_select_support(select: &Select) -> Result<()> {
    if select.top.is_some() || select.into.is_some() {
        return Err(EngineError::new("READ_ONLY", "INTO/TOP"));
    }
    if !select.lateral_views.is_empty() || select.prewhere.is_some() || !select.connect_by.is_empty() {
        return Err(unsupported("LATERAL VIEW/PREWHERE/CONNECT BY"));
    }
    if !select.cluster_by.is_empty() || !select.distribute_by.is_empty() || !select.sort_by.is_empty() {
        return Err(unsupported("CLUSTER/DISTRIBUTE/SORT BY"));
    }
    if !select.named_window.is_empty() || select.exclude.is_some() || select.value_table_mode.is_some() {
        return Err(unsupported("WINDOW/EXCLUDE"));
    }
    if matches!(select.distinct, Some(Distinct::On(_))) {
        return Err(unsupported("DISTINCT ON"));
    }
    Ok(())
}

fn collect_windows<'a>(expr: &'a Expr, out: &mut Vec<&'a Expr>) {
    crate::functions::visit(expr, &mut |e| {
        if let Expr::Function(f) = e {
            if f.over.is_some() {
                out.push(e);
                return false;
            }
        }
        true
    });
}

pub fn exec_select(select: &Select, order_by: Option<&OrderBy>, limit: Limit, ctx: &Ctx) -> Result<Relation> {
    check_select_support(select)?;
    let mut relation = build_from(&select.from, ctx)?;
    if let Some(condition) = &select.selection {
        ctx.charge(relation.rows.len() as u64)?;
        let mut kept = Vec::with_capacity(relation.rows.len());
        for row in relation.rows {
            let scope = Scope::row(&relation.columns, &row);
            if eval(condition, &scope, ctx)?.truthy()? == Some(true) {
                kept.push(row);
            }
        }
        relation.rows = kept;
    }

    let items = projections(select, &relation.columns)?;
    let order_list = order_exprs(order_by)?;
    let keys = order_keys(order_list, &items)?;
    let names: Vec<String> = items.iter().map(|p| p.name().to_string()).collect();
    let distinct = matches!(select.distinct, Some(Distinct::Distinct));

    let group_exprs = resolve_group_by(select, &items, &relation.columns)?;
    let projection_exprs: Vec<&Expr> = items
        .iter()
        .filter_map(|p| match p {
            Projection::Expr(e, _, _) => Some(*e),
            _ => None,
        })
        .collect();
    let order_expr_refs: Vec<&Expr> = keys
        .iter()
        .filter_map(|k| match k.source {
            OrderSource::Expr(e) => Some(e),
            _ => None,
        })
        .collect();
    let aggregated = group_exprs.is_some()
        || projection_exprs.iter().any(|e| contains_aggregate(e))
        || select.having.as_ref().is_some_and(contains_aggregate)
        || order_expr_refs.iter().any(|e| contains_aggregate(e));

    if aggregated {
        return exec_aggregate(select, &relation, &items, &keys, group_exprs.unwrap_or_default(), distinct, limit, names, ctx);
    }
    if select.having.is_some() {
        return Err(EngineError::new("GROUP_BY", "HAVING"));
    }

    // Funciones de ventana (precalculadas por fila).
    let mut window_exprs = Vec::new();
    for e in projection_exprs.iter().chain(order_expr_refs.iter()) {
        collect_windows(e, &mut window_exprs);
    }
    if let Some(q) = &select.qualify {
        collect_windows(q, &mut window_exprs);
    }
    let mut windows: HashMap<String, Vec<Value>> = HashMap::new();
    for expr in window_exprs {
        let key = expr.to_string();
        if windows.contains_key(&key) {
            continue;
        }
        if let Expr::Function(function) = expr {
            match &function.over {
                Some(WindowType::WindowSpec(spec)) => {
                    ctx.charge(relation.rows.len() as u64)?;
                    let values = compute_window(function, spec, &relation, ctx)?;
                    windows.insert(key, values);
                }
                _ => return Err(unsupported("ventana con nombre")),
            }
        }
    }

    let mut produced = Vec::with_capacity(relation.rows.len());
    for (index, row) in relation.rows.iter().enumerate() {
        let scope = Scope::row(&relation.columns, row).with_windows(&windows, index);
        if let Some(q) = &select.qualify {
            if eval(q, &scope, ctx)?.truthy()? != Some(true) {
                continue;
            }
        }
        let values = items
            .iter()
            .map(|p| match p {
                Projection::Column(i, _) => Ok(row[*i].clone()),
                Projection::Expr(e, _, _) => eval(e, &scope, ctx),
            })
            .collect::<Result<Vec<_>>>()?;
        let key_values = keys
            .iter()
            .map(|k| match k.source {
                OrderSource::Output(i) => Ok(values[i].clone()),
                OrderSource::Expr(e) => eval(e, &scope, ctx),
            })
            .collect::<Result<Vec<_>>>()?;
        produced.push(Produced { values, keys: key_values });
    }
    finalize(produced, &keys, distinct, limit, names)
}

fn resolve_group_by(select: &Select, items: &[Projection], columns: &[Column]) -> Result<Option<Vec<Expr>>> {
    match &select.group_by {
        GroupByExpr::All(modifiers) => {
            if !modifiers.is_empty() {
                return Err(unsupported("GROUP BY modifiers"));
            }
            let exprs: Vec<Expr> = items
                .iter()
                .filter_map(|p| match p {
                    Projection::Expr(e, _, _) if !contains_aggregate(e) => Some((*e).clone()),
                    Projection::Column(i, _) => Some(column_expr(&columns[*i])),
                    _ => None,
                })
                .collect();
            Ok(Some(exprs))
        }
        GroupByExpr::Expressions(exprs, modifiers) => {
            if !modifiers.is_empty() {
                return Err(unsupported("GROUP BY modifiers"));
            }
            if exprs.is_empty() {
                return Ok(None);
            }
            let resolved = exprs
                .iter()
                .map(|expr| {
                    if let Some(n) = literal_ordinal(expr) {
                        return match items.get(n.wrapping_sub(1)) {
                            Some(Projection::Expr(e, _, _)) => Ok((*e).clone()),
                            Some(Projection::Column(i, _)) => Ok(column_expr(&columns[*i])),
                            None => Err(EngineError::new("ORDINAL", n.to_string())),
                        };
                    }
                    if let Expr::Identifier(ident) = expr {
                        let wanted = ident.value.to_lowercase();
                        let is_column = columns.iter().any(|c| c.name == wanted);
                        if !is_column {
                            if let Some(Projection::Expr(e, _, _)) =
                                items.iter().find(|p| matches!(p, Projection::Expr(_, name, true) if name.to_lowercase() == wanted))
                            {
                                return Ok((*e).clone());
                            }
                        }
                    }
                    Ok(expr.clone())
                })
                .collect::<Result<Vec<_>>>()?;
            Ok(Some(resolved))
        }
    }
}

fn column_expr(column: &Column) -> Expr {
    use sqlparser::ast::Ident;
    match &column.qualifier {
        Some(q) => Expr::CompoundIdentifier(vec![Ident::new(q.clone()), Ident::new(column.name.clone())]),
        None => Expr::Identifier(Ident::new(column.name.clone())),
    }
}

#[allow(clippy::too_many_arguments)]
fn exec_aggregate(
    select: &Select,
    relation: &Relation,
    items: &[Projection],
    keys: &[OrderKey],
    group_exprs: Vec<Expr>,
    distinct: bool,
    limit: Limit,
    names: Vec<String>,
    ctx: &Ctx,
) -> Result<Relation> {
    if select.qualify.is_some() {
        return Err(unsupported("QUALIFY con GROUP BY"));
    }
    for p in items {
        if let Projection::Expr(e, _, _) = p {
            let mut windows = Vec::new();
            collect_windows(e, &mut windows);
            if !windows.is_empty() {
                return Err(unsupported("ventana con GROUP BY"));
            }
        }
    }
    // Agrupar conservando el orden de aparición.
    let mut order: Vec<(Vec<Value>, Vec<usize>)> = Vec::new();
    let mut index: HashMap<String, usize> = HashMap::new();
    ctx.charge(relation.rows.len() as u64)?;
    for (i, row) in relation.rows.iter().enumerate() {
        let scope = Scope::row(&relation.columns, row);
        let key_values = group_exprs.iter().map(|e| eval(e, &scope, ctx)).collect::<Result<Vec<_>>>()?;
        let key = key_values.iter().map(Value::group_key).collect::<Vec<_>>().join("\u{1}");
        match index.get(&key) {
            Some(&g) => order[g].1.push(i),
            None => {
                index.insert(key, order.len());
                order.push((key_values, vec![i]));
            }
        }
    }
    if group_exprs.is_empty() && order.is_empty() {
        order.push((Vec::new(), Vec::new()));
    }
    let null_row: Vec<Value> = vec![Value::Null; relation.columns.len()];
    let mut produced = Vec::with_capacity(order.len());
    for (key_values, members) in &order {
        let first = members.first().map(|&i| relation.rows[i].as_slice()).unwrap_or(&null_row);
        let scope = Scope::row(&relation.columns, first).with_group(&relation.rows, members, &group_exprs, key_values);
        if let Some(having) = &select.having {
            if eval(having, &scope, ctx)?.truthy()? != Some(true) {
                continue;
            }
        }
        let values = items
            .iter()
            .map(|p| match p {
                Projection::Column(i, _) => eval(&column_expr(&relation.columns[*i]), &scope, ctx),
                Projection::Expr(e, _, _) => eval(e, &scope, ctx),
            })
            .collect::<Result<Vec<_>>>()?;
        let key_values = keys
            .iter()
            .map(|k| match k.source {
                OrderSource::Output(i) => Ok(values[i].clone()),
                OrderSource::Expr(e) => eval(e, &scope, ctx),
            })
            .collect::<Result<Vec<_>>>()?;
        produced.push(Produced { values, keys: key_values });
    }
    finalize(produced, keys, distinct, limit, names)
}

/// Argumentos posicionales de una función como expresiones.
pub fn function_args(args: &FunctionArguments) -> Result<(Vec<&Expr>, bool, bool)> {
    match args {
        FunctionArguments::None => Ok((Vec::new(), false, false)),
        FunctionArguments::Subquery(_) => Err(unsupported("subconsulta como argumento")),
        FunctionArguments::List(list) => {
            if !list.clauses.is_empty() {
                return Err(unsupported("cláusulas de función"));
            }
            let distinct = matches!(list.duplicate_treatment, Some(sqlparser::ast::DuplicateTreatment::Distinct));
            let mut exprs = Vec::new();
            let mut wildcard = false;
            for arg in &list.args {
                match arg {
                    FunctionArg::Unnamed(FunctionArgExpr::Expr(e)) => exprs.push(e),
                    FunctionArg::Unnamed(FunctionArgExpr::Wildcard) => wildcard = true,
                    _ => return Err(unsupported("argumento con nombre")),
                }
            }
            Ok((exprs, distinct, wildcard))
        }
    }
}
