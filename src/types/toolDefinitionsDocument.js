/**
 * Document tool definitions for InDesign MCP Server
 * Document management and advanced functionality
 */

export const documentToolDefinitions = [
    // =================== DOCUMENT MANAGEMENT ===================
    {
        name: 'get_document_info',
        description: 'Get information about the active document',
        inputSchema: { type: 'object', properties: {} },
    },
    {
        name: 'create_document',
        description: 'Create a new document',
        inputSchema: {
            type: 'object',
            properties: {
                width: { type: 'number', description: 'Document width in mm', default: 210 },
                height: { type: 'number', description: 'Document height in mm', default: 297 },
                pages: { type: 'number', description: 'Number of pages', default: 1 },
                facingPages: { type: 'boolean', description: 'Enable facing pages', default: false },
                pageOrientation: { type: 'string', enum: ['PORTRAIT', 'LANDSCAPE'], default: 'PORTRAIT' },
                bleedTop: { type: 'number', description: 'Top bleed in mm', default: 3 },
                bleedBottom: { type: 'number', description: 'Bottom bleed in mm', default: 3 },
                bleedInside: { type: 'number', description: 'Inside bleed in mm', default: 3 },
                bleedOutside: { type: 'number', description: 'Outside bleed in mm', default: 3 },
                marginTop: { type: 'number', description: 'Top margin in mm', default: 20 },
                marginBottom: { type: 'number', description: 'Bottom margin in mm', default: 20 },
                marginLeft: { type: 'number', description: 'Left margin in mm', default: 20 },
                marginRight: { type: 'number', description: 'Right margin in mm', default: 20 },
            },
        },
    },
    {
        name: 'open_document',
        description: 'Open an existing document',
        inputSchema: {
            type: 'object',
            properties: {
                filePath: { type: 'string', description: 'Path to the document file' },
            },
            required: ['filePath'],
        },
    },
    {
        name: 'save_document',
        description: 'Save the active document',
        inputSchema: {
            type: 'object',
            properties: {
                filePath: { type: 'string', description: 'Path where to save the document' },
            },
            required: ['filePath'],
        },
    },
    {
        name: 'close_document',
        description: 'Close the active document. Use saveOptions to control unsaved-changes behavior.',
        inputSchema: {
            type: 'object',
            properties: {
                saveOptions: {
                    type: 'string',
                    enum: ['ASK', 'SAVE', 'DISCARD'],
                    description: 'What to do with unsaved changes. ASK (default) opens InDesign save dialog. SAVE saves first. DISCARD throws away changes.',
                    default: 'ASK',
                },
            },
        },
    },

    // =================== DOCUMENT ADVANCED TOOLS ===================
    {
        name: 'preflight_document',
        description: 'Run preflight on the document',
        inputSchema: {
            type: 'object',
            properties: {
                profile: { type: 'string', description: 'Preflight profile name', default: 'Basic' },
                includeWarnings: { type: 'boolean', description: 'Include warnings in report', default: true },
            },
        },
    },
    {
        name: 'zoom_to_page',
        description: 'Zoom to fit page in view',
        inputSchema: {
            type: 'object',
            properties: {
                pageIndex: { type: 'number', description: 'Page index to zoom to' },
                zoomLevel: { type: 'number', description: 'Zoom level (percentage)', default: 100 },
            },
            required: ['pageIndex'],
        },
    },
    {
        name: 'data_merge',
        description: 'Perform data merge operation',
        inputSchema: {
            type: 'object',
            properties: {
                dataSource: { type: 'string', description: 'Path to data source file (CSV, XML, etc.)' },
                targetPage: { type: 'number', description: 'Target page index', default: 0 },
                createNewPages: { type: 'boolean', description: 'Create new pages for each record', default: false },
                removeUnusedPages: { type: 'boolean', description: 'Remove unused pages after merge', default: false },
            },
            required: ['dataSource'],
        },
    },

    // =================== DOCUMENT ELEMENTS & STYLES ===================
    {
        name: 'get_document_elements',
        description: 'Get all elements in the document',
        inputSchema: {
            type: 'object',
            properties: {
                elementType: { type: 'string', description: 'Type of elements to get (e.g., "all", "text", "graphics", "tables")', default: 'all' },
            },
        },
    },
    {
        name: 'get_document_styles',
        description: 'Get the paths of all styles of one type, including those in style groups ("Group/Style")',
        inputSchema: {
            type: 'object',
            properties: {
                styleType: { type: 'string', enum: ['PARAGRAPH', 'CHARACTER', 'OBJECT', 'TABLE', 'CELL'], description: 'Type of styles to get', default: 'PARAGRAPH' },
            },
        },
    },
    {
        name: 'get_document_colors',
        description: 'Get all colors and swatches in the document',
        inputSchema: {
            type: 'object',
            properties: {
                includeSwatches: { type: 'boolean', description: 'Include swatches', default: true },
                includeGradients: { type: 'boolean', description: 'Include gradients', default: true },
                includeTints: { type: 'boolean', description: 'Include tints', default: true },
            },
        },
    },

    // =================== DOCUMENT PREFERENCES ===================
    {
        name: 'get_document_preferences',
        description: 'Get document preferences and settings',
        inputSchema: {
            type: 'object',
            properties: {
                preferenceType: { type: 'string', enum: ['GENERAL', 'GRID', 'GUIDES', 'HYPHENATION', 'STORY', 'TEXT', 'VIEW'], description: 'Type of preferences to get', default: 'GENERAL' },
            },
        },
    },
    {
        name: 'set_document_preferences',
        description: 'Set document preferences',
        inputSchema: {
            type: 'object',
            properties: {
                preferenceType: { type: 'string', enum: ['GENERAL', 'GRID', 'GUIDES', 'HYPHENATION', 'STORY', 'TEXT', 'VIEW'], description: 'Type of preferences to set' },
                preferences: { type: 'object', description: 'Preference values to set' },
            },
            required: ['preferenceType', 'preferences'],
        },
    },

    // =================== DOCUMENT STORIES & TEXT ===================
    {
        name: 'get_document_stories',
        description: 'List the stories (threaded text) of the document with ID, type, length, overset state, frames, first page and the start of the text',
        inputSchema: {
            type: 'object',
            properties: {
                includeOverset: { type: 'boolean', description: 'Also list stories whose text does not fit their frames', default: true },
                includeHidden: { type: 'boolean', description: 'Also list stories whose frames are all on hidden layers', default: false },
            },
        },
    },
    {
        name: 'find_text_in_document',
        description: 'Find text (literal or GREP) and return every match with its page, text frame itemId, story and paragraph. Can be limited to a paragraph or character style, a page, or one story. A non-empty replaceText replaces the matches (see find_replace_text for more).',
        inputSchema: {
            type: 'object',
            properties: {
                searchText: { type: 'string', description: 'Text or GREP expression to find' },
                replaceText: { type: 'string', description: 'If not empty, replace every match with it' },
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
            required: ['searchText'],
        },
    },

    // =================== DOCUMENT HYPERLINKS & INTERACTIVITY ===================
    {
        name: 'get_document_hyperlinks',
        description: 'Get all hyperlinks in the document',
        inputSchema: {
            type: 'object',
            properties: {
                includeDestinations: { type: 'boolean', description: 'Include link destinations', default: true },
                includeSources: { type: 'boolean', description: 'Include link sources', default: true },
            },
        },
    },
    {
        name: 'create_document_hyperlink',
        description: 'Turn text into a hyperlink: to a URL, an email address, a page of the document, or other text in the document. Finds sourceText (first occurrence, or all), optionally only in one story, and can apply a character style to it.',
        inputSchema: {
            type: 'object',
            properties: {
                sourceText: { type: 'string', description: 'Text to turn into a link' },
                linkType: { type: 'string', enum: ['URL', 'EMAIL', 'PAGE', 'TEXT'], description: 'URL, EMAIL (address), PAGE (pageIndex) or TEXT (jump to the text given in destination)', default: 'URL' },
                destination: { type: 'string', description: 'URL, email address, or for TEXT the text to jump to (not needed for PAGE)' },
                pageIndex: { type: 'integer', description: 'Target page for PAGE links, 0-based' },
                sourceItemId: { type: 'integer', description: 'Only look for sourceText in the story of this text frame' },
                allOccurrences: { type: 'boolean', description: 'Link every occurrence, not only the first', default: false },
                characterStyle: { type: 'string', description: 'Character style to apply to the linked text (name or "Group/Style")' },
                name: { type: 'string', description: 'Hyperlink name (default: the source text); made unique if needed' },
            },
            required: ['sourceText'],
        },
    },

    // =================== DOCUMENT SECTIONS & NUMBERING ===================
    {
        name: 'get_document_sections',
        description: 'Get all sections in the document',
        inputSchema: { type: 'object', properties: {} },
    },
    {
        name: 'create_document_section',
        description: 'Start a section on a page (or change the section that already starts there): restart page numbering, set the numbering style and a prefix',
        inputSchema: {
            type: 'object',
            properties: {
                startPage: { type: 'integer', description: 'Page where the section starts, 0-based over the document' },
                sectionPrefix: { type: 'string', description: 'Section prefix' },
                startNumber: { type: 'integer', description: 'Restart page numbering at this number; omit to continue from the previous section' },
                numberingStyle: { type: 'string', enum: ['ARABIC', 'ROMAN_UPPER', 'ROMAN_LOWER', 'LETTER_UPPER', 'LETTER_LOWER'], description: 'Numbering style', default: 'ARABIC' },
            },
            required: ['startPage'],
        },
    },

    // =================== DOCUMENT XML & STRUCTURE ===================
    {
        name: 'get_document_xml_structure',
        description: 'Get XML structure of the document',
        inputSchema: {
            type: 'object',
            properties: {
                includeTags: { type: 'boolean', description: 'Include XML tags', default: true },
                includeElements: { type: 'boolean', description: 'Include XML elements', default: true },
            },
        },
    },
    {
        name: 'export_document_xml',
        description: 'Export the document structure (tagged content) as XML',
        inputSchema: {
            type: 'object',
            properties: {
                filePath: { type: 'string', description: 'Absolute path of the XML file' },
                includeImages: { type: 'boolean', description: 'Copy the original images into an Images folder next to the XML file', default: false },
            },
            required: ['filePath'],
        },
    },

    // =================== DOCUMENT CLOUD & COLLABORATION ===================
    {
        name: 'save_document_to_cloud',
        description: 'Save the document to Adobe Creative Cloud (as a copy, unless it already is a cloud document)',
        inputSchema: {
            type: 'object',
            properties: {
                cloudName: { type: 'string', description: 'Name for the cloud document' },
            },
            required: ['cloudName'],
        },
    },
    {
        name: 'open_cloud_document',
        description: 'Open a document from Adobe Creative Cloud',
        inputSchema: {
            type: 'object',
            properties: {
                cloudDocumentId: { type: 'string', description: 'Cloud document ID' },
            },
            required: ['cloudDocumentId'],
        },
    },

    // =================== DOCUMENT GRID & LAYOUT ===================
    {
        name: 'get_document_grid_settings',
        description: 'Get the document and baseline grid settings (lengths in the document units, which are reported)',
        inputSchema: { type: 'object', properties: {} },
    },
    {
        name: 'set_document_grid_settings',
        description: 'Set document and baseline grid settings. Only the settings given are changed; any setting that InDesign rejects is reported.',
        inputSchema: {
            type: 'object',
            properties: {
                documentGrid: { type: 'boolean', description: 'Show or hide the document grid' },
                documentGridColor: { type: 'string', description: 'Document grid color: a UI color name (e.g. LIGHT_GRAY), "#RRGGBB" or "r,g,b"' },
                documentGridIncrement: { type: ['number', 'string'], description: 'Gridline every: number in mm, or a string with units (e.g. "12pt"). Applied horizontally and vertically.' },
                documentGridSubdivision: { type: 'integer', description: 'Subdivisions between gridlines. Applied horizontally and vertically.' },
                baselineGrid: { type: 'boolean', description: 'Show or hide the baseline grid' },
                baselineGridColor: { type: 'string', description: 'Baseline grid color: a UI color name (e.g. LIGHT_BLUE), "#RRGGBB" or "r,g,b"' },
                baselineGridIncrement: { type: ['number', 'string'], description: 'Baseline increment: number in mm, or a string with units (e.g. "12pt")' },
                baselineGridOffset: { type: ['number', 'string'], description: 'Baseline grid start: number in mm, or a string with units (e.g. "0pt")' },
                baselineGridRelativeTo: { type: 'string', enum: ['TOP_OF_PAGE', 'TOP_MARGIN'], description: 'What the baseline grid start is measured from' },
                baselineGridViewThreshold: { type: 'number', description: 'Zoom percentage below which the baseline grid is hidden (5-4000)' },
            },
        },
    },
    {
        name: 'get_document_layout_preferences',
        description: 'Get layout preferences and settings for the document',
        inputSchema: { type: 'object', properties: {} },
    },
    {
        name: 'set_document_layout_preferences',
        description: 'Set layout preferences for the document',
        inputSchema: {
            type: 'object',
            properties: {
                adjustLayout: { type: 'boolean', description: 'Enable/disable adjust layout' },
                adjustLayoutMargins: { type: 'boolean', description: 'Enable/disable adjust layout margins' },
                adjustLayoutPageBreaks: { type: 'boolean', description: 'Enable/disable adjust layout page breaks' },
                adjustLayoutRules: { type: 'string', description: 'Adjust layout rules' },
                alignDistributeBounds: { type: 'string', enum: ['ALIGN_TO_SELECTION', 'ALIGN_TO_MARGINS', 'ALIGN_TO_PAGE'], description: 'Align distribute bounds' },
                alignDistributeSpacing: { type: 'string', enum: ['DISTRIBUTE_SPACE_BETWEEN', 'DISTRIBUTE_SPACE_AROUND'], description: 'Align distribute spacing' },
                smartGuidePreferences: { type: 'boolean', description: 'Enable/disable smart guide preferences' },
            },
        },
    },

    // =================== DOCUMENT VALIDATION & CLEANUP ===================
    {
        name: 'validate_document',
        description: 'Check the document for missing or out-of-date links, missing or substituted fonts, low-resolution images and overset text, with where each problem is',
        inputSchema: {
            type: 'object',
            properties: {
                checkLinks: { type: 'boolean', description: 'Report links that are missing, out of date or inaccessible', default: true },
                checkFonts: { type: 'boolean', description: 'Report fonts that are not installed (missing, substituted, faux)', default: true },
                checkImages: { type: 'boolean', description: 'Report images below minImagePpi effective resolution', default: true },
                checkOverset: { type: 'boolean', description: 'Report text that does not fit its frames', default: true },
                minImagePpi: { type: 'number', description: 'Lowest acceptable effective resolution for images', default: 150 },
            },
        },
    },
    {
        name: 'cleanup_document',
        description: 'Remove unused colours (swatches), unused paragraph/character styles, empty layers and hidden items. By default only reports what would be removed (dryRun); set dryRun false to remove it. Styles referenced by other styles, object styles or TOC styles count as used; items on hidden layers are kept.',
        inputSchema: {
            type: 'object',
            properties: {
                removeUnusedStyles: { type: 'boolean', description: 'Paragraph and character styles used by no text and referenced by nothing', default: false },
                removeUnusedColors: { type: 'boolean', description: 'Swatches InDesign reports as unused (standard swatches stay)', default: false },
                removeUnusedLayers: { type: 'boolean', description: 'Layers with no items on any page, master or pasteboard (the last layer stays)', default: false },
                removeHiddenElements: { type: 'boolean', description: 'Items hidden with Object > Hide (not items on hidden layers)', default: false },
                dryRun: { type: 'boolean', description: 'Only report what would be removed', default: true },
            },
        },
    },
]; 