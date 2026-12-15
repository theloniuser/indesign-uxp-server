/**
 * Content tool definitions for InDesign MCP Server
 * Text, graphics, styling, and content management functionality
 */
import { targetSchemaProperties } from '../utils/targetUtils.js';
import { styleNameDescription } from '../utils/styleUtils.js';

export const contentToolDefinitions = [
    // =================== TEXT MANAGEMENT ===================
    {
        name: 'create_text_frame',
        description: 'Create a text frame on the specified page (defaults to active page in InDesign UI)',
        inputSchema: {
            type: 'object',
            properties: {
                content: { type: 'string', description: 'Text content for the frame' },
                x: { type: 'number', description: 'X position in mm, from the left edge of the page', default: 10 },
                y: { type: 'number', description: 'Y position in mm, from the top edge of the page', default: 10 },
                width: { type: 'number', description: 'Width in mm', default: 100 },
                height: { type: 'number', description: 'Height in mm', default: 50 },
                pageIndex: { type: 'number', description: 'Page index (0-based). Omit to use the active page in InDesign.' },
                fontSize: { type: 'number', description: 'Font size in points', default: 12 },
                fontName: { type: 'string', description: 'Font name (use format: FontName\\tStyle)', default: 'Arial\\tRegular' },
                textColor: { type: 'string', description: 'Text color (RGB hex or name)', default: 'Black' },
                alignment: { type: 'string', enum: ['LEFT', 'CENTER', 'RIGHT', 'JUSTIFY'], default: 'LEFT' },
                paragraphStyle: { type: 'string', description: styleNameDescription('Paragraph style') + ' Applied during creation.' },
                characterStyle: { type: 'string', description: styleNameDescription('Character style') + ' Applied during creation.' },
            },
            required: ['content'],
        },
    },
    {
        name: 'edit_text_frame',
        description: 'Edit an existing text frame, chosen by itemId or by pageIndex + frameIndex',
        inputSchema: {
            type: 'object',
            properties: {
                ...targetSchemaProperties,
                frameIndex: { type: 'integer', description: 'Index (0-based) of the text frame among the top-level text frames on the page at pageIndex, in stacking order (frontmost first). Prefer itemId: indexes change when items are added or moved', default: 0 },
                content: { type: 'string', description: 'New text content' },
                fontSize: { type: 'number', description: 'Font size in points' },
                fontName: { type: 'string', description: 'Font name' },
                textColor: { type: 'string', description: 'Text color (RGB hex or name)' },
                alignment: { type: 'string', enum: ['LEFT', 'CENTER', 'RIGHT', 'JUSTIFY'] },
            },
            required: [],
        },
    },
    {
        name: 'find_replace_text',
        description: 'Find text (literal or GREP) and replace it, delete it (replaceText ""), and/or apply a character or paragraph style to it, e.g. italic for foreign terms. Can be limited to a paragraph or character style, a page, or one story. Returns the changed matches with their page and text frame.',
        inputSchema: {
            type: 'object',
            properties: {
                findText: { type: 'string', description: 'Text or GREP expression to find' },
                replaceText: { type: 'string', description: 'Replacement; "" deletes the matches. In GREP, $1 etc. refer to groups. Omit to keep the text and only apply styles.' },
                applyCharacterStyle: { type: 'string', description: 'Character style to apply to the matches (name or "Group/Style")' },
                applyParagraphStyle: { type: 'string', description: 'Paragraph style to apply to the paragraphs of the matches (name or "Group/Style")' },
                useRegex: { type: 'boolean', description: 'Treat the text as a GREP expression (InDesign GREP, e.g. "\\d+ mm", "~\\" for a typographic quote)', default: false },
                caseSensitive: { type: 'boolean', description: 'Match case', default: false },
                wholeWord: { type: 'boolean', description: 'Whole words only (literal search; in GREP use \\b)', default: false },
                paragraphStyle: { type: 'string', description: 'Only match text in this paragraph style (name or "Group/Style")' },
                characterStyle: { type: 'string', description: 'Only match text in this character style (name or "Group/Style")' },
                pageIndex: { type: 'integer', description: 'Only the text frames on this page (0-based over the document)' },
                itemId: { type: 'integer', description: 'Only the story of this text frame (all its threaded frames)' },
                includeMasterPages: { type: 'boolean', description: 'Also search master pages (document-wide search only)', default: true },
                maxResults: { type: 'integer', description: 'How many matches to describe (0-1000); count is always the full number', default: 50 },
            },
            required: ['findText'],
        },
    },
    {
        name: 'create_table',
        description: 'Create a table on the specified page (defaults to active page in InDesign UI)',
        inputSchema: {
            type: 'object',
            properties: {
                rows: { type: 'number', description: 'Number of rows', default: 3 },
                columns: { type: 'number', description: 'Number of columns', default: 3 },
                x: { type: 'number', description: 'X position in mm, from the left edge of the page' },
                y: { type: 'number', description: 'Y position in mm, from the top edge of the page' },
                width: { type: 'number', description: 'Table width in mm' },
                height: { type: 'number', description: 'Table height in mm' },
                pageIndex: { type: 'number', description: 'Page index (0-based). Omit to use the active page in InDesign.' },
                headerRows: { type: 'number', description: 'Number of header rows', default: 1 },
                headerColumns: { type: 'number', description: 'Number of header columns', default: 0 },
            },
            required: ['rows', 'columns'],
        },
    },
    {
        name: 'populate_table',
        description: 'Populate a table with data. The table is found by tableIndex among the tables of the text frame given by itemId, or of all top-level text frames on the page at pageIndex',
        inputSchema: {
            type: 'object',
            properties: {
                ...targetSchemaProperties,
                tableIndex: { type: 'integer', description: 'Table index (0-based), counting every table of every frame in frame order', default: 0 },
                data: { type: 'array', description: 'Array of arrays containing table data' },
                startRow: { type: 'number', description: 'Starting row index', default: 0 },
                startColumn: { type: 'number', description: 'Starting column index', default: 0 },
            },
            required: ['data'],
        },
    },

    // =================== GRAPHICS MANAGEMENT ===================
    {
        name: 'place_image',
        description: 'Place an image on the specified page (defaults to active page in InDesign UI)',
        inputSchema: {
            type: 'object',
            properties: {
                filePath: { type: 'string', description: 'Path to the image file' },
                x: { type: 'number', description: 'X position in mm, from the left edge of the page', default: 10 },
                y: { type: 'number', description: 'Y position in mm, from the top edge of the page', default: 10 },
                width: { type: 'number', description: 'Width in mm' },
                height: { type: 'number', description: 'Height in mm' },
                pageIndex: { type: 'number', description: 'Page index (0-based). Omit to use the active page in InDesign.' },
                linkImage: { type: 'boolean', description: 'true keeps the image linked to its file; false embeds it in the document', default: true },
                scale: { type: 'number', description: 'Image scale in percent (1-1000). When given, the image keeps this scale instead of being fitted; only fitMode FIT_FRAME still applies, resizing the frame to the scaled image.' },
                fitMode: {
                    type: 'string',
                    description: 'How the image fits the frame: PROPORTIONALLY fits it whole and centred, FILL_FRAME fills the frame proportionally (cropping) and centres it, FIT_CONTENT stretches it to the frame, FIT_FRAME resizes the frame to the image, NONE leaves it at 100% in the top-left corner',
                    enum: ['PROPORTIONALLY', 'FILL_FRAME', 'FIT_CONTENT', 'FIT_FRAME', 'NONE'],
                    default: 'PROPORTIONALLY'
                },
                applyObjectStyle: { type: 'string', description: styleNameDescription('Object style') + ' Applied to the image frame.' },
            },
            required: ['filePath'],
        },
    },
    {
        name: 'help',
        description: 'Get help information about available tools and their usage',
        inputSchema: {
            type: 'object',
            properties: {
                tool: {
                    type: 'string',
                    description: 'Specific tool name to get help for (optional)',
                },
                category: {
                    type: 'string',
                    description: 'Category of tools to list (optional)',
                    enum: ['document', 'page', 'text', 'graphics', 'styles', 'layout', 'export', 'all'],
                    default: 'all'
                },
                format: {
                    type: 'string',
                    description: 'Output format',
                    enum: ['summary', 'detailed', 'examples'],
                    default: 'summary'
                }
            },
        },
    },
    {
        name: 'create_rectangle',
        description: 'Create a rectangle on the specified page (defaults to active page in InDesign UI)',
        inputSchema: {
            type: 'object',
            properties: {
                x: { type: 'number', description: 'X position in mm, from the left edge of the page' },
                y: { type: 'number', description: 'Y position in mm, from the top edge of the page' },
                width: { type: 'number', description: 'Width in mm' },
                height: { type: 'number', description: 'Height in mm' },
                pageIndex: { type: 'number', description: 'Page index (0-based). Omit to use the active page in InDesign.' },
                fillColor: { type: 'string', description: 'Fill color (RGB hex or swatch name)' },
                strokeColor: { type: 'string', description: 'Stroke color: swatch name or "#RRGGBB". Omit, or use "None", for no stroke; the document default stroke is never used.' },
                strokeWidth: { type: ['number', 'string'], description: 'Stroke weight: points as a number, or a string with units (e.g. "0.5pt", "0.25mm"). Used only with strokeColor.', default: 1 },
                cornerRadius: { type: 'number', description: 'Corner radius in mm', default: 0 },
            },
            required: ['x', 'y', 'width', 'height'],
        },
    },
    {
        name: 'create_ellipse',
        description: 'Create an ellipse on the specified page (defaults to active page in InDesign UI)',
        inputSchema: {
            type: 'object',
            properties: {
                x: { type: 'number', description: 'X position in mm, from the left edge of the page' },
                y: { type: 'number', description: 'Y position in mm, from the top edge of the page' },
                width: { type: 'number', description: 'Width in mm' },
                height: { type: 'number', description: 'Height in mm' },
                pageIndex: { type: 'number', description: 'Page index (0-based). Omit to use the active page in InDesign.' },
                fillColor: { type: 'string', description: 'Fill color (RGB hex or swatch name)' },
                strokeColor: { type: 'string', description: 'Stroke color: swatch name or "#RRGGBB". Omit, or use "None", for no stroke; the document default stroke is never used.' },
                strokeWidth: { type: ['number', 'string'], description: 'Stroke weight: points as a number, or a string with units (e.g. "0.5pt", "0.25mm"). Used only with strokeColor.', default: 1 },
            },
            required: ['x', 'y', 'width', 'height'],
        },
    },
    {
        name: 'create_polygon',
        description: 'Create a polygon on the specified page (defaults to active page in InDesign UI)',
        inputSchema: {
            type: 'object',
            properties: {
                x: { type: 'number', description: 'X position in mm, from the left edge of the page' },
                y: { type: 'number', description: 'Y position in mm, from the top edge of the page' },
                width: { type: 'number', description: 'Width in mm' },
                height: { type: 'number', description: 'Height in mm' },
                pageIndex: { type: 'number', description: 'Page index (0-based). Omit to use the active page in InDesign.' },
                sides: { type: 'number', description: 'Number of sides', default: 6 },
                fillColor: { type: 'string', description: 'Fill color (RGB hex or swatch name)' },
                strokeColor: { type: 'string', description: 'Stroke color: swatch name or "#RRGGBB". Omit, or use "None", for no stroke; the document default stroke is never used.' },
                strokeWidth: { type: ['number', 'string'], description: 'Stroke weight: points as a number, or a string with units (e.g. "0.5pt", "0.25mm"). Used only with strokeColor.', default: 1 },
            },
            required: ['x', 'y', 'width', 'height'],
        },
    },
    {
        name: 'create_object_style',
        description: 'Create an object style for consistent formatting',
        inputSchema: {
            type: 'object',
            properties: {
                name: { type: 'string', description: 'Object style name' },
                fillColor: { type: 'string', description: 'Fill color (swatch name)' },
                strokeColor: { type: 'string', description: 'Stroke color of the style: swatch name or "#RRGGBB", or "None" for a style with no stroke. Omit to leave the stroke undefined in the style.' },
                strokeWeight: { type: ['number', 'string'], description: 'Stroke weight: points as a number, or a string with units (e.g. "0.5pt", "0.25mm"). Used only with strokeColor.', default: 1 },
                cornerRadius: { type: 'number', description: 'Corner radius in mm', default: 0 },
                transparency: { type: 'number', description: 'Transparency percentage (0-100)', default: 100 },
            },
            required: ['name'],
        },
    },
    {
        name: 'list_object_styles',
        description: 'List all object styles in the document, including those in style groups (each with its path)',
        inputSchema: { type: 'object', properties: {} },
    },
    {
        name: 'apply_object_style',
        description: 'Apply an object style to a page item, chosen by itemId or by pageIndex + itemType + itemIndex',
        inputSchema: {
            type: 'object',
            properties: {
                styleName: { type: 'string', description: styleNameDescription('Object style') },
                ...targetSchemaProperties,
                itemType: { type: 'string', enum: ['rectangle', 'ellipse', 'polygon', 'textFrame'], default: 'rectangle', description: 'Kind of item; with itemId the item must be of this kind' },
                itemIndex: { type: 'integer', description: 'Index (0-based) of the item among the top-level items of that type on the page at pageIndex, in stacking order (frontmost first). Prefer itemId: indexes change when items are added or moved', default: 0 },
            },
            required: ['styleName'],
        },
    },
    {
        name: 'get_image_info',
        description: 'Get detailed information about a placed image, chosen by itemId (of the image or of its frame) or by pageIndex + itemIndex',
        inputSchema: {
            type: 'object',
            properties: {
                ...targetSchemaProperties,
                itemIndex: { type: 'integer', description: 'Index (0-based) of the image among all images on the page at pageIndex, including those in groups. Prefer itemId', default: 0 },
            },
        },
    },

    // =================== STYLES MANAGEMENT ===================
    {
        name: 'create_paragraph_style',
        description: 'Create a paragraph style',
        inputSchema: {
            type: 'object',
            properties: {
                name: { type: 'string', description: 'Style name' },
                fontFamily: { type: 'string', description: 'Font family (use format: FontName\\tStyle)', default: 'Arial\\tRegular' },
                fontSize: { type: 'number', description: 'Font size in points', default: 12 },
                textColor: { type: 'string', description: 'Text color', default: 'Black' },
                alignment: { type: 'string', enum: ['LEFT_ALIGN', 'CENTER_ALIGN', 'RIGHT_ALIGN', 'JUSTIFY'], default: 'LEFT_ALIGN' },
                leading: { type: 'number', description: 'Line spacing in points' },
                spaceBefore: { type: 'number', description: 'Space before paragraph in points' },
                spaceAfter: { type: 'number', description: 'Space after paragraph in points' },
            },
            required: ['name'],
        },
    },
    {
        name: 'create_character_style',
        description: 'Create a character style',
        inputSchema: {
            type: 'object',
            properties: {
                name: { type: 'string', description: 'Style name' },
                fontFamily: { type: 'string', description: 'Font family (use format: FontName\\tStyle)', default: 'Arial\\tRegular' },
                fontSize: { type: 'number', description: 'Font size in points', default: 12 },
                textColor: { type: 'string', description: 'Text color', default: 'Black' },
                bold: { type: 'boolean', description: 'Bold text', default: false },
                italic: { type: 'boolean', description: 'Italic text', default: false },
                underline: { type: 'boolean', description: 'Underline text', default: false },
            },
            required: ['name'],
        },
    },
    {
        name: 'apply_paragraph_style',
        description: 'Apply a paragraph style to the paragraphs of a text frame (all of them by default), chosen by itemId or by pageIndex + frameIndex. Local formatting such as italic or bold words is kept unless clearOverrides is true.',
        inputSchema: {
            type: 'object',
            properties: {
                styleName: { type: 'string', description: styleNameDescription('Paragraph style') },
                ...targetSchemaProperties,
                frameIndex: { type: 'integer', description: 'Index (0-based) of the text frame among the top-level text frames on the page at pageIndex, in stacking order (frontmost first). Prefer itemId: indexes change when items are added or moved', default: 0 },
                startParagraph: { type: 'integer', description: 'First paragraph to style, 0-based within the frame', default: 0 },
                endParagraph: { type: 'integer', description: 'Last paragraph to style, inclusive; -1 means the last paragraph of the frame', default: -1 },
                clearOverrides: { type: 'boolean', description: 'Also remove local formatting (character and paragraph overrides) from the styled paragraphs', default: false },
            },
            required: ['styleName'],
        },
    },
    {
        name: 'apply_character_style',
        description: 'Apply a character style to a character range of a text frame, chosen by itemId or by pageIndex + frameIndex',
        inputSchema: {
            type: 'object',
            properties: {
                styleName: { type: 'string', description: styleNameDescription('Character style') },
                ...targetSchemaProperties,
                frameIndex: { type: 'integer', description: 'Index (0-based) of the text frame among the top-level text frames on the page at pageIndex, in stacking order (frontmost first). Prefer itemId: indexes change when items are added or moved', default: 0 },
                startIndex: { type: 'number', description: 'First character index (0-based)', default: 0 },
                endIndex: { type: 'number', description: 'Last character index, inclusive; -1 styles the whole text (startIndex ignored)', default: -1 },
            },
            required: ['styleName'],
        },
    },
    {
        name: 'list_styles',
        description: 'List all paragraph and character styles, including those in style groups (each with its path)',
        inputSchema: {
            type: 'object',
            properties: {
                styleType: { type: 'string', enum: ['PARAGRAPH', 'CHARACTER', 'ALL'], default: 'ALL' },
            },
        },
    },

    // =================== COLORS MANAGEMENT ===================
    {
        name: 'create_color_swatch',
        description: 'Create a color swatch',
        inputSchema: {
            type: 'object',
            properties: {
                name: { type: 'string', description: 'Swatch name' },
                colorType: { type: 'string', enum: ['PROCESS', 'SPOT'], default: 'PROCESS' },
                red: { type: 'number', description: 'Red value (0-255)' },
                green: { type: 'number', description: 'Green value (0-255)' },
                blue: { type: 'number', description: 'Blue value (0-255)' },
            },
            required: ['name', 'red', 'green', 'blue'],
        },
    },
    {
        name: 'list_color_swatches',
        description: 'List all color swatches',
        inputSchema: { type: 'object', properties: {} },
    },
    {
        name: 'apply_color',
        description: 'Apply a color swatch as fill to an object (or to the text of a text frame), chosen by itemId or by pageIndex + frameIndex',
        inputSchema: {
            type: 'object',
            properties: {
                colorName: { type: 'string', description: 'Color swatch name' },
                targetType: { type: 'string', enum: ['text', 'rectangle', 'ellipse'], default: 'text', description: 'text colors the text of a text frame' },
                ...targetSchemaProperties,
                frameIndex: { type: 'integer', description: 'Index (0-based) of the target among the top-level objects of that type on the page at pageIndex, in stacking order (frontmost first). Prefer itemId: indexes change when items are added or moved', default: 0 },
            },
            required: ['colorName'],
        },
    },
]; 