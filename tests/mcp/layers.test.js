/**
 * Layer tools: list, create, change, move items to a layer, organize. A layer used
 * only by a master item must count as used, so organize never deletes it.
 */
export default {
    name: 'Layers',
    async run(t) {
        const S = await t.newDocument(`
            // By ID: item(0) would follow whichever layer is on top after the next add.
            const base = doc.layers.itemByID(doc.layers.item(0).id);
            const masterOnly = doc.layers.add({ name: 'Master Only' });
            const mr = doc.masterSpreads.item(0).pages.item(0).rectangles.add(); mr.geometricBounds = [10, 10, 20, 20]; mr.itemLayer = masterOnly;
            doc.activeLayer = base;
            const r = doc.pages.item(0).rectangles.add(); r.geometricBounds = [30, 30, 50, 50]; r.itemLayer = base;
            const a = doc.pages.item(0).rectangles.add(); a.geometricBounds = [60, 30, 70, 50];
            const b = doc.pages.item(0).rectangles.add(); b.geometricBounds = [80, 30, 90, 50];
            const g = doc.pages.item(0).groups.add([a, b]);
            return { base: base.name, rect: r.id, grouped: a.id, group: g.id };
        `);
        const order = () => t.exec('const d = app.activeDocument; return Array.from({ length: d.layers.length }, (_, i) => d.layers.item(i).name);');
        const layer = (name, expr) => t.exec(`const l = app.activeDocument.layers.itemByName(${JSON.stringify(name)}); return ${expr};`);

        await t.check('get_document_layers counts master items', 'get_document_layers', {}, true, (r) => {
            const m = r.data.layers.find(l => l.name === 'Master Only'); const b = r.data.layers.find(l => l.name === S.base);
            return (m && m.items === 0 && m.masterItems === 1 && b.items >= 3 && r.data.activeLayer === S.base) || r.data;
        });
        await t.check('create_layer at the top, active layer unchanged', 'create_layer', { name: 'Notes' }, true, async (r) => {
            const o = await order(); const active = await t.exec('return app.activeDocument.activeLayer.name;');
            return (o[0] === 'Notes' && active === S.base && r.data.layer.index === 0) || { o, active };
        });
        await t.check('create_layer at the bottom', 'create_layer', { name: 'Bottom', position: 'BOTTOM', color: 'GREEN', printable: false }, true, async () => {
            const o = await order(); const p = await layer('Bottom', 'String(l.layerColor) + "|" + l.printable');
            return (o[o.length - 1] === 'Bottom' && p === 'GREEN|false') || { o, p };
        });
        await t.check('create_layer above another layer', 'create_layer', { name: 'Mid', position: 'ABOVE', referenceLayer: 'Bottom' }, true, async () => {
            const o = await order(); return (o[o.length - 2] === 'Mid') || o;
        });
        await t.check('create_layer makeActive', 'create_layer', { name: 'Work', makeActive: true }, true,
            async () => (await t.exec('return app.activeDocument.activeLayer.name;')) === 'Work');
        await t.check('create_layer: name already used', 'create_layer', { name: 'Notes' }, false);
        await t.check('create_layer: ABOVE without referenceLayer', 'create_layer', { name: 'X', position: 'ABOVE' }, false);
        await t.check('create_layer: unknown referenceLayer creates nothing', 'create_layer', { name: 'Y', position: 'BELOW', referenceLayer: 'Nope' }, false,
            async () => (await order()).includes('Y') === false);

        await t.check('set_layer_properties: rename, hide, no print, colour, lock', 'set_layer_properties',
            { layerName: 'Notes', newName: 'RAG', visible: false, printable: false, color: '#FF0000', locked: true }, true, async () => {
                const v = await layer('RAG', 'JSON.stringify([l.visible, l.printable, l.layerColor, l.locked])');
                return v === '[false,false,[255,0,0],true]' || v;
            });
        await t.check('set_layer_properties on a locked layer: unlock and change in one call', 'set_layer_properties',
            { layerName: 'RAG', locked: false, visible: true, position: 'BELOW', referenceLayer: 'Mid' }, true, async () => {
                const o = await order(); const v = await layer('RAG', 'l.locked + "|" + l.visible');
                return (o.indexOf('RAG') === o.indexOf('Mid') + 1 && v === 'false|true') || { o, v };
            });
        await t.check('set_layer_properties: unknown layer lists the layers', 'set_layer_properties', { layerName: 'Nope', visible: true }, false,
            r => r.text.includes('Layers:') || r.text);
        await t.check('set_layer_properties: rename onto an existing name', 'set_layer_properties', { layerName: 'RAG', newName: 'Mid' }, false);

        await t.check('set_page_item_properties moves an item to a layer', 'set_page_item_properties', { itemId: S.rect, layerName: 'RAG' }, true,
            async () => (await t.exec(`return app.activeDocument.pageItems.itemByID(${S.rect}).getElements()[0].itemLayer.name;`)) === 'RAG');
        await t.check('set_page_item_properties: item in a group points to the group', 'set_page_item_properties', { itemId: S.grouped, layerName: 'RAG' }, false,
            r => r.text.includes(String(S.group)) || r.text);
        // Empty layers now: Bottom, Mid, Work. Master Only holds a master item; base and RAG hold items.
        await t.check('organize dryRun reports without changing', 'organize_document_layers', { deleteEmptyLayers: true, dryRun: true }, true, async (r) => {
            const o = await order(); const d = r.data.deletedLayers.slice().sort().join();
            return (d === 'Bottom,Mid,Work' && o.includes('Bottom') && !r.data.deletedLayers.includes('Master Only')) || { r: r.data, o };
        });
        await t.check('organize deletes empty layers, keeps the master-only layer', 'organize_document_layers', { deleteEmptyLayers: true }, true, async () => {
            const o = await order(); return (!o.includes('Bottom') && !o.includes('Mid') && !o.includes('Work') && o.includes('Master Only')) || o;
        });
        await t.check('organize sorts layers by name', 'organize_document_layers', { sortLayers: true }, true, async () => {
            const o = await order(); const sorted = o.slice().sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
            return o.join() === sorted.join() || o;
        });
        await t.check('organize with nothing to do', 'organize_document_layers', {}, false);
    },
};
