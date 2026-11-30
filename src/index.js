/**
 * Main entry point for InDesign MCP Server
 */
import { InDesignMCPServer } from './core/InDesignMCPServer.js';
import { ensureBridge } from './core/bridgeLauncher.js';

async function main() {
    try {
        // The bridge runs inside this process (or an existing one is reused), so it
        // works on any runtime, including the Node built into Claude Desktop.
        await ensureBridge();
        const server = new InDesignMCPServer();
        await server.run();
    } catch (error) {
        // Log to stderr instead of stdout to avoid interfering with MCP protocol
        console.error('Failed to start server:', error);
        process.exit(1);
    }
}

main();
