/**
 * Static check, no InDesign needed: every tool advertised to MCP clients must be
 * dispatched by the server, and every dispatched tool must be advertised; every
 * schema property must be read by the handler and every argument it reads declared.
 * Run: npm run test:static
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { allToolDefinitions } from '../src/types/index.js';
import { toolParameterUsage } from './toolParams.js';

const serverPath = fileURLToPath(new URL('../src/core/InDesignMCPServer.js', import.meta.url));
const server = readFileSync(serverPath, 'utf8');
const dispatched = new Set([...server.matchAll(/case '([a-z_]+)':/g)].map(m => m[1]));
const names = allToolDefinitions.map(t => t.name);
const advertised = new Set(names);

const problems = [];
const duplicates = names.filter((n, i) => names.indexOf(n) !== i);
if (duplicates.length) problems.push(`Advertised more than once: ${[...new Set(duplicates)].join(', ')}`);
const notDispatched = [...advertised].filter(n => !dispatched.has(n));
if (notDispatched.length) problems.push(`Advertised but not dispatched (calls fail with "not implemented"): ${notDispatched.join(', ')}`);
const notAdvertised = [...dispatched].filter(n => !advertised.has(n));
if (notAdvertised.length) problems.push(`Dispatched but not advertised (clients cannot see them): ${notAdvertised.join(', ')}`);
for (const t of allToolDefinitions) {
    const props = Object.keys(t.inputSchema?.properties || {});
    const missing = (t.inputSchema?.required || []).filter(r => !props.includes(r));
    if (missing.length) problems.push(`${t.name}: required but not in properties: ${missing.join(', ')}`);
}

// Schema properties the handler never reads are silently ignored; arguments the
// handler reads but the schema does not declare are invisible to clients.
// Old argument names kept so existing callers keep working:
const ACCEPTED_ALIASES = {
    move_page: ['newPosition'],             // position
    export_images: ['folderPath', 'pageRange'], // outputPath, pages
    package_document: ['folderPath'],       // outputPath
    create_master_rectangle: ['strokeWeight'], // strokeWidth
};
// Known parameters that are declared but not used yet (tracked in the development
// plan). The check fails on any other ignored parameter, and also when one listed
// here starts being used, so the list cannot go stale.
const KNOWN_IGNORED = {
    get_document_stories: ['includeOverset'],
    find_text_in_document: ['useRegex'],
    organize_document_layers: ['mergeSimilarLayers'],
    create_document_hyperlink: ['sourceText', 'linkType', 'pageIndex'],
    create_document_section: ['startNumber'],
    export_document_xml: ['includeImages', 'includeStyles'],
    save_document_to_cloud: ['includeAssets'],
    validate_document: ['checkImages', 'checkStyles'],
    cleanup_document: ['removeUnusedLayers', 'removeHiddenElements'],
    create_color_swatch: ['colorType'],
};
for (const { tool, handler, declared, read } of toolParameterUsage(allToolDefinitions)) {
    if (read === null) {
        problems.push(`${tool}: cannot tell which arguments ${handler} reads (args passed on whole)`);
        continue;
    }
    const known = KNOWN_IGNORED[tool] || [];
    const ignored = declared.filter(p => !read.includes(p) && !known.includes(p));
    if (ignored.length) problems.push(`${tool}: declared in the schema but ignored by ${handler}: ${ignored.join(', ')}`);
    const nowUsed = known.filter(p => !declared.includes(p) || read.includes(p));
    if (nowUsed.length) problems.push(`${tool}: listed in KNOWN_IGNORED but now used or removed, take it off the list: ${nowUsed.join(', ')}`);
    const hidden = read.filter(p => !declared.includes(p) && !(ACCEPTED_ALIASES[tool] || []).includes(p));
    if (hidden.length) problems.push(`${tool}: read by ${handler} but not declared in the schema: ${hidden.join(', ')}`);
}

console.log(`Tool registry: ${advertised.size} advertised, ${dispatched.size} dispatched`);
if (problems.length) {
    for (const p of problems) console.log(`  ✗ ${p}`);
    console.log(`Results: 0 passed, ${problems.length} failed`);
    process.exit(1);
}
console.log('  ✓ advertised and dispatched tools match');
console.log('  ✓ every schema property is used by its handler (except the known ones listed), and every argument read is declared');
console.log('Results: 1 passed, 0 failed');
