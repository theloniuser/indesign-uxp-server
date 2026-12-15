/**
 * Issue #6: created items have no stroke unless asked for, weights accept units,
 * and a weight alone never makes a stroke appear. The test document's default
 * stroke is 1 pt Black, so an inherited stroke shows up.
 */
import { makePng } from './harness.js';

export default {
    name: 'Strokes (issue #6)',
    async run(t) {
        const img = makePng(t.tmp, 'square.png', 100, 100);
        const S = await t.newDocument(`
            const black = doc.swatches.itemByName('Black');
            doc.pageItemDefaults.strokeColor = black;
            doc.pageItemDefaults.strokeWeight = 1;
            const tfStyle = doc.pageItemDefaults.appliedTextObjectStyle;
            tfStyle.strokeColor = black; tfStyle.strokeWeight = 1;
            const os = doc.objectStyles.add({ name: 'Thick Frame' }); os.strokeColor = black; os.strokeWeight = 3;
            const plain = doc.pages.item(0).rectangles.add(); plain.geometricBounds = [230, 20, 250, 60];
            plain.strokeColor = doc.swatches.itemByName('None');
            return { master: doc.masterSpreads.item(0).name, plain: plain.id };
        `);
        const newest = (coll) => `(() => { const a = app.activeDocument.pages.item(0).${coll}; let b = a.item(0); for (let i = 0; i < a.length; i++) if (a.item(i).id > b.id) b = a.item(i); return b; })()`;
        const stroke = (expr) => t.exec(`const it = ${expr}; return { c: it.strokeColor ? it.strokeColor.name : null, w: Math.round(it.strokeWeight * 1000) / 1000 };`);
        const byId = (id) => `app.activeDocument.pageItems.itemByID(${id}).getElements()[0]`;
        const onMaster = (id) => `app.activeDocument.masterSpreads.item(0).pageItems.itemByID(${id}).getElements()[0]`;
        const none = async (expr) => { const s = await stroke(expr); return s.c === 'None' || s; };
        const box = { x: 20, y: 20, width: 30, height: 20, pageIndex: 0 };

        await t.check('create_rectangle: no stroke despite the Black default', 'create_rectangle', box, true, () => none(newest('rectangles')));
        await t.check('create_rectangle: colour + weight with units', 'create_rectangle', { ...box, y: 50, strokeColor: '#FF0000', strokeWidth: '0.5mm' }, true,
            async () => { const s = await stroke(newest('rectangles')); return (s.c === 'Hex FF0000' && s.w === 1.417) || s; });
        const count = await t.exec('return app.activeDocument.pages.item(0).rectangles.length;');
        await t.check('create_rectangle: unknown stroke colour fails and creates nothing', 'create_rectangle', { ...box, strokeColor: 'Nope' }, false,
            async () => (await t.exec('return app.activeDocument.pages.item(0).rectangles.length;')) === count);
        await t.check('create_rectangle: invalid weight', 'create_rectangle', { ...box, strokeColor: 'Black', strokeWidth: 'thick' }, false);
        await t.check('create_rectangle: strokeColor None', 'create_rectangle', { ...box, y: 80, strokeColor: 'None', strokeWidth: 4 }, true, () => none(newest('rectangles')));
        await t.check('create_ellipse: no stroke', 'create_ellipse', { ...box, x: 60 }, true, () => none(newest('ovals')));
        await t.check('create_polygon: no stroke', 'create_polygon', { ...box, x: 100 }, true, () => none(newest('polygons')));
        await t.check('create_text_frame: no stroke despite a stroked frame style', 'create_text_frame', { ...box, x: 140, content: 'Hi' }, true, () => none(newest('textFrames')));
        await t.check('create_table: frame without stroke', 'create_table', { rows: 2, columns: 2, x: 20, y: 150, width: 80, height: 30, pageIndex: 0 }, true, () => none(newest('textFrames')));
        await t.check('place_image: frame without stroke', 'place_image', { filePath: img, x: 110, y: 150, width: 60, height: 30, pageIndex: 0 }, true, () => none(newest('rectangles')));
        await t.check('place_image: an object style stroke still applies', 'place_image', { filePath: img, x: 110, y: 190, width: 60, height: 30, pageIndex: 0, applyObjectStyle: 'Thick Frame' }, true,
            async () => { const s = await stroke(newest('rectangles')); return (s.c === 'Black' && s.w === 3) || s; });
        await t.check('set_page_background: no stroke', 'set_page_background', { pageIndex: 0, backgroundColor: '#EEEEEE' }, true, () => none(newest('rectangles')));
        await t.check('create_master_rectangle: no stroke by default', 'create_master_rectangle', { masterName: S.master, x: 10, y: 10, width: 20, height: 20 }, true, (r) => none(onMaster(r.data.id)));
        await t.check('create_master_text_frame: no stroke', 'create_master_text_frame', { masterName: S.master, content: 'M', x: 40, y: 10, width: 30, height: 20 }, true, (r) => none(onMaster(r.data.id)));
        await t.check('create_object_style: None stroke', 'create_object_style', { name: 'No Stroke', strokeColor: 'None' }, true,
            async () => (await t.exec(`return app.activeDocument.objectStyles.itemByName('No Stroke').strokeColor.name;`)) === 'None');

        await t.check('weight alone on an item without stroke is refused', 'set_page_item_properties', { itemId: S.plain, strokeWeight: 2 }, false, () => none(byId(S.plain)));
        await t.check('colour + weight with units', 'set_page_item_properties', { itemId: S.plain, strokeColor: 'Black', strokeWeight: '0.5pt' }, true,
            async () => { const s = await stroke(byId(S.plain)); return (s.c === 'Black' && s.w === 0.5) || s; });
        await t.check('weight alone on a stroked item', 'set_page_item_properties', { itemId: S.plain, strokeWeight: 3 }, true,
            async () => { const s = await stroke(byId(S.plain)); return s.w === 3 || s; });
        await t.check('strokeColor None removes the stroke', 'set_page_item_properties', { itemId: S.plain, strokeColor: 'None' }, true, () => none(byId(S.plain)));
    },
};
