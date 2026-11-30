/**
 * Master Spread tool definitions for InDesign MCP Server
 * Master spread template management and functionality
 */

export const masterSpreadToolDefinitions = [
    // =================== MASTER SPREAD MANAGEMENT ===================
    {
        name: 'create_master_spread',
        description: 'Create a new master spread',
        inputSchema: {
            type: 'object',
            properties: {
                name: { type: 'string', description: 'Master spread name' },
                baseName: { type: 'string', description: 'Base name for the master spread' },
                namePrefix: { type: 'string', description: 'Name prefix for the master spread' },
                pageColor: { type: 'string', description: 'Color of the master in the Pages panel: a UI color name (e.g. LIGHT_BLUE), "#RRGGBB" or "r,g,b"' },
                showMasterItems: { type: 'boolean', description: 'Show master items on document pages', default: true },
            },
            required: ['name'],
        },
    },
    {
        name: 'list_master_spreads',
        description: 'List all master spreads in the document',
        inputSchema: { type: 'object', properties: {} },
    },
    {
        name: 'delete_master_spread',
        description: 'Delete a master spread',
        inputSchema: {
            type: 'object',
            properties: {
                masterIndex: { type: 'number', description: 'Master spread index (0-based, as returned by list_master_spreads)' },
            },
            required: ['masterIndex'],
        },
    },
    {
        name: 'duplicate_master_spread',
        description: 'Duplicate a master spread',
        inputSchema: {
            type: 'object',
            properties: {
                masterIndex: { type: 'number', description: 'Master spread index to duplicate (0-based)' },
                position: { type: 'string', enum: ['AT_END', 'AT_BEGINNING', 'BEFORE', 'AFTER'], default: 'AT_END' },
                referenceMaster: { type: 'number', description: 'Reference master spread index (for BEFORE/AFTER)' },
            },
            required: ['masterIndex'],
        },
    },
    {
        name: 'apply_master_spread',
        description: 'Apply a master spread to pages',
        inputSchema: {
            type: 'object',
            properties: {
                masterName: { type: 'string', description: 'Master spread name to apply' },
                pageRange: { type: 'string', description: 'Page range (e.g., "1-5", "all")', default: 'all' },
            },
            required: ['masterName'],
        },
    },
    {
        name: 'create_master_text_frame',
        description: 'Create a text frame on a master spread',
        inputSchema: {
            type: 'object',
            properties: {
                masterName: { type: 'string', description: 'Master spread name' },
                content: { type: 'string', description: 'Text content for the frame. Required unless isPrimaryTextFrame is true.' },
                x: { type: 'number', description: 'X position in mm, from the left edge of the master page', default: 10 },
                y: { type: 'number', description: 'Y position in mm, from the top edge of the master page', default: 10 },
                width: { type: 'number', description: 'Width in mm', default: 100 },
                height: { type: 'number', description: 'Height in mm', default: 50 },
                fontSize: { type: 'number', description: 'Font size in points', default: 12 },
                fontFamily: { type: 'string', description: 'Font family name', default: 'Helvetica Neue' },
                textColor: { type: 'string', description: 'Text color: a swatch name or "#RRGGBB"' },
                fontStyle: { type: 'string', description: 'Font style, e.g. "Bold". Omit to keep the font\'s default style.' },
                alignment: { type: 'string', enum: ['LEFT_ALIGN', 'CENTER_ALIGN', 'RIGHT_ALIGN', 'JUSTIFY'], default: 'LEFT_ALIGN' },
                masterPageIndex: { type: 'integer', description: 'Page of the master spread: 0 = left/first, 1 = right', default: 0 },
                isPrimaryTextFrame: { type: 'boolean', description: 'Make this the (empty) primary text frame of the master, into which document text flows. Cannot be combined with content.', default: false },
            },
            required: ['masterName'],
        },
    },
    {
        name: 'create_master_rectangle',
        description: 'Create a rectangle on a master spread',
        inputSchema: {
            type: 'object',
            properties: {
                masterName: { type: 'string', description: 'Master spread name' },
                x: { type: 'number', description: 'X position in mm, from the left edge of the master page' },
                y: { type: 'number', description: 'Y position in mm, from the top edge of the master page' },
                width: { type: 'number', description: 'Width in mm' },
                height: { type: 'number', description: 'Height in mm' },
                fillColor: { type: 'string', description: 'Fill color (RGB hex or swatch name)' },
                strokeColor: { type: 'string', description: 'Stroke color: swatch name or "#RRGGBB". Omit, or use "None", for no stroke; the document default stroke is never used.' },
                strokeWidth: { type: ['number', 'string'], description: 'Stroke weight: points as a number, or a string with units (e.g. "0.5pt", "0.25mm"). Used only with strokeColor.', default: 1 },
                cornerRadius: { type: 'number', description: 'Corner radius in mm', default: 0 },
                masterPageIndex: { type: 'integer', description: 'Page of the master spread: 0 = left/first, 1 = right', default: 0 },
            },
            required: ['masterName', 'x', 'y', 'width', 'height'],
        },
    },
    {
        name: 'create_master_guides',
        description: 'Create guides on a master spread',
        inputSchema: {
            type: 'object',
            properties: {
                masterName: { type: 'string', description: 'Master spread name' },
                numberOfRows: { type: 'number', description: 'Number of rows', default: 0 },
                numberOfColumns: { type: 'number', description: 'Number of columns', default: 0 },
                rowGutter: { type: 'number', description: 'Row gutter in mm', default: 5 },
                columnGutter: { type: 'number', description: 'Column gutter in mm', default: 5 },
                guideColor: { type: 'string', description: 'Guide color: a UI color name (e.g. BLUE), "#RRGGBB" or "r,g,b"', default: 'BLUE' },
                fitMargins: { type: 'boolean', description: 'Fit guides to margins', default: true },
                removeExisting: { type: 'boolean', description: 'Remove existing guides', default: false },
                layerName: { type: 'string', description: 'Name of an existing layer to put the guides on' },
            },
            required: ['masterName'],
        },
    },
    {
        name: 'get_master_spread_info',
        description: 'Get detailed information about a master spread',
        inputSchema: {
            type: 'object',
            properties: {
                masterIndex: { type: 'number', description: 'Master spread index (0-based)' },
            },
            required: ['masterIndex'],
        },
    },
    {
        name: 'get_page_master_items',
        description: 'List the master items shown on a page (with their master item IDs, type, text and bounds) and the items on the page that are overrides of master items',
        inputSchema: {
            type: 'object',
            properties: { pageIndex: { type: 'integer', description: 'Page index, 0-based over the document', default: 0 } },
        },
    },
    {
        name: 'override_master_items',
        description: 'Override master items on a page: make local, editable copies (e.g. to change a running head on one page). detach also cuts the copies loose from the master, so later master changes no longer reach them.',
        inputSchema: {
            type: 'object',
            properties: {
                pageIndex: { type: 'integer', description: 'Page index, 0-based over the document', default: 0 },
                masterItemIds: { type: 'array', items: { type: 'integer' }, description: 'Master items to override (IDs from get_page_master_items); default all master items shown on the page' },
                detach: { type: 'boolean', description: 'Detach the copies from the master', default: false },
            },
        },
    },
    {
        name: 'remove_master_overrides',
        description: 'Remove overrides on a page: delete the local copies so the master items show again. Local changes to those copies are lost, so give itemIds or all: true. Detached items cannot be restored.',
        inputSchema: {
            type: 'object',
            properties: {
                pageIndex: { type: 'integer', description: 'Page index, 0-based over the document', default: 0 },
                itemIds: { type: 'array', items: { type: 'integer' }, description: 'Overridden items to restore (IDs from get_page_master_items)' },
                all: { type: 'boolean', description: 'Restore every overridden master item on the page', default: false },
            },
        },
    },
]; 