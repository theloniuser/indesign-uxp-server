/**
 * Shared find / change for find_text_in_document and find_replace_text.
 *
 * - TEXT (literal) or GREP search, optionally limited to text in a paragraph and/or
 *   character style, to the text frames of one page, or to the story of one frame.
 * - Change: replace the match and/or apply a character or paragraph style to it.
 * - Every match comes back with its page, text frame, story and paragraph, so it
 *   can be acted on (e.g. with edit_text_frame or apply_character_style).
 * - The user's Find/Change options are saved and restored, and the find/change
 *   preferences are cleared afterwards, so the Find/Change panel is left as it was.
 */
import { styleLookupExpr } from './styleUtils.js';
import { pageSnippet } from './targetUtils.js';

const OPTION_KEYS = ['includeMasterPages', 'includeLockedLayersForFind', 'includeLockedStoriesForFind', 'includeHiddenLayers', 'includeFootnotes', 'caseSensitive', 'wholeWord'];

/**
 * InDesign does not report an invalid GREP expression: it just finds nothing. Check
 * the expression with JavaScript's parser (after removing InDesign-only escapes such
 * as ~" or ~>), which accepts most InDesign GREP; a failure becomes a warning.
 */
function grepWarning(expr) {
    try {
        new RegExp(expr.replace(/~./g, 'x').replace(/\(\?[imsx-]+\)/g, '').replace(/\\[hHKQEZ]/g, 'x'));
        return null;
    } catch (e) {
        return 'The GREP expression may be invalid (' + e.message.replace(/^Invalid regular expression: /, '') + '); InDesign finds nothing for an invalid expression.';
    }
}

/**
 * Validate the arguments shared by both tools.
 * @returns {string|null} an error message
 */
export function validateSearchArgs({ find, useRegex, caseSensitive, wholeWord, includeMasterPages, maxResults, pageIndex, itemId }) {
    if (typeof find !== 'string' || find === '') return 'The text to find is required';
    for (const [k, v] of Object.entries({ useRegex, caseSensitive, wholeWord, includeMasterPages })) {
        if (v !== undefined && typeof v !== 'boolean') return `${k} must be true or false`;
    }
    if (maxResults !== undefined && (!Number.isInteger(maxResults) || maxResults < 0 || maxResults > 1000)) return 'maxResults must be an integer between 0 and 1000';
    if (pageIndex !== undefined && itemId !== undefined) return 'Give pageIndex or itemId, not both';
    if (useRegex && wholeWord) return 'wholeWord does not apply to GREP: use \\b in the expression';
    return null;
}

/**
 * UXP script body that runs the search (and the change, when `change` is given)
 * and returns { success, mode, count, matches, truncated }.
 */
export function searchScript({
    find, useRegex = false, caseSensitive = false, wholeWord = false,
    paragraphStyle, characterStyle, pageIndex, itemId,
    includeMasterPages = true, maxResults = 50, change,
}) {
    const grep = useRegex === true;
    const prefs = grep ? 'app.findGrepPreferences' : 'app.findTextPreferences';
    const changePrefs = grep ? 'app.changeGrepPreferences' : 'app.changeTextPreferences';
    const options = grep ? 'app.findChangeGrepOptions' : 'app.findChangeTextOptions';
    const run = change ? (grep ? 'changeGrep' : 'changeText') : (grep ? 'findGrep' : 'findText');
    // GREP is case sensitive unless told otherwise.
    const findWhat = grep && !caseSensitive ? '(?i)' + find : find;

    let targets;
    if (itemId !== undefined) {
        targets = `
            if (!Number.isInteger(${JSON.stringify(itemId)})) return { success: false, error: 'itemId must be an integer' };
            const _frame = doc.pageItems.itemByID(${JSON.stringify(itemId)});
            if (!_frame.isValid) return { success: false, error: 'No page item with itemId ' + ${JSON.stringify(itemId)} };
            const _tf = _frame.getElements()[0];
            if (_tf.constructorName !== 'TextFrame') return { success: false, error: 'itemId ' + _tf.id + ' is a ' + _tf.constructorName + ', not a text frame' };
            const targets = [_tf.parentStory];`;
    } else if (pageIndex !== undefined) {
        targets = `
            ${pageSnippet(pageIndex)}
            const targets = page.allPageItems.filter(i => i.constructorName === 'TextFrame').map(f => f.texts.item(0));`;
    } else {
        targets = `const targets = [doc];`;
    }

    return `
            const { NothingEnum } = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            ${targets}
            ${paragraphStyle ? `const _pFound = ${styleLookupExpr('paragraph', paragraphStyle)}; if (_pFound.error) return { success: false, error: _pFound.error };` : ''}
            ${characterStyle ? `const _cFound = ${styleLookupExpr('character', characterStyle)}; if (_cFound.error) return { success: false, error: _cFound.error };` : ''}
            ${change?.applyParagraphStyle ? `const _apFound = ${styleLookupExpr('paragraph', change.applyParagraphStyle)}; if (_apFound.error) return { success: false, error: _apFound.error };` : ''}
            ${change?.applyCharacterStyle ? `const _acFound = ${styleLookupExpr('character', change.applyCharacterStyle)}; if (_acFound.error) return { success: false, error: _acFound.error };` : ''}

            const options = ${options};
            const savedOptions = {};
            for (const k of ${JSON.stringify(OPTION_KEYS)}) { try { savedOptions[k] = options[k]; } catch (e) {} }
            let found = [];
            try {
                ${prefs} = NothingEnum.NOTHING;
                ${changePrefs} = NothingEnum.NOTHING;
                const p = ${prefs};
                p.findWhat = ${JSON.stringify(findWhat)};
                // Case and whole word are Find/Change options, not find preferences.
                ${grep ? '' : `options.caseSensitive = ${caseSensitive === true}; options.wholeWord = ${wholeWord === true};`}
                ${paragraphStyle ? 'p.appliedParagraphStyle = _pFound.style;' : ''}
                ${characterStyle ? 'p.appliedCharacterStyle = _cFound.style;' : ''}
                ${change ? `
                const c = ${changePrefs};
                ${typeof change.replaceText === 'string' ? `c.changeTo = ${JSON.stringify(change.replaceText)};` : ''}
                ${change.applyParagraphStyle ? 'c.appliedParagraphStyle = _apFound.style;' : ''}
                ${change.applyCharacterStyle ? 'c.appliedCharacterStyle = _acFound.style;' : ''}` : ''}
                try { options.includeMasterPages = ${includeMasterPages === true}; } catch (e) {}
                try { options.includeHiddenLayers = true; } catch (e) {}
                try { options.includeFootnotes = true; } catch (e) {}
                ${change ? '' : `
                try { options.includeLockedLayersForFind = true; } catch (e) {}
                try { options.includeLockedStoriesForFind = true; } catch (e) {}`}
                for (const t of targets) {
                    const r = t.${run}();
                    if (r) found = found.concat(Array.from(r));
                }
            } catch (e) {
                return { success: false, error: (${grep} ? 'GREP search failed (check the expression): ' : 'Search failed: ') + e.message };
            } finally {
                ${prefs} = NothingEnum.NOTHING;
                ${changePrefs} = NothingEnum.NOTHING;
                for (const k of Object.keys(savedOptions)) { try { options[k] = savedOptions[k]; } catch (e) {} }
            }

            const max = ${maxResults};
            const matches = [];
            for (const t of found.slice(0, max)) {
                const m = { text: String(t.contents).slice(0, 200) };
                try {
                    const frames = t.parentTextFrames;
                    if (frames && frames.length) {
                        const f = frames[0];
                        m.itemId = f.id;
                        let onMaster = false;
                        try { onMaster = f.parent.constructorName === 'MasterSpread'; } catch (e) {}
                        const pg = f.parentPage;
                        if (onMaster) { m.master = f.parent.name; m.pageName = null; }
                        else if (pg && pg.isValid) { m.pageName = pg.name; m.pageIndex = pg.documentOffset; }
                        else m.pageName = null; // on the pasteboard
                    } else {
                        m.overset = true; // in the story but in no frame
                    }
                } catch (e) {}
                try { m.storyId = t.parentStory.id; m.index = t.index; } catch (e) {}
                try { const para = String(t.paragraphs.item(0).contents).replace(/\\r$/, ''); m.paragraph = para.length > 160 ? para.slice(0, 160) + '…' : para; } catch (e) {}
                matches.push(m);
            }
            const warning = ${JSON.stringify(grep ? grepWarning(find) : null)};
            return { success: true, mode: ${JSON.stringify(grep ? 'GREP' : 'TEXT')}, action: ${JSON.stringify(change ? 'change' : 'find')}, count: found.length, truncated: found.length > max, matches, ...(warning ? { warning } : {}) };
    `;
}
