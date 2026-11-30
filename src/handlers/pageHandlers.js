/**
 * Page management handlers
 */
import { ScriptExecutor } from '../core/scriptExecutor.js';
import { formatResponse, formatErrorResponse } from '../utils/stringUtils.js';
import { colorResolverSnippet } from '../utils/colorUtils.js';
import { NONE_SWATCH_EXPR } from '../utils/strokeUtils.js';
import { pageSnippet } from '../utils/targetUtils.js';
import { mmToPt, withPointsUnitsSnippet, onPageBoundsExpr } from '../utils/geometryUtils.js';

export class PageHandlers {
    /**
     * Add a new page to the document
     */
    static async addPage(args) {
        const { position = 'AT_END', referencePage = 0 } = args;

        const code = `
            const { LocationOptions } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            const locMap = {
                AT_END: LocationOptions.atEnd,
                AT_BEGINNING: LocationOptions.atBeginning,
                BEFORE: LocationOptions.before,
                AFTER: LocationOptions.after
            };
            const loc = locMap[${JSON.stringify(position)}] || LocationOptions.atEnd;
            const refPage = doc.pages.item(${referencePage});
            const page = doc.pages.add(loc, refPage);
            return { success: true, pageIndex: page.documentOffset, name: page.name, totalPages: doc.pages.length };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Add Page")
            : formatErrorResponse(result?.error || 'Failed to add page', "Add Page");
    }

    /**
     * Get detailed information about a specific page
     */
    static async getPageInfo(args) {
        const { pageIndex } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) return { success: false, error: 'Page index out of range' };
            const page = doc.pages.item(${pageIndex});
            return {
                success: true,
                index: page.documentOffset,
                name: page.name,
                label: page.label,
                bounds: page.bounds,
                side: String(page.side),
                appliedMaster: page.appliedMaster ? page.appliedMaster.name : 'None',
                pageColor: String(page.pageColor),
                optionalPage: page.optionalPage,
                layoutRule: String(page.layoutRule)
            };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get Page Info")
            : formatErrorResponse(result?.error || 'Failed to get page info', "Get Page Info");
    }

    /**
     * Navigate to a specific page
     */
    static async navigateToPage(args) {
        const { pageIndex } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) return { success: false, error: 'Page index out of range' };
            doc.pages.item(${pageIndex}).select();
            return { success: true, pageIndex: ${pageIndex} };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Navigate to Page")
            : formatErrorResponse(result?.error || 'Failed to navigate to page', "Navigate to Page");
    }

    /**
     * Delete a specific page from the document
     */
    static async deletePage(args) {
        const { pageIndex } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) return { success: false, error: 'Page index out of range' };
            doc.pages.item(${pageIndex}).remove();
            return { success: true, totalPages: doc.pages.length };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Delete Page")
            : formatErrorResponse(result?.error || 'Failed to delete page', "Delete Page");
    }

    /**
     * Build the UXP snippet that resolves position/referencePageIndex to
     * (LocationOptions, reference page). Sets `loc` and `ref`, or returns an error.
     */
    static locationSnippet(position, referencePageIndex) {
        return `
            const { LocationOptions } = require('indesign');
            const pos = ${JSON.stringify(String(position || 'AT_END').toUpperCase())};
            const locMap = {
                AT_END: LocationOptions.AT_END ?? LocationOptions.atEnd,
                AT_BEGINNING: LocationOptions.AT_BEGINNING ?? LocationOptions.atBeginning,
                BEFORE: LocationOptions.BEFORE ?? LocationOptions.before,
                AFTER: LocationOptions.AFTER ?? LocationOptions.after,
            };
            if (!(pos in locMap)) return { success: false, error: 'Invalid position: ' + pos + ' (use AT_END, AT_BEGINNING, BEFORE or AFTER)' };
            const loc = locMap[pos];
            let ref;
            if (pos === 'BEFORE' || pos === 'AFTER') {
                const refIndex = ${JSON.stringify(referencePageIndex ?? null)};
                if (refIndex === null || refIndex < 0 || refIndex >= doc.pages.length) {
                    return { success: false, error: 'referencePageIndex (0-based, in range) is required for ' + pos };
                }
                ref = doc.pages.item(refIndex);
            }
        `;
    }

    /**
     * Duplicate a specific page
     */
    static async duplicatePage(args) {
        const { pageIndex, position = 'AT_END', referencePageIndex } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (${JSON.stringify(pageIndex ?? null)} === null || ${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) return { success: false, error: 'Page index out of range' };
            ${PageHandlers.locationSnippet(position, referencePageIndex)}
            const originalPage = doc.pages.item(${pageIndex});
            // position used to be ignored: every duplicate landed right after the original.
            const newPage = ref ? originalPage.duplicate(loc, ref) : originalPage.duplicate(loc);
            return { success: true, newPageIndex: newPage.documentOffset, totalPages: doc.pages.length };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Duplicate Page")
            : formatErrorResponse(result?.error || 'Failed to duplicate page', "Duplicate Page");
    }

    /**
     * Move a page to a different position
     */
    static async movePage(args) {
        // Schema name is position; newPosition kept for callers of the old handler name.
        const { pageIndex, position, newPosition, referencePageIndex, binding = 'DEFAULT_VALUE' } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (${JSON.stringify(pageIndex ?? null)} === null || ${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) return { success: false, error: 'Page index out of range' };
            ${PageHandlers.locationSnippet(position ?? newPosition, referencePageIndex)}
            const { BindingOptions } = require('indesign');
            const bindKey = ${JSON.stringify(String(binding).toUpperCase())};
            const bind = BindingOptions[bindKey];
            if (bind === undefined) return { success: false, error: 'Invalid binding: ' + bindKey };
            const page = doc.pages.item(${pageIndex});
            page.move(loc, ref, bind);
            return { success: true, pageIndex: page.documentOffset };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Move Page")
            : formatErrorResponse(result?.error || 'Failed to move page', "Move Page");
    }

    /**
     * Get all pages in the document
     */
    static async getAllPages(args) {
        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            const pages = [];
            for (let i = 0; i < doc.pages.length; i++) {
                const page = doc.pages.item(i);
                pages.push({
                    index: i,
                    name: page.name,
                    label: page.label,
                    appliedMaster: page.appliedMaster ? page.appliedMaster.name : 'None'
                });
            }
            return { success: true, totalPages: doc.pages.length, pages };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get All Pages")
            : formatErrorResponse(result?.error || 'Failed to get pages', "Get All Pages");
    }

    // =================== ADVANCED PAGE PROPERTIES ===================

    /**
     * Set properties for a page
     */
    static async setPageProperties(args) {
        const { pageIndex, label, pageColor, optionalPage, layoutRule, snapshotBlendingMode, appliedTrapPreset } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) return { success: false, error: 'Page index out of range' };
            const page = doc.pages.item(${pageIndex});
            ${label !== undefined ? `page.label = ${JSON.stringify(label)};` : ''}
            ${pageColor !== undefined ? `page.pageColor = ${JSON.stringify(pageColor)};` : ''}
            ${optionalPage !== undefined ? `page.optionalPage = ${optionalPage};` : ''}
            ${layoutRule !== undefined ? `page.layoutRule = ${JSON.stringify(layoutRule)};` : ''}
            ${snapshotBlendingMode !== undefined ? `page.snapshotBlendingMode = ${JSON.stringify(snapshotBlendingMode)};` : ''}
            ${appliedTrapPreset !== undefined ? `page.appliedTrapPreset = ${JSON.stringify(appliedTrapPreset)};` : ''}
            return { success: true };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Set Page Properties")
            : formatErrorResponse(result?.error || 'Failed to set page properties', "Set Page Properties");
    }

    /**
     * Adjust page layout with new dimensions and margins
     */
    static async adjustPageLayout(args) {
        const {
            pageIndex, width, height,
            bleedInside, bleedTop, bleedOutside, bleedBottom,
            leftMargin, topMargin, rightMargin, bottomMargin
        } = args;

        const code = `
            const { CoordinateSpaces, AnchorPoint, ResizeMethods } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) return { success: false, error: 'Page index out of range' };
            const page = doc.pages.item(${pageIndex});
            ${width !== undefined ? `page.resize(CoordinateSpaces.pasteboardCoordinates, AnchorPoint.centerAnchor, ResizeMethods.replacingCurrentDimensionsWith, ${width}, ${height !== undefined ? height : width});` : ''}
            ${leftMargin !== undefined ? `page.marginPreferences.left = ${leftMargin};` : ''}
            ${topMargin !== undefined ? `page.marginPreferences.top = ${topMargin};` : ''}
            ${rightMargin !== undefined ? `page.marginPreferences.right = ${rightMargin};` : ''}
            ${bottomMargin !== undefined ? `page.marginPreferences.bottom = ${bottomMargin};` : ''}
            ${bleedInside !== undefined ? `page.bleedBoxPreferences.inside = ${bleedInside};` : ''}
            ${bleedTop !== undefined ? `page.bleedBoxPreferences.top = ${bleedTop};` : ''}
            ${bleedOutside !== undefined ? `page.bleedBoxPreferences.outside = ${bleedOutside};` : ''}
            ${bleedBottom !== undefined ? `page.bleedBoxPreferences.bottom = ${bleedBottom};` : ''}
            return { success: true };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Adjust Page Layout")
            : formatErrorResponse(result?.error || 'Failed to adjust page layout', "Adjust Page Layout");
    }

    /**
     * Resize a page
     */
    static async resizePage(args) {
        const {
            pageIndex, width, height,
            resizeMethod = 'replacingCurrentDimensionsWith',
            anchorPoint = 'centerAnchor',
            coordinateSpace = 'pasteboardCoordinates'
        } = args;

        const code = `
            const { CoordinateSpaces, AnchorPoint, ResizeMethods } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) return { success: false, error: 'Page index out of range' };
            const page = doc.pages.item(${pageIndex});
            page.resize(
                CoordinateSpaces[${JSON.stringify(coordinateSpace)}],
                AnchorPoint[${JSON.stringify(anchorPoint)}],
                ResizeMethods[${JSON.stringify(resizeMethod)}],
                ${width},
                ${height}
            );
            return { success: true };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Resize Page")
            : formatErrorResponse(result?.error || 'Failed to resize page', "Resize Page");
    }

    /**
     * Place a file on a page
     */
    static async placeFileOnPage(args) {
        const { pageIndex, filePath, x = 10, y = 10, layerName, showingOptions = false, autoflowing = false } = args;
        if (typeof filePath !== 'string' || !filePath) return formatErrorResponse('filePath is required', "Place File on Page");
        if (!Number.isFinite(x) || !Number.isFinite(y)) return formatErrorResponse('x and y must be numbers in mm', "Place File on Page");

        // Page.place(fileName, placePoint, destinationLayer, showingOptions, autoflowing):
        // the layer is the third argument (showingOptions used to be passed there, so
        // every call failed). placePoint is already measured from the page itself.
        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${pageSnippet(pageIndex)}
            let layer;
            ${layerName !== undefined ? `layer = doc.layers.itemByName(${JSON.stringify(layerName)});
            if (!layer.isValid) return { success: false, error: 'Layer not found: ' + ${JSON.stringify(layerName)} };` : ''}
            let placedItems;
            ${withPointsUnitsSnippet(`placedItems = page.place(${JSON.stringify(filePath)}, [${mmToPt(x)}, ${mmToPt(y)}], layer, ${showingOptions === true}, ${autoflowing === true});`)}
            const items = placedItems ? Array.from(placedItems) : [];
            const frames = items.map(it => { try { return it.parent && it.parent.constructorName !== 'Page' && it.parent.constructorName !== 'Spread' ? it.parent : it; } catch (e) { return it; } });
            return { success: true, itemCount: items.length, itemIds: frames.map(f => f.id) };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Place File on Page")
            : formatErrorResponse(result?.error || 'Failed to place file on page', "Place File on Page");
    }

    /**
     * Place an XML element on a page
     */
    static async placeXmlOnPage(args) {
        const { pageIndex, xmlElementName, x = 10, y = 10, width = 100, height = 50 } = args;
        if (typeof xmlElementName !== 'string' || !/^[A-Za-z_][\w.-]*$/.test(xmlElementName)) {
            return formatErrorResponse('xmlElementName must be an XML tag name', "Place XML on Page");
        }
        if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return formatErrorResponse('x, y, width and height must be numbers in mm (width and height > 0)', "Place XML on Page");

        // Page.placeXML() put an empty frame at an unrelated position, so the tool creates
        // the text frame itself and places the element into it with XMLElement.placeXML().
        // The element is found anywhere in the structure, not only at the root.
        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${pageSnippet(pageIndex)}
            const root = doc.xmlElements.item(0);
            let xmlElement = null;
            if (root.markupTag.name === ${JSON.stringify(xmlElementName)}) xmlElement = root;
            else { const found = root.evaluateXPathExpression('//' + ${JSON.stringify(xmlElementName)}); if (found && found.length) xmlElement = found[0]; }
            if (!xmlElement) return { success: false, error: 'No XML element with tag ' + ${JSON.stringify(xmlElementName)} };
            const frame = page.textFrames.add();
            ${withPointsUnitsSnippet(`frame.geometricBounds = ${onPageBoundsExpr('page', mmToPt(y), mmToPt(x), mmToPt(y + height), mmToPt(x + width))};`)}
            frame.strokeColor = ${NONE_SWATCH_EXPR};
            try { xmlElement.placeXML(frame); }
            catch (e) { frame.remove(); return { success: false, error: 'Could not place the XML element: ' + e.message }; }
            return { success: true, itemId: frame.id, overflows: frame.overflows };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Place XML on Page")
            : formatErrorResponse(result?.error || 'Failed to place XML on page', "Place XML on Page");
    }

    /**
     * Create a snapshot of the current page layout
     */
    static async snapshotPageLayout(args) {
        const { pageIndex } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) return { success: false, error: 'Page index out of range' };
            const page = doc.pages.item(${pageIndex});
            page.createLayoutSnapshot();
            return { success: true };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Snapshot Page Layout")
            : formatErrorResponse(result?.error || 'Failed to create snapshot', "Snapshot Page Layout");
    }

    /**
     * Delete the layout snapshot for a page
     */
    static async deletePageLayoutSnapshot(args) {
        const { pageIndex } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) return { success: false, error: 'Page index out of range' };
            const page = doc.pages.item(${pageIndex});
            page.deleteLayoutSnapshot();
            return { success: true };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Delete Page Layout Snapshot")
            : formatErrorResponse(result?.error || 'Failed to delete snapshot', "Delete Page Layout Snapshot");
    }

    /**
     * Delete all layout snapshots for a page
     */
    static async deleteAllPageLayoutSnapshots(args) {
        const { pageIndex } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) return { success: false, error: 'Page index out of range' };
            const page = doc.pages.item(${pageIndex});
            page.deleteAllLayoutSnapshots();
            return { success: true };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Delete All Page Layout Snapshots")
            : formatErrorResponse(result?.error || 'Failed to delete all snapshots', "Delete All Page Layout Snapshots");
    }

    /**
     * Reframe (resize) a page
     */
    static async reframePage(args) {
        const { pageIndex, x1, y1, x2, y2, coordinateSpace = 'pasteboardCoordinates' } = args;

        const code = `
            const { CoordinateSpaces } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) return { success: false, error: 'Page index out of range' };
            const page = doc.pages.item(${pageIndex});
            page.reframe(CoordinateSpaces[${JSON.stringify(coordinateSpace)}], [${x1}, ${y1}, ${x2}, ${y2}]);
            return { success: true };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Reframe Page")
            : formatErrorResponse(result?.error || 'Failed to reframe page', "Reframe Page");
    }

    /**
     * Create guides on a page
     */
    static async createPageGuides(args) {
        const {
            pageIndex,
            numberOfRows = 0,
            numberOfColumns = 0,
            rowGutter = 5,
            columnGutter = 5,
            guideColor = 'blue',
            fitMargins = true,
            removeExisting = false,
            layerName
        } = args;

        const code = `
            const { GuideColor } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) return { success: false, error: 'Page index out of range' };
            const page = doc.pages.item(${pageIndex});
            ${removeExisting ? 'page.guides.everyItem().remove();' : ''}
            ${layerName !== undefined ? `const layer = doc.layers.itemByName(${JSON.stringify(layerName)});` : ''}
            const color = GuideColor[${JSON.stringify(guideColor.toLowerCase())}] || GuideColor.blue;
            page.createGuides(${numberOfRows}, ${numberOfColumns}, ${rowGutter}, ${columnGutter}, color, ${fitMargins}${layerName !== undefined ? ', layer' : ''});
            return { success: true };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Create Page Guides")
            : formatErrorResponse(result?.error || 'Failed to create page guides', "Create Page Guides");
    }

    /**
     * Select a page
     */
    static async selectPage(args) {
        const { pageIndex, selectionMode = 'replaceWith' } = args;

        const code = `
            const { SelectionOptions } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) return { success: false, error: 'Page index out of range' };
            const page = doc.pages.item(${pageIndex});
            page.select(SelectionOptions[${JSON.stringify(selectionMode)}] || SelectionOptions.replaceWith);
            return { success: true };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Select Page")
            : formatErrorResponse(result?.error || 'Failed to select page', "Select Page");
    }

    /**
     * Get a summary of content on a page
     */
    static async getPageContentSummary(args) {
        const { pageIndex = 0, previewLength = 200 } = args;
        if (!Number.isInteger(previewLength) || previewLength < 0 || previewLength > 5000) {
            return formatErrorResponse('previewLength must be an integer between 0 and 5000', "Get Page Content Summary");
        }

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${pageSnippet(pageIndex)}
            // allPageItems includes items inside groups and frames.
            const items = page.allPageItems;
            const counts = {};
            for (const it of items) counts[it.constructorName] = (counts[it.constructorName] || 0) + 1;
            const max = ${previewLength};
            const texts = [];
            for (const it of items) {
                if (it.constructorName !== 'TextFrame') continue;
                const s = String(it.contents || '');
                texts.push({
                    itemId: it.id,
                    inGroup: it.parent.constructorName === 'Group',
                    characters: s.length,
                    overflows: !!it.overflows,
                    preview: s.length > max ? s.slice(0, max) + '…' : s
                });
            }
            return {
                success: true,
                pageIndex: _pageIndex,
                pageName: page.name,
                appliedMaster: page.appliedMaster && page.appliedMaster.isValid ? page.appliedMaster.name : null,
                totalItems: items.length,
                counts,
                images: page.allGraphics.length,
                texts
            };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get Page Content Summary")
            : formatErrorResponse(result?.error || 'Failed to get page content summary', "Get Page Content Summary");
    }

    /**
     * Set page background by creating a full-page rectangle
     */
    static async setPageBackground(args) {
        const { pageIndex = 0, backgroundColor = '#ffffff', opacity = 100 } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (${pageIndex} < 0 || ${pageIndex} >= doc.pages.length) return { success: false, error: 'Page index out of range' };
            const page = doc.pages.item(${pageIndex});
            const pageBounds = page.bounds;
            const backgroundRect = page.rectangles.add();
            // page.bounds, not [0, 0, h, w]: on a right-hand page that would cover the left one.
            backgroundRect.geometricBounds = pageBounds;
            backgroundRect.strokeColor = ${NONE_SWATCH_EXPR}; // no inherited document stroke (issue #6)
            ${colorResolverSnippet('_bgColor', backgroundColor)}
            if (!_bgColor) {
                ${colorResolverSnippet('_bgColorFallback', '#ffffff')}
                _bgColor = _bgColorFallback;
            }
            if (_bgColor) backgroundRect.fillColor = _bgColor;
            backgroundRect.transparencySettings.blendingSettings.opacity = ${opacity};
            backgroundRect.sendToBack();
            return { success: true, backgroundColor: ${JSON.stringify(backgroundColor)}, opacity: ${opacity} };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Set Page Background")
            : formatErrorResponse(result?.error || 'Failed to set page background', "Set Page Background");
    }
}
