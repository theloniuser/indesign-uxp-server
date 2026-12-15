/**
 * PageItem management handlers
 */
import { ScriptExecutor } from '../core/scriptExecutor.js';
import { formatResponse, formatErrorResponse } from '../utils/stringUtils.js';
import { colorResolverSnippet } from '../utils/colorUtils.js';
import { strokeWeightValue, isNoStroke, NONE_SWATCH_EXPR } from '../utils/strokeUtils.js';
import { pageSnippet, anyPageItemSnippet, itemLocationExpr } from '../utils/targetUtils.js';
import { mmToPt, withPointsUnitsSnippet, pageBoundsMmExpr, onPagePointExpr } from '../utils/geometryUtils.js';

export class PageItemHandlers {
    /**
     * Get information about a page item
     */
    static async getPageItemInfo(args) {
        const { pageIndex, itemIndex, itemId } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${anyPageItemSnippet('item', { itemId, pageIndex, itemIndex })}
            let fillColorName = 'None';
            let strokeColorName = 'None';
            try { fillColorName = item.fillColor ? item.fillColor.name : 'None'; } catch(e) {}
            try { strokeColorName = item.strokeColor ? item.strokeColor.name : 'None'; } catch(e) {}
            let strokeWeight = 0;
            try { strokeWeight = item.strokeWeight; } catch(e) {}
            let parentType = null;
            try { parentType = item.parent.constructorName; } catch(e) {}
            return {
                success: true,
                type: item.constructorName,
                name: item.name || 'Unnamed',
                ...${itemLocationExpr('item')},
                parentType,
                visible: item.visible,
                locked: item.locked,
                layer: (() => { try { return item.itemLayer.name; } catch(e) { return null; } })(),
                geometricBoundsMm: ${pageBoundsMmExpr('item')},
                fillColorName,
                strokeColorName,
                strokeWeight
            };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get Page Item Info")
            : formatErrorResponse(result?.error || 'Failed to get page item info', "Get Page Item Info");
    }

    /**
     * Select a page item
     */
    static async selectPageItem(args) {
        const { pageIndex, itemIndex, itemId, existingSelection = 'REPLACE_WITH' } = args;

        if (!['REPLACE_WITH', 'ADD_TO', 'REMOVE_FROM'].includes(existingSelection)) {
            return formatErrorResponse('existingSelection must be REPLACE_WITH, ADD_TO or REMOVE_FROM', "Select Page Item");
        }

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${anyPageItemSnippet('item', { itemId, pageIndex, itemIndex })}
            const { SelectionOptions } = require('indesign');
            item.select(SelectionOptions.${existingSelection});
            return { success: true, ...${itemLocationExpr('item')} };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Select Page Item")
            : formatErrorResponse(result?.error || 'Failed to select page item', "Select Page Item");
    }

    /**
     * Move a page item: its top-left corner goes to x, y (mm, from the ruler origin).
     */
    static async movePageItem(args) {
        const { pageIndex, itemIndex, itemId, x, y } = args;
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
            return formatErrorResponse('x and y must be numbers in mm', "Move Page Item");
        }

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${anyPageItemSnippet('item', { itemId, pageIndex, itemIndex })}
            // From the item's own page (or the ruler origin for an item on the pasteboard).
            const _origin = (() => { try { const p = item.parentPage; return p && p.isValid ? p : null; } catch (e) { return null; } })();
            ${withPointsUnitsSnippet(`item.move(_origin ? ${onPagePointExpr('_origin', mmToPt(x), mmToPt(y))} : [${mmToPt(x)}, ${mmToPt(y)}]);`)}
            return { success: true, ...${itemLocationExpr('item')}, geometricBoundsMm: ${pageBoundsMmExpr('item')} };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Move Page Item")
            : formatErrorResponse(result?.error || 'Failed to move page item', "Move Page Item");
    }

    /**
     * Resize a page item to width x height (mm) around an anchor point.
     */
    static async resizePageItem(args) {
        const { pageIndex, itemIndex, itemId, width, height, anchorPoint = 'CENTER_ANCHOR' } = args;

        const anchors = ['CENTER_ANCHOR', 'TOP_LEFT_ANCHOR', 'TOP_CENTER_ANCHOR', 'TOP_RIGHT_ANCHOR', 'LEFT_CENTER_ANCHOR',
            'RIGHT_CENTER_ANCHOR', 'BOTTOM_LEFT_ANCHOR', 'BOTTOM_CENTER_ANCHOR', 'BOTTOM_RIGHT_ANCHOR'];
        if (!anchors.includes(anchorPoint)) {
            return formatErrorResponse('anchorPoint must be one of: ' + anchors.join(', '), "Resize Page Item");
        }
        if (!(Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0)) {
            return formatErrorResponse('width and height must be positive numbers in mm', "Resize Page Item");
        }

        // Inner coordinates measure the item itself (also when rotated) and are always in points.
        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${anyPageItemSnippet('item', { itemId, pageIndex, itemIndex })}
            const { CoordinateSpaces, AnchorPoint, ResizeMethods } = require('indesign');
            item.resize(CoordinateSpaces.INNER_COORDINATES, AnchorPoint.${anchorPoint}, ResizeMethods.REPLACING_CURRENT_DIMENSIONS_WITH, [${mmToPt(width)}, ${mmToPt(height)}]);
            return { success: true, ...${itemLocationExpr('item')}, geometricBoundsMm: ${pageBoundsMmExpr('item')} };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Resize Page Item")
            : formatErrorResponse(result?.error || 'Failed to resize page item', "Resize Page Item");
    }

    /**
     * Set page item properties
     */
    static async setPageItemProperties(args) {
        const { pageIndex, itemIndex, itemId, fillColor, strokeColor, strokeWeight, visible, locked, layerName } = args;
        if (layerName !== undefined && (typeof layerName !== 'string' || !layerName)) {
            return formatErrorResponse('layerName must be the name of a layer', "Set Page Item Properties");
        }
        let weight = null;
        if (strokeWeight !== undefined && strokeWeight !== null) {
            const w = strokeWeightValue(strokeWeight);
            if (w.error) return formatErrorResponse(w.error, "Set Page Item Properties");
            weight = w.value;
        }
        for (const [name, value] of [['visible', visible], ['locked', locked]]) {
            if (value !== undefined && value !== null && typeof value !== 'boolean') {
                return formatErrorResponse(`${name} must be true or false`, "Set Page Item Properties");
            }
        }
        const strokeNone = isNoStroke(strokeColor);

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${anyPageItemSnippet('item', { itemId, pageIndex, itemIndex })}
            ${layerName !== undefined ? `
            const _layer = doc.layers.itemByName(${JSON.stringify(layerName)});
            if (!_layer.isValid) return { success: false, error: 'Layer not found: ' + ${JSON.stringify(layerName)} };
            if (item.parent.constructorName === 'Group') return { success: false, error: 'The item is inside a group, which sits on one layer: move the group, itemId ' + item.parent.id };` : ''}
            ${fillColor != null ? colorResolverSnippet('_fillColor', fillColor) : ''}
            ${fillColor != null ? `if (!_fillColor) return { success: false, error: 'Fill color not found: ' + ${JSON.stringify(fillColor)} };` : ''}
            ${strokeColor != null && !strokeNone ? `${colorResolverSnippet('_strokeColor', strokeColor)}
            if (!_strokeColor) return { success: false, error: 'Stroke color not found: ' + ${JSON.stringify(strokeColor)} };` : ''}
            // A weight on an item without a stroke colour would make InDesign add the
            // default colour (issue #6): refuse it before changing anything.
            const _weight = ${JSON.stringify(weight)};
            const _hasStroke = (() => { try { return item.strokeColor && item.strokeColor.name !== 'None'; } catch (e) { return false; } })();
            if (_weight !== null && ${strokeColor == null || strokeNone} && !_hasStroke) {
                return { success: false, error: 'The item has no stroke: give strokeColor together with strokeWeight' };
            }
            ${fillColor != null ? 'item.fillColor = _fillColor;' : ''}
            ${strokeNone ? `item.strokeColor = ${NONE_SWATCH_EXPR};` : ''}
            ${strokeColor != null && !strokeNone ? 'item.strokeColor = _strokeColor;' : ''}
            if (_weight !== null && ${!strokeNone}) item.strokeWeight = _weight;
            const _failed = [];
            ${typeof visible === 'boolean' ? `try { item.visible = ${visible}; } catch (e) { _failed.push('visible: ' + e.message); }` : ''}
            // InDesign refuses locked on items inside a group: lock the group instead.
            ${typeof locked === 'boolean' ? `try { item.locked = ${locked}; } catch (e) { _failed.push('locked: ' + e.message + (item.parent.constructorName === 'Group' ? ' (the item is inside a group: lock the group, itemId ' + item.parent.id + ')' : '')); }` : ''}
            ${layerName !== undefined ? `try { item.itemLayer = _layer; } catch (e) { _failed.push('layerName: ' + e.message); }` : ''}
            if (_failed.length) return { success: false, error: 'Not applied: ' + _failed.join('; ') };
            return { success: true, ...${itemLocationExpr('item')}, layer: item.itemLayer.name };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Set Page Item Properties")
            : formatErrorResponse(result?.error || 'Failed to set page item properties', "Set Page Item Properties");
    }

    /**
     * Duplicate a page item; the copy's top-left corner goes to x, y (mm).
     */
    static async duplicatePageItem(args) {
        const { pageIndex, itemIndex, itemId, x, y } = args;
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
            return formatErrorResponse('x and y must be numbers in mm', "Duplicate Page Item");
        }

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${anyPageItemSnippet('item', { itemId, pageIndex, itemIndex })}
            const _origin = (() => { try { const p = item.parentPage; return p && p.isValid ? p : null; } catch (e) { return null; } })();
            const newItem = item.duplicate();
            ${withPointsUnitsSnippet(`newItem.move(_origin ? ${onPagePointExpr('_origin', mmToPt(x), mmToPt(y))} : [${mmToPt(x)}, ${mmToPt(y)}]);`)}
            return { success: true, sourceItemId: item.id, ...${itemLocationExpr('newItem')}, geometricBoundsMm: ${pageBoundsMmExpr('newItem')} };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Duplicate Page Item")
            : formatErrorResponse(result?.error || 'Failed to duplicate page item', "Duplicate Page Item");
    }

    /**
     * Delete a page item
     */
    static async deletePageItem(args) {
        const { pageIndex, itemIndex, itemId } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${anyPageItemSnippet('item', { itemId, pageIndex, itemIndex })}
            const deleted = { deletedId: item.id, type: item.constructorName, ...${itemLocationExpr('item')} };
            item.remove();
            return { success: true, ...deleted };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Delete Page Item")
            : formatErrorResponse(result?.error || 'Failed to delete page item', "Delete Page Item");
    }

    /**
     * List all page items on a page, including items inside groups and frames.
     */
    static async listPageItems(args) {
        const { pageIndex = 0 } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${pageSnippet(pageIndex)}
            const all = page.allPageItems;
            const items = [];
            for (let i = 0; i < all.length; i++) {
                const item = all[i];
                let parentId = null;
                try { const p = item.parent; if (p && p.constructorName !== 'Spread' && p.constructorName !== 'Page') parentId = p.id; } catch(e) {}
                items.push({
                    index: i,
                    itemId: item.id,
                    type: item.constructorName,
                    name: item.name || 'Unnamed',
                    parentId,
                    visible: item.visible,
                    locked: item.locked,
                    geometricBoundsMm: ${pageBoundsMmExpr('item')}
                });
            }
            return { success: true, pageIndex: _pageIndex, pageName: page.name, count: items.length, items };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "List Page Items")
            : formatErrorResponse(result?.error || 'Failed to list page items', "List Page Items");
    }
}
