/**
 * Spread handlers: list spreads, describe one, duplicate one.
 *
 * Duplicating a whole spread keeps its layout (left and right page together),
 * which is the reliable way to insert pages in documents where page shuffling
 * is off, such as chapters of a book.
 */
import { ScriptExecutor } from '../core/scriptExecutor.js';
import { formatResponse, formatErrorResponse } from '../utils/stringUtils.js';
import { boundsMmExpr, pageBoundsMmExpr } from '../utils/geometryUtils.js';

const POSITIONS = ['AFTER', 'BEFORE', 'AT_END', 'AT_BEGINNING'];

/**
 * UXP statements binding `varName` to a spread (re-fetched by ID, so it stays the
 * same spread when spreads are added) from spreadIndex, or the spread holding the
 * page at pageIndex. Returns an error from the script when out of range.
 */
function spreadSnippet(varName, { spreadIndex, pageIndex }, label = 'spread') {
    if (spreadIndex !== undefined && spreadIndex !== null) {
        return `
            const _${varName}Index = ${JSON.stringify(spreadIndex)};
            if (!Number.isInteger(_${varName}Index) || _${varName}Index < 0 || _${varName}Index >= doc.spreads.length) {
                return { success: false, error: ${JSON.stringify(label)} + ' index ' + _${varName}Index + ' is out of range: the document has ' + doc.spreads.length + ' spreads (0-based)' };
            }
            const ${varName} = doc.spreads.itemByID(doc.spreads.item(_${varName}Index).id);
        `;
    }
    if (pageIndex !== undefined && pageIndex !== null) {
        return `
            const _${varName}Page = ${JSON.stringify(pageIndex)};
            if (!Number.isInteger(_${varName}Page) || _${varName}Page < 0 || _${varName}Page >= doc.pages.length) {
                return { success: false, error: 'pageIndex ' + _${varName}Page + ' is out of range: the document has ' + doc.pages.length + ' pages (0-based)' };
            }
            const ${varName} = doc.spreads.itemByID(doc.pages.item(_${varName}Page).parent.id);
        `;
    }
    return `return { success: false, error: 'Give spreadIndex or pageIndex' };`;
}

/** UXP function expression: summary of a spread. */
const SPREAD_SUMMARY_FN = `((s) => {
                const pages = [];
                for (let j = 0; j < s.pages.length; j++) {
                    const p = s.pages.item(j);
                    pages.push({ name: p.name, pageIndex: p.documentOffset, side: String(p.side), master: p.appliedMaster && p.appliedMaster.isValid ? p.appliedMaster.name : null });
                }
                return { spreadIndex: s.index, spreadId: s.id, pages, items: s.allPageItems.length, allowPageShuffle: s.allowPageShuffle };
            })`;

export class SpreadHandlers {
    /**
     * List the document's spreads with their pages.
     */
    static async listSpreads() {
        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            const summary = ${SPREAD_SUMMARY_FN};
            const spreads = [];
            for (let i = 0; i < doc.spreads.length; i++) spreads.push(summary(doc.spreads.item(i)));
            return {
                success: true,
                count: spreads.length,
                totalPages: doc.pages.length,
                facingPages: doc.documentPreferences.facingPages,
                allowPageShuffle: doc.documentPreferences.allowPageShuffle,
                spreads
            };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "List Spreads")
            : formatErrorResponse(result?.error || 'Failed to list spreads', "List Spreads");
    }

    /**
     * Describe one spread: its pages (with size in mm) and its top-level items.
     */
    static async getSpreadInfo(args) {
        const { spreadIndex, pageIndex } = args;

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${spreadSnippet('spread', { spreadIndex, pageIndex })}
            const info = ${SPREAD_SUMMARY_FN}(spread);
            for (let j = 0; j < spread.pages.length; j++) {
                const p = spread.pages.item(j);
                const b = ${boundsMmExpr('p', 'bounds')};
                info.pages[j].widthMm = Math.round((b[3] - b[1]) * 100) / 100;
                info.pages[j].heightMm = Math.round((b[2] - b[0]) * 100) / 100;
            }
            // Top-level items only (groups count as one); list_page_items shows what is inside.
            info.topLevelItems = [];
            for (let i = 0; i < spread.pageItems.length; i++) {
                const it = spread.pageItems.item(i).getElements()[0];
                let page = null, layer = null, text = null;
                try { page = it.parentPage ? it.parentPage.name : null; } catch (e) {}
                try { layer = it.itemLayer.name; } catch (e) {}
                if (it.constructorName === 'TextFrame') { const s = String(it.contents || ''); text = s.length > 80 ? s.slice(0, 80) + '…' : s; }
                info.topLevelItems.push({ itemId: it.id, type: it.constructorName, page, layer, geometricBoundsMm: ${pageBoundsMmExpr('it')}, text });
            }
            return { success: true, ...info };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Get Spread Info")
            : formatErrorResponse(result?.error || 'Failed to get spread info', "Get Spread Info");
    }

    /**
     * Duplicate a spread with all its items. By default the copy goes right after
     * the original.
     */
    static async duplicateSpread(args) {
        const { spreadIndex, pageIndex, position = 'AFTER', referenceSpreadIndex } = args;
        if (!POSITIONS.includes(position)) {
            return formatErrorResponse('position must be one of: ' + POSITIONS.join(', '), "Duplicate Spread");
        }

        const code = `
            const { LocationOptions } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${spreadSnippet('source', { spreadIndex, pageIndex })}
            const position = ${JSON.stringify(position)};
            let ref = source;
            ${referenceSpreadIndex !== undefined && referenceSpreadIndex !== null
                ? `${spreadSnippet('_refSpread', { spreadIndex: referenceSpreadIndex }, 'referenceSpread')} ref = _refSpread;`
                : ''}
            const pagesBefore = doc.pages.length;
            const copy = (position === 'AFTER' || position === 'BEFORE')
                ? source.duplicate(LocationOptions[position], ref)
                : source.duplicate(LocationOptions[position]);
            const created = ${SPREAD_SUMMARY_FN}(doc.spreads.itemByID(copy.id));
            return {
                success: true,
                sourceSpreadIndex: source.index,
                newSpread: created,
                pagesAdded: doc.pages.length - pagesBefore,
                totalPages: doc.pages.length,
                note: doc.documentPreferences.allowPageShuffle ? 'Page shuffling is on: following spreads may have been repaginated.' : null
            };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Duplicate Spread")
            : formatErrorResponse(result?.error || 'Failed to duplicate spread', "Duplicate Spread");
    }
}
