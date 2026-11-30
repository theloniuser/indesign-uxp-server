/**
 * Text frame handlers
 */
import { ScriptExecutor } from '../core/scriptExecutor.js';
import { formatResponse, formatErrorResponse, escapeJsxString } from '../utils/stringUtils.js';
import { sessionManager } from '../core/sessionManager.js';
import { colorResolverSnippet } from '../utils/colorUtils.js';
import { mmToPt, withPointsUnitsSnippet } from '../utils/geometryUtils.js';
import { pageSnippet, pageItemSnippet, itemLocationExpr } from '../utils/targetUtils.js';
import { styleLookupExpr } from '../utils/styleUtils.js';
import { NONE_SWATCH_EXPR } from '../utils/strokeUtils.js';

export class TextHandlers {
    /**
     * Create a text frame on the active page
     */
    static async createTextFrame(args) {
        const {
            content,
            x,
            y,
            width,
            height,
            pageIndex = null,
            fontSize = 12,
            fontName = 'Arial\\tRegular',
            textColor = 'Black',
            alignment = 'LEFT',
            paragraphStyle = null,
            characterStyle = null
        } = args;

        // H5: skip stale sessionManager validation when caller provides explicit coordinates
        const hasAllCoords = x !== undefined && y !== undefined && width !== undefined && height !== undefined;
        const positioning = hasAllCoords
            ? { x, y, width, height }
            : (() => {
                const pos = sessionManager.getCalculatedPositioning({ x, y, width, height });
                const validation = sessionManager.validatePositioning(pos.x, pos.y, pos.width, pos.height);
                if (!validation.valid) {
                    if (validation.suggested) Object.assign(pos, validation.suggested);
                    else Object.assign(pos, sessionManager.getCalculatedPositioning({}));
                }
                return pos;
            })();

        const _xPt = mmToPt(positioning.x);
        const _yPt = mmToPt(positioning.y);
        const _x2Pt = mmToPt(positioning.x + positioning.width);
        const _y2Pt = mmToPt(positioning.y + positioning.height);

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const _pi = ${JSON.stringify(pageIndex)};
            let page;
            if (_pi !== null) {
                if (_pi < 0 || _pi >= doc.pages.length) return { success: false, error: 'Page index out of range' };
                page = doc.pages.item(_pi);
            } else {
                try { page = doc.activePage; if (!page || !page.isValid) page = doc.pages.item(0); }
                catch(e) { page = doc.pages.item(0); }
            }
            const frame = page.textFrames.add();
            ${withPointsUnitsSnippet(`frame.geometricBounds = [${_yPt}, ${_xPt}, ${_y2Pt}, ${_x2Pt}];`)}
            frame.strokeColor = ${NONE_SWATCH_EXPR}; // no inherited document stroke (issue #6)
            frame.contents = ${JSON.stringify(content)};

            let styleMessage = '';
            const paragraphStyleName = ${JSON.stringify(paragraphStyle)};
            const characterStyleName = ${JSON.stringify(characterStyle)};

            if (paragraphStyleName) {
                try {
                    const pFound = ${paragraphStyle ? styleLookupExpr('paragraph', paragraphStyle) : '{}'};
                    if (pFound.style) {
                        frame.paragraphs.item(0).appliedParagraphStyle = pFound.style;
                        styleMessage += 'Paragraph style ' + pFound.path + ' applied. ';
                    } else {
                        styleMessage += pFound.error + '. ';
                    }
                } catch(e) {
                    styleMessage += 'Error applying paragraph style: ' + e.message + '. ';
                }
            }

            if (characterStyleName) {
                try {
                    const cFound = ${characterStyle ? styleLookupExpr('character', characterStyle) : '{}'};
                    if (cFound.style) {
                        frame.texts.item(0).appliedCharacterStyle = cFound.style;
                        styleMessage += 'Character style ' + cFound.path + ' applied. ';
                    } else {
                        styleMessage += cFound.error + '. ';
                    }
                } catch(e) {
                    styleMessage += 'Error applying character style: ' + e.message + '. ';
                }
            }

            if (!paragraphStyleName && !characterStyleName) {
                try {
                    frame.texts.item(0).pointSize = ${fontSize};
                } catch(e) {}
                try {
                    frame.texts.item(0).appliedFont = app.fonts.itemByName(${JSON.stringify(fontName)});
                } catch(e) {
                    try { frame.texts.item(0).appliedFont = app.fonts.itemByName('Arial\\tRegular'); } catch(e2) {}
                }
                if (${JSON.stringify(textColor)} !== 'Black') {
                    ${colorResolverSnippet('_textColor', textColor)}
                    if (_textColor) frame.texts.item(0).fillColor = _textColor;
                }
                const alignMap = { CENTER: 'centerAlign', RIGHT: 'rightAlign', JUSTIFY: 'fullyJustified', LEFT: 'leftAlign' };
                const alignKey = alignMap[${JSON.stringify(alignment)}] || 'leftAlign';
                try { frame.texts.item(0).justification = alignKey; } catch(e) {}
            }

            return { success: true, message: 'Text frame created. ' + styleMessage };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);

        if (result?.success) {
            sessionManager.setLastCreatedItem({
                type: 'textFrame',
                content: content,
                position: positioning,
                fontSize: fontSize,
                fontName: fontName,
                paragraphStyle: paragraphStyle,
                characterStyle: characterStyle
            });
        }

        return result?.success ?
            formatResponse(result.message || 'Text frame created', "Create Text Frame") :
            formatErrorResponse(result?.error || 'Failed to create text frame', "Create Text Frame");
    }

    /**
     * Edit an existing text frame
     */
    static async editTextFrame(args) {
        const {
            frameIndex = 0,
            pageIndex = 0,
            itemId,
            content,
            fontSize,
            fontName,
            textColor,
            alignment
        } = args;

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            ${pageItemSnippet('textFrame', { itemId, pageIndex, index: frameIndex, collection: 'textFrames', types: ['TextFrame'], label: 'text frame' })}

            const newContent = ${JSON.stringify(content || '')};
            if (newContent !== '') {
                textFrame.contents = newContent;
            }

            const newFontSize = ${fontSize || 0};
            if (newFontSize) {
                try { textFrame.texts.item(0).pointSize = newFontSize; } catch(e) {}
            }

            const newFontName = ${JSON.stringify(fontName || '')};
            if (newFontName !== '') {
                try { textFrame.texts.item(0).appliedFont = app.fonts.itemByName(newFontName); } catch(e) {}
            }

            ${textColor ? colorResolverSnippet('_textColor', textColor) : ''}
            ${textColor ? 'if (_textColor) textFrame.texts.item(0).fillColor = _textColor;' : ''}

            const newAlignment = ${JSON.stringify(alignment || '')};
            if (newAlignment !== '') {
                const alignMap = { CENTER: 'centerAlign', RIGHT: 'rightAlign', JUSTIFY: 'fullyJustified', LEFT: 'leftAlign' };
                const alignKey = alignMap[newAlignment] || 'leftAlign';
                try { textFrame.texts.item(0).justification = alignKey; } catch(e) {}
            }

            return { success: true, ...${itemLocationExpr('textFrame')} };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success ?
            formatResponse(`Text frame ${result.itemId} updated successfully (page ${result.pageName ?? 'none'})`, "Edit Text Frame") :
            formatErrorResponse(result?.error || 'Failed to edit text frame', "Edit Text Frame");
    }

    /**
     * Create a table on the active page
     */
    static async createTable(args) {
        const {
            rows = 3,
            columns = 3,
            x,
            y,
            width,
            height,
            pageIndex = null,
            headerRows = 1,
            headerColumns = 0
        } = args;

        const hasAllCoords = x !== undefined && y !== undefined && width !== undefined && height !== undefined;
        const positioning = hasAllCoords
            ? { x, y, width, height }
            : sessionManager.getCalculatedPositioning({ x, y, width, height });

        const _xPt = mmToPt(positioning.x);
        const _yPt = mmToPt(positioning.y);
        const _x2Pt = mmToPt(positioning.x + positioning.width);
        const _y2Pt = mmToPt(positioning.y + positioning.height);

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const _pi = ${JSON.stringify(pageIndex)};
            let page;
            if (_pi !== null) {
                if (_pi < 0 || _pi >= doc.pages.length) return { success: false, error: 'Page index out of range' };
                page = doc.pages.item(_pi);
            } else {
                try { page = doc.activePage; if (!page || !page.isValid) page = doc.pages.item(0); }
                catch(e) { page = doc.pages.item(0); }
            }

            try {
                const textFrame = page.textFrames.add();
                ${withPointsUnitsSnippet(`textFrame.geometricBounds = [${_yPt}, ${_xPt}, ${_y2Pt}, ${_x2Pt}];`)}
                textFrame.strokeColor = ${NONE_SWATCH_EXPR}; // no inherited document stroke (issue #6)

                const table = textFrame.insertionPoints.item(0).tables.add({
                    bodyRowCount: ${rows},
                    bodyColumnCount: ${columns}
                });

                table.headerRowCount = ${headerRows};
                table.headerColumnCount = ${headerColumns};

                return { success: true };
            } catch(e) {
                return { success: false, error: 'Error creating table: ' + e.message };
            }
        `;

        const result = await ScriptExecutor.executeViaUXP(code);

        if (result?.success) {
            // Store the created item info in session
            sessionManager.setLastCreatedItem({
                type: 'table',
                rows: rows,
                columns: columns,
                position: positioning,
                headerRows: headerRows,
                headerColumns: headerColumns
            });
        }

        return result?.success ?
            formatResponse('Table created successfully', "Create Table") :
            formatErrorResponse(result?.error || 'Failed to create table', "Create Table");
    }

    /**
     * Populate a table with data
     */
    static async populateTable(args) {
        const {
            tableIndex = 0,
            pageIndex = 0,
            itemId,
            data,
            startRow = 0,
            startColumn = 0
        } = args;

        if (!data || !Array.isArray(data)) {
            return formatErrorResponse("Invalid data provided. Expected array of arrays.", "Populate Table");
        }

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            ${itemId !== undefined && itemId !== null
                ? pageItemSnippet('frame', { itemId, types: ['TextFrame'], label: 'text frame' }) + 'const frames = [frame];'
                : pageSnippet(pageIndex) + 'const frames = []; for (let i = 0; i < page.textFrames.length; i++) frames.push(page.textFrames.item(i));'}

            try {
                // Tables are counted in frame order, every table of every frame, so the
                // second table in a frame is reachable too.
                const tables = [];
                for (const f of frames) {
                    for (let t = 0; t < f.tables.length; t++) tables.push(f.tables.item(t));
                }
                const tableIndex = ${JSON.stringify(tableIndex)};
                if (!Number.isInteger(tableIndex) || tableIndex < 0 || tableIndex >= tables.length) {
                    return { success: false, error: 'Table index ' + tableIndex + ' not found: ' + tables.length + ' table(s) in ' + (frames.length === 1 && ${JSON.stringify(itemId ?? null)} !== null ? 'that text frame' : 'the text frames of that page') };
                }
                const table = tables[tableIndex];

                const cellData = ${JSON.stringify(data.map(row => row.map(cell => cell.toString())))};
                const startRow = ${JSON.stringify(startRow)};
                const startColumn = ${JSON.stringify(startColumn)};
                if (!Number.isInteger(startRow) || !Number.isInteger(startColumn) || startRow < 0 || startColumn < 0) {
                    return { success: false, error: 'startRow and startColumn must be integers >= 0' };
                }
                let changed = 0;

                for (let row = 0; row < cellData.length; row++) {
                    for (let col = 0; col < cellData[row].length; col++) {
                        const cellRow = startRow + row;
                        const cellCol = startColumn + col;
                        if (cellRow < table.rows.length && cellCol < table.columns.length) {
                            table.rows.item(cellRow).cells.item(cellCol).contents = cellData[row][col];
                            changed++;
                        }
                    }
                }

                const frameOfTable = table.parent;
                return { success: true, changed: changed, ...${itemLocationExpr('frameOfTable')} };
            } catch(e) {
                return { success: false, error: 'Error populating table: ' + e.message };
            }
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success ?
            formatResponse(`Table populated successfully (${result.changed} cells updated, text frame ${result.itemId}, page ${result.pageName ?? 'none'})`, "Populate Table") :
            formatErrorResponse(result?.error || 'Failed to populate table', "Populate Table");
    }

    /**
     * Find and replace text in the document
     */
    static async findReplaceText(args) {
        const {
            findText,
            replaceText,
            caseSensitive = false,
            wholeWord = false
        } = args;

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;

            try {
                // Use changeText (literal) not changeGrep (regex) — grep engine treats
                // parens, dots, brackets in item names as metacharacters and misfires.
                app.findTextPreferences = null;
                app.changeTextPreferences = null;

                app.findTextPreferences.findWhat = ${JSON.stringify(findText)};
                app.findTextPreferences.caseSensitive = ${caseSensitive};
                app.findTextPreferences.wholeWord = ${wholeWord};

                app.changeTextPreferences.changeTo = ${JSON.stringify(replaceText)};

                try { app.findChangeTextOptions.includeMasterPages = true; } catch(e) {}
                try { app.findChangeTextOptions.includeLockedLayersForFind = true; } catch(e) {}
                try { app.findChangeTextOptions.includeLockedStoriesForFind = true; } catch(e) {}
                try { app.findChangeTextOptions.includeHiddenLayers = true; } catch(e) {}

                const changed = doc.changeText();
                const count = changed ? changed.length : 0;

                app.findTextPreferences = null;
                app.changeTextPreferences = null;
                try { app.findChangeTextOptions.includeMasterPages = false; } catch(e) {}
                try { app.findChangeTextOptions.includeLockedLayersForFind = false; } catch(e) {}
                try { app.findChangeTextOptions.includeLockedStoriesForFind = false; } catch(e) {}
                try { app.findChangeTextOptions.includeHiddenLayers = false; } catch(e) {}

                return { success: true, count: count };
            } catch(e) {
                return { success: false, error: 'Error during find and replace: ' + e.message };
            }
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success ?
            formatResponse(`Find and replace completed. Items changed: ${result.count}`, "Find Replace Text") :
            formatErrorResponse(result?.error || 'Failed to find and replace', "Find Replace Text");
    }
} 