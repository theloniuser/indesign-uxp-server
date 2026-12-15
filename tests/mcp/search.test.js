/**
 * Text search and change: literal and GREP, locations of every match, filters by
 * style, page and story, applying styles, and leaving the user's Find/Change
 * options as they were.
 */
export default {
    name: 'Find and change text',
    async run(t) {
        const S = await t.newDocument(`
            doc.documentPreferences.pagesPerDocument = 2;
            doc.documentPreferences.facingPages = false;
            const g = doc.paragraphStyleGroups.add({ name: 'G' }); const body = g.paragraphStyles.add({ name: 'Body' });
            doc.characterStyleGroups.add({ name: 'C' }).characterStyles.add({ name: 'Em' });
            // A story threaded from page 1 to page 2, with overset text at the end.
            const a = doc.pages.item(0).textFrames.add(); a.geometricBounds = [20, 20, 60, 120];
            const b = doc.pages.item(1).textFrames.add(); b.geometricBounds = [20, 20, 40, 120]; a.nextTextFrame = b;
            a.parentStory.contents = 'Alpha workflow one.\\rBeta Workflow two in body.\\r' + 'filler '.repeat(40) + '\\rThe gap is 12mm and 5mm.\\r' + 'more filler '.repeat(60) + '\\rOverset workflow end.';
            a.parentStory.paragraphs.item(1).applyParagraphStyle(body, true);
            const c = doc.pages.item(1).textFrames.add(); c.geometricBounds = [100, 20, 130, 120]; c.contents = 'Page two workflow and workflows.';
            const m = doc.masterSpreads.item(0).pages.item(0).textFrames.add(); m.geometricBounds = [5, 5, 15, 80]; m.contents = 'master workflow';
            // The user's own Find/Change options, which the tools must leave alone.
            app.findChangeTextOptions.includeMasterPages = false;
            app.findChangeTextOptions.includeHiddenLayers = false;
            return { a: a.id, b: b.id, c: c.id, story: a.parentStory.id };
        `);
        const text = (id) => t.exec(`return String(app.activeDocument.pageItems.itemByID(${id}).getElements()[0].parentStory.contents);`);

        await t.check('literal find returns every match with its location', 'find_text_in_document', { searchText: 'workflow' }, true, (r) => {
            const m = r.data.matches;
            const onP1 = m.find(x => x.itemId === S.a && x.pageName === '1');
            const overset = m.find(x => x.overset === true);
            const master = m.find(x => x.master);
            return (r.data.count === 6 && onP1 && onP1.paragraph === 'Alpha workflow one.' && overset && master && m.every(x => x.storyId)) || r.data;
        });
        await t.check('case sensitive', 'find_text_in_document', { searchText: 'Workflow', caseSensitive: true }, true, r => r.data.count === 1 || r.data);
        await t.check('whole word', 'find_text_in_document', { searchText: 'workflow', wholeWord: true, includeMasterPages: false }, true, r => r.data.count === 4 || r.data);
        await t.check('GREP, case-insensitive by default', 'find_text_in_document', { searchText: '\\bworkflows?\\b', useRegex: true, includeMasterPages: false }, true, r => (r.data.mode === 'GREP' && r.data.count === 5) || r.data);
        await t.check('only in a paragraph style of a group', 'find_text_in_document', { searchText: 'workflow', paragraphStyle: 'G/Body' }, true,
            r => (r.data.count === 1 && r.data.matches[0].paragraph.startsWith('Beta')) || r.data);
        await t.check('only on one page', 'find_text_in_document', { searchText: 'workflow', pageIndex: 1 }, true,
            r => (r.data.count === 2 && r.data.matches.every(m => m.pageName === '2')) || r.data);
        await t.check('only in one story', 'find_text_in_document', { searchText: 'workflow', itemId: S.c }, true, r => r.data.count === 2 || r.data);
        await t.check('master pages can be left out', 'find_text_in_document', { searchText: 'workflow', includeMasterPages: false }, true,
            r => (r.data.count === 5 && !r.data.matches.some(m => m.master)) || r.data);
        await t.check('maxResults limits the details, not the count', 'find_text_in_document', { searchText: 'workflow', maxResults: 1 }, true,
            r => (r.data.count === 6 && r.data.matches.length === 1 && r.data.truncated === true) || r.data);
        await t.check('the user\'s Find/Change options are restored', 'find_text_in_document', { searchText: 'workflow' }, true, async () => {
            const v = await t.exec('const o = app.findChangeTextOptions; return [o.includeMasterPages, o.includeHiddenLayers, String(app.findTextPreferences.findWhat)];');
            return JSON.stringify(v) === '[false,false,""]' || v;
        });

        await t.check('GREP replace with a group', 'find_replace_text', { findText: '(\\d+)mm', replaceText: '$1 mm', useRegex: true }, true,
            async (r) => (r.data.count === 2 && (await text(S.a)).includes('The gap is 12 mm and 5 mm.')) || r.data);
        await t.check('apply a character style without changing the text', 'find_replace_text', { findText: 'Alpha', applyCharacterStyle: 'C/Em' }, true, async () => {
            const v = await t.exec(`const s = app.activeDocument.pageItems.itemByID(${S.a}).getElements()[0].parentStory; return s.characters.item(1).appliedCharacterStyle.name + '|' + s.characters.item(0).contents + s.characters.item(1).contents;`);
            return v === 'Em|Al' || v;
        });
        await t.check('find by character style', 'find_text_in_document', { searchText: 'Alpha', characterStyle: 'Em' }, true, r => r.data.count === 1 || r.data);
        await t.check('replace only on one page', 'find_replace_text', { findText: 'workflow', replaceText: 'process', pageIndex: 1, includeMasterPages: false }, true, async (r) => {
            const c = await text(S.c); const a = await text(S.a);
            return (r.data.action === 'change' && c === 'Page two process and processs.' && a.startsWith('Alpha workflow')) || { r: r.data, c };
        });
        await t.check('delete matches with an empty replaceText', 'find_replace_text', { findText: ' filler', replaceText: '', itemId: S.a }, true,
            async () => !(await text(S.a)).includes(' filler') || 'still there');
        await t.check('find_text_in_document still replaces with replaceText', 'find_text_in_document', { searchText: 'Beta', replaceText: 'Gamma', itemId: S.a }, true,
            async () => (await text(S.a)).includes('Gamma Workflow two'));

        await t.check('find_replace_text needs something to change', 'find_replace_text', { findText: 'x' }, false);
        await t.check('invalid GREP gets a warning', 'find_text_in_document', { searchText: '(unclosed', useRegex: true }, true,
            r => (r.data.count === 0 && /GREP expression may be invalid/.test(r.data.warning || '')) || r.data);
        await t.check('valid InDesign GREP gets no warning', 'find_text_in_document', { searchText: '~"\\d+', useRegex: true }, true, r => !r.data.warning || r.data);
        await t.check('wholeWord with GREP is refused', 'find_text_in_document', { searchText: 'a', useRegex: true, wholeWord: true }, false);
        await t.check('pageIndex and itemId together are refused', 'find_text_in_document', { searchText: 'a', pageIndex: 0, itemId: S.a }, false);
        await t.check('unknown style filter', 'find_text_in_document', { searchText: 'a', paragraphStyle: 'Nope' }, false, r => r.text.includes('not found') || r.text);
        await t.check('itemId that is not a text frame', 'find_text_in_document', { searchText: 'a', itemId: 999999 }, false);
    },
};
