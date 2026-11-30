/**
 * Layer handlers: list, create, change and organize document layers.
 *
 * Layer order: index 0 is the top layer, as in the Layers panel.
 * Item counts include items on master spreads and on the pasteboard: layer.pageItems
 * only sees document pages, so a layer used only by master items (page numbers,
 * running heads) looked empty and could be deleted with its items.
 */
import { ScriptExecutor } from '../core/scriptExecutor.js';
import { formatResponse, formatErrorResponse } from '../utils/stringUtils.js';
import { uiColorExpr } from '../utils/colorUtils.js';

const POSITIONS = ['TOP', 'BOTTOM', 'ABOVE', 'BELOW'];

/** UXP statements: `layerUsage` maps layer id -> { items, masterItems }. */
const LAYER_USAGE_SNIPPET = `
            const layerUsage = {};
            const _count = (items, key) => {
                for (const it of items) {
                    try {
                        const id = it.itemLayer.id;
                        layerUsage[id] = layerUsage[id] || { items: 0, masterItems: 0 };
                        layerUsage[id][key]++;
                    } catch (e) { /* items without a layer, e.g. inline graphics */ }
                }
            };
            for (let i = 0; i < doc.spreads.length; i++) _count(doc.spreads.item(i).allPageItems, 'items');
            for (let i = 0; i < doc.masterSpreads.length; i++) _count(doc.masterSpreads.item(i).allPageItems, 'masterItems');
`;

/** UXP function expression: a layer's description for tool results. */
const LAYER_INFO_FN = `((layer) => {
                const usage = layerUsage[layer.id] || { items: 0, masterItems: 0 };
                let color = null;
                try { color = Array.isArray(layer.layerColor) ? layer.layerColor : String(layer.layerColor); } catch (e) {}
                return {
                    name: layer.name,
                    index: layer.index,
                    visible: layer.visible,
                    locked: layer.locked,
                    printable: layer.printable,
                    color,
                    showGuides: layer.showGuides,
                    lockGuides: layer.lockGuides,
                    items: usage.items,
                    masterItems: usage.masterItems,
                    active: doc.activeLayer.id === layer.id
                };
            })`;

/**
 * UXP statements binding `varName` to the layer called `name`, or returning an error.
 * The layer is re-fetched by ID: a reference from itemByName() stops working once
 * the layer is renamed, and one from item(index) follows whatever layer is at that
 * index after layers are added or moved.
 */
function layerSnippet(varName, name) {
    return `
            const _${varName}ByName = doc.layers.itemByName(${JSON.stringify(name)});
            if (!_${varName}ByName.isValid) {
                const names = Array.from({ length: doc.layers.length }, (_, i) => doc.layers.item(i).name);
                return { success: false, error: 'Layer not found: ' + ${JSON.stringify(name)} + '. Layers: ' + names.join(', ') };
            }
            const ${varName} = doc.layers.itemByID(_${varName}ByName.id);
    `;
}

/**
 * Validate a position request. Returns { error }, or { prelude, code }: `prelude`
 * finds the reference layer (and may return an error from the script), `code` is a
 * single statement moving `layerVar`.
 */
function moveSnippet(layerVar, position, referenceLayer) {
    if (position === undefined) return { prelude: '', code: '' };
    if (!POSITIONS.includes(position)) return { error: 'position must be one of: ' + POSITIONS.join(', ') };
    if ((position === 'ABOVE' || position === 'BELOW') && !referenceLayer) {
        return { error: 'referenceLayer is required with position ' + position };
    }
    if (position === 'TOP') return { prelude: '', code: `${layerVar}.move(LocationOptions.AT_BEGINNING);` };
    if (position === 'BOTTOM') return { prelude: '', code: `${layerVar}.move(LocationOptions.AT_END);` };
    return {
        prelude: layerSnippet('_ref', referenceLayer),
        code: `${layerVar}.move(LocationOptions.${position === 'ABOVE' ? 'BEFORE' : 'AFTER'}, _ref);`,
    };
}

/** Validate optional booleans; returns an error message or null. */
function checkBooleans(values) {
    for (const [name, v] of Object.entries(values)) {
        if (v !== undefined && typeof v !== 'boolean') return `${name} must be true or false`;
    }
    return null;
}

export class LayerHandlers {
    /**
     * List the document's layers, top first.
     */
    static async getDocumentLayers(args) {
        const { includeHidden = true, includeLocked = true } = args;
        const bad = checkBooleans({ includeHidden, includeLocked });
        if (bad) return formatErrorResponse(bad, "Get Document Layers");

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${LAYER_USAGE_SNIPPET}
            const info = ${LAYER_INFO_FN};
            const layers = [];
            for (let i = 0; i < doc.layers.length; i++) {
                const layer = doc.layers.item(i);
                if ((${includeHidden} || layer.visible) && (${includeLocked} || !layer.locked)) layers.push(info(layer));
            }
            return { success: true, count: layers.length, activeLayer: doc.activeLayer.name, layers };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get Document Layers")
            : formatErrorResponse(result?.error || 'Failed to get document layers', "Get Document Layers");
    }

    /**
     * Create a layer. The active layer stays the same unless makeActive is true.
     */
    static async createLayer(args) {
        const { name, position = 'TOP', referenceLayer, visible, locked, printable, color, makeActive = false } = args;
        if (typeof name !== 'string' || !name.trim()) return formatErrorResponse('name is required', "Create Layer");
        const bad = checkBooleans({ visible, locked, printable, makeActive });
        if (bad) return formatErrorResponse(bad, "Create Layer");
        const move = moveSnippet('layer', position, referenceLayer);
        if (move.error) return formatErrorResponse(move.error, "Create Layer");
        let colorExpr = null;
        if (color !== undefined) {
            const c = uiColorExpr(color);
            if (c.error) return formatErrorResponse('color: ' + c.error, "Create Layer");
            colorExpr = c.expr;
        }

        const code = `
            const { LocationOptions } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            if (doc.layers.itemByName(${JSON.stringify(name)}).isValid) return { success: false, error: 'A layer with this name already exists: ' + ${JSON.stringify(name)} };
            ${move.prelude}
            const previousActive = doc.layers.itemByID(doc.activeLayer.id);
            const layer = doc.layers.itemByID(doc.layers.add({ name: ${JSON.stringify(name)} }).id);
            try {
                ${move.code}
                ${colorExpr ? `layer.layerColor = ${colorExpr};` : ''}
                ${typeof visible === 'boolean' ? `layer.visible = ${visible};` : ''}
                ${typeof printable === 'boolean' ? `layer.printable = ${printable};` : ''}
                ${makeActive ? 'doc.activeLayer = layer;' : 'if (previousActive.isValid) doc.activeLayer = previousActive;'}
                ${typeof locked === 'boolean' ? `layer.locked = ${locked};` : ''}
            } catch (e) {
                layer.remove();
                if (previousActive.isValid) doc.activeLayer = previousActive;
                return { success: false, error: 'Layer not created: ' + e.message };
            }
            ${LAYER_USAGE_SNIPPET}
            return { success: true, layer: ${LAYER_INFO_FN}(layer) };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Create Layer")
            : formatErrorResponse(result?.error || 'Failed to create layer', "Create Layer");
    }

    /**
     * Change a layer: name, visibility, lock, printing, colour, guides, position,
     * and whether it is the active layer.
     */
    static async setLayerProperties(args) {
        const { layerName, newName, visible, locked, printable, color, showGuides, lockGuides, position, referenceLayer, makeActive } = args;
        if (typeof layerName !== 'string' || !layerName) return formatErrorResponse('layerName is required', "Set Layer Properties");
        if (newName !== undefined && (typeof newName !== 'string' || !newName.trim())) return formatErrorResponse('newName must be a non-empty string', "Set Layer Properties");
        const bad = checkBooleans({ visible, locked, printable, showGuides, lockGuides, makeActive });
        if (bad) return formatErrorResponse(bad, "Set Layer Properties");
        const move = moveSnippet('layer', position, referenceLayer);
        if (move.error) return formatErrorResponse(move.error, "Set Layer Properties");
        let colorExpr = null;
        if (color !== undefined) {
            const c = uiColorExpr(color);
            if (c.error) return formatErrorResponse('color: ' + c.error, "Set Layer Properties");
            colorExpr = c.expr;
        }

        const code = `
            const { LocationOptions } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${layerSnippet('layer', layerName)}
            ${newName !== undefined ? `
            const clash = doc.layers.itemByName(${JSON.stringify(newName)});
            if (clash.isValid && clash.id !== layer.id) return { success: false, error: 'A layer with this name already exists: ' + ${JSON.stringify(newName)} };` : ''}
            ${move.prelude}
            ${move.prelude ? `if (_ref.id === layer.id) return { success: false, error: 'referenceLayer must be another layer' };` : ''}
            const failed = [];
            const set = (label, fn) => { try { fn(); } catch (e) { failed.push(label + ': ' + e.message); } };
            // Unlock first and lock last, so the other changes apply to a locked layer too.
            ${locked === false ? `set('locked', () => { layer.locked = false; });` : ''}
            ${newName !== undefined ? `set('newName', () => { layer.name = ${JSON.stringify(newName)}; });` : ''}
            ${typeof visible === 'boolean' ? `set('visible', () => { layer.visible = ${visible}; });` : ''}
            ${typeof printable === 'boolean' ? `set('printable', () => { layer.printable = ${printable}; });` : ''}
            ${colorExpr ? `set('color', () => { layer.layerColor = ${colorExpr}; });` : ''}
            ${typeof showGuides === 'boolean' ? `set('showGuides', () => { layer.showGuides = ${showGuides}; });` : ''}
            ${typeof lockGuides === 'boolean' ? `set('lockGuides', () => { layer.lockGuides = ${lockGuides}; });` : ''}
            ${move.code ? `set('position', () => { ${move.code} });` : ''}
            ${makeActive === true ? `set('makeActive', () => { doc.activeLayer = layer; });` : ''}
            ${locked === true ? `set('locked', () => { layer.locked = true; });` : ''}
            if (failed.length) return { success: false, error: 'Not applied: ' + failed.join('; ') };
            ${LAYER_USAGE_SNIPPET}
            return { success: true, layer: ${LAYER_INFO_FN}(layer) };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Set Layer Properties")
            : formatErrorResponse(result?.error || 'Failed to set layer properties', "Set Layer Properties");
    }

    /**
     * Delete empty layers and/or sort layers by name. Items on master spreads and the
     * pasteboard count, so a layer is only "empty" when nothing at all is on it.
     */
    static async organizeDocumentLayers(args) {
        const { deleteEmptyLayers = false, sortLayers = false, dryRun = false } = args;
        const bad = checkBooleans({ deleteEmptyLayers, sortLayers, dryRun });
        if (bad) return formatErrorResponse(bad, "Organize Document Layers");
        if (!deleteEmptyLayers && !sortLayers) return formatErrorResponse('Nothing to do: set deleteEmptyLayers and/or sortLayers', "Organize Document Layers");

        const code = `
            const { LocationOptions } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${LAYER_USAGE_SNIPPET}
            const dryRun = ${dryRun};
            const deleted = [];
            if (${deleteEmptyLayers}) {
                for (let i = doc.layers.length - 1; i >= 0; i--) {
                    const layer = doc.layers.item(i);
                    const usage = layerUsage[layer.id];
                    if (usage && (usage.items || usage.masterItems)) continue;
                    if (doc.layers.length - deleted.length <= 1) break; // a document needs one layer
                    deleted.push(layer.name);
                    if (!dryRun) layer.remove();
                }
            }
            let order = Array.from({ length: doc.layers.length }, (_, i) => doc.layers.item(i).name).filter(n => dryRun ? !deleted.includes(n) : true);
            if (${sortLayers}) {
                order = order.slice().sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
                // Moving each layer to the end, in sorted order, leaves them sorted top to bottom.
                const ids = order.map(n => doc.layers.itemByName(n).id);
                if (!dryRun) for (const id of ids) doc.layers.itemByID(id).move(LocationOptions.AT_END);
            }
            return { success: true, dryRun, deletedLayers: deleted, layerOrder: order };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Organize Document Layers")
            : formatErrorResponse(result?.error || 'Failed to organize document layers', "Organize Document Layers");
    }
}
