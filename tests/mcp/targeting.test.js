/**
 * Content and page-item tools reach any page and items inside groups, by
 * pageIndex + index or by itemId; indexes are validated; page-item tools use mm.
 */
import { makePng } from './harness.js';

export default {
    name: 'Targeting pages and items',
    async run(t) {
        const img = makePng(t.tmp, 'square.png', 300, 300);
        const S = await t.newDocument(`
            const ind = require('indesign');
            doc.documentPreferences.pagesPerDocument = 3;
            doc.documentPreferences.facingPages = false;
            // Built in mm, then switched to inches so a unit mistake in a tool shows up.
            doc.viewPreferences.horizontalMeasurementUnits = ind.MeasurementUnits.MILLIMETERS;
            doc.viewPreferences.verticalMeasurementUnits = ind.MeasurementUnits.MILLIMETERS;
            const mk = (page, b, s) => { const f = page.textFrames.add(); f.geometricBounds = b; f.contents = s; return f; };
            const p2 = doc.pages.item(1), p3 = doc.pages.item(2);
            mk(doc.pages.item(0), [20, 20, 40, 100], 'page one');
            const a = mk(p2, [20, 20, 40, 100], 'page two A');
            const b = mk(p2, [50, 20, 120, 150], 'x');
            b.insertionPoints.item(-1).tables.add({ bodyRowCount: 2, columnCount: 2 });
            b.insertionPoints.item(-1).contents = '\\r';
            b.insertionPoints.item(-1).tables.add({ bodyRowCount: 2, columnCount: 2 });
            const r = p2.rectangles.add(); r.geometricBounds = [130, 20, 180, 100];
            const g1 = mk(p3, [20, 20, 40, 100], 'grouped text');
            const g2 = p3.rectangles.add(); g2.geometricBounds = [50, 20, 60, 30];
            const grp = p3.groups.add([g1, g2]);
            const pic = p3.rectangles.add(); pic.geometricBounds = [100, 20, 160, 120];
            pic.place(${JSON.stringify(img)});
            doc.paragraphStyles.add({ name: 'T Para' });
            doc.characterStyles.add({ name: 'T Char' });
            doc.objectStyles.add({ name: 'T Obj' });
            const c = doc.colors.add({ name: 'T Red' }); c.colorValue = [0, 100, 100, 0];
            doc.viewPreferences.horizontalMeasurementUnits = ind.MeasurementUnits.INCHES;
            doc.viewPreferences.verticalMeasurementUnits = ind.MeasurementUnits.INCHES;
            return { a: a.id, b: b.id, r: r.id, g1: g1.id, g2: g2.id, grp: grp.id, pic: pic.id, img: pic.allGraphics[0].id };
        `);
        const get = (id, expr) => t.exec(`const it = app.activeDocument.pageItems.itemByID(${id}).getElements()[0]; return ${expr};`);
        const boundsMm = (id) => t.exec(`const d = app.activeDocument; const vp = d.viewPreferences; const ind = require('indesign');
            const h = vp.horizontalMeasurementUnits, v = vp.verticalMeasurementUnits;
            vp.horizontalMeasurementUnits = ind.MeasurementUnits.MILLIMETERS; vp.verticalMeasurementUnits = ind.MeasurementUnits.MILLIMETERS;
            const b = d.pageItems.itemByID(${id}).getElements()[0].geometricBounds.map(n => Math.round(n * 100) / 100);
            vp.horizontalMeasurementUnits = h; vp.verticalMeasurementUnits = v; return b;`);
        const near = (a, b) => Math.abs(a - b) < 0.05;

        // Content tools (frame indexes are in stacking order, frontmost first: index 1 is frame A).
        await t.check('edit_text_frame on page 2 by index', 'edit_text_frame', { pageIndex: 1, frameIndex: 1, content: 'edited p2' }, true,
            async (r) => (r.text.includes(String(S.a)) && await get(S.a, 'it.contents') === 'edited p2') || r.text);
        await t.check('edit_text_frame by itemId inside a group', 'edit_text_frame', { itemId: S.g1, content: 'edited in group' }, true,
            async () => (await get(S.g1, 'it.contents')) === 'edited in group');
        await t.check('edit_text_frame without target still uses page 1', 'edit_text_frame', { content: 'p1 default' }, true);
        await t.check('apply_paragraph_style on page 2', 'apply_paragraph_style', { styleName: 'T Para', pageIndex: 1, frameIndex: 1 }, true,
            async () => (await get(S.a, 'it.paragraphs.item(0).appliedParagraphStyle.name')) === 'T Para');
        await t.check('apply_character_style by itemId', 'apply_character_style', { styleName: 'T Char', itemId: S.g1, startIndex: 0, endIndex: 5 }, true,
            async () => (await get(S.g1, 'it.characters.item(2).appliedCharacterStyle.name')) === 'T Char');
        await t.check('apply_color rectangle by itemId', 'apply_color', { colorName: 'T Red', targetType: 'rectangle', itemId: S.r }, true,
            async () => (await get(S.r, 'it.fillColor.name')) === 'T Red');
        await t.check('apply_object_style text frame by itemId', 'apply_object_style', { styleName: 'T Obj', itemType: 'textFrame', itemId: S.g1 }, true,
            async () => (await get(S.g1, 'it.appliedObjectStyle.name')) === 'T Obj');
        await t.check('populate_table: second table of a frame on page 2', 'populate_table', { pageIndex: 1, tableIndex: 1, data: [['a', 'b'], ['c', 'd']] }, true,
            async () => (await get(S.b, 'it.tables.item(1).rows.item(1).cells.item(1).contents + "|" + it.tables.item(0).cells.item(0).contents')) === 'd|');
        await t.check('populate_table by itemId', 'populate_table', { itemId: S.b, data: [['z']] }, true,
            async () => (await get(S.b, 'it.tables.item(0).cells.item(0).contents')) === 'z');
        await t.check('get_image_info by frame itemId', 'get_image_info', { itemId: S.pic }, true, r => r.text.includes(`itemId ${S.img}`) || r.text);
        await t.check('get_image_info on page 3 by index', 'get_image_info', { pageIndex: 2, itemIndex: 0 }, true, r => r.text.includes('square.png') || r.text);

        // Errors
        await t.check('pageIndex out of range', 'edit_text_frame', { pageIndex: 9, content: 'x' }, false);
        await t.check('frameIndex out of range', 'apply_paragraph_style', { styleName: 'T Para', pageIndex: 1, frameIndex: 7 }, false);
        await t.check('unknown itemId', 'apply_color', { colorName: 'T Red', itemId: 987654 }, false);
        await t.check('itemId of the wrong kind', 'apply_paragraph_style', { styleName: 'T Para', itemId: S.r }, false, r => r.text.includes('Rectangle') || r.text);
        await t.check('code in pageIndex is rejected, not run', 'edit_text_frame', { pageIndex: '0; app.quit()', content: 'x' }, false);
        await t.check('get_image_info on an empty frame', 'get_image_info', { itemId: S.r }, false);

        // Page-item tools
        await t.check('list_page_items includes grouped items', 'list_page_items', { pageIndex: 2 }, true, (r) => {
            const it = r.data.items.find(i => i.itemId === S.g1);
            return (it && it.type === 'TextFrame' && it.parentId === S.grp && near(it.geometricBoundsMm[0], 20)) || r.data;
        });
        await t.check('get_page_item_info by itemId', 'get_page_item_info', { itemId: S.g1 }, true,
            r => (r.data.parentType === 'Group' && r.data.pageName === '3') || r.data);
        await t.check('move_page_item takes mm on an inches document', 'move_page_item', { itemId: S.r, x: 100, y: 120 }, true, async () => {
            const b = await boundsMm(S.r); return (near(b[0], 120) && near(b[1], 100) && near(b[2], 170) && near(b[3], 180)) || b;
        });
        await t.check('resize_page_item takes mm', 'resize_page_item', { itemId: S.r, width: 30, height: 10, anchorPoint: 'TOP_LEFT_ANCHOR' }, true, async () => {
            const b = await boundsMm(S.r); return (near(b[0], 120) && near(b[1], 100) && near(b[2], 130) && near(b[3], 130)) || b;
        });
        let dup;
        await t.check('duplicate_page_item takes mm', 'duplicate_page_item', { itemId: S.r, x: 10, y: 200 }, true, async (r) => {
            dup = r.data.itemId; const b = await boundsMm(dup); return (near(b[0], 200) && near(b[1], 10)) || b;
        });
        await t.check('select_page_item by itemId', 'select_page_item', { itemId: dup }, true,
            async () => (await t.exec('const s = app.activeDocument.selection; return s.length === 1 ? s[0].id : -1;')) === dup);
        await t.check('select_page_item REMOVE_FROM', 'select_page_item', { itemId: dup, existingSelection: 'REMOVE_FROM' }, true,
            async () => (await t.exec('return app.activeDocument.selection.length;')) === 0);
        await t.check('set_page_item_properties: locked on a grouped item explains why', 'set_page_item_properties', { itemId: S.g2, locked: true }, false,
            r => r.text.includes('lock the group') || r.text);
        await t.check('set_page_item_properties: lock and unlock the group', 'set_page_item_properties', { itemId: S.grp, locked: true }, true,
            async () => (await get(S.grp, 'it.locked')) === true);
        await t.check('set_page_item_properties: unlock', 'set_page_item_properties', { itemId: S.grp, locked: false }, true);
        await t.check('set_page_item_properties: unknown fill colour', 'set_page_item_properties', { itemId: S.r, fillColor: 'Nope' }, false);
        await t.check('delete_page_item by itemId', 'delete_page_item', { itemId: dup }, true,
            async () => (await t.exec(`return app.activeDocument.pageItems.itemByID(${dup}).isValid;`)) === false);
        await t.check('page-item tool without a target', 'delete_page_item', {}, false, r => r.text.includes('Give itemId') || r.text);
    },
};
