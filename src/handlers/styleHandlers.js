/**
 * Style management handlers
 */
import { ScriptExecutor } from '../core/scriptExecutor.js';
import { formatResponse, formatErrorResponse } from '../utils/stringUtils.js';
import { sessionManager } from '../core/sessionManager.js';
import { colorResolverSnippet } from '../utils/colorUtils.js';
import { pageItemSnippet, itemLocationExpr } from '../utils/targetUtils.js';
import { styleLookupSnippet, stylePathFnExpr } from '../utils/styleUtils.js';

export class StyleHandlers {
    /**
     * Create a paragraph style
     */
    static async createParagraphStyle(args) {
        const {
            name,
            fontFamily = 'Arial\tRegular',
            fontSize = 12,
            textColor = 'Black',
            alignment = 'LEFT_ALIGN',
            leading,
            spaceBefore,
            spaceAfter
        } = args;

        const code = `
            const { Justification } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            const style = doc.paragraphStyles.add({ name: ${JSON.stringify(name)} });
            try {
                style.appliedFont = app.fonts.itemByName(${JSON.stringify(fontFamily)});
            } catch (e) {
                style.appliedFont = app.fonts.itemByName('Arial\\tRegular');
            }
            style.pointSize = ${fontSize};
            if (${JSON.stringify(textColor)} !== 'Black') {
                ${colorResolverSnippet('_textColor', textColor)}
                if (_textColor) style.fillColor = _textColor;
            }
            const alignMap = {
                CENTER_ALIGN: Justification.centerAlign,
                RIGHT_ALIGN: Justification.rightAlign,
                JUSTIFY: Justification.fullyJustified,
                LEFT_ALIGN: Justification.leftAlign
            };
            style.justification = alignMap[${JSON.stringify(alignment)}] || Justification.leftAlign;
            ${leading !== undefined ? `style.leading = ${leading};` : ''}
            ${spaceBefore !== undefined ? `style.spaceBefore = ${spaceBefore};` : ''}
            ${spaceAfter !== undefined ? `style.spaceAfter = ${spaceAfter};` : ''}
            return {
                success: true,
                name: style.name,
                font: style.appliedFont.name,
                size: style.pointSize
            };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Create Paragraph Style")
            : formatErrorResponse(result?.error || 'Failed to create paragraph style', "Create Paragraph Style");
    }

    /**
     * Create a character style
     */
    static async createCharacterStyle(args) {
        const {
            name,
            fontFamily = 'Arial\tRegular',
            fontSize = 12,
            textColor = 'Black',
            bold = false,
            italic = false,
            underline = false
        } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            const style = doc.characterStyles.add({ name: ${JSON.stringify(name)} });
            try {
                style.appliedFont = app.fonts.itemByName(${JSON.stringify(fontFamily)});
            } catch (e) {
                style.appliedFont = app.fonts.itemByName('Arial\\tRegular');
            }
            style.pointSize = ${fontSize};
            if (${JSON.stringify(textColor)} !== 'Black') {
                ${colorResolverSnippet('_textColor', textColor)}
                if (_textColor) style.fillColor = _textColor;
            }
            style.fontStyle = ${JSON.stringify(bold && italic ? 'Bold Italic' : bold ? 'Bold' : italic ? 'Italic' : 'Regular')};
            style.underline = ${underline};
            style.underlineOffset = ${underline ? 1 : 0};
            style.underlineWeight = ${underline ? 1 : 0};
            return {
                success: true,
                name: style.name,
                font: style.appliedFont.name,
                size: style.pointSize,
                fontStyle: style.fontStyle
            };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Create Character Style")
            : formatErrorResponse(result?.error || 'Failed to create character style', "Create Character Style");
    }

    /**
     * Apply a paragraph style to text
     */
    static async applyParagraphStyle(args) {
        const { styleName, frameIndex = 0, pageIndex = 0, itemId, startParagraph = 0, endParagraph = -1, clearOverrides = false } = args;
        if (!Number.isInteger(startParagraph) || startParagraph < 0 || !Number.isInteger(endParagraph) || endParagraph < -1) {
            return formatErrorResponse('startParagraph must be an integer >= 0 and endParagraph an integer >= 0, or -1 for the last paragraph', "Apply Paragraph Style");
        }
        if (typeof clearOverrides !== 'boolean') {
            return formatErrorResponse('clearOverrides must be true or false', "Apply Paragraph Style");
        }

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${pageItemSnippet('textFrame', { itemId, pageIndex, index: frameIndex, collection: 'textFrames', types: ['TextFrame'], label: 'text frame' })}
            ${styleLookupSnippet('style', 'paragraph', styleName)}
            const paras = textFrame.paragraphs;
            const total = paras.length;
            if (total === 0) {
                // Empty frame: style the insertion point, so text typed or placed later gets it.
                textFrame.insertionPoints.item(0).appliedParagraphStyle = style;
                return { success: true, styleName: stylePath, paragraphs: 0, totalParagraphs: 0, ...${itemLocationExpr('textFrame')} };
            }
            const start = ${startParagraph};
            const end = ${endParagraph} === -1 ? total - 1 : ${endParagraph};
            if (start > end || end >= total) {
                return { success: false, error: 'Paragraph range ' + start + '-' + end + ' is out of range: the frame has ' + total + ' paragraphs (0-based)' };
            }
            // applyParagraphStyle(style, false) keeps local formatting such as italic or bold
            // words. Assigning appliedParagraphStyle would clear every override.
            for (let i = start; i <= end; i++) paras.item(i).applyParagraphStyle(style, ${clearOverrides});
            return { success: true, styleName: stylePath, paragraphs: end - start + 1, firstParagraph: start, lastParagraph: end, totalParagraphs: total, clearedOverrides: ${clearOverrides}, ...${itemLocationExpr('textFrame')} };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Apply Paragraph Style")
            : formatErrorResponse(result?.error || 'Failed to apply paragraph style', "Apply Paragraph Style");
    }

    /**
     * Apply a character style to text
     */
    static async applyCharacterStyle(args) {
        const { styleName, frameIndex = 0, pageIndex = 0, itemId, startIndex = 0, endIndex = -1 } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${pageItemSnippet('textFrame', { itemId, pageIndex, index: frameIndex, collection: 'textFrames', types: ['TextFrame'], label: 'text frame' })}
            ${styleLookupSnippet('style', 'character', styleName)}
            const startIndex = ${JSON.stringify(startIndex)};
            const endIndex = ${JSON.stringify(endIndex)};
            if (!Number.isInteger(startIndex) || !Number.isInteger(endIndex)) return { success: false, error: 'startIndex and endIndex must be integers' };
            if (endIndex === -1) {
                textFrame.texts.item(0).appliedCharacterStyle = style;
            } else {
                textFrame.texts.item(0).characters.itemByRange(startIndex, endIndex).appliedCharacterStyle = style;
            }
            return { success: true, styleName: stylePath, ...${itemLocationExpr('textFrame')} };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Apply Character Style")
            : formatErrorResponse(result?.error || 'Failed to apply character style', "Apply Character Style");
    }

    /**
     * List all styles in the document
     */
    static async listStyles(args) {
        const { styleType = 'ALL' } = args;

        const code = `
            const { Justification } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            const result = { success: true, styleType: ${JSON.stringify(styleType)} };
            const pathOf = ${stylePathFnExpr};

            function getAlignmentName(alignment) {
                if (alignment === Justification.leftAlign) return 'LEFT_ALIGN';
                if (alignment === Justification.centerAlign) return 'CENTER_ALIGN';
                if (alignment === Justification.rightAlign) return 'RIGHT_ALIGN';
                if (alignment === Justification.fullyJustified) return 'FULLY_JUSTIFIED';
                return 'UNKNOWN';
            }

            if (${JSON.stringify(styleType)} === 'PARAGRAPH' || ${JSON.stringify(styleType)} === 'ALL') {
                const paraStyles = [];
                for (const style of doc.allParagraphStyles) {
                    if (style.isValid) {
                        paraStyles.push({
                            name: style.name,
                            path: pathOf(style),
                            font: (style.appliedFont && style.appliedFont.isValid) ? style.appliedFont.name : '[Not set]',
                            size: style.pointSize,
                            alignment: getAlignmentName(style.justification),
                            color: (style.fillColor && style.fillColor.isValid) ? style.fillColor.name : null
                        });
                    }
                }
                result.paragraphStyles = paraStyles;
            }

            if (${JSON.stringify(styleType)} === 'CHARACTER' || ${JSON.stringify(styleType)} === 'ALL') {
                const charStyles = [];
                for (const style of doc.allCharacterStyles) {
                    if (style.isValid) {
                        charStyles.push({
                            name: style.name,
                            path: pathOf(style),
                            font: (style.appliedFont && style.appliedFont.isValid) ? style.appliedFont.name : '[Not set]',
                            size: style.pointSize,
                            fontStyle: style.fontStyle,
                            color: (style.fillColor && style.fillColor.isValid) ? style.fillColor.name : null
                        });
                    }
                }
                result.characterStyles = charStyles;
            }

            return result;
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "List Styles")
            : formatErrorResponse(result?.error || 'Failed to list styles', "List Styles");
    }

    /**
     * Create a color swatch
     */
    static async createColorSwatch(args) {
        const {
            name,
            colorType = 'PROCESS',
            red,
            green,
            blue
        } = args;

        // Convert RGB to CMYK using proper formula (done in Node.js, values embedded in UXP code)
        const r = red / 255;
        const g = green / 255;
        const b = blue / 255;

        const max = Math.max(r, g, b);
        const k = 1 - max;
        const c = max === 0 ? 0 : (max - r) / max;
        const m = max === 0 ? 0 : (max - g) / max;
        const y = max === 0 ? 0 : (max - b) / max;

        if (!['PROCESS', 'SPOT'].includes(colorType)) return formatErrorResponse('colorType must be PROCESS or SPOT', "Create Color Swatch");
        const cyan = Math.round(c * 100);
        const magenta = Math.round(m * 100);
        const yellow = Math.round(y * 100);
        const black = Math.round(k * 100);

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            const { ColorModel } = require('indesign');
            if (doc.colors.itemByName(${JSON.stringify(name)}).isValid) return { success: false, error: 'A swatch with this name already exists: ' + ${JSON.stringify(name)} };
            const color = doc.colors.add({ name: ${JSON.stringify(name)} });
            color.model = ColorModel.${colorType === 'SPOT' ? 'SPOT' : 'PROCESS'};
            color.colorValue = [${cyan}, ${magenta}, ${yellow}, ${black}];
            const actualValues = color.colorValue;
            return {
                success: true,
                name: color.name,
                type: String(color.model),
                cmyk: actualValues,
                sourceRgb: [${red}, ${green}, ${blue}]
            };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Create Color Swatch")
            : formatErrorResponse(result?.error || 'Failed to create color swatch', "Create Color Swatch");
    }

    /**
     * List all color swatches
     */
    static async listColorSwatches() {
        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            const swatches = [];
            for (let i = 0; i < doc.colors.length; i++) {
                const color = doc.colors.item(i);
                if (color && color.isValid) {
                    const entry = { name: color.name };
                    if (color.colorValue && color.colorValue.length >= 4) {
                        entry.cmyk = color.colorValue;
                    } else if (color.colorValue && color.colorValue.length >= 3) {
                        entry.rgb = color.colorValue;
                    }
                    swatches.push(entry);
                }
            }
            return { success: true, swatches };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "List Color Swatches")
            : formatErrorResponse(result?.error || 'Failed to list color swatches', "List Color Swatches");
    }

    /**
     * Apply a color to text or graphics
     */
    static async applyColor(args) {
        const { colorName, targetType = 'text', frameIndex = 0, pageIndex = 0, itemId } = args;

        const targets = {
            text: { collection: 'textFrames', types: ['TextFrame'], label: 'text frame' },
            rectangle: { collection: 'rectangles', types: ['Rectangle'], label: 'rectangle' },
            ellipse: { collection: 'ovals', types: ['Oval'], label: 'ellipse' },
        };
        const target = targets[targetType];
        if (!target) {
            return formatErrorResponse('Invalid target type. Use: text, rectangle, or ellipse', "Apply Color");
        }

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${pageItemSnippet('item', { itemId, pageIndex, index: frameIndex, ...target })}
            const color = doc.colors.itemByName(${JSON.stringify(colorName)});
            if (!color.isValid) return { success: false, error: 'Color not found: ' + ${JSON.stringify(colorName)} };
            if (${JSON.stringify(targetType)} === 'text') {
                item.texts.item(0).fillColor = color;
            } else {
                item.fillColor = color;
            }
            return { success: true, colorName: ${JSON.stringify(colorName)}, targetType: ${JSON.stringify(targetType)}, ...${itemLocationExpr('item')} };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Apply Color")
            : formatErrorResponse(result?.error || 'Failed to apply color', "Apply Color");
    }
}
