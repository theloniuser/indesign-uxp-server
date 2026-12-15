/**
 * Document tools whose parameters used to be ignored (B6): stories, hyperlinks,
 * sections, XML export, validation, cleanup and colour swatches.
 */
import { readFileSync, existsSync, unlinkSync } from 'node:fs';
import { makePng } from './harness.js';

export default {
    name: 'Document tools',
    async run(t) {
        const tiny = makePng(t.tmp, 'tiny.png', 30, 30);
        const doomed = makePng(t.tmp, 'doomed.png', 30, 30);
        const S = await t.newDocument(`
            doc.documentPreferences.facingPages = false;
            doc.documentPreferences.pagesPerDocument = 4;
            const p = (i) => doc.pages.item(i);
            const body = p(0).textFrames.add(); body.geometricBounds = [20, 20, 80, 180];
            body.contents = 'See the website and the website again. Write to us. Go to the appendix.\\rAppendix starts here.';
            const over = p(1).textFrames.add(); over.geometricBounds = [20, 20, 25, 60]; over.contents = 'overset '.repeat(80);
            const hiddenLayer = doc.layers.add({ name: 'Notes' });
            const note = p(1).textFrames.add(); note.geometricBounds = [100, 20, 120, 100]; note.contents = 'A hidden note'; note.itemLayer = hiddenLayer;
            hiddenLayer.visible = false;
            const pic = p(2).rectangles.add(); pic.geometricBounds = [20, 20, 120, 120]; pic.place(${JSON.stringify(tiny)}); pic.fit(require('indesign').FitOptions.CONTENT_TO_FRAME);
            const gone = p(2).rectangles.add(); gone.geometricBounds = [130, 20, 140, 30]; gone.place(${JSON.stringify(doomed)});
            const hiddenItem = p(3).rectangles.add(); hiddenItem.geometricBounds = [20, 20, 30, 30]; hiddenItem.visible = false;
            const base = doc.paragraphStyles.add({ name: 'Base used by child' });
            const child = doc.paragraphStyles.add({ name: 'Child' }); child.basedOn = base;
            body.paragraphs.item(0).applyParagraphStyle(child, true);
            doc.paragraphStyles.add({ name: 'Never used' });
            doc.characterStyles.add({ name: 'Link' });
            const c = doc.colors.add({ name: 'Unused colour' }); c.colorValue = [10, 20, 30, 0];
            // Added last: a new layer becomes the active one, where new items would go.
            doc.layers.add({ name: 'Empty layer' });
            return { body: body.id, over: over.id, note: note.id, hiddenItem: hiddenItem.id };
        `);
        unlinkSync(doomed); // its link is now missing

        await t.check('stories: overset included by default, hidden layer excluded', 'get_document_stories', {}, true, (r) => {
            const ids = r.data.stories.map(s => s.frames[0]);
            const over = r.data.stories.find(s => s.frames.includes(S.over));
            return (over && over.overset === true && !ids.includes(S.note)) || r.data;
        });
        await t.check('stories: without overset', 'get_document_stories', { includeOverset: false }, true, r => !r.data.stories.some(s => s.frames.includes(S.over)) || r.data);
        await t.check('stories: with hidden layers', 'get_document_stories', { includeHidden: true }, true, r => r.data.stories.some(s => s.frames.includes(S.note) && s.onHiddenLayer) || r.data);

        const links = () => t.exec(`const d = app.activeDocument; return Array.from({ length: d.hyperlinks.length }, (_, i) => { const h = d.hyperlinks.item(i); const dest = h.destination;
            let to = null; try { to = dest.destinationURL || (dest.destinationPage ? 'page ' + dest.destinationPage.name : null) || (dest.constructorName === 'HyperlinkTextDestination' ? 'text anchor' : null); } catch (e) {}
            return h.name + ' -> ' + to + ' [' + h.source.sourceText.contents + ']'; });`);
        await t.check('URL link on the first occurrence', 'create_document_hyperlink', { sourceText: 'website', destination: 'https://example.com' }, true,
            async (r) => (r.data.links.length === 1 && (await links()).includes('website -> https://example.com [website]')) || r.data);
        await t.check('all occurrences, with a character style, unique names', 'create_document_hyperlink',
            { sourceText: 'website', destination: 'https://example.org', allOccurrences: true, characterStyle: 'Link' }, true, async (r) => {
                const style = await t.exec(`const s = app.activeDocument.pageItems.itemByID(${S.body}).getElements()[0].parentStory; const i = String(s.contents).lastIndexOf('website'); return s.characters.item(i).appliedCharacterStyle.name;`);
                const names = r.data.links.map(l => l.name);
                // The first occurrence already has a link (previous check), so it is skipped.
                return (names.length === 1 && r.data.skipped.length === 1 && names[0] === 'website 2' && style === 'Link') || { r: r.data, style };
            });
        await t.check('EMAIL link gets mailto:', 'create_document_hyperlink', { sourceText: 'Write to us', linkType: 'EMAIL', destination: 'info@example.com' }, true,
            async () => (await links()).some(l => l.includes('mailto:info@example.com')));
        await t.check('PAGE link', 'create_document_hyperlink', { sourceText: 'Go to', linkType: 'PAGE', pageIndex: 3 }, true,
            async () => (await links()).some(l => l.includes('page 4')));
        await t.check('TEXT link to other text', 'create_document_hyperlink', { sourceText: 'the appendix', linkType: 'TEXT', destination: 'Appendix starts here' }, true,
            async () => (await links()).some(l => l.includes('text anchor [the appendix]')));
        await t.check('source text not found', 'create_document_hyperlink', { sourceText: 'nowhere', destination: 'https://x.y' }, false);
        await t.check('PAGE link without pageIndex', 'create_document_hyperlink', { sourceText: 'website', linkType: 'PAGE' }, false);

        const names = () => t.exec('const d = app.activeDocument; return Array.from({ length: d.pages.length }, (_, i) => d.pages.item(i).name);');
        await t.check('section restarting at V', 'create_document_section', { startPage: 2, startNumber: 5, numberingStyle: 'ROMAN_UPPER', sectionPrefix: 'A-' }, true,
            async () => { const n = await names(); return (n[2] === 'V' && n[3] === 'VI') || n; });
        await t.check('section on the same page is updated, not duplicated', 'create_document_section', { startPage: 2, startNumber: 1, numberingStyle: 'ARABIC' }, true,
            async (r) => { const n = await names(); return (r.data.action === 'updated' && n[2] === '1') || { r: r.data, n }; });

        await t.exec(`const d = app.activeDocument; d.xmlTags.add('Chapter'); const e = d.xmlElements.item(0).xmlElements.add('Chapter'); e.contents = 'Tagged text'; return 1;`);
        const xml = `${t.tmp}/structure.xml`;
        await t.check('export_document_xml writes the structure', 'export_document_xml', { filePath: xml }, true,
            () => (existsSync(xml) && readFileSync(xml, 'utf8').includes('<Chapter>Tagged text</Chapter>')) || 'not written');

        await t.check('validate_document finds the real problems', 'validate_document', {}, true, (r) => {
            const types = r.data.issues.map(i => i.type + ':' + i.problem);
            return (r.data.isValid === false && types.includes('link:LINK_MISSING') && types.includes('image:LOW_RESOLUTION') && types.includes('text:OVERSET')) || r.data.issues;
        });
        await t.check('validate_document checks can be turned off', 'validate_document', { checkLinks: false, checkImages: false, checkOverset: false }, true, r => r.data.issueCount === 0 || r.data);

        await t.check('cleanup dryRun lists without removing', 'cleanup_document', { removeUnusedStyles: true, removeUnusedColors: true, removeUnusedLayers: true, removeHiddenElements: true }, true, async (r) => {
            const w = r.data.wouldRemove;
            const still = await t.exec(`const d = app.activeDocument; return [d.paragraphStyles.itemByName('Never used').isValid, d.layers.itemByName('Empty layer').isValid];`);
            return (r.data.dryRun === true && w.paragraphStyles.includes('Never used') && !w.paragraphStyles.includes('Base used by child') && !w.paragraphStyles.includes('Child')
                && w.colors.includes('Unused colour') && w.layers.includes('Empty layer') && !w.layers.includes('Notes')
                && w.hiddenItems.some(i => i.itemId === S.hiddenItem) && !w.hiddenItems.some(i => i.itemId === S.note) && JSON.stringify(still) === '[true,true]') || { w, still };
        });
        await t.check('cleanup removes when dryRun is false', 'cleanup_document', { removeUnusedStyles: true, removeUnusedColors: true, removeUnusedLayers: true, removeHiddenElements: true, dryRun: false }, true, async () => {
            const v = await t.exec(`const d = app.activeDocument; return [d.paragraphStyles.itemByName('Never used').isValid, d.paragraphStyles.itemByName('Base used by child').isValid,
                d.colors.itemByName('Unused colour').isValid, d.layers.itemByName('Empty layer').isValid, d.layers.itemByName('Notes').isValid,
                d.pageItems.itemByID(${S.hiddenItem}).isValid, d.pageItems.itemByID(${S.note}).isValid];`);
            return JSON.stringify(v) === '[false,true,false,false,true,false,true]' || v;
        });
        await t.check('cleanup with nothing to do', 'cleanup_document', {}, false);

        await t.check('create_color_swatch SPOT', 'create_color_swatch', { name: 'Spot Orange', colorType: 'SPOT', red: 255, green: 128, blue: 0 }, true, r => r.data.type === 'SPOT' || r.data);
        await t.check('create_color_swatch: name already used', 'create_color_swatch', { name: 'Spot Orange', red: 0, green: 0, blue: 0 }, false);
    },
};
