/**
 * Spread tools: list, describe and duplicate spreads in a facing-pages document
 * with page shuffling off (the case where duplicating a spread is the way to add pages).
 */
export default {
    name: 'Spreads',
    async run(t) {
        const S = await t.newDocument(`
            doc.documentPreferences.facingPages = true;
            doc.documentPreferences.pagesPerDocument = 5;
            doc.documentPreferences.allowPageShuffle = false;
            const p2 = doc.pages.item(1), p3 = doc.pages.item(2);
            const tf = p2.textFrames.add(); tf.geometricBounds = [20, 20, 60, 100]; tf.contents = 'Spread one text';
            const r = p3.rectangles.add(); r.geometricBounds = [20, 20, 40, 40];
            return { tf: tf.id, rect: r.id };
        `);
        const spreads = () => t.exec(`const d = app.activeDocument; return Array.from({ length: d.spreads.length }, (_, i) => {
            const s = d.spreads.item(i); return Array.from({ length: s.pages.length }, (_, j) => s.pages.item(j).name).join('+'); });`);

        await t.check('list_spreads', 'list_spreads', {}, true, (r) => {
            const s1 = r.data.spreads[1];
            return (r.data.count === 3 && r.data.allowPageShuffle === false && s1.pages.map(p => p.name).join() === '2,3'
                && s1.pages.map(p => p.pageIndex).join() === '1,2' && s1.items === 2) || r.data;
        });
        await t.check('get_spread_info by spreadIndex', 'get_spread_info', { spreadIndex: 1 }, true, (r) => {
            const tf = r.data.topLevelItems.find(i => i.itemId === S.tf);
            return (r.data.pages.length === 2 && r.data.pages[0].widthMm > 0 && r.data.pages[0].side === 'LEFT_HAND'
                && tf && tf.page === '2' && tf.text === 'Spread one text') || r.data;
        });
        let spreadId;
        await t.check('get_spread_info by pageIndex finds the same spread', 'get_spread_info', { pageIndex: 2 }, true, (r) => {
            spreadId = r.data.spreadId; return r.data.spreadIndex === 1 || r.data;
        });
        await t.check('duplicate_spread right after the original', 'duplicate_spread', { spreadIndex: 1 }, true, async (r) => {
            const s = await spreads();
            const copyText = await t.exec(`const sp = app.activeDocument.spreads.item(2); const f = sp.textFrames.item(0); return f.isValid ? f.contents : null;`);
            return (r.data.newSpread.spreadIndex === 2 && r.data.pagesAdded === 2 && s.join('|') === '1|2+3|4+5|6+7' && copyText === 'Spread one text') || { r: r.data, s, copyText };
        });
        await t.check('the original spread is unchanged', 'get_spread_info', { spreadIndex: 1 }, true, r => (r.data.spreadId === spreadId && r.data.items === 2) || r.data);
        await t.check('duplicate_spread at the end, chosen by pageIndex', 'duplicate_spread', { pageIndex: 0, position: 'AT_END' }, true, async (r) => {
            const s = await spreads(); return (r.data.newSpread.spreadIndex === s.length - 1 && r.data.pagesAdded === 1) || { r: r.data, s };
        });
        await t.check('duplicate_spread before another spread', 'duplicate_spread', { spreadIndex: 2, position: 'BEFORE', referenceSpreadIndex: 0 }, true,
            async (r) => (r.data.newSpread.spreadIndex === 0) || r.data);
        // Two frames threaded from the left to the right page, as in a book layout.
        const threaded = await t.exec(`const d = app.activeDocument; const s = d.spreads.item(d.spreads.length - 1);
            const ps = d.spreads.item(2); const a = ps.pages.item(0).textFrames.add(); a.geometricBounds = [100, 20, 120, 100];
            const b = ps.pages.item(1).textFrames.add(); b.geometricBounds = [100, 20, 200, 100]; a.nextTextFrame = b;
            a.parentStory.contents = 'Threaded story ' + 'x '.repeat(200); return { a: a.id, b: b.id, story: a.parentStory.id };`);
        await t.check('duplicate_spread keeps threaded frames threaded, with their own story', 'duplicate_spread', { spreadIndex: 2 }, true, async () => {
            const v = await t.exec(`const d = app.activeDocument; const s = d.spreads.item(3);
                const frames = []; for (let i = 0; i < s.textFrames.length; i++) frames.push(s.textFrames.item(i));
                const head = frames.find(f => f.nextTextFrame && f.nextTextFrame.isValid);
                return head ? { story: head.parentStory.id, next: head.nextTextFrame.id, startsWith: String(head.parentStory.contents).slice(0, 15) } : null;`);
            return (v && v.story !== threaded.story && v.startsWith === 'Threaded story ') || v;
        });
        await t.check('invalid position', 'duplicate_spread', { spreadIndex: 0, position: 'MIDDLE' }, false);
        await t.check('spreadIndex out of range', 'duplicate_spread', { spreadIndex: 99 }, false, r => r.text.includes('out of range') || r.text);
        await t.check('referenceSpreadIndex out of range', 'duplicate_spread', { spreadIndex: 0, referenceSpreadIndex: 99 }, false);
        await t.check('pageIndex out of range', 'get_spread_info', { pageIndex: 99 }, false);
        await t.check('no spread given', 'get_spread_info', {}, false, r => r.text.includes('Give spreadIndex') || r.text);
    },
};
