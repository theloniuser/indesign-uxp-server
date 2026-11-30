/**
 * Spread tool definitions. Spread and page indexes are 0-based over the document.
 */
const target = {
    spreadIndex: { type: 'integer', description: 'Spread index, 0-based (see list_spreads)' },
    pageIndex: { type: 'integer', description: 'Alternative to spreadIndex: the spread that holds this page (0-based page index)' },
};

export const spreadToolDefinitions = [
    {
        name: 'list_spreads',
        description: 'List the spreads of the document with their pages (name, 0-based page index, side, master), item count and whether page shuffling is allowed',
        inputSchema: { type: 'object', properties: {} },
    },
    {
        name: 'get_spread_info',
        description: 'Describe one spread: its pages with size in mm and master, and its top-level items with itemId, type, page, layer, bounds in mm and the start of their text',
        inputSchema: { type: 'object', properties: { ...target } },
    },
    {
        name: 'duplicate_spread',
        description: 'Duplicate a spread with all its items. Keeps left and right pages together, so it is the reliable way to add pages when page shuffling is off (e.g. book chapters). By default the copy goes right after the original.',
        inputSchema: {
            type: 'object',
            properties: {
                ...target,
                position: { type: 'string', enum: ['AFTER', 'BEFORE', 'AT_END', 'AT_BEGINNING'], default: 'AFTER', description: 'Where the copy goes' },
                referenceSpreadIndex: { type: 'integer', description: 'For AFTER/BEFORE: the spread the copy goes after or before (default: the original)' },
            },
        },
    },
];
