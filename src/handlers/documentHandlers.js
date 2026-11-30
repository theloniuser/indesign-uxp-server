/**
 * Comprehensive Document management handlers
 * Merged from documentHandlers.js and documentAdvancedHandlers.js
 */
import { readFileSync, existsSync, statSync } from 'fs';
import { isAbsolute } from 'node:path';
import { ScriptExecutor } from '../core/scriptExecutor.js';
import { formatResponse, formatErrorResponse } from '../utils/stringUtils.js';
import { sessionManager } from '../core/sessionManager.js';
import { stylePathFnExpr, styleLookupExpr } from '../utils/styleUtils.js';
import { pageSnippet } from '../utils/targetUtils.js';
import { uiColorExpr } from '../utils/colorUtils.js';
import { measurement } from '../utils/geometryUtils.js';
import { searchScript, validateSearchArgs } from '../utils/searchUtils.js';

export class DocumentHandlers {
    /**
     * Helper function to ensure we have an active document
     */
    static async ensureActiveDocument() {
        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            let doc = app.activeDocument;
            if (!doc) {
                if (app.documents.length > 0) {
                    doc = app.documents.item(0);
                    app.activeDocument = doc;
                    return { success: true, message: 'Document activated: ' + doc.name };
                } else {
                    return { success: false, error: 'No document open' };
                }
            }
            return { success: true, message: 'Document already active: ' + doc.name };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Ensure Active Document")
            : formatErrorResponse(result?.error || 'Failed to ensure active document', "Ensure Active Document");
    }

    /**
     * Get information about the active document
     */
    static async getDocumentInfo() {
        const result = await ScriptExecutor.executeViaUXP(`
            if (app.documents.length === 0) {
                return { error: 'No document open' };
            }
            const doc = app.activeDocument;
            let filePath = 'Unsaved';
            try {
                const fp = await doc.filePath;
                filePath = fp ? (fp.nativePath || fp.url || String(fp) || 'Unsaved') : 'Unsaved';
            } catch (e) {}
            // L3: switch to mm before reading dimensions so sessionManager always gets mm values
            const { MeasurementUnits } = require('indesign');
            const savedH = doc.viewPreferences.horizontalMeasurementUnits;
            const savedV = doc.viewPreferences.verticalMeasurementUnits;
            doc.viewPreferences.horizontalMeasurementUnits = MeasurementUnits.millimeters;
            doc.viewPreferences.verticalMeasurementUnits   = MeasurementUnits.millimeters;
            const info = {
                name: doc.name,
                filePath,
                pages: doc.pages.length,
                spreads: doc.spreads.length,
                layers: doc.layers.length,
                masterSpreads: doc.masterSpreads.length,
                width: doc.documentPreferences.pageWidth,
                height: doc.documentPreferences.pageHeight,
                facingPages: doc.documentPreferences.facingPages,
                bleedTop: doc.documentPreferences.documentBleedTopOffset,
                bleedBottom: doc.documentPreferences.documentBleedBottomOffset,
                bleedInside: doc.documentPreferences.documentBleedInsideOrLeftOffset,
                bleedOutside: doc.documentPreferences.documentBleedOutsideOrRightOffset,
                marginTop: doc.marginPreferences.top,
                marginBottom: doc.marginPreferences.bottom,
                marginLeft: doc.marginPreferences.left,
                marginRight: doc.marginPreferences.right
            };
            doc.viewPreferences.horizontalMeasurementUnits = savedH;
            doc.viewPreferences.verticalMeasurementUnits   = savedV;
            return info;
        `);

        if (result?.error) {
            return formatErrorResponse(result.error, "Get Document Info");
        }

        if (result) {
            sessionManager.setActiveDocument({
                name: result.name,
                path: result.filePath,
                pages: result.pages,
                width: result.width,
                height: result.height
            });
            sessionManager.setPageDimensions({
                width: result.width,
                height: result.height
            });
        }

        return formatResponse(result, "Get Document Info");
    }

    /**
     * Create a new document
     */
    static async createDocument(args) {
        const {
            width = 210,
            height = 297,
            pages = 1,
            facingPages = false,
            pageOrientation = 'PORTRAIT',
            bleedTop = 3,
            bleedBottom = 3,
            bleedInside = 3,
            bleedOutside = 3,
            marginTop = 20,
            marginBottom = 20,
            marginLeft = 20,
            marginRight = 20
        } = args;

        // pageOrientation is authoritative: swap width/height so the longer
        // edge matches the requested orientation, regardless of which the
        // caller passed larger.
        let finalWidth = width;
        let finalHeight = height;
        if (pageOrientation === 'LANDSCAPE' && finalWidth < finalHeight) {
            [finalWidth, finalHeight] = [finalHeight, finalWidth];
        } else if (pageOrientation === 'PORTRAIT' && finalWidth > finalHeight) {
            [finalWidth, finalHeight] = [finalHeight, finalWidth];
        }

        const MAX_PAGES = 9999; // InDesign's own per-document page cap
        const requestedPages = Number(pages);
        const pageCount = Number.isFinite(requestedPages)
            ? Math.min(MAX_PAGES, Math.max(1, Math.round(requestedPages)))
            : 1;

        // Convert mm to points (1mm = 2.8346pt) for InDesign UXP API
        const MM_TO_PT = 2.8346;
        const wPt  = Math.round(finalWidth  * MM_TO_PT * 100) / 100;
        const hPt  = Math.round(finalHeight * MM_TO_PT * 100) / 100;
        const mTPt = Math.round(marginTop    * MM_TO_PT * 100) / 100;
        const mBPt = Math.round(marginBottom * MM_TO_PT * 100) / 100;
        const mLPt = Math.round(marginLeft   * MM_TO_PT * 100) / 100;
        const mRPt = Math.round(marginRight  * MM_TO_PT * 100) / 100;
        const bTPt = Math.round(bleedTop     * MM_TO_PT * 100) / 100;
        const bBPt = Math.round(bleedBottom  * MM_TO_PT * 100) / 100;
        const bIPt = Math.round(bleedInside  * MM_TO_PT * 100) / 100;
        const bOPt = Math.round(bleedOutside * MM_TO_PT * 100) / 100;

        const code = `
            const doc = app.documents.add();
            // Save current units, switch to points so numeric values are unambiguous
            const savedH = doc.viewPreferences.horizontalMeasurementUnits;
            const savedV = doc.viewPreferences.verticalMeasurementUnits;
            const { MeasurementUnits } = require('indesign');
            doc.viewPreferences.horizontalMeasurementUnits = MeasurementUnits.points;
            doc.viewPreferences.verticalMeasurementUnits   = MeasurementUnits.points;
            doc.documentPreferences.pageWidth  = ${wPt};
            doc.documentPreferences.pageHeight = ${hPt};
            doc.documentPreferences.facingPages = ${facingPages};
            doc.documentPreferences.documentBleedTopOffset           = ${bTPt};
            doc.documentPreferences.documentBleedBottomOffset        = ${bBPt};
            doc.documentPreferences.documentBleedInsideOrLeftOffset  = ${bIPt};
            doc.documentPreferences.documentBleedOutsideOrRightOffset = ${bOPt};
            doc.marginPreferences.top    = ${mTPt};
            doc.marginPreferences.bottom = ${mBPt};
            doc.marginPreferences.left   = ${mLPt};
            doc.marginPreferences.right  = ${mRPt};
            // doc.pages.add() inherits doc.marginPreferences set above; page 0
            // predates that assignment so every page gets margins set explicitly below.
            for (let i = doc.pages.length; i < ${pageCount}; i++) {
                doc.pages.add();
            }
            for (let i = 0; i < doc.pages.length; i++) {
                const p = doc.pages.item(i);
                p.marginPreferences.top    = ${mTPt};
                p.marginPreferences.bottom = ${mBPt};
                p.marginPreferences.left   = ${mLPt};
                p.marginPreferences.right  = ${mRPt};
            }
            // Restore original units
            doc.viewPreferences.horizontalMeasurementUnits = savedH;
            doc.viewPreferences.verticalMeasurementUnits   = savedV;
            app.activeDocument = doc;
            return { success: true, name: doc.name, widthPt: ${wPt}, heightPt: ${hPt}, pages: doc.pages.length };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);

        if (result?.success) {
            sessionManager.setActiveDocument({
                name: result.name || 'New Document',
                path: 'Unsaved',
                pages: result.pages || pageCount,
                width: finalWidth,
                height: finalHeight
            });
            sessionManager.setPageDimensions({ width: finalWidth, height: finalHeight });
            return formatResponse(result, "Create Document");
        }
        return formatErrorResponse(result?.error || 'Failed to create document', "Create Document");
    }

    /**
     * Open an existing document
     */
    static async openDocument(args) {
        const { filePath } = args;

        if (!existsSync(filePath)) {
            return formatErrorResponse(`File not found: ${filePath}`, "Open Document");
        }

        const code = `
            await app.open(${JSON.stringify(filePath)});
            return { success: true, message: 'Document opened: ' + ${JSON.stringify(filePath)} };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Open Document")
            : formatErrorResponse(result?.error || 'Failed to open document', "Open Document");
    }

    /**
     * Save the active document
     */
    static async saveDocument(args) {
        const { filePath } = args;

        // M6: calling doc.save() with no path on a never-saved document opens a system
        // dialog that blocks the UXP event loop until dismissed. Require filePath if unsaved.
        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            ${filePath
                ? `await doc.save(${JSON.stringify(filePath)});`
                : `
            // doc.saved, not doc.filePath: in UXP on Windows the filePath getter rejects
            // for some saved locations (e.g. under %TEMP%), which read as "never saved".
            if (!doc.saved) {
                return { success: false, error: 'Document has never been saved. Provide a filePath to save to a new location.' };
            }
            await doc.save();`
            }
            return { success: true, message: 'Document saved' };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Save Document")
            : formatErrorResponse(result?.error || 'Failed to save document', "Save Document");
    }

    /**
     * Close the active document
     */
    static async closeDocument(args = {}) {
        const { saveOptions = 'ASK' } = args;

        // H6: previous implementation always used SaveOptions.no, silently discarding
        // unsaved changes. Now requires explicit intent via saveOptions parameter.
        // 'ASK' (default) opens InDesign's native save dialog.
        // 'SAVE' saves before closing. 'DISCARD' explicitly discards changes.
        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document to close' };
            }
            const { SaveOptions } = require('indesign');
            let doc = app.activeDocument;
            if (!doc && app.documents.length > 0) {
                doc = app.documents.item(0);
            }
            if (!doc) {
                return { success: false, error: 'No document to close' };
            }
            const docName = doc.name;
            const optMap = { ASK: SaveOptions.ask, SAVE: SaveOptions.yes, DISCARD: SaveOptions.no };
            const opt = optMap[${JSON.stringify(saveOptions)}] || SaveOptions.ask;
            await doc.close(opt);
            return { success: true, message: 'Document closed: ' + docName };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Close Document")
            : formatErrorResponse(result?.error || 'Failed to close document', "Close Document");
    }

    // =================== DOCUMENT ADVANCED TOOLS ===================

    /**
     * Run preflight on the document
     */
    static async preflightDocument(args) {
        const { profile = 'Basic', includeWarnings = true } = args;

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            await doc.preflight(${JSON.stringify(profile)}, ${includeWarnings});
            return { success: true, message: 'Document preflighted successfully' };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Preflight Document")
            : formatErrorResponse(result?.error || 'Failed to preflight document', "Preflight Document");
    }

    /**
     * Zoom to fit page in view
     */
    static async zoomToPage(args) {
        const { pageIndex, zoomLevel = 100 } = args;

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            if (${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) {
                return { success: false, error: 'Page index out of range' };
            }
            const page = doc.pages.item(${pageIndex});
            await page.zoomToFit(${zoomLevel});
            return { success: true, message: 'Zoomed to page ${pageIndex} at ${zoomLevel}%' };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Zoom to Page")
            : formatErrorResponse(result?.error || 'Failed to zoom to page', "Zoom to Page");
    }

    /**
     * Perform data merge operation
     */
    static async dataMerge(args) {
        const { dataSource, targetPage = 0, createNewPages = false, removeUnusedPages = false } = args;

        // H7: Pre-validate CSV fields against document template placeholders

        // Step 1: parse CSV headers from disk (Node.js side)
        let csvFields;
        try {
            const content = readFileSync(dataSource, 'utf8');
            const firstLine = content.split(/\r?\n/)[0];
            if (!firstLine || !firstLine.trim()) {
                return formatErrorResponse('Data source CSV is empty or has no header row', 'Data Merge');
            }
            // Handle both quoted and unquoted CSV headers
            csvFields = firstLine.split(',').map(f => f.trim().replace(/^"|"$/g, ''));
        } catch (e) {
            return formatErrorResponse(`Cannot read data source file: ${e.message}`, 'Data Merge');
        }

        // Step 2: extract <<field>> placeholders from document via UXP
        const scanCode = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const placeholders = new Set();
            const re = /<<([^>]+)>>/g;
            for (let i = 0; i < doc.stories.length; i++) {
                let text = '';
                try { text = doc.stories.item(i).contents; } catch(e) {}
                let m;
                while ((m = re.exec(text)) !== null) {
                    placeholders.add(m[1].trim());
                }
            }
            return { success: true, placeholders: Array.from(placeholders) };
        `;

        const scanResult = await ScriptExecutor.executeViaUXP(scanCode);
        if (!scanResult?.success) {
            return formatErrorResponse(scanResult?.error || 'Failed to scan document for merge fields', 'Data Merge');
        }

        const templateFields = scanResult.placeholders;
        if (templateFields.length === 0) {
            return formatErrorResponse(
                'No data merge placeholders found in document. Add <<FieldName>> markers to text frames before merging.',
                'Data Merge'
            );
        }

        // Step 3: every template placeholder must exist as a CSV column
        const missingFromCSV = templateFields.filter(f => !csvFields.includes(f));
        if (missingFromCSV.length > 0) {
            return formatErrorResponse(
                `Template placeholders not found in CSV: ${missingFromCSV.join(', ')}. CSV columns: ${csvFields.join(', ')}`,
                'Data Merge'
            );
        }

        // Step 4: validated — proceed with merge
        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const targetPageObj = doc.pages.item(${targetPage});
            await doc.dataMerge(${JSON.stringify(dataSource)}, targetPageObj, ${createNewPages}, ${removeUnusedPages});
            return { success: true, message: 'Data merge completed successfully' };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Data Merge")
            : formatErrorResponse(result?.error || 'Failed to perform data merge', "Data Merge");
    }

    // =================== DOCUMENT ELEMENTS & STYLES ===================

    /**
     * Get all elements in the document
     */
    static async getDocumentElements(args) {
        const { elementType = 'all' } = args;

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const et = ${JSON.stringify(elementType)};
            const counts = {};
            if (et === 'all' || et === 'text') {
                counts.textFrames = doc.textFrames.length;
                counts.stories = doc.stories.length;
            }
            if (et === 'all' || et === 'graphics') {
                counts.rectangles = doc.rectangles.length;
                counts.ovals = doc.ovals.length;
                counts.polygons = doc.polygons.length;
                counts.graphicLines = doc.graphicLines.length;
                counts.allGraphics = doc.allGraphics.length;
            }
            if (et === 'all' || et === 'tables') {
                let tableCount = 0;
                for (let i = 0; i < doc.textFrames.length; i++) {
                    tableCount += doc.textFrames.item(i).tables.length;
                }
                counts.tables = tableCount;
            }
            if (et === 'all') {
                counts.allPageItems = doc.allPageItems.length;
                counts.groups = doc.groups.length;
                counts.layers = doc.layers.length;
            }
            return { success: true, elementType: et, counts };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get Document Elements")
            : formatErrorResponse(result?.error || 'Failed to get document elements', "Get Document Elements");
    }

    /**
     * Get all styles in the document
     */
    static async getDocumentStyles(args) {
        const { styleType = 'PARAGRAPH' } = args;

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const st = ${JSON.stringify(styleType)};
            let collection;
            switch (st) {
                case 'PARAGRAPH': collection = doc.allParagraphStyles; break;
                case 'CHARACTER': collection = doc.allCharacterStyles; break;
                case 'OBJECT':    collection = doc.allObjectStyles; break;
                case 'TABLE':     collection = doc.allTableStyles; break;
                case 'CELL':      collection = doc.allCellStyles; break;
                default: return { success: false, error: 'Unknown style type: ' + st };
            }
            // All styles, including those in style groups, as paths ('Group/Style').
            const pathOf = ${stylePathFnExpr};
            const styles = collection.map(pathOf);
            return { success: true, styleType: st, count: styles.length, styles };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get Document Styles")
            : formatErrorResponse(result?.error || 'Failed to get document styles', "Get Document Styles");
    }

    /**
     * Get all colors and swatches in the document
     */
    static async getDocumentColors(args) {
        const { includeSwatches = true, includeGradients = true, includeTints = true } = args;

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const colors = [];
            for (let i = 0; i < doc.colors.length; i++) {
                const c = doc.colors.item(i);
                colors.push({ name: c.name, model: String(c.model) });
            }
            const swatches = ${includeSwatches} ? (() => {
                const s = [];
                for (let i = 0; i < doc.swatches.length; i++) s.push(doc.swatches.item(i).name);
                return s;
            })() : null;
            const gradients = ${includeGradients} ? (() => {
                const g = [];
                for (let i = 0; i < doc.gradients.length; i++) g.push(doc.gradients.item(i).name);
                return g;
            })() : null;
            const tints = ${includeTints} ? (() => {
                const t = [];
                for (let i = 0; i < doc.tints.length; i++) t.push(doc.tints.item(i).name);
                return t;
            })() : null;
            return { success: true, colors, swatches, gradients, tints };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get Document Colors")
            : formatErrorResponse(result?.error || 'Failed to get document colors', "Get Document Colors");
    }

    // =================== DOCUMENT PREFERENCES ===================

    /**
     * Get document preferences
     */
    static async getDocumentPreferences(args) {
        const { preferenceType = 'GENERAL' } = args;

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const pt = ${JSON.stringify(preferenceType)};
            const prefs = {};
            const safeGet = (fn) => { try { return fn(); } catch (e) { return null; } };
            switch (pt) {
                case 'GENERAL':
                    prefs.pageWidth = safeGet(() => doc.documentPreferences.pageWidth);
                    prefs.pageHeight = safeGet(() => doc.documentPreferences.pageHeight);
                    prefs.facingPages = safeGet(() => doc.documentPreferences.facingPages);
                    prefs.pageOrientation = safeGet(() => String(doc.documentPreferences.pageOrientation));
                    prefs.pagesPerDocument = safeGet(() => doc.documentPreferences.pagesPerDocument);
                    prefs.startPageNumber = safeGet(() => doc.documentPreferences.startPageNumber);
                    prefs.documentBleedTopOffset = safeGet(() => doc.documentPreferences.documentBleedTopOffset);
                    prefs.documentBleedBottomOffset = safeGet(() => doc.documentPreferences.documentBleedBottomOffset);
                    prefs.documentBleedInsideOrLeftOffset = safeGet(() => doc.documentPreferences.documentBleedInsideOrLeftOffset);
                    prefs.documentBleedOutsideOrRightOffset = safeGet(() => doc.documentPreferences.documentBleedOutsideOrRightOffset);
                    prefs.documentSlugTopOffset = safeGet(() => doc.documentPreferences.documentSlugTopOffset);
                    prefs.documentSlugBottomOffset = safeGet(() => doc.documentPreferences.documentSlugBottomOffset);
                    prefs.documentSlugInsideOrLeftOffset = safeGet(() => doc.documentPreferences.documentSlugInsideOrLeftOffset);
                    prefs.documentSlugOutsideOrRightOffset = safeGet(() => doc.documentPreferences.documentSlugOutsideOrRightOffset);
                    break;
                case 'GRID':
                    prefs.documentGridColor = safeGet(() => String(doc.gridPreferences.documentGridColor));
                    prefs.documentGridIncrement = safeGet(() => doc.gridPreferences.documentGridIncrement);
                    prefs.documentGridSubdivision = safeGet(() => doc.gridPreferences.documentGridSubdivision);
                    prefs.gridViewThreshold = safeGet(() => doc.gridPreferences.gridViewThreshold);
                    prefs.baselineGridColor = safeGet(() => String(doc.gridPreferences.baselineGridColor));
                    prefs.baselineGridIncrement = safeGet(() => doc.gridPreferences.baselineGridIncrement);
                    prefs.baselineGridOffset = safeGet(() => doc.gridPreferences.baselineGridOffset);
                    prefs.baselineGridViewThreshold = safeGet(() => doc.gridPreferences.baselineGridViewThreshold);
                    prefs.gridAlignment = safeGet(() => String(doc.gridPreferences.gridAlignment));
                    break;
                case 'GUIDES':
                    prefs.guidesLocked = safeGet(() => doc.guidePreferences.guidesLocked);
                    prefs.guidesInBack = safeGet(() => doc.guidePreferences.guidesInBack);
                    prefs.guidesSnapToZone = safeGet(() => doc.guidePreferences.guidesSnapToZone);
                    prefs.guidesViewThreshold = safeGet(() => doc.guidePreferences.guidesViewThreshold);
                    break;
                case 'TEXT':
                    prefs.typographersQuotes = safeGet(() => doc.textPreferences.typographersQuotes);
                    prefs.useTypographersQuotes = safeGet(() => doc.textPreferences.useTypographersQuotes);
                    prefs.highlightSubstitutedFonts = safeGet(() => doc.textPreferences.highlightSubstitutedFonts);
                    prefs.highlightSubstitutedGlyphs = safeGet(() => doc.textPreferences.highlightSubstitutedGlyphs);
                    prefs.highlightKeepsViolations = safeGet(() => doc.textPreferences.highlightKeepsViolations);
                    prefs.highlightHjViolations = safeGet(() => doc.textPreferences.highlightHjViolations);
                    prefs.highlightCustomSpacing = safeGet(() => doc.textPreferences.highlightCustomSpacing);
                    prefs.highlightSubstitutedLines = safeGet(() => doc.textPreferences.highlightSubstitutedLines);
                    break;
                case 'MARGINS':
                    prefs.marginTop = safeGet(() => doc.marginPreferences.top);
                    prefs.marginBottom = safeGet(() => doc.marginPreferences.bottom);
                    prefs.marginLeft = safeGet(() => doc.marginPreferences.left);
                    prefs.marginRight = safeGet(() => doc.marginPreferences.right);
                    prefs.columnCount = safeGet(() => doc.marginPreferences.columnCount);
                    prefs.columnGutter = safeGet(() => doc.marginPreferences.columnGutter);
                    break;
                default:
                    return { success: false, error: 'Unknown preference type: ' + pt + '. Available: GENERAL, GRID, GUIDES, TEXT, MARGINS' };
            }
            return { success: true, preferenceType: pt, preferences: prefs };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get Document Preferences")
            : formatErrorResponse(result?.error || 'Failed to get document preferences', "Get Document Preferences");
    }

    /**
     * Set document preferences
     */
    static async setDocumentPreferences(args) {
        const { preferenceType, preferences } = args;

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const pt = ${JSON.stringify(preferenceType)};
            const prefs = ${JSON.stringify(preferences)};
            let updatedCount = 0;
            const safeSet = (fn) => { try { fn(); updatedCount++; } catch (e) {} };
            switch (pt) {
                case 'GENERAL':
                    if (prefs.pageWidth !== undefined) safeSet(() => { doc.documentPreferences.pageWidth = prefs.pageWidth; });
                    if (prefs.pageHeight !== undefined) safeSet(() => { doc.documentPreferences.pageHeight = prefs.pageHeight; });
                    if (prefs.facingPages !== undefined) safeSet(() => { doc.documentPreferences.facingPages = prefs.facingPages; });
                    if (prefs.pagesPerDocument !== undefined) safeSet(() => { doc.documentPreferences.pagesPerDocument = prefs.pagesPerDocument; });
                    if (prefs.startPageNumber !== undefined) safeSet(() => { doc.documentPreferences.startPageNumber = prefs.startPageNumber; });
                    if (prefs.documentBleedTopOffset !== undefined) safeSet(() => { doc.documentPreferences.documentBleedTopOffset = prefs.documentBleedTopOffset; });
                    if (prefs.documentBleedBottomOffset !== undefined) safeSet(() => { doc.documentPreferences.documentBleedBottomOffset = prefs.documentBleedBottomOffset; });
                    if (prefs.documentBleedInsideOrLeftOffset !== undefined) safeSet(() => { doc.documentPreferences.documentBleedInsideOrLeftOffset = prefs.documentBleedInsideOrLeftOffset; });
                    if (prefs.documentBleedOutsideOrRightOffset !== undefined) safeSet(() => { doc.documentPreferences.documentBleedOutsideOrRightOffset = prefs.documentBleedOutsideOrRightOffset; });
                    break;
                case 'GRID':
                    if (prefs.documentGridColor !== undefined) safeSet(() => { doc.gridPreferences.documentGridColor = prefs.documentGridColor; });
                    if (prefs.documentGridIncrement !== undefined) safeSet(() => { doc.gridPreferences.documentGridIncrement = prefs.documentGridIncrement; });
                    if (prefs.documentGridSubdivision !== undefined) safeSet(() => { doc.gridPreferences.documentGridSubdivision = prefs.documentGridSubdivision; });
                    if (prefs.gridViewThreshold !== undefined) safeSet(() => { doc.gridPreferences.gridViewThreshold = prefs.gridViewThreshold; });
                    if (prefs.baselineGridColor !== undefined) safeSet(() => { doc.gridPreferences.baselineGridColor = prefs.baselineGridColor; });
                    if (prefs.baselineGridIncrement !== undefined) safeSet(() => { doc.gridPreferences.baselineGridIncrement = prefs.baselineGridIncrement; });
                    if (prefs.baselineGridOffset !== undefined) safeSet(() => { doc.gridPreferences.baselineGridOffset = prefs.baselineGridOffset; });
                    if (prefs.baselineGridViewThreshold !== undefined) safeSet(() => { doc.gridPreferences.baselineGridViewThreshold = prefs.baselineGridViewThreshold; });
                    if (prefs.gridAlignment !== undefined) safeSet(() => { doc.gridPreferences.gridAlignment = prefs.gridAlignment; });
                    break;
                case 'GUIDES':
                    if (prefs.guidesLocked !== undefined) safeSet(() => { doc.guidePreferences.guidesLocked = prefs.guidesLocked; });
                    if (prefs.guidesInBack !== undefined) safeSet(() => { doc.guidePreferences.guidesInBack = prefs.guidesInBack; });
                    if (prefs.guidesSnapToZone !== undefined) safeSet(() => { doc.guidePreferences.guidesSnapToZone = prefs.guidesSnapToZone; });
                    if (prefs.guidesViewThreshold !== undefined) safeSet(() => { doc.guidePreferences.guidesViewThreshold = prefs.guidesViewThreshold; });
                    break;
                case 'TEXT':
                    if (prefs.typographersQuotes !== undefined) safeSet(() => { doc.textPreferences.typographersQuotes = prefs.typographersQuotes; });
                    if (prefs.useTypographersQuotes !== undefined) safeSet(() => { doc.textPreferences.useTypographersQuotes = prefs.useTypographersQuotes; });
                    if (prefs.highlightSubstitutedFonts !== undefined) safeSet(() => { doc.textPreferences.highlightSubstitutedFonts = prefs.highlightSubstitutedFonts; });
                    if (prefs.highlightSubstitutedGlyphs !== undefined) safeSet(() => { doc.textPreferences.highlightSubstitutedGlyphs = prefs.highlightSubstitutedGlyphs; });
                    if (prefs.highlightKeepsViolations !== undefined) safeSet(() => { doc.textPreferences.highlightKeepsViolations = prefs.highlightKeepsViolations; });
                    if (prefs.highlightHjViolations !== undefined) safeSet(() => { doc.textPreferences.highlightHjViolations = prefs.highlightHjViolations; });
                    if (prefs.highlightCustomSpacing !== undefined) safeSet(() => { doc.textPreferences.highlightCustomSpacing = prefs.highlightCustomSpacing; });
                    if (prefs.highlightSubstitutedLines !== undefined) safeSet(() => { doc.textPreferences.highlightSubstitutedLines = prefs.highlightSubstitutedLines; });
                    break;
                case 'MARGINS':
                    if (prefs.marginTop !== undefined) safeSet(() => { doc.marginPreferences.top = prefs.marginTop; });
                    if (prefs.marginBottom !== undefined) safeSet(() => { doc.marginPreferences.bottom = prefs.marginBottom; });
                    if (prefs.marginLeft !== undefined) safeSet(() => { doc.marginPreferences.left = prefs.marginLeft; });
                    if (prefs.marginRight !== undefined) safeSet(() => { doc.marginPreferences.right = prefs.marginRight; });
                    if (prefs.columnCount !== undefined) safeSet(() => { doc.marginPreferences.columnCount = prefs.columnCount; });
                    if (prefs.columnGutter !== undefined) safeSet(() => { doc.marginPreferences.columnGutter = prefs.columnGutter; });
                    break;
                default:
                    return { success: false, error: 'Unknown preference type: ' + pt + '. Available: GENERAL, GRID, GUIDES, TEXT, MARGINS' };
            }
            return { success: true, message: 'Document preferences updated successfully. ' + updatedCount + ' properties updated.', updatedCount };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Set Document Preferences")
            : formatErrorResponse(result?.error || 'Failed to set document preferences', "Set Document Preferences");
    }

    // =================== DOCUMENT STORIES & TEXT ===================

    /**
     * Get all stories in the document
     */
    static async getDocumentStories(args) {
        const { includeOverset = true, includeHidden = false } = args;
        for (const [k, v] of Object.entries({ includeOverset, includeHidden })) {
            if (typeof v !== 'boolean') return formatErrorResponse(`${k} must be true or false`, "Get Document Stories");
        }

        // includeOverset: also list stories whose text does not fit their frames.
        // includeHidden: also list stories whose frames are all on hidden layers.
        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            const stories = [];
            for (let i = 0; i < doc.stories.length; i++) {
                const story = doc.stories.item(i);
                const frames = story.textContainers;
                const overset = !!story.overflows;
                const hidden = frames.length > 0 && frames.every(f => { try { return !f.itemLayer.visible; } catch (e) { return false; } });
                if ((!overset || ${includeOverset}) && (!hidden || ${includeHidden})) {
                    let page = null; try { page = frames.length && frames[0].parentPage ? frames[0].parentPage.name : null; } catch (e) {}
                    stories.push({
                        storyId: story.id,
                        type: String(story.storyType),
                        characters: story.length,
                        overset,
                        onHiddenLayer: hidden,
                        frames: frames.map(f => f.id),
                        firstPage: page,
                        preview: String(story.contents || '').substring(0, 60)
                    });
                }
            }
            return { success: true, count: stories.length, stories };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get Document Stories")
            : formatErrorResponse(result?.error || 'Failed to get document stories', "Get Document Stories");
    }

    /**
     * Find text across the entire document
     */
    static async findTextInDocument(args) {
        const {
            searchText, replaceText, useRegex = false, caseSensitive = false, wholeWord = false,
            paragraphStyle, characterStyle, pageIndex, itemId, includeMasterPages = true, maxResults = 50,
        } = args;
        const bad = validateSearchArgs({ find: searchText, useRegex, caseSensitive, wholeWord, includeMasterPages, maxResults, pageIndex, itemId });
        if (bad) return formatErrorResponse(bad, "Find Text in Document");

        // A non-empty replaceText replaces, as before; find_replace_text can also delete
        // matches or apply styles to them.
        const change = typeof replaceText === 'string' && replaceText !== '' ? { replaceText } : undefined;
        const code = searchScript({
            find: searchText, useRegex, caseSensitive, wholeWord, paragraphStyle, characterStyle,
            pageIndex, itemId, includeMasterPages, maxResults, change,
        });

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Find Text in Document")
            : formatErrorResponse(result?.error || 'Failed to find text in document', "Find Text in Document");
    }

    // =================== DOCUMENT HYPERLINKS & INTERACTIVITY ===================

    /**
     * Get all hyperlinks in the document
     */
    static async getDocumentHyperlinks(args) {
        const { includeDestinations = true, includeSources = true } = args;

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const hyperlinks = [];
            for (let i = 0; i < doc.hyperlinks.length; i++) {
                const link = doc.hyperlinks.item(i);
                const entry = { name: link.name };
                if (${includeSources}) {
                    try { entry.source = link.source.name; } catch (e) { entry.source = null; }
                }
                if (${includeDestinations}) {
                    try { entry.destination = link.destination.name; } catch (e) { entry.destination = null; }
                }
                hyperlinks.push(entry);
            }
            return { success: true, count: hyperlinks.length, hyperlinks };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get Document Hyperlinks")
            : formatErrorResponse(result?.error || 'Failed to get document hyperlinks', "Get Document Hyperlinks");
    }

    /**
     * Create a hyperlink in the document
     */
    static async createDocumentHyperlink(args) {
        const { sourceText, destination, linkType = 'URL', pageIndex, sourceItemId, allOccurrences = false, characterStyle, name } = args;
        if (typeof sourceText !== 'string' || !sourceText) return formatErrorResponse('sourceText is required: the text to turn into a link', "Create Document Hyperlink");
        if (!['URL', 'EMAIL', 'PAGE', 'TEXT'].includes(linkType)) return formatErrorResponse('linkType must be URL, EMAIL, PAGE or TEXT', "Create Document Hyperlink");
        if (linkType === 'PAGE' && !Number.isInteger(pageIndex)) return formatErrorResponse('A PAGE link needs pageIndex: the target page, 0-based', "Create Document Hyperlink");
        if (linkType !== 'PAGE' && (typeof destination !== 'string' || !destination)) return formatErrorResponse('destination is required for ' + linkType + ' links', "Create Document Hyperlink");
        if (typeof allOccurrences !== 'boolean') return formatErrorResponse('allOccurrences must be true or false', "Create Document Hyperlink");
        if (sourceItemId !== undefined && !Number.isInteger(sourceItemId)) return formatErrorResponse('sourceItemId must be an item ID', "Create Document Hyperlink");
        const url = linkType === 'EMAIL' && destination && !/^mailto:/i.test(destination) ? 'mailto:' + destination : destination;

        const code = `
            const { NothingEnum } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${characterStyle ? `const _cs = ${styleLookupExpr('character', characterStyle)}; if (_cs.error) return { success: false, error: _cs.error };` : ''}
            let scope = doc;
            ${sourceItemId !== undefined ? `
            const _f = doc.pageItems.itemByID(${sourceItemId});
            if (!_f.isValid || _f.getElements()[0].constructorName !== 'TextFrame') return { success: false, error: 'sourceItemId ' + ${sourceItemId} + ' is not a text frame' };
            scope = _f.getElements()[0].parentStory;` : ''}
            const find = (text, where) => {
                app.findTextPreferences = NothingEnum.NOTHING;
                app.findTextPreferences.findWhat = text;
                try { return Array.from(where.findText()); } finally { app.findTextPreferences = NothingEnum.NOTHING; }
            };
            const found = find(${JSON.stringify(sourceText)}, scope);
            if (!found.length) return { success: false, error: 'Text not found: ' + ${JSON.stringify(sourceText)} };
            const sources = ${allOccurrences} ? found : [found[0]];

            // The destination, shared by every link created now.
            let dest;
            const type = ${JSON.stringify(linkType)};
            if (type === 'URL' || type === 'EMAIL') {
                dest = doc.hyperlinkURLDestinations.add({ destinationURL: ${JSON.stringify(url ?? '')} });
            } else if (type === 'PAGE') {
                ${linkType === 'PAGE' ? pageSnippet(pageIndex) : ''}
                dest = doc.hyperlinkPageDestinations.add(page);
            } else {
                const targets = find(${JSON.stringify(destination ?? '')}, doc).filter(t => !sources.some(s => s.parentStory.id === t.parentStory.id && s.index === t.index));
                if (!targets.length) return { success: false, error: 'Destination text not found: ' + ${JSON.stringify(destination ?? '')} };
                dest = doc.hyperlinkTextDestinations.add(targets[0]);
            }

            // Hyperlink names must be unique in the document.
            const base = ${JSON.stringify(name || sourceText)};
            const unique = (n) => { let c = n, k = 2; while (doc.hyperlinks.itemByName(c).isValid) c = n + ' ' + k++; return c; };
            const links = [], skipped = [];
            for (const t of sources) {
                // Text that already is a hyperlink source cannot get a second link.
                let src;
                try { src = doc.hyperlinkTextSources.add(t); }
                catch (e) { skipped.push({ text: String(t.contents), reason: e.message }); continue; }
                const h = doc.hyperlinks.add(src, dest, { name: unique(base) });
                ${characterStyle ? 't.appliedCharacterStyle = _cs.style;' : ''}
                let page = null; try { const fr = t.parentTextFrames; page = fr.length && fr[0].parentPage ? fr[0].parentPage.name : null; } catch (e) {}
                links.push({ name: h.name, text: String(t.contents), page });
            }
            if (!links.length) return { success: false, error: 'No link created: ' + skipped.map(s => s.reason).join('; ') };
            return { success: true, skipped, linkType: type, destination: type === 'PAGE' ? 'page ' + dest.destinationPage.name : (type === 'TEXT' ? 'text anchor' : dest.destinationURL), links };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Create Document Hyperlink")
            : formatErrorResponse(result?.error || 'Failed to create document hyperlink', "Create Document Hyperlink");
    }

    // =================== DOCUMENT SECTIONS & NUMBERING ===================

    /**
     * Get all sections in the document
     */
    static async getDocumentSections() {
        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const sections = [];
            for (let i = 0; i < doc.sections.length; i++) {
                const section = doc.sections.item(i);
                sections.push({ name: section.name, sectionPrefix: section.sectionPrefix });
            }
            return { success: true, count: sections.length, sections };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get Document Sections")
            : formatErrorResponse(result?.error || 'Failed to get document sections', "Get Document Sections");
    }

    /**
     * Create a new section in the document
     */
    static async createDocumentSection(args) {
        const { startPage, sectionPrefix, startNumber, numberingStyle = 'ARABIC' } = args;
        // Schema names -> InDesign PageNumberStyle (the schema names were passed through as
        // plain strings, which InDesign rejects).
        const styles = { ARABIC: 'ARABIC', ROMAN_UPPER: 'UPPER_ROMAN', ROMAN_LOWER: 'LOWER_ROMAN', LETTER_UPPER: 'UPPER_LETTERS', LETTER_LOWER: 'LOWER_LETTERS' };
        if (!styles[numberingStyle]) return formatErrorResponse('numberingStyle must be one of: ' + Object.keys(styles).join(', '), "Create Document Section");
        if (startNumber !== undefined && (!Number.isInteger(startNumber) || startNumber < 1)) return formatErrorResponse('startNumber must be an integer >= 1', "Create Document Section");
        if (sectionPrefix !== undefined && typeof sectionPrefix !== 'string') return formatErrorResponse('sectionPrefix must be a string', "Create Document Section");

        const code = `
            const { PageNumberStyle } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${pageSnippet(startPage)}
            // A page can start only one section: change the existing one instead of failing.
            let section = page.appliedSection;
            const existing = section.pageStart.id === page.id;
            if (!existing) section = doc.sections.add(page);
            ${startNumber !== undefined ? `section.continueNumbering = false; section.pageNumberStart = ${startNumber};` : ''}
            section.pageNumberStyle = PageNumberStyle.${styles[numberingStyle]};
            ${sectionPrefix !== undefined ? `section.sectionPrefix = ${JSON.stringify(sectionPrefix)};` : ''}
            return { success: true, action: existing ? 'updated' : 'created', firstPageName: page.name, sectionPrefix: section.sectionPrefix, continueNumbering: section.continueNumbering };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Create Document Section")
            : formatErrorResponse(result?.error || 'Failed to create document section', "Create Document Section");
    }

    // =================== DOCUMENT XML & STRUCTURE ===================

    /**
     * Get XML structure of the document
     */
    static async getDocumentXmlStructure(args) {
        const { includeTags = true, includeElements = true } = args;

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const tags = ${includeTags} ? (() => {
                const t = [];
                for (let i = 0; i < doc.xmlTags.length; i++) t.push(doc.xmlTags.item(i).name);
                return t;
            })() : null;
            const elementCount = ${includeElements} ? doc.xmlElements.length : null;
            return { success: true, tags, elementCount };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get Document XML Structure")
            : formatErrorResponse(result?.error || 'Failed to get document XML structure', "Get Document XML Structure");
    }

    /**
     * Export document as XML
     */
    static async exportDocumentXml(args) {
        const { filePath, includeImages = false } = args;
        if (typeof filePath !== 'string' || !isAbsolute(filePath)) return formatErrorResponse('filePath must be an absolute path', "Export Document XML");
        if (typeof includeImages !== 'boolean') return formatErrorResponse('includeImages must be true or false', "Export Document XML");

        // ExportFormat.xmlType does not exist in UXP (the export always failed); it is XML.
        // includeImages copies the original images into an Images folder next to the file.
        const code = `
            const { ExportFormat } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            const prefs = doc.xmlExportPreferences;
            const saved = prefs.copyOriginalImages;
            try {
                prefs.copyOriginalImages = ${includeImages};
                await doc.exportFile(ExportFormat.XML, ${JSON.stringify(filePath)}, false);
            } catch (e) {
                return { success: false, error: 'XML export failed: ' + e.message };
            } finally {
                try { prefs.copyOriginalImages = saved; } catch (e) {}
            }
            return { success: true, elements: doc.xmlElements.item(0).xmlElements.length };
        `;

        const started = Date.now();
        const result = await ScriptExecutor.executeViaUXP(code);
        if (!result?.success) return formatErrorResponse(result?.error || 'Failed to export document XML', "Export Document XML");
        let st; try { st = statSync(filePath); } catch (e) { st = null; }
        if (!st || st.mtimeMs < started - 1000) return formatErrorResponse(`InDesign reported success but no new XML file was written at ${filePath}`, "Export Document XML");
        return formatResponse({ message: 'Document structure exported as XML to ' + filePath, topLevelElements: result.elements, imagesCopied: includeImages }, "Export Document XML");
    }

    // =================== DOCUMENT CLOUD & COLLABORATION ===================

    /**
     * Save document to Adobe Creative Cloud
     */
    static async saveDocumentToCloud(args) {
        const { cloudName } = args;
        if (typeof cloudName !== 'string' || !cloudName) return formatErrorResponse('cloudName is required', "Save Document to Cloud");

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            if (doc.isCloudDocument) {
                await doc.save();
                return { success: true, message: 'Cloud document saved successfully' };
            } else {
                await doc.saveACopyCloud(${JSON.stringify(cloudName)});
                return { success: true, message: 'Document saved to cloud as: ' + ${JSON.stringify(cloudName)} };
            }
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Save Document to Cloud")
            : formatErrorResponse(result?.error || 'Failed to save document to cloud', "Save Document to Cloud");
    }

    /**
     * Open a document from Adobe Creative Cloud
     */
    static async openCloudDocument(args) {
        const { cloudDocumentId } = args;

        const code = `
            await app.openCloudDocument(${JSON.stringify(cloudDocumentId)});
            return { success: true, message: 'Cloud document opened successfully' };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Open Cloud Document")
            : formatErrorResponse(result?.error || 'Failed to open cloud document', "Open Cloud Document");
    }

    // =================== DOCUMENT GRID & LAYOUT ===================

    /**
     * Get comprehensive grid settings for the document
     */
    static async getDocumentGridSettings() {
        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const gp = doc.gridPreferences;
            const safeGet = (fn) => { try { const v = fn(); return Array.isArray(v) ? v : (typeof v === 'object' && v !== null ? String(v) : v); } catch (e) { return null; } };
            return {
                success: true,
                units: safeGet(() => String(doc.viewPreferences.horizontalMeasurementUnits)),
                documentGrid: {
                    shown: safeGet(() => gp.documentGridShown),
                    snapTo: safeGet(() => gp.documentGridSnapto),
                    color: safeGet(() => gp.gridColor),
                    horizontalIncrement: safeGet(() => gp.horizontalGridlineDivision),
                    verticalIncrement: safeGet(() => gp.verticalGridlineDivision),
                    horizontalSubdivision: safeGet(() => gp.horizontalGridSubdivision),
                    verticalSubdivision: safeGet(() => gp.verticalGridSubdivision),
                    inBack: safeGet(() => gp.gridsInBack)
                },
                baselineGrid: {
                    shown: safeGet(() => gp.baselineGridShown),
                    color: safeGet(() => gp.baselineColor),
                    increment: safeGet(() => gp.baselineDivision),
                    offset: safeGet(() => gp.baselineStart),
                    relativeTo: safeGet(() => gp.baselineGridRelativeOption),
                    viewThreshold: safeGet(() => gp.baselineViewThreshold)
                }
            };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get Document Grid Settings")
            : formatErrorResponse(result?.error || 'Failed to get document grid settings', "Get Document Grid Settings");
    }

    /**
     * Set grid settings for the document.
     * The schema names map to InDesign's GridPreferences properties below. Every
     * requested setting is applied separately and failures are reported, so a
     * wrong value never passes as success.
     */
    static async setDocumentGridSettings(args) {
        const {
            documentGrid,
            documentGridColor,
            documentGridIncrement,
            documentGridSubdivision,
            baselineGrid,
            baselineGridColor,
            baselineGridIncrement,
            baselineGridOffset,
            baselineGridViewThreshold,
            baselineGridRelativeTo
        } = args;

        const settings = [];   // [schema name, property names, UXP expression]
        const problems = [];
        const add = (name, props, expr) => settings.push([name, props, expr]);
        const bool = (name, value, prop) => {
            if (value === undefined) return;
            if (typeof value !== 'boolean') problems.push(`${name} must be true or false`);
            else add(name, [prop], JSON.stringify(value));
        };
        const color = (name, value, prop) => {
            if (value === undefined) return;
            const c = uiColorExpr(value);
            if (c.error) problems.push(`${name}: ${c.error}`);
            else add(name, [prop], c.expr);
        };
        const length = (name, value, props) => {
            if (value === undefined) return;
            const m = measurement(value);
            if (m.error) problems.push(`${name}: ${m.error}`);
            else add(name, props, JSON.stringify(m.value));
        };

        bool('documentGrid', documentGrid, 'documentGridShown');
        color('documentGridColor', documentGridColor, 'gridColor');
        length('documentGridIncrement', documentGridIncrement, ['horizontalGridlineDivision', 'verticalGridlineDivision']);
        if (documentGridSubdivision !== undefined) {
            if (!Number.isInteger(documentGridSubdivision) || documentGridSubdivision < 1) problems.push('documentGridSubdivision must be an integer >= 1');
            else add('documentGridSubdivision', ['horizontalGridSubdivision', 'verticalGridSubdivision'], JSON.stringify(documentGridSubdivision));
        }
        bool('baselineGrid', baselineGrid, 'baselineGridShown');
        color('baselineGridColor', baselineGridColor, 'baselineColor');
        length('baselineGridIncrement', baselineGridIncrement, ['baselineDivision']);
        length('baselineGridOffset', baselineGridOffset, ['baselineStart']);
        if (baselineGridViewThreshold !== undefined) {
            if (typeof baselineGridViewThreshold !== 'number' || baselineGridViewThreshold < 5 || baselineGridViewThreshold > 4000) problems.push('baselineGridViewThreshold must be a zoom percentage between 5 and 4000');
            else add('baselineGridViewThreshold', ['baselineViewThreshold'], JSON.stringify(baselineGridViewThreshold));
        }
        if (baselineGridRelativeTo !== undefined) {
            const options = { TOP_OF_PAGE: 'TOP_OF_PAGE_OF_BASELINE_GRID_RELATIVE_OPTION', TOP_MARGIN: 'TOP_OF_MARGIN_OF_BASELINE_GRID_RELATIVE_OPTION' };
            if (!options[baselineGridRelativeTo]) problems.push('baselineGridRelativeTo must be TOP_OF_PAGE or TOP_MARGIN');
            else add('baselineGridRelativeTo', ['baselineGridRelativeOption'], `require('indesign').BaselineGridRelativeOption.${options[baselineGridRelativeTo]}`);
        }

        if (problems.length) return formatErrorResponse(problems.join('; '), "Set Document Grid Settings");
        if (!settings.length) return formatErrorResponse('No grid setting given', "Set Document Grid Settings");

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const gp = app.activeDocument.gridPreferences;
            const applied = [], failed = [];
            ${settings.map(([name, props, expr]) => `
            try {
                const v = ${expr};
                ${props.map(p => `gp.${p} = v;`).join(' ')}
                applied.push(${JSON.stringify(name)});
            } catch (e) { failed.push(${JSON.stringify(name)} + ': ' + e.message); }`).join('')}
            if (failed.length) return { success: false, error: 'Not applied: ' + failed.join('; ') + (applied.length ? '. Applied: ' + applied.join(', ') : '') };
            return { success: true, applied };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Set Document Grid Settings")
            : formatErrorResponse(result?.error || 'Failed to set document grid settings', "Set Document Grid Settings");
    }

    /**
     * Get layout preferences and settings
     */
    static async getDocumentLayoutPreferences() {
        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const safeGet = (fn) => { try { return fn(); } catch (e) { return null; } };
            return {
                success: true,
                adjustLayout: {
                    adjustLayout: safeGet(() => doc.adjustLayoutPreferences.adjustLayout),
                    adjustLayoutMargins: safeGet(() => doc.adjustLayoutPreferences.adjustLayoutMargins),
                    adjustLayoutPageBreaks: safeGet(() => doc.adjustLayoutPreferences.adjustLayoutPageBreaks),
                    adjustLayoutRules: safeGet(() => String(doc.adjustLayoutPreferences.adjustLayoutRules))
                },
                alignDistribute: {
                    alignDistributeBounds: safeGet(() => String(doc.alignDistributePreferences.alignDistributeBounds)),
                    alignDistributeSpacing: safeGet(() => doc.alignDistributePreferences.alignDistributeSpacing)
                },
                smartGuides: {
                    smartGuidePreferences: safeGet(() => doc.smartGuidePreferences.smartGuidePreferences)
                }
            };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get Document Layout Preferences")
            : formatErrorResponse(result?.error || 'Failed to get document layout preferences', "Get Document Layout Preferences");
    }

    /**
     * Set layout preferences for the document
     */
    static async setDocumentLayoutPreferences(args) {
        const {
            adjustLayout = null,
            adjustLayoutMargins = null,
            adjustLayoutPageBreaks = null,
            adjustLayoutRules = null,
            alignDistributeBounds = null,
            alignDistributeSpacing = null,
            smartGuidePreferences = null
        } = args;

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const safeSet = (fn) => { try { fn(); } catch (e) {} };
            if (${JSON.stringify(adjustLayout)} !== null) safeSet(() => { doc.adjustLayoutPreferences.adjustLayout = ${JSON.stringify(adjustLayout)}; });
            if (${JSON.stringify(adjustLayoutMargins)} !== null) safeSet(() => { doc.adjustLayoutPreferences.adjustLayoutMargins = ${JSON.stringify(adjustLayoutMargins)}; });
            if (${JSON.stringify(adjustLayoutPageBreaks)} !== null) safeSet(() => { doc.adjustLayoutPreferences.adjustLayoutPageBreaks = ${JSON.stringify(adjustLayoutPageBreaks)}; });
            if (${JSON.stringify(adjustLayoutRules)} !== null) safeSet(() => { doc.adjustLayoutPreferences.adjustLayoutRules = ${JSON.stringify(adjustLayoutRules)}; });
            if (${JSON.stringify(alignDistributeBounds)} !== null) safeSet(() => { doc.alignDistributePreferences.alignDistributeBounds = ${JSON.stringify(alignDistributeBounds)}; });
            if (${JSON.stringify(alignDistributeSpacing)} !== null) safeSet(() => { doc.alignDistributePreferences.alignDistributeSpacing = ${JSON.stringify(alignDistributeSpacing)}; });
            if (${JSON.stringify(smartGuidePreferences)} !== null) safeSet(() => { doc.smartGuidePreferences.smartGuidePreferences = ${JSON.stringify(smartGuidePreferences)}; });
            return { success: true, message: 'Document layout preferences updated successfully' };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Set Document Layout Preferences")
            : formatErrorResponse(result?.error || 'Failed to set document layout preferences', "Set Document Layout Preferences");
    }

    // =================== DOCUMENT VALIDATION & CLEANUP ===================

    /**
     * Validate document structure and content
     */
    static async validateDocument(args) {
        const { checkLinks = true, checkFonts = true, checkImages = true, checkOverset = true, minImagePpi = 150 } = args;
        for (const [k, v] of Object.entries({ checkLinks, checkFonts, checkImages, checkOverset })) {
            if (typeof v !== 'boolean') return formatErrorResponse(`${k} must be true or false`, "Validate Document");
        }
        if (!Number.isFinite(minImagePpi) || minImagePpi <= 0) return formatErrorResponse('minImagePpi must be a positive number', "Validate Document");

        // The old checks used isValid, which is true for a missing link or font too, so
        // they never found anything. These use the link and font status.
        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            const issues = [];
            const where = (item) => { try { const p = item.parentPage; return p && p.isValid ? 'page ' + p.name : 'pasteboard'; } catch (e) { return null; } };
            if (${checkLinks}) {
                for (let i = 0; i < doc.links.length; i++) {
                    const link = doc.links.item(i);
                    const status = String(link.status);
                    if (status !== 'NORMAL' && status !== 'LINK_EMBEDDED') {
                        let page = null; try { page = where(link.parent.parent); } catch (e) {}
                        issues.push({ type: 'link', problem: status, name: link.name, filePath: link.filePath, where: page });
                    }
                }
            }
            if (${checkFonts}) {
                for (let i = 0; i < doc.fonts.length; i++) {
                    const font = doc.fonts.item(i);
                    const status = String(font.status);
                    if (status !== 'INSTALLED') issues.push({ type: 'font', problem: status, name: font.name });
                }
            }
            if (${checkImages}) {
                for (const g of doc.allGraphics) {
                    let ppi = null; try { ppi = g.effectivePpi; } catch (e) {}
                    if (Array.isArray(ppi) && ppi.length && Math.min(...ppi) < ${minImagePpi}) {
                        let name = null; try { name = g.itemLink ? g.itemLink.name : null; } catch (e) {}
                        issues.push({ type: 'image', problem: 'LOW_RESOLUTION', name, effectivePpi: ppi.map(Math.round), frameId: g.parent.id, where: where(g.parent) });
                    }
                }
            }
            if (${checkOverset}) {
                for (let i = 0; i < doc.stories.length; i++) {
                    const s = doc.stories.item(i);
                    if (s.overflows) {
                        const frames = s.textContainers; const last = frames[frames.length - 1];
                        issues.push({ type: 'text', problem: 'OVERSET', storyId: s.id, frameId: last ? last.id : null, where: last ? where(last) : null, preview: String(s.contents).slice(0, 40) });
                    }
                }
            }
            return { success: true, isValid: issues.length === 0, issueCount: issues.length, issues };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Validate Document")
            : formatErrorResponse(result?.error || 'Failed to validate document', "Validate Document");
    }

    /**
     * Clean up document (remove unused elements)
     */
    static async cleanupDocument(args) {
        const { removeUnusedStyles = false, removeUnusedColors = false, removeUnusedLayers = false, removeHiddenElements = false, dryRun = true } = args;
        for (const [k, v] of Object.entries({ removeUnusedStyles, removeUnusedColors, removeUnusedLayers, removeHiddenElements, dryRun })) {
            if (typeof v !== 'boolean') return formatErrorResponse(`${k} must be true or false`, "Cleanup Document");
        }
        if (!removeUnusedStyles && !removeUnusedColors && !removeUnusedLayers && !removeHiddenElements) {
            return formatErrorResponse('Nothing to do: set removeUnusedStyles, removeUnusedColors, removeUnusedLayers and/or removeHiddenElements', "Cleanup Document");
        }

        // This used to only count unused swatches (also for "styles") and remove nothing.
        // dryRun (default) lists what would go; dryRun: false removes it.
        const code = `
            const { NothingEnum } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            const dryRun = ${dryRun};
            const report = {};
            const builtIn = (n) => !n || /^\\[.*\\]$/.test(n);

            if (${removeUnusedColors}) {
                // InDesign's own list; the standard swatches stay.
                const keep = ['None', 'Paper', 'Black', 'Registration'];
                const list = doc.unusedSwatches.filter(s => s.name && !keep.includes(s.name));
                report.colors = list.map(s => s.name);
                if (!dryRun) for (const s of list) { try { s.remove(); } catch (e) {} }
            }

            if (${removeUnusedStyles}) {
                // A style is unused when no text uses it and nothing refers to it: other
                // styles (based on / next style), object styles, TOC style entries.
                const used = new Set();
                // Reading basedOn on a root style ([No Paragraph Style]) throws, hence the getter.
                const refer = (get) => { try { const s = get(); if (s && s.isValid) used.add(s.id); } catch (e) {} };
                // A style's next style is itself by default: that does not make it used.
                for (const s of doc.allParagraphStyles) { refer(() => s.basedOn); refer(() => (s.nextStyle && s.nextStyle.id !== s.id ? s.nextStyle : null)); }
                for (const s of doc.allCharacterStyles) refer(() => s.basedOn);
                for (const o of doc.allObjectStyles) refer(() => o.appliedParagraphStyle);
                for (let i = 0; i < doc.tocStyles.length; i++) {
                    const ts = doc.tocStyles.item(i);
                    refer(() => ts.titleStyle);
                    for (let j = 0; j < ts.tocStyleEntries.length; j++) { const e = ts.tocStyleEntries.item(j); refer(() => doc.allParagraphStyles.find(p => p.name === e.name)); refer(() => e.formatStyle); }
                }
                const inText = (kind, style) => {
                    app.findTextPreferences = NothingEnum.NOTHING;
                    try { app.findTextPreferences[kind] = style; return doc.findText().length > 0; }
                    finally { app.findTextPreferences = NothingEnum.NOTHING; }
                };
                const unusedP = doc.allParagraphStyles.filter(s => !builtIn(s.name) && !used.has(s.id) && !inText('appliedParagraphStyle', s));
                const unusedC = doc.allCharacterStyles.filter(s => !builtIn(s.name) && !used.has(s.id) && !inText('appliedCharacterStyle', s));
                report.paragraphStyles = unusedP.map(s => s.name);
                report.characterStyles = unusedC.map(s => s.name);
                if (!dryRun) {
                    for (const s of unusedP) { try { s.remove(doc.paragraphStyles.item(1)); } catch (e) {} }
                    for (const s of unusedC) { try { s.remove(doc.characterStyles.item(0)); } catch (e) {} }
                }
            }

            if (${removeUnusedLayers}) {
                // Items on spreads and master spreads count, so master-only layers stay.
                const usedLayers = new Set();
                const scan = (items) => { for (const it of items) { try { usedLayers.add(it.itemLayer.id); } catch (e) {} } };
                for (let i = 0; i < doc.spreads.length; i++) scan(doc.spreads.item(i).allPageItems);
                for (let i = 0; i < doc.masterSpreads.length; i++) scan(doc.masterSpreads.item(i).allPageItems);
                const empty = [];
                for (let i = 0; i < doc.layers.length; i++) { const l = doc.layers.item(i); if (!usedLayers.has(l.id)) empty.push(doc.layers.itemByID(l.id)); }
                if (empty.length === doc.layers.length) empty.pop(); // a document needs one layer
                report.layers = empty.map(l => l.name);
                if (!dryRun) for (const l of empty) { try { l.remove(); } catch (e) {} }
            }

            if (${removeHiddenElements}) {
                // Items hidden with Object > Hide (visible = false). Items on hidden layers
                // are kept: hiding a layer is a deliberate choice (notes, guides, RAG text).
                const hidden = [];
                for (let i = 0; i < doc.spreads.length; i++) {
                    for (const it of doc.spreads.item(i).pageItems.everyItem().getElements()) {
                        try { if (it.visible === false) hidden.push(it); } catch (e) {}
                    }
                }
                report.hiddenItems = hidden.map(it => ({ itemId: it.id, type: it.constructorName, page: (() => { try { return it.parentPage ? it.parentPage.name : null; } catch (e) { return null; } })() }));
                if (!dryRun) for (const it of hidden) { try { it.remove(); } catch (e) {} }
            }
            return { success: true, dryRun, removed: dryRun ? null : report, wouldRemove: dryRun ? report : null };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Cleanup Document")
            : formatErrorResponse(result?.error || 'Failed to cleanup document', "Cleanup Document");
    }
} 