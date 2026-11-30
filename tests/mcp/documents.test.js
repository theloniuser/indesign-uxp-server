/**
 * Issue #5 and exports: page summary, saving, image and PDF export with page
 * positions, and PDF presets in any InDesign language. The test document has
 * 6 pages of different widths (101-106 mm) and a section that starts at page 10,
 * so a wrong page or a section number mix-up shows in the output.
 */
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { pdfPageWidthsMm } from './harness.js';

export default {
    name: 'Documents and exports (issue #5)',
    async run(t) {
        const S = await t.newDocument(`
            const ind = require('indesign');
            doc.documentPreferences.facingPages = false;
            doc.documentPreferences.pagesPerDocument = 6;
            doc.viewPreferences.horizontalMeasurementUnits = ind.MeasurementUnits.MILLIMETERS;
            doc.viewPreferences.verticalMeasurementUnits = ind.MeasurementUnits.MILLIMETERS;
            for (let i = 0; i < 6; i++) {
                const p = doc.pages.item(i);
                p.resize(ind.CoordinateSpaces.INNER_COORDINATES, ind.AnchorPoint.TOP_LEFT_ANCHOR, ind.ResizeMethods.REPLACING_CURRENT_DIMENSIONS_WITH, [(101 + i) * 2.834645669, 150 * 2.834645669]);
                const f = p.textFrames.add(); f.geometricBounds = [10, 10, 40, 80]; f.contents = 'Page position ' + (i + 1);
            }
            const g1 = doc.pages.item(3).textFrames.add(); g1.geometricBounds = [50, 10, 60, 50]; g1.contents = 'grouped';
            const r1 = doc.pages.item(3).rectangles.add(); r1.geometricBounds = [70, 10, 80, 50];
            doc.pages.item(3).groups.add([g1, r1]);
            const sec = doc.sections.add(doc.pages.item(2)); sec.continueNumbering = false; sec.pageNumberStart = 10;
            return { names: Array.from({ length: 6 }, (_, i) => doc.pages.item(i).name) };
        `);
        const dir = t.tmp;

        await t.check('get_page_content_summary without pageIndex', 'get_page_content_summary', {}, true, r => r.data.pageName === S.names[0] || r.data);
        await t.check('get_page_content_summary lists text, also in groups', 'get_page_content_summary', { pageIndex: 3 }, true,
            r => (r.data.pageName === '11' && r.text.includes('Page position 4') && r.text.includes('grouped')) || r.data);
        await t.check('get_page_content_summary out of range', 'get_page_content_summary', { pageIndex: 6 }, false);

        const indd = `${dir}/saved test.indd`;
        await t.check('save_document to a new path', 'save_document', { filePath: indd }, true, () => (existsSync(indd) && statSync(indd).size > 0) || 'no file');
        // Saving renames the document: follow it, so the harness keeps checking the right one.
        t.docs.push('saved test.indd'); t.activeDoc = 'saved test.indd';
        await t.check('save_document again without a path', 'save_document', {}, true);

        await t.check('export_images positions 2 and 5', 'export_images', { outputPath: dir, format: 'PNG', resolution: 36, pages: '2,5' }, true,
            () => { const f = readdirSync(dir).filter(n => n.endsWith('.png')).sort(); return f.join() === 'page_2.png,page_5.png' || f; });

        const pdf = (name) => `${dir}/${name}.pdf`;
        const widths = (name) => pdfPageWidthsMm(readFileSync(pdf(name)));
        await t.check('export_pdf all pages', 'export_pdf', { filePath: pdf('all'), quality: 'SCREEN' }, true,
            () => { const w = widths('all'); return w.join() === '101,102,103,104,105,106' || w; });
        await t.check('export_pdf pages are positions, not section numbers', 'export_pdf', { filePath: pdf('pos'), quality: 'SCREEN', pages: '2,4-5' }, true,
            () => { const w = widths('pos'); return w.join() === '102,104,105' || w; });
        await t.check('export_pdf the last page', 'export_pdf', { filePath: pdf('one'), quality: 'SCREEN', pages: '6' }, true,
            () => { const w = widths('one'); return w.join() === '106' || w; });
        for (const q of ['PRINT', 'PRESS']) {
            await t.check(`export_pdf finds the ${q} preset in any language`, 'export_pdf', { filePath: pdf(q), quality: q, pages: '1' }, true,
                () => { const w = widths(q); return w.join() === '101' || w; });
        }
        const presetName = await t.exec(`return app.pdfExportPresets.item(app.pdfExportPresets.length - 1).name;`);
        await t.check('export_pdf with a preset name', 'export_pdf', { filePath: pdf('named'), preset: presetName, pages: '3' }, true,
            () => { const w = widths('named'); return w.join() === '103' || w; });
        await t.check('export_pdf unknown preset lists the available ones', 'export_pdf', { filePath: pdf('x'), preset: 'Nope' }, false, r => r.text.includes('Available') || r.text);
        await t.check('export_pdf page out of range fails before exporting', 'export_pdf', { filePath: pdf('bad'), quality: 'SCREEN', pages: '9' }, false,
            r => (r.text.includes('out of range') && !existsSync(pdf('bad'))) || r.text);
        await t.check('export_pdf malformed range', 'export_pdf', { filePath: pdf('bad2'), quality: 'SCREEN', pages: '2;app.quit()' }, false,
            r => r.text.includes('Invalid page range') || r.text);
    },
};
