// Live-schema audit for the Mentorship module (added 2026-11-30).
//
// WHY: twice on 2026-11-30 a migration was committed to this repo but had
// never been run in Supabase (v23 mentor SELECT on vocation_stage_progress,
// and v23 help_request_responses). Nothing errors when that happens — RLS
// just returns zero rows — so it surfaced as "every stage shows Not
// Started" and a silently broken safeguarding reply flow.
//
// WHAT: reads every supabase/mentorship_schema*.sql in version order
// (later DROPs cancel earlier CREATEs) and prints ONE read-only SQL query.
// Paste it into the Supabase SQL Editor and Run: it lists only what the
// repo expects but the live database is MISSING (tables, columns, RLS
// policies, indexes, functions, views, RLS-enabled flags, authenticated
// grants), plus any live policy the repo doesn't know about. A clean
// result is a single TOTALS row.
//
// USAGE:  node supabase/audit-live-schema.js > audit.sql
//         (then paste audit.sql into the SQL Editor; it only SELECTs)
//
// Known limit: it parses the SQL with regexes, not a real SQL parser, so
// unusual statement shapes can be missed — treat a hit as "go and check",
// not proof.
const fs = require('fs');
const path = require('path');
const dir = process.argv[2] || __dirname;
const files = fs.readdirSync(dir).filter(f => /^mentorship_schema.*\.sql$/.test(f));
const ver = f => { const m = f.match(/_v(\d+)/); return m ? Number(m[1]) : 1; };
// Same version: the base file (v3.sql) runs before its fixes (v3_fix_*.sql).
const base = f => f.replace(/.sql$/, '');
files.sort((a, b) => ver(a) - ver(b) || (base(a) < base(b) ? -1 : base(a) > base(b) ? 1 : 0));

const strip = s => s.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const unq = s => s.replace(/"/g, '');
const tblName = s => unq(s).replace(/^mentorship\./i, '').toLowerCase();

const tables = new Map();  // table -> Set(columns)
const policies = new Map(); // `${table}|${name}` -> {table,name,cmd,file}
const indexes = new Map();
const functions = new Map();
const views = new Map();
const rls = new Set();
const grants = new Map(); // `${table}|${priv}` (authenticated only)
const origin = {};

for (const f of files) {
  const sql = strip(fs.readFileSync(path.join(dir, f), 'utf8'));
  // Split on semicolons not inside $$ bodies
  const parts = [];
  let buf = '', inDollar = false;
  for (let i = 0; i < sql.length; i++) {
    if (sql.startsWith('$$', i)) { inDollar = !inDollar; buf += '$$'; i++; continue; }
    if (sql[i] === ';' && !inDollar) { parts.push(buf); buf = ''; } else buf += sql[i];
  }
  parts.push(buf);
  for (const raw of parts) {
    const s = raw.trim().replace(/\s+/g, ' ');
    let m;
    if ((m = s.match(/^CREATE TABLE (?:IF NOT EXISTS )?(mentorship\.[\w"]+) ?\((.*)\)$/i))) {
      const t = tblName(m[1]);
      const cols = tables.get(t) || new Set();
      let depth = 0, cur = '';
      const defs = [];
      for (const ch of m[2]) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { defs.push(cur); cur = ''; } else cur += ch; }
      defs.push(cur);
      defs.map(d => d.trim()).forEach(d => {
        const w = d.split(' ')[0];
        if (!w || /^(CONSTRAINT|PRIMARY|UNIQUE|FOREIGN|CHECK|EXCLUDE)$/i.test(w)) return;
        cols.add(unq(w).toLowerCase());
      });
      tables.set(t, cols); origin['table|' + t] = f;
    } else if ((m = s.match(/^ALTER TABLE (?:IF EXISTS )?(?:ONLY )?(mentorship\.[\w"]+) (.*)$/i))) {
      const t = tblName(m[1]);
      if (/ENABLE ROW LEVEL SECURITY/i.test(m[2])) rls.add(t);
      for (const a of m[2].matchAll(/ADD COLUMN (?:IF NOT EXISTS )?"?(\w+)"?/gi)) { (tables.get(t) || tables.set(t, new Set()).get(t)).add(a[1].toLowerCase()); origin[`col|${t}.${a[1].toLowerCase()}`] = f; }
      for (const a of m[2].matchAll(/DROP COLUMN (?:IF EXISTS )?"?(\w+)"?/gi)) tables.get(t)?.delete(a[1].toLowerCase());
      for (const a of m[2].matchAll(/RENAME COLUMN "?(\w+)"? TO "?(\w+)"?/gi)) { tables.get(t)?.delete(a[1].toLowerCase()); tables.get(t)?.add(a[2].toLowerCase()); }
    } else if ((m = s.match(/^DROP TABLE (?:IF EXISTS )?(mentorship\.[\w"]+)/i))) {
      tables.delete(tblName(m[1]));
    } else if ((m = s.match(/^CREATE POLICY "([^"]+)" ON (mentorship\.[\w"]+)(.*)$/i))) {
      const t = tblName(m[2]);
      const cmd = ((m[3].match(/FOR (ALL|SELECT|INSERT|UPDATE|DELETE)/i) || [, 'ALL'])[1]).toUpperCase();
      policies.set(`${t}|${m[1]}`, { table: t, name: m[1], cmd, file: f });
    } else if ((m = s.match(/^DROP POLICY (?:IF EXISTS )?"([^"]+)" ON (mentorship\.[\w"]+)/i))) {
      policies.delete(`${tblName(m[2])}|${m[1]}`);
    } else if ((m = s.match(/^CREATE (?:UNIQUE )?INDEX (?:CONCURRENTLY )?(?:IF NOT EXISTS )?"?(\w+)"? ON (mentorship\.[\w"]+)/i))) {
      indexes.set(m[1].toLowerCase(), f);
    } else if ((m = s.match(/^DROP INDEX (?:IF EXISTS )?(?:mentorship\.)?"?(\w+)"?/i))) {
      indexes.delete(m[1].toLowerCase());
    } else if ((m = s.match(/^CREATE (?:OR REPLACE )?FUNCTION (mentorship\.[\w"]+|public\.[\w"]+)/i))) {
      functions.set(unq(m[1]).toLowerCase(), f);
    } else if ((m = s.match(/^DROP FUNCTION (?:IF EXISTS )?(mentorship\.[\w"]+|public\.[\w"]+)/i))) {
      functions.delete(unq(m[1]).toLowerCase());
    } else if ((m = s.match(/^CREATE (?:OR REPLACE )?VIEW (mentorship\.[\w"]+)/i))) {
      views.set(tblName(m[1]), f);
    } else if ((m = s.match(/^DROP VIEW (?:IF EXISTS )?(mentorship\.[\w"]+)/i))) {
      views.delete(tblName(m[1]));
    } else if ((m = s.match(/^GRANT ([A-Z, ]+) ON (?:TABLE )?(mentorship\.[\w"]+) TO (.*)$/i))) {
      if (!/\bauthenticated\b/i.test(m[3])) continue;
      const t = tblName(m[2]);
      const privs = /^ALL/i.test(m[1].trim()) ? ['SELECT', 'INSERT', 'UPDATE', 'DELETE'] : m[1].split(',').map(p => p.trim().toUpperCase());
      privs.forEach(p => grants.set(`${t}|${p}`, f));
    }
  }
}

const expected = {
  tables: [...tables.keys()].map(t => ({ t, f: origin['table|' + t] || '' })),
  columns: [...tables].flatMap(([t, cols]) => [...cols].map(c => ({ t, c, f: origin[`col|${t}.${c}`] || origin['table|' + t] || '' }))),
  policies: [...policies.values()].map(p => ({ t: p.table, n: p.name, c: p.cmd, f: p.file })),
  indexes: [...indexes].map(([i, f]) => ({ i, f })),
  functions: [...functions].map(([fn, f]) => ({ s: fn.split('.')[0], n: fn.split('.')[1], f })),
  views: [...views].map(([v, f]) => ({ v, f })),
  rls: [...rls],
  grants: [...grants].map(([k, f]) => ({ t: k.split('|')[0], p: k.split('|')[1], f })),
};
const json = JSON.stringify(expected);
const counts = Object.fromEntries(Object.entries(expected).map(([k, v]) => [k, v.length]));
const out = (`with e as (select $jx$${json}$jx$::jsonb as j)
select 'TOTALS checked ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ')}' as missing
union all
select 'table ' || (x->>'t') || '  (' || (x->>'f') || ')' from e, jsonb_array_elements(j->'tables') x
  where to_regclass('mentorship.' || (x->>'t')) is null
union all
select 'column ' || (x->>'t') || '.' || (x->>'c') || '  (' || (x->>'f') || ')' from e, jsonb_array_elements(j->'columns') x
  where to_regclass('mentorship.' || (x->>'t')) is not null
    and not exists (select 1 from information_schema.columns c where c.table_schema = 'mentorship' and c.table_name = x->>'t' and c.column_name = x->>'c')
union all
select 'policy ' || (x->>'t') || ' :: ' || (x->>'n') || ' [' || (x->>'c') || ']  (' || (x->>'f') || ')' from e, jsonb_array_elements(j->'policies') x
  where not exists (select 1 from pg_policies p where p.schemaname = 'mentorship' and p.tablename = x->>'t' and p.policyname = x->>'n')
union all
select 'index ' || (x->>'i') || '  (' || (x->>'f') || ')' from e, jsonb_array_elements(j->'indexes') x
  where not exists (select 1 from pg_indexes i where i.indexname = x->>'i')
union all
select 'function ' || (x->>'s') || '.' || (x->>'n') || '  (' || (x->>'f') || ')' from e, jsonb_array_elements(j->'functions') x
  where not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = x->>'s' and p.proname = x->>'n')
union all
select 'view ' || (x->>'v') || '  (' || (x->>'f') || ')' from e, jsonb_array_elements(j->'views') x
  where to_regclass('mentorship.' || (x->>'v')) is null
union all
select 'rls-off ' || x  from e, jsonb_array_elements_text(j->'rls') x
  where to_regclass('mentorship.' || x) is not null and not (select relrowsecurity from pg_class where oid = to_regclass('mentorship.' || x))
union all
select 'grant authenticated ' || (x->>'p') || ' on ' || (x->>'t') || '  (' || (x->>'f') || ')' from e, jsonb_array_elements(j->'grants') x
  where to_regclass('mentorship.' || (x->>'t')) is not null and not has_table_privilege('authenticated', 'mentorship.' || (x->>'t'), x->>'p')
union all
select 'extra-policy ' || p.tablename || ' :: ' || p.policyname || ' [' || p.cmd || ']' from pg_policies p, e
  where p.schemaname = 'mentorship' and not exists (select 1 from jsonb_array_elements(j->'policies') x where x->>'t' = p.tablename and x->>'n' = p.policyname);
`);
if (process.argv[3]) { fs.writeFileSync(process.argv[3], out); console.error(JSON.stringify(counts)); } else process.stdout.write(out);
