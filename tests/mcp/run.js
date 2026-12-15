#!/usr/bin/env node
/**
 * End-to-end tests through the MCP server: npm run test:mcp [filter]
 *
 * Needs InDesign running with the InDesign Bridge plugin connected. If BRIDGE_TOKEN
 * is set for your bridge, set it for this command too. Each test file works on new,
 * unsaved documents that it closes without saving; other open documents are not
 * touched. If the bridge or plugin is not available the run is skipped (exit 0),
 * unless --require-indesign is given (exit 1).
 */
import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { startServer, callTool, TestContext, removeTempDirs } from './harness.js';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const requireInDesign = args.includes('--require-indesign');
const filter = args.find(a => !a.startsWith('--'));
const files = readdirSync(here).filter(f => f.endsWith('.test.js') && (!filter || f.includes(filter))).sort();

const client = await startServer();
let passed = 0, failed = 0;
try {
    // Fails the run if the server cannot start or list its tools (also without InDesign).
    const { tools } = await client.listTools();
    console.log(`MCP server started: ${tools.length} tools`);
    // The server starts or reuses the bridge; the plugin reconnects within a few seconds.
    let ready = false;
    for (let i = 0; i < 20 && !ready; i++) {
        const r = await callTool(client, 'execute_indesign_code', {
            code: 'return app.name;',
            dangerousConfirmation: 'I understand this executes arbitrary InDesign code',
        }).catch(() => ({ ok: false }));
        ready = r.ok;
        if (!ready) await new Promise(r => setTimeout(r, 500));
    }
    if (!ready) {
        console.log('InDesign is not reachable (bridge or plugin not connected): MCP tests skipped.');
        console.log('Results: 0 passed, 0 failed (skipped)');
        process.exitCode = requireInDesign ? 1 : 0;
    } else {
        for (const file of files) {
            const { default: test } = await import(pathToFileURL(join(here, file)));
            console.log(`\n${test.name} (${file})`);
            const t = new TestContext(client, console.log);
            let aborted = false;
            try {
                await test.run(t);
            } catch (e) {
                t.failed++;
                console.log(`  ✗ ${e.message}`);
                aborted = e.message.startsWith('Aborted:');
            } finally {
                await t.cleanup();
            }
            passed += t.passed;
            failed += t.failed;
            if (aborted) break; // never go on once the active document is not ours
        }
        console.log(`\nResults: ${passed} passed, ${failed} failed`);
        process.exitCode = failed ? 1 : 0;
    }
} finally {
    await client.close();
    for (const dir of await removeTempDirs()) console.log(`Temp folder still locked by InDesign, not removed: ${dir}`);
}
