/** Resaltado SQL mínimo para el editor del SQL Lab: sin dependencias ni HTML. */
export type SqlTokenKind = "keyword" | "function" | "string" | "number" | "comment" | "operator" | "identifier" | "space";
export type SqlToken = { kind: SqlTokenKind; text: string };

const KEYWORDS = new Set([
  "all", "and", "anti", "as", "asc", "between", "by", "case", "cast", "cross", "desc", "distinct", "else", "end", "except",
  "exists", "false", "filter", "first", "following", "from", "full", "group", "having", "if", "ilike", "in", "inner",
  "intersect", "interval", "is", "join", "last", "left", "like", "limit", "not", "null", "nulls", "offset", "on", "or",
  "order", "outer", "over", "partition", "preceding", "qualify", "range", "right", "rows", "select", "semi", "then",
  "true", "try_cast", "union", "unbounded", "current", "row", "using", "values", "when", "where", "window", "with",
]);

const PATTERNS: Array<[SqlTokenKind, RegExp]> = [
  ["space", /\s+/y],
  ["comment", /--[^\n]*/y],
  ["comment", /\/\*[\s\S]*?(?:\*\/|$)/y],
  ["string", /'(?:[^']|'')*(?:'|$)/y],
  ["identifier", /"(?:[^"]|"")*(?:"|$)/y],
  ["identifier", /`[^`]*(?:`|$)/y],
  ["number", /\d+(?:\.\d+)?(?:e[+-]?\d+)?/iy],
  ["identifier", /[A-Za-z_\u00C0-\uFFFF][\w\u00C0-\uFFFF]*/y],
  ["operator", /<=>|<>|!=|<=|>=|\|\||::|[-+*/%=<>(),.;]/y],
];

export function tokenizeSql(sql: string): SqlToken[] {
  const tokens: SqlToken[] = [];
  let index = 0;
  while (index < sql.length) {
    let matched = false;
    for (const [kind, pattern] of PATTERNS) {
      pattern.lastIndex = index;
      const match = pattern.exec(sql);
      if (!match || match[0].length === 0) continue;
      let finalKind = kind;
      if (kind === "identifier" && /^[A-Za-z_]/.test(match[0])) {
        const lower = match[0].toLowerCase();
        const rest = sql.slice(index + match[0].length);
        if (KEYWORDS.has(lower) && !(lower === "if" && !/^\s*\(/.test(rest))) finalKind = "keyword";
        else if (/^\s*\(/.test(rest)) finalKind = "function";
      }
      tokens.push({ kind: finalKind, text: match[0] });
      index += match[0].length;
      matched = true;
      break;
    }
    if (!matched) {
      tokens.push({ kind: "operator", text: sql[index] });
      index += 1;
    }
  }
  return tokens;
}
