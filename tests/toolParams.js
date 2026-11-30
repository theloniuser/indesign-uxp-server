/**
 * Static analysis helpers for test-tool-registry.js: which arguments each tool's
 * handler actually reads, compared with the properties its schema declares.
 *
 * A handler reads arguments by destructuring (`const { a, b = 1 } = args;`) or by
 * property access (`args.a`). The dispatcher in InDesignMCPServer.js maps each tool
 * to `XHandlers.method(args)`.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const srcDir = fileURLToPath(new URL('../src/', import.meta.url));

/**
 * Walk JavaScript source from `start`, calling `visit(i, depth)` for every
 * character that is code at the starting nesting level or deeper, skipping
 * strings, comments and template literal text (but entering `${...}`).
 * `depth` counts open (, [ and { from `start`. Stops when visit returns true.
 */
function walkCode(text, start, visit) {
    // Each frame is a code region; `tpl` marks a code region inside `${...}`.
    const frames = [{ depth: 0, tpl: false }];
    let i = start;
    while (i < text.length) {
        const top = frames[frames.length - 1];
        const c = text[i];
        if (top.text) {
            // Inside template literal text.
            if (c === '\\') { i += 2; continue; }
            if (c === '`') { frames.pop(); i++; continue; }
            if (c === '$' && text[i + 1] === '{') { frames.push({ depth: 0, tpl: true }); i += 2; continue; }
            i++; continue;
        }
        if (c === '/' && text[i + 1] === '/') { const n = text.indexOf('\n', i); i = n < 0 ? text.length : n; continue; }
        if (c === '/' && text[i + 1] === '*') { const n = text.indexOf('*/', i + 2); i = n < 0 ? text.length : n + 2; continue; }
        if (c === '"' || c === "'") {
            i++;
            while (i < text.length && text[i] !== c && text[i] !== '\n') i += text[i] === '\\' ? 2 : 1;
            i++; continue;
        }
        if (c === '`') { frames.push({ text: true }); i++; continue; }
        if (c === '}' && top.tpl && top.depth === 0) { frames.pop(); i++; continue; }
        if ('([{'.includes(c)) top.depth++;
        else if (')]}'.includes(c)) top.depth--;
        if (frames.length === 1 && visit(i, top.depth)) return i;
        i++;
    }
    return -1;
}

/** Index of the bracket that closes the one at `open`. */
function matchingBracket(text, open) {
    return walkCode(text, open, (i, depth) => depth === 0);
}

/** Split `text` on commas that are not nested in brackets, strings or templates. */
function splitTopLevel(text) {
    const parts = [];
    let start = 0;
    walkCode(text, 0, (i, depth) => {
        if (text[i] === ',' && depth === 0) { parts.push(text.slice(start, i)); start = i + 1; }
        return false;
    });
    parts.push(text.slice(start));
    return parts;
}

/** Source of every static method, keyed by "Class.method". */
function handlerMethods() {
    const methods = new Map();
    const dir = srcDir + 'handlers/';
    for (const file of readdirSync(dir).filter(f => f.endsWith('.js'))) {
        const src = readFileSync(dir + file, 'utf8');
        const cls = /export class (\w+)/.exec(src)?.[1];
        if (!cls) continue;
        const re = /static async (\w+)\s*\(/g;
        let m;
        while ((m = re.exec(src))) {
            const bodyStart = src.indexOf('{', matchingBracket(src, m.index + m[0].length - 1));
            const bodyEnd = matchingBracket(src, bodyStart);
            methods.set(`${cls}.${m[1]}`, src.slice(bodyStart, bodyEnd + 1));
        }
    }
    return methods;
}

/**
 * Argument names a handler body reads, or null if it passes `args` on whole.
 * A destructured argument counts as read only if its variable is used again in
 * the body: destructuring it and never using it still ignores it.
 */
function readArgs(body) {
    const names = new Set();
    const destructure = /const\s*\{/g;
    let m;
    while ((m = destructure.exec(body))) {
        const open = m.index + m[0].length - 1;
        const close = matchingBracket(body, open);
        if (!/^\s*=\s*args\b/.test(body.slice(close + 1))) continue;
        const rest = body.slice(0, m.index) + body.slice(close + 1);
        for (const part of splitTopLevel(body.slice(open + 1, close))) {
            const code = part.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
            const id = /^\s*(?:\.\.\.)?([A-Za-z_$][\w$]*)(?:\s*:\s*([A-Za-z_$][\w$]*))?/.exec(code);
            if (!id) continue;
            const local = id[2] || id[1];
            if (new RegExp(`(^|[^\\w$.])${local.replace(/\$/g, '\\$')}(?![\\w$])`).test(rest)) names.add(id[1]);
        }
    }
    for (const a of body.matchAll(/\bargs\.([A-Za-z_$][\w$]*)/g)) names.add(a[1]);
    // args handed to another function unread: cannot tell what is used.
    if (/\(\s*args\s*[,)]/.test(body)) return null;
    return names;
}

/**
 * For every dispatched tool: the arguments its schema declares and its handler
 * reads. `read` is null when the handler passes args on to another function.
 * @param {Array} toolDefinitions
 * @returns {Array<{tool: string, handler: string, declared: string[], read: string[]|null}>}
 */
export function toolParameterUsage(toolDefinitions) {
    const server = readFileSync(srcDir + 'core/InDesignMCPServer.js', 'utf8');
    const methods = handlerMethods();
    const byName = new Map(toolDefinitions.map(t => [t.name, t]));
    const usage = [];
    for (const [, tool, handler, passesArgs] of server.matchAll(/case '([a-z_]+)':\s*return await (\w+\.\w+)\((args)?\)/g)) {
        const def = byName.get(tool);
        if (!def) continue;
        const declared = Object.keys(def.inputSchema?.properties || {});
        const body = methods.get(handler);
        let read;
        if (!passesArgs) read = [];
        else if (!body) read = null;
        else { const r = readArgs(body); read = r ? [...r] : null; }
        usage.push({ tool, handler, declared, read });
    }
    return usage;
}
