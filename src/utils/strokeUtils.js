/**
 * Strokes on created and edited items (issue #6).
 *
 * - New items take the document's default stroke (often 1 pt Black), so items
 *   created by the tools got an unwanted black border. Created items now get the
 *   [None] stroke unless a stroke colour is given.
 * - Setting a stroke weight on an item whose stroke is [None] makes InDesign give
 *   it the default stroke colour, so a visible stroke appears that nobody asked
 *   for. The weight is only set together with a stroke colour, or on an item that
 *   already has one.
 * - Weights are points as a number, or a string with units ("0.5pt", "0.25mm").
 */
import { colorResolverSnippet } from './colorUtils.js';

/** True for the values that mean "no stroke". */
export function isNoStroke(color) {
    return typeof color === 'string' && ['none', '[none]'].includes(color.trim().toLowerCase());
}

/**
 * Validate a stroke weight.
 * @param {number|string} value - points, or a string with units
 * @returns {{ value: number|string } | { error: string }}
 */
export function strokeWeightValue(value) {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1000) return { value };
    if (typeof value === 'string') {
        const v = value.trim();
        if (/^\d*\.?\d+$/.test(v)) return { value: Number(v) };
        if (/^\d*\.?\d+\s*(pt|mm|cm|in|px)$/i.test(v) || /^\d+p\d*\.?\d*$/i.test(v)) return { value: v };
    }
    return { error: `Invalid stroke weight ${JSON.stringify(value)}: use points as a number (e.g. 0.5) or a string with units (e.g. "0.5pt", "0.25mm")` };
}

/** UXP expression for the [None] swatch (its name is not localized; item(0) as fallback). */
export const NONE_SWATCH_EXPR = `(doc.swatches.itemByName('None').isValid ? doc.swatches.itemByName('None') : doc.swatches.item(0))`;

/**
 * Statements that bind `varName` to the stroke colour to use, or to null for no
 * stroke. Returns { success: false, error } from the surrounding script when a
 * colour is given but not found, so run it before creating the item.
 * @param {string} varName
 * @param {string|undefined|null} strokeColor - swatch name, "#RRGGBB", or "None"
 * @returns {string}
 */
export function resolveStrokeSnippet(varName, strokeColor) {
    if (!strokeColor || isNoStroke(strokeColor)) return `const ${varName} = null;`;
    return `
            ${colorResolverSnippet(`${varName}Color`, strokeColor)}
            if (!${varName}Color) return { success: false, error: 'Stroke color not found: ' + ${JSON.stringify(strokeColor)} };
            const ${varName} = ${varName}Color;
    `;
}

/**
 * Statements that give an item the resolved stroke: colour first, then weight
 * (setting the weight first would bring in the default colour), or [None].
 * @param {string} itemVar
 * @param {string} strokeVar - variable bound by resolveStrokeSnippet
 * @param {number|string} weight - validated with strokeWeightValue
 * @returns {string}
 */
export function applyStrokeSnippet(itemVar, strokeVar, weight) {
    return `
            if (${strokeVar}) {
                ${itemVar}.strokeColor = ${strokeVar};
                ${itemVar}.strokeWeight = ${JSON.stringify(weight)};
            } else {
                ${itemVar}.strokeColor = ${NONE_SWATCH_EXPR};
            }
    `;
}
