/**
 * Parameters that used to be declared but ignored: place_image fitting, scale
 * and embedding; grid settings; master spread, text frame, rectangle and guides.
 */
import { makePng } from './harness.js';

export default {
    name: 'Tool parameters',
    async run(t) {
        // 300 x 300 px square in a 100 x 40 mm frame: fitting modes give different results.
        const img = makePng(t.tmp, 'square.png', 300, 300);
        const S = await t.newDocument(`
            const ind = require('indesign');
            doc.viewPreferences.horizontalMeasurementUnits = ind.MeasurementUnits.MILLIMETERS;
            doc.viewPreferences.verticalMeasurementUnits = ind.MeasurementUnits.MILLIMETERS;
            doc.objectStyleGroups.add({ name: 'Frames' }).objectStyles.add({ name: 'Photo' });
            doc.layers.add({ name: 'Guides' });
            return { master: doc.masterSpreads.item(0).name };
        `);
        const lastImage = () => t.exec(`const d = app.activeDocument; const a = d.pages.item(0).rectangles; let r = a.item(0);
            for (let i = 0; i < a.length; i++) if (a.item(i).id > r.id) r = a.item(i);
            const g = r.allGraphics[0]; const rd = (n) => Math.round(n * 10) / 10;
            return { frame: r.geometricBounds.map(rd), img: g.geometricBounds.map(rd), scale: [rd(g.horizontalScale), rd(g.verticalScale)], link: String(g.itemLink.status), style: r.appliedObjectStyle.name };`);
        const place = { filePath: img, x: 20, y: 20, width: 100, height: 40, pageIndex: 0 };

        await t.check('place_image fits proportionally by default', 'place_image', place, true, async () => {
            const i = await lastImage();
            return (i.frame.join() === '20,20,60,120' && i.img[0] >= 19.9 && i.img[2] <= 60.1 && i.img[1] >= 19.9 && i.img[3] <= 120.1) || i;
        });
        await t.check('place_image FILL_FRAME covers the frame', 'place_image', { ...place, fitMode: 'FILL_FRAME' }, true, async () => {
            const i = await lastImage(); return (i.img[0] <= 20.1 && i.img[2] >= 59.9 && i.img[1] <= 20.1 && i.img[3] >= 119.9) || i;
        });
        await t.check('place_image FIT_FRAME resizes the frame', 'place_image', { ...place, fitMode: 'FIT_FRAME' }, true, async () => {
            const i = await lastImage(); return (i.frame.join() === i.img.join() && i.scale.join() === '100,100') || i;
        });
        await t.check('place_image NONE keeps 100%', 'place_image', { ...place, fitMode: 'NONE' }, true, async () => {
            const i = await lastImage(); return (i.scale.join() === '100,100' && i.frame.join() === '20,20,60,120') || i;
        });
        await t.check('place_image scale + FIT_FRAME', 'place_image', { ...place, scale: 25, fitMode: 'FIT_FRAME' }, true, async () => {
            const i = await lastImage(); return (i.scale.join() === '25,25' && i.frame.join() === i.img.join()) || i;
        });
        await t.check('place_image embedded, grouped object style', 'place_image', { ...place, linkImage: false, applyObjectStyle: 'Photo' }, true, async () => {
            const i = await lastImage(); return (i.link === 'LINK_EMBEDDED' && i.style === 'Photo') || i;
        });
        await t.check('place_image invalid fitMode', 'place_image', { ...place, fitMode: 'STRETCH' }, false);
        await t.check('place_image invalid scale', 'place_image', { ...place, scale: 0 }, false);

        await t.check('set_document_grid_settings applies every setting', 'set_document_grid_settings', {
            documentGrid: true, documentGridColor: 'light gray', documentGridIncrement: '24pt', documentGridSubdivision: 4,
            baselineGrid: true, baselineGridColor: '#FF0000', baselineGridIncrement: 4.5, baselineGridOffset: '12pt',
            baselineGridRelativeTo: 'TOP_MARGIN', baselineGridViewThreshold: 50,
        }, true, r => r.data.applied.length === 10 || r.data);
        await t.check('get_document_grid_settings reads them back', 'get_document_grid_settings', {}, true, (r) => {
            const d = r.data.documentGrid, b = r.data.baselineGrid;
            return (d.shown === true && d.color === 'LIGHT_GRAY' && Math.abs(d.horizontalIncrement - 8.4667) < 0.01 && d.verticalSubdivision === 4
                && b.shown === true && JSON.stringify(b.color) === '[255,0,0]' && Math.abs(b.increment - 4.5) < 0.01 && Math.abs(b.offset - 4.2333) < 0.01
                && b.relativeTo === 'TOP_OF_MARGIN_OF_BASELINE_GRID_RELATIVE_OPTION' && b.viewThreshold === 50) || r.data;
        });
        await t.check('grid: unknown UI colour is reported', 'set_document_grid_settings', { baselineGridColor: 'PLAID' }, false, r => r.text.includes('Unknown UI color') || r.text);
        await t.check('grid: length without units is rejected', 'set_document_grid_settings', { baselineGridIncrement: '12' }, false);

        await t.check('create_master_spread with pageColor', 'create_master_spread', { name: 'Test', namePrefix: 'T', pageColor: 'GREEN' }, true,
            r => r.data.pageColor === 'GREEN' || r.data);
        const masterName = 'T-Test';
        const onMaster = (id, expr) => t.exec(`const it = app.activeDocument.masterSpreads.itemByName('T-Test').pageItems.itemByID(${id}).getElements()[0]; return ${expr};`);
        await t.check('create_master_text_frame textColor + JUSTIFY', 'create_master_text_frame',
            { masterName, content: 'Master text', x: 20, y: 20, width: 80, height: 30, textColor: '#00FF00', alignment: 'JUSTIFY' }, true,
            async (r) => (await onMaster(r.data.id, `it.texts.item(0).fillColor.name + '|' + String(it.texts.item(0).justification)`)) === 'Hex 00FF00|FULLY_JUSTIFIED');
        await t.check('create_master_text_frame empty primary frame', 'create_master_text_frame', { masterName, x: 120, y: 20, width: 60, height: 100, isPrimaryTextFrame: true }, true,
            r => r.data.primaryTextFrame === true || r.data);
        await t.check('primary frame with content is refused', 'create_master_text_frame', { masterName, content: 'x', x: 120, y: 20, width: 60, height: 100, isPrimaryTextFrame: true }, false);
        await t.check('unknown font style is reported, not fatal', 'create_master_text_frame', { masterName, content: 'x', x: 20, y: 60, width: 80, height: 20, fontStyle: 'NoSuchStyle' }, true,
            r => r.data.notes.some(n => n.includes('font style')) || r.data);
        await t.check('create_master_rectangle strokeWidth + cornerRadius', 'create_master_rectangle',
            { masterName, x: 20, y: 100, width: 50, height: 30, strokeColor: 'Black', strokeWidth: 2, cornerRadius: 3 }, true,
            async (r) => (await onMaster(r.data.id, `it.strokeWeight + '|' + String(it.bottomRightCornerOption) + '|' + Math.round(it.bottomRightCornerRadius * 100) / 100`)) === '2|ROUNDED_CORNER|3');
        await t.check('create_master_rectangle accepts the old strokeWeight name', 'create_master_rectangle',
            { masterName, x: 20, y: 140, width: 50, height: 30, strokeColor: 'Black', strokeWeight: 4 }, true,
            async (r) => (await onMaster(r.data.id, 'it.strokeWeight')) === 4);
        await t.check('create_master_guides default colour on a layer', 'create_master_guides', { masterName, numberOfRows: 2, numberOfColumns: 3, layerName: 'Guides' }, true,
            async (r) => (r.data.guides > 0 && (await t.exec(`const g = app.activeDocument.masterSpreads.itemByName('T-Test').guides.item(0); return g.itemLayer.name + '|' + String(g.guideColor);`)) === 'Guides|BLUE') || r.data);
        await t.check('create_master_guides hex colour and mm gutters', 'create_master_guides', { masterName, numberOfColumns: 2, guideColor: '#FF8800', columnGutter: 10, removeExisting: true }, true);
        await t.check('code in guideColor is rejected', 'create_master_guides', { masterName, numberOfColumns: 2, guideColor: '[0,0,255]); app.quit(' }, false);
        await t.check('unknown layer', 'create_master_guides', { masterName, numberOfColumns: 2, layerName: 'Nope' }, false);
    },
};
