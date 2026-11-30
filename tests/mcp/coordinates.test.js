/**
 * Coordinates are measured from the page, also on the right-hand page of a facing
 * spread (where the default spread ruler origin starts at the left page), and in mm
 * whatever the document units. Reported bounds are relative to the item's page.
 */
import { makePng } from './harness.js';

export default {
    name: 'Page coordinates on facing spreads',
    async run(t) {
        const img = makePng(t.tmp, 'dot.png', 60, 60);
        const S = await t.newDocument(`
            const ind = require('indesign');
            doc.documentPreferences.facingPages = true;
            doc.documentPreferences.pagesPerDocument = 3; // spread 2 = pages 2 (left) + 3 (right)
            doc.viewPreferences.rulerOrigin = ind.RulerOrigin.SPREAD_ORIGIN;
            doc.viewPreferences.horizontalMeasurementUnits = ind.MeasurementUnits.INCHES;
            doc.viewPreferences.verticalMeasurementUnits = ind.MeasurementUnits.INCHES;
            return { master: doc.masterSpreads.item(0).name };
        `);
        // Bounds of an item in mm from the top-left of its page, and the page name.
        const where = (expr) => t.exec(`const d = app.activeDocument; const it = ${expr}; const vp = d.viewPreferences; const ind = require('indesign');
            const h = vp.horizontalMeasurementUnits, v = vp.verticalMeasurementUnits;
            vp.horizontalMeasurementUnits = ind.MeasurementUnits.MILLIMETERS; vp.verticalMeasurementUnits = ind.MeasurementUnits.MILLIMETERS;
            const b = it.geometricBounds, p = it.parentPage, o = p.bounds;
            const r = { page: p.name, b: [b[0] - o[0], b[1] - o[1], b[2] - o[0], b[3] - o[1]].map(n => Math.round(n * 10) / 10) };
            vp.horizontalMeasurementUnits = h; vp.verticalMeasurementUnits = v; return r;`);
        const newest = (coll, page = 2) => `(() => { const a = app.activeDocument.pages.item(${page}).${coll}; let b = a.item(0); for (let i = 0; i < a.length; i++) if (a.item(i).id > b.id) b = a.item(i); return b; })()`;
        const at = (exp) => async () => { const w = await where(exp.expr); return (w.page === exp.page && w.b.join() === exp.b.join()) || w; };
        const box = { pageIndex: 2, x: 20, y: 30, width: 40, height: 10 };
        const onP3 = (coll) => at({ expr: newest(coll), page: '3', b: [30, 20, 40, 60] });

        await t.check('create_rectangle on the right-hand page', 'create_rectangle', box, true, onP3('rectangles'));
        await t.check('create_ellipse on the right-hand page', 'create_ellipse', box, true, onP3('ovals'));
        await t.check('create_polygon on the right-hand page', 'create_polygon', box, true, onP3('polygons'));
        await t.check('create_text_frame on the right-hand page', 'create_text_frame', { ...box, content: 'Right page' }, true, onP3('textFrames'));
        await t.check('create_table on the right-hand page', 'create_table', { ...box, y: 50, rows: 2, columns: 2 }, true,
            at({ expr: newest('textFrames'), page: '3', b: [50, 20, 60, 60] }));
        await t.check('place_image on the right-hand page', 'place_image', { ...box, y: 70, filePath: img }, true,
            at({ expr: newest('rectangles'), page: '3', b: [70, 20, 80, 60] }));
        await t.check('place_file_on_page: mm from the page, on an inches document', 'place_file_on_page', { pageIndex: 2, filePath: img, x: 20, y: 100 }, true, async () => {
            const w = await where(newest('rectangles')); return (w.page === '3' && w.b[0] === 100 && w.b[1] === 20) || w;
        });
        await t.exec(`const d = app.activeDocument; d.xmlTags.add('Note'); const el = d.xmlElements.item(0).xmlElements.add('Note'); el.contents = 'Text from XML'; return el.contents;`);
        await t.check('place_xml_on_page places a nested element on the right-hand page', 'place_xml_on_page', { pageIndex: 2, xmlElementName: 'Note', x: 20, y: 120 }, true, async () => {
            const w = await where(newest('textFrames'));
            const text = await t.exec(`return String(${newest('textFrames')}.contents);`);
            return (w.page === '3' && w.b[0] === 120 && w.b[1] === 20 && text === 'Text from XML') || { w, text };
        });
        await t.check('place_xml_on_page: unknown tag', 'place_xml_on_page', { pageIndex: 2, xmlElementName: 'Nope' }, false);
        await t.check('set_page_background covers its own page', 'set_page_background', { pageIndex: 2, backgroundColor: '#EEEEEE' }, true, async () => {
            const w = await where(`app.activeDocument.pages.item(2).rectangles.item(app.activeDocument.pages.item(2).rectangles.length - 1)`);
            const size = await t.exec(`const d = app.activeDocument; const vp = d.viewPreferences; const ind = require('indesign'); vp.horizontalMeasurementUnits = ind.MeasurementUnits.MILLIMETERS; vp.verticalMeasurementUnits = ind.MeasurementUnits.MILLIMETERS;
                const b = d.pages.item(2).bounds; return [Math.round(b[2] - b[0]), Math.round(b[3] - b[1])];`);
            return (w.page === '3' && w.b[0] === 0 && w.b[1] === 0 && Math.round(w.b[2]) === size[0] && Math.round(w.b[3]) === size[1]) || { w, size };
        });
        await t.check('create_master_rectangle on the right master page', 'create_master_rectangle', { masterName: S.master, masterPageIndex: 1, x: 10, y: 15, width: 20, height: 5 }, true,
            r => (JSON.stringify(r.data.geometricBoundsMm) === '[15,10,20,30]') || r.data);
        await t.check('create_master_text_frame: masterPageIndex out of range', 'create_master_text_frame', { masterName: S.master, masterPageIndex: 5, content: 'x', x: 0, y: 0, width: 10, height: 10 }, false);

        const rectId = await t.exec(`return ${newest('rectangles')}.id;`);
        await t.check('move_page_item: x/y from the item\'s own page', 'move_page_item', { itemId: rectId, x: 50, y: 60 }, true,
            async (r) => (JSON.stringify(r.data.geometricBoundsMm.slice(0, 2)) === '[60,50]' && r.data.pageName === '3') || r.data);
        await t.check('duplicate_page_item: copy placed from the original\'s page', 'duplicate_page_item', { itemId: rectId, x: 5, y: 200 }, true,
            r => (r.data.pageName === '3' && JSON.stringify(r.data.geometricBoundsMm.slice(0, 2)) === '[200,5]') || r.data);
        await t.check('list_page_items reports bounds from the page', 'list_page_items', { pageIndex: 2 }, true, (r) => {
            const it = r.data.items.find(i => i.itemId === rectId); return (it && JSON.stringify(it.geometricBoundsMm.slice(0, 2)) === '[60,50]') || r.data;
        });
        await t.check('get_spread_info reports item bounds from their page', 'get_spread_info', { pageIndex: 2 }, true, (r) => {
            const it = r.data.topLevelItems.find(i => i.itemId === rectId); return (it && it.page === '3' && it.geometricBoundsMm[1] === 50) || r.data;
        });
    },
};
