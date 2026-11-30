#!/usr/bin/env node
/**
 * Copy the v2 UI from the main repo into ./src, READ-ONLY on the main repo.
 *
 * Starting from every v2 page it follows each `@/…` / relative import and copies what it
 * reaches. Mechanical rewrites applied to copied code:
 *
 *   fetch(…)  → spreixFetch(…)   (+ import { apiFetch as spreixFetch } from '@/lib/http')
 *   window.location.{origin, href}  → helpers in src/native/web-links.ts (share links, OAuth, hash-routing)
 *   from '@prisma/client'  → '@/types/prisma-enums'   (enums + model scalar types, generated from schema.prisma)
 *
 * apiFetch prefixes the API base URL and attaches the bearer token to root-relative /api/
 * paths ONLY; absolute URLs (S3 signed URLs, third parties) pass through untouched, so the
 * token never leaves our own backend. The alias avoids colliding with files that declare
 * their own `apiFetch` (rewriting their inner fetch() to it would recurse).
 *
 * Import handling (imports are parsed with the TypeScript AST):
 *   - runtime imports are copied whole; a server-only file reached that way is an ERROR
 *     (exit 1): it would be dead or broken in a static bundle.
 *   - type-only imports are erased at build but `tsc` needs them. A server-only target is
 *     reduced to a "types projection": only the interface/type declarations the importers
 *     actually name, plus the declarations those depend on. Non-server targets are copied whole.
 *   - CONSTANTS_ONLY modules keep just their `export const X = <literal>` lines.
 *   - `app/actions/*` (`'use server'`) are replaced by REST adapters in src/actions.
 *
 * Also generated: src/app-shell/routes.generated.tsx, src/types/prisma-enums.ts, tailwind.config.ts.
 * Files written by the previous run are removed first (scripts/.synced-files.json), so a file
 * that is no longer reachable cannot linger. Do not hand-edit ported files; app-specific code
 * lives in src/{actions,app-shell,native,shims} and src/lib/http.ts.
 *
 * Usage: node scripts/sync-from-main.mjs [--dry]
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, readdirSync, rmSync, rmdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
// TypeScript 7 (the repo's tsc) has no JS compiler API; tooling uses a TS 5 alias.
import ts from 'typescript5';

const MAIN_SRC = process.env.SPREIX_MAIN_SRC
  ?? '/Users/shashanksaxena/Documents/Personal/Code/spreix-notetaker/services/web/src';
const MAIN_WEB = resolve(MAIN_SRC, '..');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEST = join(ROOT, 'src');
const MANIFEST = join(ROOT, 'scripts', '.synced-files.json');
const DRY = process.argv.includes('--dry');

// Not shipped: marketing (landing, compare), web sign-in (the apps sign in through the system
// browser; see docs/handoff/backend-changes.md §1), the bare /v2 redirect page, and the developer component showcase
// (/v2/chassis: "not served in production builds" upstream).
const EXCLUDED_PAGES = [/^app\/v2\/(landing|compare|login|chassis)\//, /^app\/v2\/page\.tsx$/];

function listPages(dir = 'app/v2') {
  const out = [];
  for (const name of readdirSync(join(MAIN_SRC, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(MAIN_SRC, rel)).isDirectory()) out.push(...listPages(rel));
    else if (name === 'page.tsx' && !EXCLUDED_PAGES.some((re) => re.test(rel))) out.push(rel);
  }
  return out.sort();
}

const PAGES = listPages();
const ENTRIES = [...PAGES, 'styles/v2/tokens.css', 'app/globals.css', 'types/vendor.d.ts'];

// Replaced by our own implementation; never copied from main.
const REPLACED_BY_US = new Set(['app/v2/layout.tsx', 'app/v2/fonts.ts', 'app/actions/agents.ts', 'app/actions/analysis.ts']);
// Generic helpers whose fetch() targets third-party URLs (e.g. S3 signed URLs): no base URL, no bearer.
const KEEP_BARE_FETCH = new Set(['lib/retry.ts']);
// Server-only modules of which the UI imports only plain constants.
const CONSTANTS_ONLY = new Set(['lib/webhooks/signature.ts']);

const EXTS = ['', '.ts', '.tsx', '.css', '/index.ts', '/index.tsx'];
// Importing Prisma *models/enums* from '@prisma/client' is fine (rewritten to generated types);
// importing its runtime values (PrismaClient, Prisma) is server-only.
const SERVER_ONLY_RE = /['"]use server['"]|import\s*\{[^}]*\b(?:PrismaClient|Prisma)\b[^}]*\}\s*from\s*['"]@prisma\/client['"]|@\/lib\/prisma|next\/headers|next\/cache|next\/server|server-only|from ['"](?:node:)?(?:fs|path|crypto|child_process)['"]/;
const TYPE_IMPORT_RE = /^\s*(?:import|export)\s+type\s[^;]*?from\s+['"][^'"]+['"];?/gms;

const inMain = (rel) => join(MAIN_SRC, rel);
const stripTypeImports = (src) => src.replace(TYPE_IMPORT_RE, '');
const isTest = (rel) => /\.(test|spec)\.[tj]sx?$/.test(rel) || rel.startsWith('test/');
const report = { serverOnly: [], unresolved: [], keptBare: [], eventSource: [], projected: [], rewritten: 0 };

function resolveImport(spec, fromRel) {
  if (!(spec.startsWith('@/') || spec.startsWith('.'))) return null;
  const base = spec.startsWith('@/') ? spec.slice(2) : join(dirname(fromRel), spec);
  for (const ext of EXTS) {
    const cand = base + ext;
    if (existsSync(inMain(cand)) && statSync(inMain(cand)).isFile()) return cand;
  }
  report.unresolved.push(`${fromRel} -> ${spec}`);
  return null;
}

/**
 * Every import/re-export of a TS/TSX file, resolved. `names` is the set of imported names,
 * or null when the whole module is wanted (default, namespace, side-effect, export *, import()).
 * `runtime` is false when the import is erased (import type / all specifiers type-only).
 */
function importsOf(rel, src) {
  if (!/\.tsx?$/.test(rel)) return [];
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, rel.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out = [];
  const add = (spec, names, runtime) => {
    const target = resolveImport(spec, rel);
    if (target) out.push({ target, names, runtime });
  };
  const visit = (node) => {
    if (ts.isImportDeclaration(node)) {
      const c = node.importClause;
      const spec = node.moduleSpecifier.text;
      if (!c) add(spec, null, true);
      else if (c.isTypeOnly) add(spec, c.namedBindings && ts.isNamedImports(c.namedBindings) && !c.name ? new Set(c.namedBindings.elements.map((e) => (e.propertyName ?? e.name).text)) : null, false);
      else if (c.name || (c.namedBindings && ts.isNamespaceImport(c.namedBindings))) add(spec, null, true);
      else if (c.namedBindings && ts.isNamedImports(c.namedBindings)) {
        const els = c.namedBindings.elements;
        const names = new Set(els.map((e) => (e.propertyName ?? e.name).text));
        add(spec, names, els.some((e) => !e.isTypeOnly));
      }
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      const names = node.exportClause && ts.isNamedExports(node.exportClause) ? new Set(node.exportClause.elements.map((e) => (e.propertyName ?? e.name).text)) : null;
      add(node.moduleSpecifier.text, names, !node.isTypeOnly);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) {
      add(node.arguments[0].text, null, true);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

/**
 * Keep the interface/type declarations in `wanted` (null = all) plus the local declarations
 * they mention, and the imports those need (as type-only). Returns the text and the module
 * specifiers it still imports, so the caller can fetch those too.
 */
function projectToTypes(rel, src, wanted) {
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const decls = new Map();
  for (const s of sf.statements) {
    if (ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) decls.set(s.name.text, s);
  }
  const keep = new Set(wanted ? [...wanted].filter((n) => decls.has(n)) : decls.keys());
  for (let grew = true; grew;) {
    grew = false;
    for (const name of [...keep]) {
      const text = decls.get(name).getText(sf);
      for (const other of decls.keys()) {
        if (!keep.has(other) && new RegExp(`\\b${other}\\b`).test(text)) { keep.add(other); grew = true; }
      }
    }
  }
  const kept = sf.statements.filter((s) => (ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) && keep.has(s.name.text));
  const keptText = kept.map((s) => s.getText(sf)).join('\n');
  const imports = [];
  const specs = [];
  for (const s of sf.statements) {
    if (!ts.isImportDeclaration(s) || !s.importClause) continue;
    const c = s.importClause;
    const used = [];
    if (c.name && new RegExp(`\\b${c.name.text}\\b`).test(keptText)) used.push(`default as ${c.name.text}`);
    if (c.namedBindings && ts.isNamedImports(c.namedBindings)) {
      for (const e of c.namedBindings.elements) {
        if (new RegExp(`\\b${e.name.text}\\b`).test(keptText)) used.push(e.propertyName ? `${e.propertyName.text} as ${e.name.text}` : e.name.text);
      }
    }
    if (used.length) {
      imports.push(`import type { ${used.join(', ')} } from ${s.moduleSpecifier.getText(sf)};`);
      specs.push({ spec: s.moduleSpecifier.text, names: new Set(used.map((u) => u.split(' as ')[0])) });
    }
  }
  const header = `// TYPES-ONLY projection of services/web/src/${rel} (the real module is server-only).\n// Generated by scripts/sync-from-main.mjs; do not edit.\n`;
  return { text: header + [...imports, ...kept.map((s) => s.getFullText(sf).trim())].join('\n\n') + '\n', specs };
}

function projectToConstants(rel, src) {
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const isLiteral = (n) =>
    ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isNumericLiteral(n) ||
    (ts.isPrefixUnaryExpression(n) && ts.isNumericLiteral(n.operand));
  const keep = sf.statements.filter(
    (s) =>
      ts.isVariableStatement(s) &&
      s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) &&
      (s.declarationList.flags & ts.NodeFlags.Const) &&
      s.declarationList.declarations.every((d) => d.initializer && isLiteral(d.initializer)),
  );
  const header = `// CONSTANTS-ONLY projection of services/web/src/${rel} (the real module is server-only).\n// Generated by scripts/sync-from-main.mjs; do not edit.\n`;
  return header + keep.map((s) => s.getFullText(sf).trim()).join('\n') + '\n';
}

const SCALARS = { String: 'string', Int: 'number', Float: 'number', Decimal: 'number', Boolean: 'boolean', DateTime: 'Date', Json: 'unknown', BigInt: 'bigint', Bytes: 'Uint8Array' };

/**
 * Types for what the UI imports from '@prisma/client': every enum as a string union and every
 * model as an interface of its SCALAR fields (relations are omitted; a page that needs one
 * intersects it itself, e.g. `GeneratedDocument & { agent: Agent }`).
 */
function prismaTypes() {
  const schema = readFileSync(join(MAIN_WEB, 'prisma', 'schema.prisma'), 'utf8');
  const lines = ['// Generated by scripts/sync-from-main.mjs from prisma/schema.prisma. Do not edit.'];
  const enums = new Set();
  for (const m of schema.matchAll(/^enum\s+(\w+)\s*\{([^}]*)\}/gm)) {
    enums.add(m[1]);
    const values = m[2].split('\n').map((l) => l.replace(/\/\/.*$/, '').trim()).filter(Boolean);
    lines.push(`export type ${m[1]} = ${values.map((v) => `'${v.split(/\s+/)[0]}'`).join(' | ')};`);
  }
  for (const m of schema.matchAll(/^model\s+(\w+)\s*\{([^}]*)\}/gm)) {
    const fields = [];
    for (const raw of m[2].split('\n')) {
      const line = raw.replace(/\/\/.*$/, '').trim();
      const f = line.match(/^(\w+)\s+(\w+)(\[\])?(\?)?/);
      if (!f || line.startsWith('@@')) continue;
      const [, name, type, list, optional] = f;
      const tsType = SCALARS[type] ?? (enums.has(type) ? type : null);
      if (!tsType) continue; // relation to another model
      fields.push(`  ${name}${optional ? '?' : ''}: ${tsType}${list ? '[]' : ''}${optional ? ' | null' : ''};`);
    }
    lines.push(`export interface ${m[1]} {\n${fields.join('\n')}\n}`);
  }
  return lines.join('\n') + '\n';
}

function transform(rel, src) {
  if (rel.endsWith('.css')) {
    return src.replace(
      /^@import url\(["']https?:\/\/[^)]*\);?\s*$/gm,
      '/* remote font @import removed by sync: fonts are bundled (src/app-shell/fonts.css) */',
    );
  }
  if (!/\.[tj]sx?$/.test(rel)) return src;
  let out = src.replace(/from\s+(['"])@prisma\/client\1/g, "from '@/types/prisma-enums'");
  let n = 0;
  if (KEEP_BARE_FETCH.has(rel)) {
    report.keptBare.push(rel);
  } else {
    out = out
      .split('\n')
      .map((line) => (/^\s*(\/\/|\*|\/\*)/.test(line) ? line : line.replace(/(?<![\w.])fetch\(/g, () => (n++, 'spreixFetch('))))
      .join('\n');
  }
  // window.location assumptions of a server-rendered app (see src/native/web-links.ts).
  const linkHelpers = new Set();
  const swap = (re, helper, replacement) => {
    out = out.replace(re, (...m) => { linkHelpers.add(helper); report.rewritten++; return typeof replacement === 'function' ? replacement(...m) : replacement; });
  };
  swap(/window\.location\.origin/g, 'spreixWebOrigin', 'spreixWebOrigin()');
  swap(/new URL\(window\.location\.href\)/g, 'spreixLocationHref', 'new URL(spreixLocationHref())');
  swap(/window\.location\.href\s*=\s*([^;\n]+?);/g, 'spreixNavigate', (_m, target) => `spreixNavigate(${target});`);
  swap(/window\.location\.assign\(([^)]+)\)/g, 'spreixNavigate', (_m, target) => `spreixNavigate(${target})`);
  swap(/window\.open\(([^,()]+),\s*['"]_blank['"]\)/g, 'spreixOpen', (_m, url) => `spreixOpen(${url})`);
  const imports = [];
  if (n > 0) { report.rewritten += n; imports.push("import { apiFetch as spreixFetch } from '@/lib/http';"); }
  if (linkHelpers.size) imports.push(`import { ${[...linkHelpers].sort().join(', ')} } from '@/native/web-links';`);
  if (imports.length) {
    const imp = imports.join('\n') + '\n';
    const m = out.match(/^import\s/m);
    out = m ? out.slice(0, m.index) + imp + out.slice(m.index) : imp + out;
  }
  if (/new EventSource\(/.test(out)) report.eventSource.push(rel);
  return out;
}

/** app/v2/agents/[id]/page.tsx -> /v2/agents/:id */
const routePath = (rel) => '/' + rel.replace(/^app\//, '').replace(/\/page\.tsx$/, '').replace(/\[(\w+)\]/g, ':$1');

function generatedRoutes() {
  const lines = [
    '// Generated by scripts/sync-from-main.mjs from the ported pages. Do not edit.',
    "import { lazy, type ComponentType } from 'react';",
    "import { withParams } from '@/app-shell/with-params';",
    '',
    '/* eslint-disable @typescript-eslint/no-explicit-any */',
    'type Page = ComponentType<any>;',
    'export const generatedPages: { path: string; Component: ComponentType }[] = [',
  ];
  for (const rel of PAGES) {
    const usesParamsProp = /params:\s*Promise</.test(readFileSync(inMain(rel), 'utf8'));
    const lazyExpr = `lazy(() => import('@/${rel.replace(/\.tsx$/, '')}'))`;
    lines.push(`  { path: '${routePath(rel)}', Component: ${usesParamsProp ? `withParams(${lazyExpr} as Page)` : lazyExpr} },`);
  }
  lines.push('];', '');
  return lines.join('\n');
}

// ── 1. Walk the import graph ─────────────────────────────────────────────────────────────
const mode = new Map();   // rel -> 'runtime' | 'types'
const wanted = new Map(); // rel -> Set<string> | null (null = everything)
const sources = new Map();
const outputs = new Map(); // rel -> content for whole-file copies and constants projections
const projections = new Set(); // server-only modules reached only for their types
const queue = ENTRIES.map((rel) => ({ rel, typeOnly: false }));

const want = (rel, names) => {
  if (names === null) return wanted.set(rel, null);
  if (wanted.get(rel) === null) return;
  const set = wanted.get(rel) ?? new Set();
  names.forEach((n) => set.add(n));
  wanted.set(rel, set);
};

function drain() {
  while (queue.length) {
    const { rel, typeOnly } = queue.shift();
    if (isTest(rel) || REPLACED_BY_US.has(rel)) continue;
    const prior = mode.get(rel);
    if (prior === 'runtime' || (prior === 'types' && typeOnly)) continue;
    if (!existsSync(inMain(rel))) { report.unresolved.push(rel); continue; }

    const src = readFileSync(inMain(rel), 'utf8');
    sources.set(rel, src);
    const serverOnly = SERVER_ONLY_RE.test(stripTypeImports(src));

    if (CONSTANTS_ONLY.has(rel)) {
      mode.set(rel, 'runtime');
      report.projected.push(`${rel} (constants only)`);
      outputs.set(rel, projectToConstants(rel, src));
      continue;
    }
    if (typeOnly && serverOnly && /\.tsx?$/.test(rel)) {
      mode.set(rel, 'types');
      projections.add(rel);
      continue; // imports are decided after we know which names importers want
    }
    mode.set(rel, typeOnly ? 'types' : 'runtime');
    projections.delete(rel);
    if (serverOnly) report.serverOnly.push(rel);
    for (const imp of importsOf(rel, src)) {
      want(imp.target, imp.names);
      queue.push({ rel: imp.target, typeOnly: typeOnly || !imp.runtime });
    }
    outputs.set(rel, transform(rel, src));
  }
}

drain();
// A projection's own imports depend on the names wanted of it, which can grow as more importers
// are found; iterate until nothing changes.
const projected = new Map();
// Cheap fingerprint of everything that can still change the result.
const graphState = () =>
  `${mode.size}|${[...mode].filter(([, m]) => m === 'runtime').length}|${[...wanted].map(([k, v]) => `${k}:${v === null ? '*' : v.size}`).join(',')}`;
for (let changed = true; changed;) {
  changed = false;
  const before = graphState();
  for (const rel of [...projections]) {
    const { text, specs } = projectToTypes(rel, sources.get(rel), wanted.get(rel) ?? null);
    if (projected.get(rel) !== text) { projected.set(rel, text); changed = true; }
    for (const { spec, names } of specs) {
      const target = resolveImport(spec, rel);
      if (!target) continue;
      want(target, names);
      queue.push({ rel: target, typeOnly: true });
    }
  }
  drain();
  if (graphState() !== before) changed = true;
}
for (const [rel, text] of projected) {
  if (projections.has(rel)) { outputs.set(rel, text); report.projected.push(rel); }
}

// ── 2. Write ─────────────────────────────────────────────────────────────────────────────
const written = [];
if (!DRY) {
  if (existsSync(MANIFEST)) {
    for (const f of JSON.parse(readFileSync(MANIFEST, 'utf8'))) {
      rmSync(join(ROOT, f), { force: true });
      for (let d = dirname(join(ROOT, f)); d.startsWith(DEST + '/'); d = dirname(d)) {
        try { rmdirSync(d); } catch { break; } // stops at the first non-empty directory
      }
    }
  }
  for (const [rel, content] of outputs) {
    const out = join(DEST, rel);
    if (!out.startsWith(DEST + '/')) throw new Error(`refusing to write outside ${DEST}: ${out}`);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, content);
    written.push(join('src', rel));
  }
  mkdirSync(join(DEST, 'app-shell'), { recursive: true });
  writeFileSync(join(DEST, 'app-shell', 'routes.generated.tsx'), generatedRoutes());
  mkdirSync(join(DEST, 'types'), { recursive: true });
  writeFileSync(join(DEST, 'types', 'prisma-enums.ts'), prismaTypes());
  written.push('src/app-shell/routes.generated.tsx', 'src/types/prisma-enums.ts');
  // tailwind.config.ts carries the v2 design tokens; copy it with content globs pointed at this repo.
  const tw = readFileSync(join(MAIN_WEB, 'tailwind.config.ts'), 'utf8').replace(
    /content:\s*\[[^\]]*\]/s,
    "content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}']",
  );
  writeFileSync(join(ROOT, 'tailwind.config.ts'), tw);
  writeFileSync(MANIFEST, JSON.stringify(written.sort(), null, 1) + '\n');
}

console.log(`copied ${outputs.size} files, rewrote ${report.rewritten} fetch call sites${DRY ? ' (dry run)' : ''}`);
const show = (title, list) => list.length && console.log(`\n${title} (${list.length}):\n  ` + list.join('\n  '));
show('SERVER-ONLY files reached at runtime (need a REST replacement or a stub)', report.serverOnly);
show('UNRESOLVED imports', [...new Set(report.unresolved)]);
show('types-only projections of server-only modules', report.projected);
show('files deliberately left on the platform fetch (third-party URLs)', report.keptBare);
show('EventSource users (cannot send a bearer header; need fetch-based SSE)', report.eventSource);
process.exit(report.serverOnly.length || report.unresolved.length ? 1 : 0);
