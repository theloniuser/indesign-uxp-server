/**
 * Table of contents: list TOC styles, create a TOC on a page, update it in place
 * after headings change, and the errors for missing or ambiguous styles.
 */
export default {
    name: 'Table of contents',
    async run(t) {
        const S = await t.newDocument(`
            const ind = require('indesign');
            doc.documentPreferences.facingPages = true;
            doc.documentPreferences.pagesPerDocument = 4;
            doc.viewPreferences.horizontalMeasurementUnits = ind.MeasurementUnits.MILLIMETERS;
            doc.viewPreferences.verticalMeasurementUnits = ind.MeasurementUnits.MILLIMETERS;
            const h1 = doc.paragraphStyles.add({ name: 'H1' });
            const h2 = doc.paragraphStyles.add({ name: 'H2' });
            const entry = doc.paragraphStyles.add({ name: 'TOC entry' });
            for (let i = 1; i < 4; i++) {
                const f = doc.pages.item(i).textFrames.add(); f.geometricBounds = [30, 30, 80, 150];
                f.contents = 'Chapter part ' + i + '\\rSub ' + i + '\\rBody';
                f.paragraphs.item(0).applyParagraphStyle(h1, true);
                f.paragraphs.item(1).applyParagraphStyle(h2, true);
                if (i === 2) var second = f.id;
            }
            const ts = doc.tocStyles.add({ name: 'Chapter' }); ts.title = 'Contents';
            ts.tocStyleEntries.add({ name: 'H1' }).formatStyle = entry;
            const e2 = ts.tocStyleEntries.add({ name: 'H2' }); e2.level = 2;
            const m = doc.pages.item(0).marginPreferences;
            return { second, margins: [m.top, m.left, m.bottom, m.right] };
        `);

        await t.check('list_toc_styles shows the style and no TOC yet', 'list_toc_styles', {}, true, (r) => {
            const ch = r.data.tocStyles.find(s => s.name === 'Chapter');
            return (ch && ch.title === 'Contents' && ch.entries.map(e => e.paragraphStyle + ':' + e.level).join() === 'H1:1,H2:2' && ch.entries[0].formatStyle === 'TOC entry'
                && r.data.tocStyles[0].isDefault && r.data.existingTocs.length === 0) || r.data;
        });
        await t.check('update_toc without a TOC asks for a page', 'update_toc', {}, false, r => r.text.includes('pageIndex') || r.text);
        let toc;
        await t.check('update_toc creates the TOC inside the margins of page 1', 'update_toc', { pageIndex: 0 }, true, (r) => {
            toc = r.data.toc; const b = toc.frames[0].geometricBoundsMm; const [top] = S.margins;
            return (r.data.action === 'created' && toc.frames[0].page === '1' && Math.abs(b[0] - top) < 0.1
                && toc.entries === 7 && toc.preview[0] === 'Contents' && toc.preview.some(l => l.startsWith('Chapter part 2'))) || r.data;
        });
        // Rename a heading and add one: the TOC is regenerated in the same frame.
        await t.exec(`const f = app.activeDocument.pageItems.itemByID(${S.second}).getElements()[0];
            f.paragraphs.item(0).contents = 'Renamed part\\r';
            f.insertionPoints.item(-1).contents = '\\rExtra heading'; f.paragraphs.item(-1).applyParagraphStyle(app.activeDocument.paragraphStyles.itemByName('H1'), true); return true;`);
        await t.check('update_toc updates the existing TOC in place', 'update_toc', {}, true, (r) => {
            const n = r.data.toc;
            return (r.data.action === 'updated' && n.storyId === toc.storyId && n.frames[0].itemId === toc.frames[0].itemId
                && n.entries === 8 && n.preview.some(l => l.startsWith('Renamed part')) && !n.preview.some(l => l.startsWith('Chapter part 2'))) || r.data;
        });
        await t.check('update_toc createNew in a given box', 'update_toc', { tocStyle: 'Chapter', createNew: true, pageIndex: 2, x: 20, y: 150, width: 100, height: 80 }, true, (r) => {
            const b = r.data.toc.frames[0].geometricBoundsMm;
            // Reported bounds are in ruler (spread) coordinates; the page and the size are what matter here.
            return (r.data.action === 'created' && r.data.toc.frames[0].page === '3' && Math.abs(b[0] - 150) < 0.1 && Math.abs(b[3] - b[1] - 100) < 0.1 && Math.abs(b[2] - b[0] - 80) < 0.1) || r.data;
        });
        await t.check('list_toc_styles now shows both TOCs', 'list_toc_styles', {}, true, r => r.data.existingTocs.length === 2 || r.data);
        await t.check('unknown TOC style lists the styles', 'update_toc', { tocStyle: 'Nope' }, false, r => r.text.includes('Chapter') || r.text);
        await t.exec(`app.activeDocument.tocStyles.add({ name: 'Empty' }); return true;`);
        await t.check('with two TOC styles the name is required', 'update_toc', {}, false, r => r.text.includes('Several TOC styles') || r.text);
        await t.check('a TOC style without entries is refused', 'update_toc', { tocStyle: 'Empty' }, false, r => r.text.includes('no entries') || r.text);
        await t.check('partial box is refused', 'update_toc', { tocStyle: 'Chapter', createNew: true, pageIndex: 0, x: 10 }, false);
    },
};
