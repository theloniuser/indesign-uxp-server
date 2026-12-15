/**
 * Layer tool definitions. Layer index 0 is the top layer, as in the Layers panel.
 */
const color = {
    type: 'string',
    description: 'Layer colour: a UI colour name (e.g. LIGHT_BLUE, RED), "#RRGGBB" or "r,g,b"',
};
const position = {
    type: 'string',
    enum: ['TOP', 'BOTTOM', 'ABOVE', 'BELOW'],
    description: 'Where the layer goes in the stack; ABOVE and BELOW need referenceLayer',
};
const referenceLayer = { type: 'string', description: 'Name of the layer that ABOVE/BELOW refer to' };

export const layerToolDefinitions = [
    {
        name: 'get_document_layers',
        description: 'List the document layers, top first, with visibility, lock, printing, colour, guides, whether each is the active layer, and how many items it holds on document pages and on master spreads',
        inputSchema: {
            type: 'object',
            properties: {
                includeHidden: { type: 'boolean', description: 'Include hidden layers', default: true },
                includeLocked: { type: 'boolean', description: 'Include locked layers', default: true },
            },
        },
    },
    {
        name: 'create_layer',
        description: 'Create a layer. The active layer (where new items go) does not change unless makeActive is true.',
        inputSchema: {
            type: 'object',
            properties: {
                name: { type: 'string', description: 'Name of the new layer (must not exist yet)' },
                position: { ...position, default: 'TOP' },
                referenceLayer,
                visible: { type: 'boolean', description: 'Visible', default: true },
                locked: { type: 'boolean', description: 'Locked', default: false },
                printable: { type: 'boolean', description: 'Printed and exported', default: true },
                color,
                makeActive: { type: 'boolean', description: 'Make it the active layer, so new items go on it', default: false },
            },
            required: ['name'],
        },
    },
    {
        name: 'set_layer_properties',
        description: 'Change a layer: rename it, show or hide it, lock or unlock it, set whether it prints, its colour, guide display, its position in the stack, or make it the active layer. Only the properties given change.',
        inputSchema: {
            type: 'object',
            properties: {
                layerName: { type: 'string', description: 'Name of the layer to change' },
                newName: { type: 'string', description: 'New name' },
                visible: { type: 'boolean', description: 'Visible' },
                locked: { type: 'boolean', description: 'Locked' },
                printable: { type: 'boolean', description: 'Printed and exported (false for notes, guides or hidden RAG text)' },
                color,
                showGuides: { type: 'boolean', description: 'Show the guides on this layer' },
                lockGuides: { type: 'boolean', description: 'Lock the guides on this layer' },
                position,
                referenceLayer,
                makeActive: { type: 'boolean', description: 'Make it the active layer' },
            },
            required: ['layerName'],
        },
    },
    {
        name: 'organize_document_layers',
        description: 'Delete empty layers and/or sort layers by name (top to bottom). A layer counts as empty only if no item uses it on any page, master spread or pasteboard; the last layer is never deleted. Use dryRun to see what would change.',
        inputSchema: {
            type: 'object',
            properties: {
                deleteEmptyLayers: { type: 'boolean', description: 'Delete empty layers', default: false },
                sortLayers: { type: 'boolean', description: 'Sort layers alphabetically, A at the top', default: false },
                dryRun: { type: 'boolean', description: 'Only report what would be deleted and the resulting order', default: false },
            },
        },
    },
];
