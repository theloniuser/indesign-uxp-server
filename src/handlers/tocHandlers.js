/**
 * Table of contents handlers: list TOC styles and create or update a TOC.
 *
 * InDesign's createTOC(style, replacing) updates the existing TOC story in place
 * when there is one. Without one, it places a new page-sized frame on the active
 * page, so update_toc only creates a TOC when told which page to put it on, then
 * sizes the frame to the requested area (by default the page's margins).
 */
import { ScriptExecutor } from '../core/scriptExecutor.js';
import { formatResponse, formatErrorResponse } from '../utils/stringUtils.js';
import { pageSnippet } from '../utils/targetUtils.js';
import { mmToPt, withPointsUnitsSnippet, pageBoundsMmExpr } from '../utils/geometryUtils.js';

/** UXP statements: `tocStories` = the document's TOC stories. */
const TOC_STORIES_SNIPPET = `
            const tocStories = [];
            for (let i = 0; i < doc.stories.length; i++) {
                const s = doc.stories.item(i);
                try { if (String(s.storyType) === 'TOC_STORY') tocStories.push(doc.stories.itemByID(s.id)); } catch (e) {}
            }
`;

/** UXP function expression describing a TOC story. */
const TOC_INFO_FN = `((s) => {
                const frames = [];
                for (const f of s.textContainers) {
                    let page = null; try { page = f.parentPage ? f.parentPage.name : null; } catch (e) {}
                    frames.push({ itemId: f.id, page, geometricBoundsMm: ${pageBoundsMmExpr('f')} });
                }
                const last = s.textContainers[s.textContainers.length - 1];
                const lines = String(s.contents).split('\\r').filter(l => l.trim() !== '');
                return { storyId: s.id, frames, entries: lines.length, overset: last ? !!last.overflows : null, preview: lines.slice(0, 8) };
            })`;

export class TocHandlers {
    /**
     * List the TOC styles and the document's existing TOCs.
     */
    static async listTocStyles() {
        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            const styles = [];
            for (let i = 0; i < doc.tocStyles.length; i++) {
                const ts = doc.tocStyles.item(i);
                const entries = [];
                for (let j = 0; j < ts.tocStyleEntries.length; j++) {
                    const e = ts.tocStyleEntries.item(j);
                    let format = null; try { format = e.formatStyle && e.formatStyle.isValid ? e.formatStyle.name : null; } catch (err) {}
                    entries.push({ paragraphStyle: e.name, level: e.level, formatStyle: format, pageNumberPosition: String(e.pageNumberPosition) });
                }
                styles.push({ name: ts.name, title: ts.title, entries, isDefault: i === 0 });
            }
            ${TOC_STORIES_SNIPPET}
            const info = ${TOC_INFO_FN};
            return { success: true, tocStyles: styles, existingTocs: tocStories.map(info) };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "List TOC Styles")
            : formatErrorResponse(result?.error || 'Failed to list TOC styles', "List TOC Styles");
    }

    /**
     * Update the existing table of contents, or create one on a given page.
     */
    static async updateToc(args) {
        const { tocStyle, createNew = false, pageIndex, x, y, width, height, includeOverset = false } = args;
        for (const [k, v] of Object.entries({ createNew, includeOverset })) {
            if (typeof v !== 'boolean') return formatErrorResponse(`${k} must be true or false`, "Update TOC");
        }
        const box = [x, y, width, height];
        const givenBox = box.filter(v => v !== undefined);
        if (givenBox.length && givenBox.length !== 4) return formatErrorResponse('Give all of x, y, width and height (mm), or none to use the page margins', "Update TOC");
        if (givenBox.length && !(box.every(Number.isFinite) && width > 0 && height > 0)) return formatErrorResponse('x, y, width and height must be numbers in mm, with width and height > 0', "Update TOC");

        const code = `
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            // TOC style: the one named, or the only non-default one.
            const named = ${JSON.stringify(tocStyle ?? null)};
            let style;
            const custom = [];
            for (let i = 1; i < doc.tocStyles.length; i++) custom.push(doc.tocStyles.item(i).name);
            if (named !== null) {
                style = doc.tocStyles.itemByName(named);
                if (!style.isValid) return { success: false, error: 'TOC style not found: ' + named + '. TOC styles: ' + [doc.tocStyles.item(0).name].concat(custom).join(', ') };
            } else if (custom.length === 1) {
                style = doc.tocStyles.itemByName(custom[0]);
            } else {
                return { success: false, error: custom.length ? 'Several TOC styles: give tocStyle, one of ' + custom.join(', ') : 'The document has no TOC style of its own: create one in InDesign (Layout > Table of Contents Styles)' };
            }
            if (style.tocStyleEntries.length === 0) return { success: false, error: 'TOC style ' + style.name + ' has no entries (paragraph styles to include)' };
            ${TOC_STORIES_SNIPPET}
            const info = ${TOC_INFO_FN};
            const createNew = ${createNew};

            if (tocStories.length && !createNew) {
                // Replace the existing TOC in its own frames.
                const res = doc.createTOC(style, true, undefined, undefined, ${includeOverset});
                const story = res && res.length ? doc.stories.itemByID(res[0].id) : tocStories[0];
                return { success: true, action: 'updated', tocStyle: style.name, existingTocs: tocStories.length, toc: info(story),
                    note: tocStories.length > 1 ? 'The document has ' + tocStories.length + ' TOCs; InDesign updated one of them.' : null };
            }

            if (${JSON.stringify(pageIndex ?? null)} === null) {
                return { success: false, error: tocStories.length ? 'createNew needs pageIndex: the page to put the new TOC on' : 'The document has no TOC yet: give pageIndex (and optionally x, y, width, height in mm) to create one' };
            }
            ${pageSnippet(pageIndex)}
            // createTOC places its frame on the active page of the layout window.
            try { app.activeWindow.activePage = page; }
            catch (e) { return { success: false, error: 'Cannot activate page ' + page.name + ' (is the document open in a window?): ' + e.message }; }
            const res = doc.createTOC(style, false, undefined, [0, 0], ${includeOverset});
            if (!res || !res.length) return { success: false, error: 'InDesign did not create a TOC' };
            const story = doc.stories.itemByID(res[0].id);
            const frame = story.textContainers[0];
            ${withPointsUnitsSnippet(`
                // Relative to the page: with the default spread ruler origin, plain
                // coordinates on a right-hand page would land on the left one.
                const _pb = page.bounds;
                ${givenBox.length
                    ? `const _b = [_pb[0] + ${mmToPt(y)}, _pb[1] + ${mmToPt(x)}, _pb[0] + ${mmToPt(y + height)}, _pb[1] + ${mmToPt(x + width)}];`
                    : `const _m = page.marginPreferences;
                const _left = page.side && String(page.side) === 'LEFT_HAND' ? _m.right : _m.left;
                const _right = page.side && String(page.side) === 'LEFT_HAND' ? _m.left : _m.right;
                const _b = [_pb[0] + _m.top, _pb[1] + _left, _pb[2] - _m.bottom, _pb[3] - _right];`}
                frame.geometricBounds = _b;
            `)}
            return { success: true, action: 'created', tocStyle: style.name, toc: info(story) };
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success
            ? formatResponse(result, "Update TOC")
            : formatErrorResponse(result?.error || 'Failed to update the table of contents', "Update TOC");
    }
}
