#!/usr/bin/env node
/**
 * Syntax check, no InDesign needed: runs `node --check` on every JavaScript file of
 * the server, bridge, plugin, tests and scripts, and parses the JSON manifests.
 * Run: npm run check:syntax
 */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('..', import.meta.url));
const dirs = ['src', 'bridge', 'plugin', 'tests', 'scripts'];
const skip = new Set(['node_modules', 'fixtures']);

function walk(dir, out = []) {
    for (const name of readdirSync(dir)) {
        if (skip.has(name)) continue;
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p, out);
        else if (/\.(c|m)?js$/.test(name)) out.push(p);
    }
    return out;
}

const problems = [];
const files = [join(root, 'index.js'), ...dirs.flatMap(d => walk(join(root, d)))].filter(existsSync);
for (const f of files) {
    try {
        execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
    } catch (e) {
        problems.push(`${relative(root, f)}: ${String(e.stderr || e.message).trim().split('\n').slice(0, 4).join(' | ')}`);
    }
}

const manifests = ['package.json', 'bridge/package.json', 'plugin/manifest.json', 'packaging/mcpb/manifest.json'];
let jsonCount = 0;
for (const m of manifests.filter(m => existsSync(join(root, m)))) {
    jsonCount++;
    try { JSON.parse(readFileSync(join(root, m), 'utf8')); }
    catch (e) { problems.push(`${m}: ${e.message}`); }
}

console.log(`Syntax: ${files.length} JavaScript files, ${jsonCount} JSON manifests`);
for (const p of problems) console.log(`  ✗ ${p}`);
console.log(`Results: ${problems.length ? 0 : 1} passed, ${problems.length} failed`);
process.exitCode = problems.length ? 1 : 0;
