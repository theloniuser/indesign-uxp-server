/**
 * Color resolution utilities.
 *
 * InDesign's scripting API has no direct RGB color space usable from these
 * generated scripts (ColorModel/ColorSpace enums throw ReferenceError inside
 * the UXP sandbox). doc.colors.add({name}) defaults to CMYK process color,
 * so hex input is converted to CMYK in Node before being embedded as literal
 * numbers — the same approach createColorSwatch already uses successfully.
 */

const HEX_PATTERN = /^#([0-9a-fA-F]{6})$/;

/**
 * Converts a hex color string to CMYK percentages (0-100, rounded).
 * @param {string} hex - e.g. "#ff7f00"
 * @returns {{cyan: number, magenta: number, yellow: number, black: number}}
 */
export function hexToCmyk(hex) {
    const match = HEX_PATTERN.exec(hex);
    if (!match) throw new Error(`Invalid hex color: ${hex}`);
    const r = parseInt(match[1].slice(0, 2), 16) / 255;
    const g = parseInt(match[1].slice(2, 4), 16) / 255;
    const b = parseInt(match[1].slice(4, 6), 16) / 255;

    const max = Math.max(r, g, b);
    const k = 1 - max;
    const c = max === 0 ? 0 : (max - r) / max;
    const m = max === 0 ? 0 : (max - g) / max;
    const y = max === 0 ? 0 : (max - b) / max;

    return {
        cyan: Math.round(c * 100),
        magenta: Math.round(m * 100),
        yellow: Math.round(y * 100),
        black: Math.round(k * 100)
    };
}

/**
 * Generates a UXP script fragment that resolves `colorValue` (hex or swatch
 * name) to a Color object bound to `varName`, or null if it can't be
 * resolved. Never throws — callers must guard on `${varName}` before use.
 *
 * Hex colors get an auto-created/reused swatch named "Hex RRGGBB" so repeat
 * calls with the same hex don't pile up duplicate swatches.
 *
 * @param {string} varName - JS variable name to bind the result to (must be a valid identifier, unique in the surrounding scope)
 * @param {string|undefined|null} colorValue - hex string or existing swatch name
 * @returns {string} UXP script fragment
 */
export function colorResolverSnippet(varName, colorValue) {
    if (!colorValue) return `let ${varName} = null;`;

    const match = HEX_PATTERN.exec(colorValue);
    if (match) {
        const { cyan, magenta, yellow, black } = hexToCmyk(colorValue);
        const swatchName = `Hex ${match[1].toUpperCase()}`;
        return `
            let ${varName} = null;
            try {
                ${varName} = doc.colors.itemByName(${JSON.stringify(swatchName)});
                if (!${varName}.isValid) throw new Error('missing');
            } catch (e) {
                try {
                    ${varName} = doc.colors.add({ name: ${JSON.stringify(swatchName)} });
                    ${varName}.colorValue = [${cyan}, ${magenta}, ${yellow}, ${black}];
                } catch (e2) { ${varName} = null; }
            }
        `;
    }

    return `
        let ${varName} = null;
        try {
            ${varName} = doc.colors.itemByName(${JSON.stringify(colorValue)});
            if (!${varName}.isValid) ${varName} = null;
        } catch (e) { ${varName} = null; }
    `;
}

/**
 * UXP expression for a UI color, as used by guides, grids and master page colors
 * (not a swatch): a UIColors name such as "LIGHT_BLUE" (case and spaces are
 * forgiven), a hex "#RRGGBB", or "r,g,b" with values 0-255.
 * The name is checked inside InDesign; an unknown name throws there.
 * @param {string|number[]} value
 * @returns {{ expr: string } | { error: string }}
 */
export function uiColorExpr(value) {
    const rgbOk = (arr) => arr.length === 3 && arr.every(n => Number.isFinite(n) && n >= 0 && n <= 255);
    if (Array.isArray(value)) {
        return rgbOk(value) ? { expr: JSON.stringify(value) } : { error: 'UI color array must be [r, g, b] with values 0-255' };
    }
    if (typeof value !== 'string' || !value.trim()) return { error: 'UI color must be a UI color name, "#RRGGBB" or "r,g,b"' };
    const v = value.trim();
    const hex = HEX_PATTERN.exec(v);
    if (hex) {
        const n = parseInt(hex[1], 16);
        return { expr: JSON.stringify([n >> 16, (n >> 8) & 255, n & 255]) };
    }
    const rgb = /^\[?\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\]?$/.exec(v);
    if (rgb) {
        const arr = rgb.slice(1).map(Number);
        return rgbOk(arr) ? { expr: JSON.stringify(arr) } : { error: 'UI color "r,g,b" values must be 0-255' };
    }
    const name = v.toUpperCase().replace(/[\s-]+/g, '_');
    if (!/^[A-Z_]+$/.test(name)) return { error: 'Invalid UI color: ' + value };
    return {
        expr: `(() => { const c = require('indesign').UIColors[${JSON.stringify(name)}]; if (c === undefined) throw new Error('Unknown UI color: ' + ${JSON.stringify(value)}); return c; })()`,
    };
}
