/**
 * Master item overrides: list master items on a page, override (and detach) them,
 * edit a local copy, and restore the master items.
 */
export default {
    name: 'Master item overrides',
    async run(t) {
        const S = await t.newDocument(`
            doc.documentPreferences.facingPages = false;
            doc.documentPreferences.pagesPerDocument = 2;
            const mp = doc.masterSpreads.item(0).pages.item(0);
            const head = mp.textFrames.add(); head.geometricBounds = [10, 20, 20, 120]; head.contents = 'Running head';
            const bar = mp.rectangles.add(); bar.geometricBounds = [25, 20, 27, 120];
            return { head: head.id, bar: bar.id };
        `);
        const masterText = () => t.exec(`return String(app.activeDocument.pageItems.itemByID(${S.head}).getElements()[0].contents);`);

        await t.check('get_page_master_items lists the master items', 'get_page_master_items', { pageIndex: 0 }, true, (r) => {
            const ids = r.data.masterItems.map(i => i.masterItemId).sort().join();
            return (ids === [S.head, S.bar].sort().join() && r.data.overriddenItems.length === 0
                && r.data.masterItems.find(i => i.masterItemId === S.head).text === 'Running head') || r.data;
        });
        let local;
        await t.check('override one master item', 'override_master_items', { pageIndex: 0, masterItemIds: [S.head] }, true, (r) => {
            local = r.data.overridden[0]?.itemId;
            return (r.data.overridden.length === 1 && r.data.overridden[0].masterItemId === S.head && r.data.overridden[0].detached === false) || r.data;
        });
        await t.check('the override shows as overridden', 'get_page_master_items', { pageIndex: 0 }, true,
            r => (r.data.masterItems.length === 1 && r.data.overriddenItems.length === 1 && r.data.overriddenItems[0].itemId === local) || r.data);
        await t.check('edit the local copy only', 'edit_text_frame', { itemId: local, content: 'Local head' }, true,
            async () => (await masterText()) === 'Running head');
        await t.check('remove_master_overrides needs itemIds or all', 'remove_master_overrides', { pageIndex: 0 }, false, r => r.text.includes('lost') || r.text);
        await t.check('restore the master item', 'remove_master_overrides', { pageIndex: 0, itemIds: [local] }, true, async (r) => {
            const left = await t.exec(`return app.activeDocument.pageItems.itemByID(${local}).isValid;`);
            return (r.data.restored.length === 1 && left === false) || { r: r.data, left };
        });
        await t.check('master items show again', 'get_page_master_items', { pageIndex: 0 }, true, r => (r.data.masterItems.length === 2 && r.data.overriddenItems.length === 0) || r.data);

        await t.check('override and detach all master items on page 2', 'override_master_items', { pageIndex: 1, detach: true }, true,
            r => (r.data.overridden.length === 2 && r.data.overridden.every(o => o.detached)) || r.data);
        await t.check('detached items are no longer linked to the master', 'get_page_master_items', { pageIndex: 1 }, true, r => r.data.overriddenItems.length === 0 || r.data);
        await t.check('a detached item cannot be restored', 'remove_master_overrides', { pageIndex: 1, all: true }, true, r => r.data.restored.length === 0 || r.data);
        await t.check('override an unknown master item', 'override_master_items', { pageIndex: 0, masterItemIds: [999999] }, false);
        await t.check('restore an item that is not an override', 'remove_master_overrides', { pageIndex: 0, itemIds: [S.head] }, false);
    },
};
