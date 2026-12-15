/**
 * Core script execution functionality
 */
import { ensureBridge, waitForPlugin } from './bridgeLauncher.js';

const BRIDGE_URL = 'http://127.0.0.1:3000';

// L1: read auth token from env — must match BRIDGE_TOKEN set when starting bridge/server.js
const BRIDGE_TOKEN = process.env.BRIDGE_TOKEN || null;

function bridgeHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    if (BRIDGE_TOKEN) headers['Authorization'] = `Bearer ${BRIDGE_TOKEN}`;
    return headers;
}

export class ScriptExecutor {
    /**
     * Execute JS code inside InDesign via the UXP bridge
     * @param {string} code - JS code with `app` in scope (UXP InDesign API)
     * @returns {any} The serialized result
     */
    static async executeViaUXP(code, { retried = false } = {}) {
        let response;
        try {
            // L5: 35s timeout — slightly longer than bridge's 30s execution timeout so we
            // get the bridge's own error message rather than a generic fetch abort
            response = await fetch(`${BRIDGE_URL}/execute`, {
                method: 'POST',
                headers: bridgeHeaders(),
                body: JSON.stringify({ code }),
                signal: AbortSignal.timeout(35000),
            });
        } catch (err) {
            // Fast-fail with a clear message when the bridge process isn't running (L5)
            // Connection refused: the bridge this server relied on is gone (e.g. the other
            // MCP server instance that hosted it exited). Start one here and retry once.
            if (!retried && err.name === 'TypeError') {
                const state = await ensureBridge();
                if (state !== 'failed') {
                    // A fresh bridge has no plugin yet; the plugin reconnects within ~3 s.
                    await waitForPlugin(5000);
                    return ScriptExecutor.executeViaUXP(code, { retried: true });
                }
            }
            if (err.name === 'TimeoutError' || err.name === 'TypeError' || err.code === 'ECONNREFUSED') {
                throw new Error(
                    'Bridge not reachable on 127.0.0.1:3000 and it could not be started here. ' +
                    'Check that ports 3000/3001 are free, or start it manually: node bridge/server.js'
                );
            }
            throw err;
        }

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || `Bridge error: ${response.status}`);
        }

        return data.result;
    }

    /**
     * Check if the UXP bridge is running and plugin is connected
     * @returns {boolean}
     */
    static async isUXPAvailable() {
        try {
            const response = await fetch(`${BRIDGE_URL}/status`, {
                headers: bridgeHeaders(),
                signal: AbortSignal.timeout(1000),
            });
            const data = await response.json();
            return data.connected === true;
        } catch {
            return false;
        }
    }

}
