/**
 * Geometry/unit conversion helpers.
 *
 * geometricBounds values are interpreted by InDesign in the document's
 * CURRENT viewPreferences measurement unit (whatever the user's install is
 * set to, e.g. inches), not a fixed unit. All MCP position/size args are
 * documented as millimeters, so callers must convert mm -> points and pin
 * the units to points for the duration of the assignment, mirroring the
 * pattern documentHandlers.js already uses for page/margin setup.
 */

export const MM_TO_PT = 2.8346;

export function mmToPt(mm) {
    return Math.round(mm * MM_TO_PT * 100) / 100;
}

/**
 * Wrap a code snippet that sets geometricBounds (or otherwise depends on
 * unambiguous point values) so it runs with the document's measurement
 * units temporarily forced to points, then restored. `doc` must already be
 * in scope where this snippet is inlined.
 */
export function withPointsUnitsSnippet(bodyCode) {
    return `
                const __savedH = doc.viewPreferences.horizontalMeasurementUnits;
                const __savedV = doc.viewPreferences.verticalMeasurementUnits;
                const { MeasurementUnits: __MeasurementUnits } = require('indesign');
                doc.viewPreferences.horizontalMeasurementUnits = __MeasurementUnits.points;
                doc.viewPreferences.verticalMeasurementUnits   = __MeasurementUnits.points;
                try {
                    ${bodyCode}
                } finally {
                    doc.viewPreferences.horizontalMeasurementUnits = __savedH;
                    doc.viewPreferences.verticalMeasurementUnits   = __savedV;
                }
    `;
}

/**
 * A measurement for an InDesign property, as a string with units so it does not
 * depend on the document's ruler units: numbers are millimetres, strings must
 * carry units ("12pt", "5mm", "0.5in", "1p6").
 * @param {number|string} value
 * @returns {{ value: string } | { error: string }}
 */
export function measurement(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return { value: `${value}mm` };
    if (typeof value === 'string') {
        const v = value.trim();
        if (/^-?\d*\.?\d+\s*(mm|cm|pt|in|px)$/i.test(v) || /^-?\d+p\d*\.?\d*$/i.test(v)) return { value: v };
    }
    return { error: `Invalid measurement ${JSON.stringify(value)}: use a number in mm or a string with units such as "12pt" or "5mm"` };
}

/**
 * UXP expression: an item's geometricBounds [top, left, bottom, right] in mm,
 * whatever the document's ruler units. `doc` must be in scope.
 * @param {string} itemVar
 * @returns {string}
 */
export function boundsMmExpr(itemVar, prop = 'geometricBounds') {
    return `(() => {
                const vp = doc.viewPreferences;
                const h = vp.horizontalMeasurementUnits, v = vp.verticalMeasurementUnits;
                const { MeasurementUnits } = require('indesign');
                vp.horizontalMeasurementUnits = MeasurementUnits.MILLIMETERS;
                vp.verticalMeasurementUnits = MeasurementUnits.MILLIMETERS;
                try { return ${itemVar}[${JSON.stringify(prop)}].map(n => Math.round(n * 100) / 100); }
                catch (e) { return null; }
                finally { vp.horizontalMeasurementUnits = h; vp.verticalMeasurementUnits = v; }
            })()`;
}

/**
 * UXP expression: an item's geometricBounds [top, left, bottom, right] in mm,
 * measured from the top-left corner of the item's page. With the default spread
 * ruler origin, raw coordinates on a right-hand page start at the spread's left
 * edge; these do not. Items on the pasteboard keep ruler coordinates.
 * `doc` must be in scope.
 * @param {string} itemVar
 * @returns {string}
 */
export function pageBoundsMmExpr(itemVar, prop = 'geometricBounds') {
    return `(() => {
                const vp = doc.viewPreferences;
                const h = vp.horizontalMeasurementUnits, v = vp.verticalMeasurementUnits;
                const { MeasurementUnits } = require('indesign');
                vp.horizontalMeasurementUnits = MeasurementUnits.MILLIMETERS;
                vp.verticalMeasurementUnits = MeasurementUnits.MILLIMETERS;
                try {
                    const b = ${itemVar}[${JSON.stringify(prop)}];
                    let o = [0, 0];
                    try { const p = ${itemVar}.parentPage; if (p && p.isValid) o = [p.bounds[0], p.bounds[1]]; } catch (e) {}
                    return [b[0] - o[0], b[1] - o[1], b[2] - o[0], b[3] - o[1]].map(n => Math.round(n * 100) / 100);
                }
                catch (e) { return null; }
                finally { vp.horizontalMeasurementUnits = h; vp.verticalMeasurementUnits = v; }
            })()`;
}

/**
 * UXP expression for geometricBounds of a box given in points relative to the
 * page `pageVar`. Use inside withPointsUnitsSnippet (page.bounds are then points).
 * @returns {string}
 */
export function onPageBoundsExpr(pageVar, yPt, xPt, y2Pt, x2Pt) {
    return `[${pageVar}.bounds[0] + ${yPt}, ${pageVar}.bounds[1] + ${xPt}, ${pageVar}.bounds[0] + ${y2Pt}, ${pageVar}.bounds[1] + ${x2Pt}]`;
}

/**
 * UXP expression for a point [x, y] given in points relative to the page
 * `pageVar`, for move() and place(). Use inside withPointsUnitsSnippet.
 * @returns {string}
 */
export function onPagePointExpr(pageVar, xPt, yPt) {
    return `[${pageVar}.bounds[1] + ${xPt}, ${pageVar}.bounds[0] + ${yPt}]`;
}
