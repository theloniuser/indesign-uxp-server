/**
 * Harness for end-to-end tests: starts the MCP server (src/index.js) over stdio
 * with the official MCP client, so every check goes through the real tool
 * definitions, dispatch and handlers, the bridge and the InDesign plugin.
 *
 * Safety: tests only work on documents they create themselves. Before every tool
 * call the harness checks that the active document is the test document, and at
 * the end it closes the test documents WITHOUT saving. Other open documents are
 * never touched.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync, inflateSync, inflateRawSync } from 'node:zlib';

const serverEntry = fileURLToPath(new URL('../../src/index.js', import.meta.url));
const CONFIRM = 'I understand this executes arbitrary InDesign code';

/** Start the server and connect a client. */
export async function startServer() {
    const transport = new StdioClientTransport({
        command: process.execPath,
        args: [serverEntry],
        env: { ...process.env },
        stderr: 'pipe',
    });
    const client = new Client({ name: 'indesign-mcp-tests', version: '1.0.0' });
    await client.connect(transport);
    return client;
}

/**
 * Call a tool and unpack the server's { success, operation, result } envelope.
 * @returns {{ ok: boolean, data: any, text: string }}
 */
export async function callTool(client, name, args = {}) {
    const res = await client.callTool({ name, arguments: args }, undefined, { timeout: 120000 });
    const raw = res.content?.[0]?.text ?? '';
    let parsed;
    try { parsed = JSON.parse(raw); } catch { parsed = raw; }
    const data = parsed && typeof parsed === 'object' && 'result' in parsed ? parsed.result : parsed;
    return { ok: !res.isError, data, text: typeof data === 'string' ? data : JSON.stringify(data) };
}

/** Write a solid-colour RGB PNG (w x h px) to a temp file and return its path. */
export function makePng(dir, name, w, h, rgb = [200, 60, 40]) {
    const crcTable = Array.from({ length: 256 }, (_, n) => {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        return c >>> 0;
    });
    const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const chunk = (type, data) => {
        const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
        const td = Buffer.concat([Buffer.from(type), data]);
        const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
        return Buffer.concat([len, td, c]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
    const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3).map((_, i) => rgb[i % 3])]);
    const raw = Buffer.concat(Array.from({ length: h }, () => row));
    const png = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
    ]);
    const file = join(dir, name).split('\\').join('/');
    writeFileSync(file, png);
    return file;
}

/**
 * Widths in mm of the pages of a PDF written by InDesign, sorted. Reads every
 * /MediaBox, also inside compressed object streams.
 */
export function pdfPageWidthsMm(buffer) {
    const text = [buffer.toString('latin1')];
    const s = text[0];
    const re = /\/FlateDecode[^]*?stream\r?\n/g;
    let m;
    while ((m = re.exec(s))) {
        const start = m.index + m[0].length;
        const end = s.indexOf('endstream', start);
        if (end < 0) break;
        try { text.push(inflateSafe(buffer.subarray(start, end))); } catch { /* not a deflate stream */ }
    }
    const widths = [];
    for (const t of text) {
        for (const mb of t.matchAll(/\/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/g)) {
            widths.push(Math.round((Number(mb[3]) - Number(mb[1])) / 2.834645669));
        }
    }
    return widths.sort((a, b) => a - b);
}

function inflateSafe(buf) {
    // Trailing whitespace before "endstream" is not part of the data.
    let end = buf.length;
    while (end > 0 && (buf[end - 1] === 0x0a || buf[end - 1] === 0x0d)) end--;
    return inflateSync(buf.subarray(0, end), { finishFlush: 2 }).toString('latin1');
}

/**
 * Test context passed to each test file.
 */
export class TestContext {
    constructor(client, log) {
        this.client = client;
        this.log = log;
        this.docs = [];
        this.activeDoc = null;
        this.passed = 0;
        this.failed = 0;
        this.tmp = mkdtempSync(join(tmpdir(), 'indesign-mcp-tests-')).split('\\').join('/');
    }

    /** Run UXP code in InDesign through execute_indesign_code; returns its value or throws. */
    async exec(code) {
        const r = await callTool(this.client, 'execute_indesign_code', { code, dangerousConfirmation: CONFIRM });
        if (!r.ok) throw new Error('execute_indesign_code failed: ' + r.text);
        return r.data;
    }

    /**
     * Create a new, unsaved test document. `setup` is UXP code run with `doc`
     * bound to it; its return value is returned (e.g. item IDs).
     */
    async newDocument(setup = 'return {};') {
        const res = await this.exec(`
            const doc = app.documents.add();
            const __out = await (async () => { ${setup} })();
            return { docName: doc.name, ...(__out || {}) };
        `);
        this.docs.push(res.docName);
        this.activeDoc = res.docName;
        return res;
    }

    /** Call a tool, after checking that the active document is the test document. */
    async call(name, args = {}) {
        if (this.activeDoc) {
            const active = await this.exec('return app.documents.length ? app.activeDocument.name : null;');
            if (active !== this.activeDoc) {
                throw new Error(`Aborted: the active document is "${active}", not the test document "${this.activeDoc}"`);
            }
        }
        return callTool(this.client, name, args);
    }

    /**
     * Run one check: call `name` with `args`, expect success or failure, then
     * optionally verify. `verify` returns true, or anything else to show as detail.
     */
    async check(label, tool, args, expectOk, verify) {
        let detail = '';
        let good = false;
        try {
            const r = await this.call(tool, args);
            good = r.ok === expectOk;
            if (!good) detail = (r.ok ? 'unexpected success: ' : 'unexpected failure: ') + r.text.slice(0, 300);
            else if (verify) {
                const v = await verify(r);
                good = v === true;
                if (!good) detail = 'verify: ' + JSON.stringify(v).slice(0, 300);
            }
        } catch (e) {
            if (e.message.startsWith('Aborted:')) throw e;
            detail = 'error: ' + e.message;
        }
        good ? this.passed++ : this.failed++;
        this.log(`  ${good ? '✓' : '✗'} ${label}${detail ? ' — ' + detail : ''}`);
        return good;
    }

    /**
     * Close the test documents without saving. Temp files are removed by the
     * runner at the end (removeTempDirs): InDesign keeps a saved .indd locked
     * for a while after closing it.
     */
    async cleanup() {
        for (const name of this.docs) {
            try {
                await this.exec(`
                    const { SaveOptions } = require('indesign');
                    const d = app.documents.itemByName(${JSON.stringify(name)});
                    if (d.isValid) d.close(SaveOptions.NO);
                    return true;
                `);
            } catch (e) { this.log(`  ! could not close ${name}: ${e.message}`); }
        }
        this.docs = [];
        this.activeDoc = null;
        tempDirs.push(this.tmp);
    }
}

const tempDirs = [];

/** Remove the temp folders of all test contexts; returns the ones still locked. */
export async function removeTempDirs() {
    const left = [];
    for (const dir of tempDirs.splice(0)) {
        let removed = false;
        for (let i = 0; i < 20 && !removed; i++) {
            try { rmSync(dir, { recursive: true, force: true }); removed = true; }
            catch { await new Promise(r => setTimeout(r, 1000)); }
        }
        if (!removed) left.push(dir);
    }
    return left;
}

/**
 * Read a zip file (e.g. an EPUB) into { name: Buffer } using its central directory.
 * Handles stored and deflated entries, which is what InDesign writes.
 */
export function readZip(buffer) {
    const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (eocd < 0) throw new Error('not a zip file');
    const count = buffer.readUInt16LE(eocd + 10);
    let p = buffer.readUInt32LE(eocd + 16);
    const files = {};
    for (let i = 0; i < count; i++) {
        const method = buffer.readUInt16LE(p + 10);
        const size = buffer.readUInt32LE(p + 20);
        const nameLen = buffer.readUInt16LE(p + 28), extraLen = buffer.readUInt16LE(p + 30), commentLen = buffer.readUInt16LE(p + 32);
        const local = buffer.readUInt32LE(p + 42);
        const name = buffer.subarray(p + 46, p + 46 + nameLen).toString('utf8');
        const dataStart = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
        const data = buffer.subarray(dataStart, dataStart + size);
        files[name] = method === 8 ? inflateRawSync(data) : data;
        p += 46 + nameLen + extraLen + commentLen;
    }
    return files;
}
