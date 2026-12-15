/**
 * Table of contents tool definitions.
 */
export const tocToolDefinitions = [
    {
        name: 'list_toc_styles',
        description: 'List the table of contents styles (title and entries: paragraph styles, level, format style) and the TOCs already in the document (frames, pages, entry count, overset)',
        inputSchema: { type: 'object', properties: {} },
    },
    {
        name: 'update_toc',
        description: 'Regenerate the table of contents from a TOC style, after headings or page numbers changed. Updates the existing TOC in its own frames; when there is none (or createNew is true) it creates one on pageIndex, inside the page margins or in the x/y/width/height box.',
        inputSchema: {
            type: 'object',
            properties: {
                tocStyle: { type: 'string', description: 'TOC style name; may be omitted when the document has exactly one TOC style of its own' },
                createNew: { type: 'boolean', description: 'Create another TOC instead of updating the existing one', default: false },
                pageIndex: { type: 'integer', description: 'Page for a new TOC (0-based over the document)' },
                x: { type: 'number', description: 'New TOC frame: left in mm, from the left edge of the page' },
                y: { type: 'number', description: 'New TOC frame: top in mm, from the top edge of the page' },
                width: { type: 'number', description: 'New TOC frame: width in mm' },
                height: { type: 'number', description: 'New TOC frame: height in mm' },
                includeOverset: { type: 'boolean', description: 'Also include headings that are in overset text', default: false },
            },
        },
    },
];
