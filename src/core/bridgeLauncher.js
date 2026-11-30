/**
 * Runs the bridge (bridge/server.js) inside this MCP server process.
 *
 * The bridge used to be spawned as a separate `node` process. That fails where the
 * server runs on a runtime that is not a standalone Node binary: Claude Desktop runs
 * extensions in an Electron utility process, where process.execPath is the Claude
 * executable, and on machines without Node installed there is no `node` on PATH.
 * Running the bridge in-process works with whatever runtime runs the server.
 */
import { createRequire } from 'node:module';
import net from 'node:net';

const require = createRequire(import.meta.url);
const WS_PORT = 3001;

let bridge = null;      // handle of the bridge running in this process
let starting = null;    // in-flight start, shared by concurrent callers

function portInUse(port) {
    return new Promise((resolve) => {
        const socket = net.connect(port, '127.0.0.1');
        socket.once('connect', () => { socket.destroy(); resolve(true); });
        socket.once('error', () => resolve(false));
    });
}

/**
 * Wait until the plugin is connected to the bridge (it retries every 3 s).
 * @returns {Promise<boolean>} true if connected within timeoutMs
 */
export async function waitForPlugin(timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        try {
            const r = await fetch('http://127.0.0.1:3000/status', { signal: AbortSignal.timeout(1000) });
            if ((await r.json()).connected === true) return true;
        } catch (e) { /* bridge not up yet */ }
        await new Promise(r => setTimeout(r, 250));
    }
    return false;
}

/**
 * Make sure a bridge is listening. Reuses one that is already running (another MCP
 * server instance, or `node bridge/server.js`); otherwise starts one in this process.
 * Logs go to stderr: stdout is the MCP stdio channel.
 * @returns {Promise<'in-process'|'external'|'failed'>}
 */
export function ensureBridge() {
    if (bridge) return Promise.resolve('in-process');
    if (starting) return starting;
    starting = (async () => {
        if (await portInUse(WS_PORT)) {
            console.error(`[MCP] Bridge already running on port ${WS_PORT}`);
            return 'external';
        }
        try {
            const { startBridge } = require('../../bridge/server.js');
            bridge = await startBridge({ log: console.error, logError: console.error });
            console.error('[MCP] Bridge started in the MCP server process');
            return 'in-process';
        } catch (err) {
            // Another instance won the race for the ports: use its bridge.
            if (err.code === 'EADDRINUSE') return 'external';
            console.error('[MCP] Could not start the bridge: ' + err.message);
            return 'failed';
        }
    })().finally(() => { starting = null; });
    return starting;
}
