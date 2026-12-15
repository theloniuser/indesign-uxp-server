/**
 * Graphics management handlers
 */
import { ScriptExecutor } from '../core/scriptExecutor.js';
import { formatResponse, formatErrorResponse, escapeJsxString } from '../utils/stringUtils.js';
import { sessionManager } from '../core/sessionManager.js';
import { colorResolverSnippet } from '../utils/colorUtils.js';
import { mmToPt, withPointsUnitsSnippet, onPageBoundsExpr, pageBoundsMmExpr } from '../utils/geometryUtils.js';
import { pageSnippet, pageItemSnippet, itemByIdSnippet, itemLocationExpr } from '../utils/targetUtils.js';
import { styleLookupExpr, styleLookupSnippet, stylePathFnExpr } from '../utils/styleUtils.js';
import { strokeWeightValue, resolveStrokeSnippet, applyStrokeSnippet, isNoStroke, NONE_SWATCH_EXPR } from '../utils/strokeUtils.js';

export class GraphicsHandlers {
    /**
     * Create a rectangle on the active page
     */
    static async createRectangle(args) {
        const {
            x,
            y,
            width,
            height,
            pageIndex = null,
            fillColor,
            strokeColor,
            strokeWidth = 1,
            cornerRadius = 0
        } = args;

        const _weight = strokeWeightValue(strokeWidth);
        if (_weight.error) return formatErrorResponse(_weight.error, "Create Rectangle");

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
        const _cornerRadiusPt = mmToPt(Number(cornerRadius) || 0);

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
                ${resolveStrokeSnippet('_stroke', strokeColor)}
                const rect = page.rectangles.add();
                ${withPointsUnitsSnippet(`
                rect.geometricBounds = ${onPageBoundsExpr('page', _yPt, _xPt, _y2Pt, _x2Pt)};
                if (${_cornerRadiusPt} > 0) {
                    const { CornerOptions } = require('indesign');
                    rect.topLeftCornerOption = CornerOptions.roundedCorner;
                    rect.topRightCornerOption = CornerOptions.roundedCorner;
                    rect.bottomLeftCornerOption = CornerOptions.roundedCorner;
                    rect.bottomRightCornerOption = CornerOptions.roundedCorner;
                    rect.cornerRadius = ${_cornerRadiusPt};
                }
                `)}

                ${colorResolverSnippet('_fillColor', fillColor)}
                if (_fillColor) rect.fillColor = _fillColor;
                ${applyStrokeSnippet('rect', '_stroke', _weight.value)}

                return { success: true };
            } catch(e) {
                return { success: false, error: 'Error creating rectangle: ' + e.message };
            }
        `;

        const result = await ScriptExecutor.executeViaUXP(code);

        if (result?.success) {
            // Store the created item info in session
            sessionManager.setLastCreatedItem({
                type: 'rectangle',
                position: positioning,
                fillColor: fillColor,
                strokeColor: strokeColor,
                strokeWidth: strokeWidth,
                cornerRadius: cornerRadius
            });
        }

        return result?.success ?
            formatResponse('Rectangle created successfully', "Create Rectangle") :
            formatErrorResponse(result?.error || 'Failed to create rectangle', "Create Rectangle");
    }

    /**
     * Create an ellipse on the active page
     */
    static async createEllipse(args) {
        const {
            x,
            y,
            width,
            height,
            pageIndex = null,
            fillColor,
            strokeColor,
            strokeWidth = 1
        } = args;

        const _weight = strokeWeightValue(strokeWidth);
        if (_weight.error) return formatErrorResponse(_weight.error, "Create Ellipse");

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

            try {
                ${resolveStrokeSnippet('_stroke', strokeColor)}
                const ellipse = page.ovals.add();
                ${withPointsUnitsSnippet(`ellipse.geometricBounds = ${onPageBoundsExpr('page', _yPt, _xPt, _y2Pt, _x2Pt)};`)}

                ${colorResolverSnippet('_fillColor', fillColor)}
                if (_fillColor) ellipse.fillColor = _fillColor;
                ${applyStrokeSnippet('ellipse', '_stroke', _weight.value)}

                return { success: true };
            } catch(e) {
                return { success: false, error: 'Error creating ellipse: ' + e.message };
            }
        `;

        const result = await ScriptExecutor.executeViaUXP(code);

        if (result?.success) {
            // Store the created item info in session
            sessionManager.setLastCreatedItem({
                type: 'ellipse',
                position: positioning,
                fillColor: fillColor,
                strokeColor: strokeColor,
                strokeWidth: strokeWidth
            });
        }

        return result?.success ?
            formatResponse('Ellipse created successfully', "Create Ellipse") :
            formatErrorResponse(result?.error || 'Failed to create ellipse', "Create Ellipse");
    }

    /**
     * Create a polygon on the active page
     */
    static async createPolygon(args) {
        const {
            x,
            y,
            width,
            height,
            pageIndex = null,
            sides = 6,
            fillColor,
            strokeColor,
            strokeWidth = 1
        } = args;

        const _weight = strokeWeightValue(strokeWidth);
        if (_weight.error) return formatErrorResponse(_weight.error, "Create Polygon");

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
                ${resolveStrokeSnippet('_stroke', strokeColor)}
                const polygon = page.polygons.add();
                ${withPointsUnitsSnippet(`polygon.geometricBounds = ${onPageBoundsExpr('page', _yPt, _xPt, _y2Pt, _x2Pt)};`)}
                polygon.numberOfSides = ${sides};

                ${colorResolverSnippet('_fillColor', fillColor)}
                if (_fillColor) polygon.fillColor = _fillColor;
                ${applyStrokeSnippet('polygon', '_stroke', _weight.value)}

                return { success: true };
            } catch(e) {
                return { success: false, error: 'Error creating polygon: ' + e.message };
            }
        `;

        const result = await ScriptExecutor.executeViaUXP(code);

        if (result?.success) {
            // Store the created item info in session
            sessionManager.setLastCreatedItem({
                type: 'polygon',
                sides: sides,
                position: positioning,
                fillColor: fillColor,
                strokeColor: strokeColor,
                strokeWidth: strokeWidth
            });
        }

        return result?.success ?
            formatResponse('Polygon created successfully', "Create Polygon") :
            formatErrorResponse(result?.error || 'Failed to create polygon', "Create Polygon");
    }

    /**
     * Place an image on the active page with enhanced options
     */
    static async placeImage(args) {
        const {
            filePath,
            x,
            y,
            width,
            height,
            pageIndex = null,
            applyObjectStyle = '',
            linkImage = true,
            scale,
            fitMode = 'PROPORTIONALLY'
        } = args;

        // fitMode names -> FitOptions applied in order. NONE keeps the image at 100%.
        const fitSteps = {
            PROPORTIONALLY: ['PROPORTIONALLY', 'CENTER_CONTENT'],
            FILL_FRAME: ['FILL_PROPORTIONALLY', 'CENTER_CONTENT'],
            FIT_CONTENT: ['CONTENT_TO_FRAME'],
            FIT_FRAME: ['FRAME_TO_CONTENT'],
            NONE: [],
        };
        if (!fitSteps[fitMode]) {
            return formatErrorResponse('Invalid fitMode. Use: ' + Object.keys(fitSteps).join(', '), "Place Image");
        }
        if (scale !== undefined && (typeof scale !== 'number' || scale < 1 || scale > 1000)) {
            return formatErrorResponse('scale must be a percentage between 1 and 1000', "Place Image");
        }
        // With a scale, the image keeps that scale: only FIT_FRAME (frame to content) still applies.
        const steps = scale !== undefined ? (fitMode === 'FIT_FRAME' ? ['FRAME_TO_CONTENT'] : []) : fitSteps[fitMode];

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
            const rect = page.rectangles.add();
            ${withPointsUnitsSnippet(`rect.geometricBounds = ${onPageBoundsExpr('page', _yPt, _xPt, _y2Pt, _x2Pt)};`)}
            // No inherited document stroke; an object style applied below may still set one.
            rect.strokeColor = ${NONE_SWATCH_EXPR};

            try {
                rect.place(${JSON.stringify(filePath)});
                const graphic = rect.allGraphics[0];

                let styleNote = '';
                ${applyObjectStyle ? `
                try {
                    const oFound = ${styleLookupExpr('object', applyObjectStyle)};
                    if (oFound.style) { rect.appliedObjectStyle = oFound.style; styleNote = '; object style ' + oFound.path + ' applied'; }
                    else styleNote = '; ' + oFound.error;
                } catch(e) { styleNote = '; object style not applied: ' + e.message; }` : ''}

                // After the object style, so explicit scale and fitting win over the style's frame fitting options.
                ${scale !== undefined ? `graphic.horizontalScale = ${scale}; graphic.verticalScale = ${scale};` : ''}
                const { FitOptions } = require('indesign');
                for (const step of ${JSON.stringify(steps)}) rect.fit(FitOptions[step]);

                let linkNote = '';
                ${linkImage === false ? `
                try { graphic.itemLink.unlink(); linkNote = '; embedded'; }
                catch (e) { linkNote = '; could not embed: ' + e.message; }` : ''}

                return {
                    success: true,
                    message: 'Image placed at ' + ${JSON.stringify(filePath)} + styleNote + linkNote,
                    frameId: rect.id,
                    imageId: graphic.id,
                    scale: [graphic.horizontalScale, graphic.verticalScale],
                    effectivePpi: graphic.effectivePpi
                };
            } catch(e) {
                rect.remove();
                return { success: false, error: 'Failed to place image: ' + e.message };
            }
        `;

        const result = await ScriptExecutor.executeViaUXP(code);

        if (result?.success) {
            sessionManager.setLastCreatedItem({
                type: 'image',
                filePath: filePath,
                position: positioning,
                objectStyle: applyObjectStyle
            });
        }

        return result?.success ?
            formatResponse(`${result.message} (frame itemId ${result.frameId}, image itemId ${result.imageId}, scale ${result.scale?.map(n => Math.round(n * 10) / 10).join('/')}%, effective ppi ${result.effectivePpi?.map(Math.round).join('/')})`, "Place Image") :
            formatErrorResponse(result?.error || 'Failed to place image', "Place Image");
    }

    /**
     * Create an object style
     */
    static async createObjectStyle(args) {
        const {
            name,
            fillColor,
            strokeColor,
            strokeWeight = 1,
            cornerRadius = 0,
            transparency = 100
        } = args;

        const _weight = strokeWeightValue(strokeWeight);
        if (_weight.error) return formatErrorResponse(_weight.error, "Create Object Style");

        const _cornerRadiusPt = mmToPt(Number(cornerRadius) || 0);

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;

            try {
                const objectStyle = doc.objectStyles.add({ name: ${JSON.stringify(name)} });

                ${colorResolverSnippet('_fillColor', fillColor)}
                if (_fillColor) objectStyle.fillColor = _fillColor;
                ${isNoStroke(strokeColor) ? `objectStyle.strokeColor = ${NONE_SWATCH_EXPR};` : `
                ${colorResolverSnippet('_strokeColor', strokeColor)}
                if (_strokeColor) {
                    objectStyle.strokeColor = _strokeColor;
                    objectStyle.strokeWeight = ${JSON.stringify(_weight.value)};
                }`}
                if (${_cornerRadiusPt} > 0) {
                    ${withPointsUnitsSnippet(`
                    const { CornerOptions } = require('indesign');
                    objectStyle.topLeftCornerOption = CornerOptions.roundedCorner;
                    objectStyle.topRightCornerOption = CornerOptions.roundedCorner;
                    objectStyle.bottomLeftCornerOption = CornerOptions.roundedCorner;
                    objectStyle.bottomRightCornerOption = CornerOptions.roundedCorner;
                    objectStyle.cornerRadius = ${_cornerRadiusPt};
                    `)}
                }
                if (${transparency} < 100) {
                    try { objectStyle.transparencySettings.blendingSettings.opacity = ${transparency}; } catch(e) {}
                }

                return { success: true };
            } catch(e) {
                return { success: false, error: 'Error creating object style: ' + e.message };
            }
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success ?
            formatResponse(`Object style '${name}' created successfully`, "Create Object Style") :
            formatErrorResponse(result?.error || 'Failed to create object style', "Create Object Style");
    }

    /**
     * List all object styles
     */
    static async listObjectStyles() {
        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;

            const styles = [];
            const pathOf = ${stylePathFnExpr};
            for (const style of doc.allObjectStyles) {
                if (style.isValid) {
                    styles.push({
                        name: style.name,
                        path: pathOf(style),
                        fillColor: style.fillColor ? style.fillColor.name : 'None',
                        strokeColor: style.strokeColor ? style.strokeColor.name : 'None',
                        strokeWeight: style.strokeWeight,
                        cornerRadius: style.cornerRadius
                    });
                }
            }

            return { success: true, styles: styles };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        if (result?.success) {
            const lines = ['=== OBJECT STYLES ==='];
            for (const s of (result.styles || [])) {
                lines.push(`Name: ${s.name}${s.path !== s.name ? ` (path: ${s.path})` : ''}`);
                lines.push(`  Fill Color: ${s.fillColor}`);
                lines.push(`  Stroke Color: ${s.strokeColor}`);
                lines.push(`  Stroke Weight: ${s.strokeWeight}`);
                lines.push(`  Corner Radius: ${s.cornerRadius}`);
                lines.push('');
            }
            return formatResponse(lines.join('\n'), "List Object Styles");
        }
        return formatErrorResponse(result?.error || 'Failed to list object styles', "List Object Styles");
    }

    /**
     * Apply object style to a page item
     */
    static async applyObjectStyle(args) {
        const {
            styleName,
            itemType = 'rectangle',
            itemIndex = 0,
            pageIndex = 0,
            itemId
        } = args;

        const targets = {
            rectangle: { collection: 'rectangles', types: ['Rectangle'], label: 'rectangle' },
            ellipse: { collection: 'ovals', types: ['Oval'], label: 'ellipse' },
            polygon: { collection: 'polygons', types: ['Polygon'], label: 'polygon' },
            textFrame: { collection: 'textFrames', types: ['TextFrame'], label: 'text frame' },
        };
        const target = targets[itemType];
        if (!target) {
            return formatErrorResponse('Invalid item type. Use: rectangle, ellipse, polygon, or textFrame', "Apply Object Style");
        }

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            ${pageItemSnippet('item', { itemId, pageIndex, index: itemIndex, ...target })}

            try {
                ${styleLookupSnippet('objectStyle', 'object', styleName)}

                item.appliedObjectStyle = objectStyle;
                return { success: true, stylePath: objectStylePath, ...${itemLocationExpr('item')} };
            } catch(e) {
                return { success: false, error: 'Error applying object style: ' + e.message };
            }
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success ?
            formatResponse(`Object style '${result.stylePath}' applied to item ${result.itemId} (page ${result.pageName ?? 'none'})`, "Apply Object Style") :
            formatErrorResponse(result?.error || 'Failed to apply object style', "Apply Object Style");
    }

    /**
     * Get image information
     */
    static async getImageInfo(args) {
        const { itemIndex = 0, pageIndex = 0, itemId } = args;

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            ${itemId !== undefined && itemId !== null ? `
            ${itemByIdSnippet('found', itemId)}
            // Accept the ID of the graphic itself or of the frame that holds it.
            let graphic = null;
            let idx = 0;
            const containers = ['Rectangle', 'Oval', 'Polygon', 'GraphicLine', 'TextFrame', 'Group'];
            if (!containers.includes(found.constructorName)) {
                graphic = found;
            } else {
                const inner = found.allGraphics;
                if (!inner || inner.length === 0) return { success: false, error: 'itemId ' + _itemId + ' (' + found.constructorName + ') holds no image' };
                graphic = inner[0];
            }
            ` : `
            ${pageSnippet(pageIndex)}
            const allGraphics = page.allGraphics;
            if (!allGraphics || allGraphics.length === 0) {
                return { success: false, error: 'No images found on page index ' + _pageIndex };
            }
            const idx = ${JSON.stringify(itemIndex)};
            if (!Number.isInteger(idx) || idx < 0 || idx >= allGraphics.length) {
                return { success: false, error: 'Image index ' + idx + ' not found. Images on page index ' + _pageIndex + ': ' + allGraphics.length };
            }
            const graphic = allGraphics[idx];
            `}

            try {
                let filePath = '';
                let fileName = '';
                let linkStatus = '';
                try {
                    filePath = graphic.itemLink ? graphic.itemLink.filePath : '';
                    fileName = graphic.itemLink ? graphic.itemLink.name : '';
                    linkStatus = graphic.itemLink ? String(graphic.itemLink.status) : '';
                } catch(e) {}

                return {
                    success: true,
                    index: idx,
                    ...${itemLocationExpr('graphic')},
                    frameId: (() => { try { return graphic.parent ? graphic.parent.id : null; } catch (e) { return null; } })(),
                    filePath: filePath,
                    fileName: fileName,
                    linkStatus: linkStatus,
                    imageTypeName: graphic.imageTypeName || '',
                    actualPpi: graphic.actualPpi || [],
                    effectivePpi: graphic.effectivePpi || [],
                    geometricBoundsMm: ${pageBoundsMmExpr('graphic')},
                    visibleBoundsMm: ${pageBoundsMmExpr('graphic', 'visibleBounds')}
                };
            } catch(e) {
                return { success: false, error: 'Error getting image information: ' + e.message };
            }
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        if (result?.success) {
            const lines = [
                '=== IMAGE INFORMATION ===',
                `Image ${result.index} (itemId ${result.itemId}, frame ${result.frameId ?? 'none'}, page ${result.pageName ?? 'none'}):`,
                `  File Path: ${result.filePath}`,
                `  File Name: ${result.fileName}`,
                `  Link Status: ${result.linkStatus}`,
                `  Image Type: ${result.imageTypeName}`,
                `  Actual PPI: ${Array.isArray(result.actualPpi) ? result.actualPpi.join(', ') : result.actualPpi}`,
                `  Effective PPI: ${Array.isArray(result.effectivePpi) ? result.effectivePpi.join(', ') : result.effectivePpi}`,
                `  Image bounds (mm, from the page, top/left/bottom/right): ${(result.geometricBoundsMm || []).join(', ')}`,
                `  Visible bounds (mm, from the page): ${(result.visibleBoundsMm || []).join(', ')}`
            ];
            return formatResponse(lines.join('\n'), "Get Image Info");
        }
        return formatErrorResponse(result?.error || 'Failed to get image info', "Get Image Info");
    }
} 