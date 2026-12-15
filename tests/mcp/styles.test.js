/**
 * Styles inside style groups are found by name or "Group/Style" path, and
 * apply_paragraph_style styles a paragraph range while keeping local formatting.
 */
export default {
    name: 'Styles and style groups',
    async run(t) {
        const S = await t.newDocument(`
            const f = doc.pages.item(0).textFrames.add(); f.geometricBounds = [20, 20, 120, 120];
            f.contents = 'zero\\rone with underlined word\\rtwo\\rthree\\rfour';
            const empty = doc.pages.item(0).textFrames.add(); empty.geometricBounds = [130, 20, 160, 120];
            const r = doc.pages.item(0).rectangles.add(); r.geometricBounds = [170, 20, 200, 80];
            doc.paragraphStyles.add({ name: 'Body' });
            const g1 = doc.paragraphStyleGroups.add({ name: 'G1' });
            g1.paragraphStyles.add({ name: 'Body' });
            g1.paragraphStyles.add({ name: 'Only In Group' });
            g1.paragraphStyles.add({ name: 'Dup' });
            g1.paragraphStyleGroups.add({ name: 'Sub' }).paragraphStyles.add({ name: 'Deep' });
            const g2 = doc.paragraphStyleGroups.add({ name: 'G2' });
            g2.paragraphStyles.add({ name: 'A / B' });
            g2.paragraphStyles.add({ name: 'Dup' });
            doc.characterStyleGroups.add({ name: 'Chars' }).characterStyles.add({ name: 'Emph' });
            doc.objectStyleGroups.add({ name: 'Objs' }).objectStyles.add({ name: 'Box' });
            return { frame: f.id, empty: empty.id, rect: r.id, base: doc.paragraphStyles.item(1).name };
        `);
        const pathOf = `((s) => { const p = [s.name]; let x = s.parent; while (x && /StyleGroup$/.test(x.constructorName)) { p.unshift(x.name); x = x.parent; } return p.join('/'); })`;
        const styles = () => t.exec(`const f = app.activeDocument.pageItems.itemByID(${S.frame}).getElements()[0];
            return Array.from({ length: f.paragraphs.length }, (_, i) => ${pathOf}(f.paragraphs.item(i).appliedParagraphStyle));`);
        const firstStyle = async () => (await styles())[0];
        // All paragraphs back to the base style, then a local override on one word of paragraph 1.
        const reset = () => t.exec(`const d = app.activeDocument; const f = d.pageItems.itemByID(${S.frame}).getElements()[0];
            for (let i = 0; i < f.paragraphs.length; i++) f.paragraphs.item(i).applyParagraphStyle(d.paragraphStyles.item(1), true);
            const w = f.paragraphs.item(1).words.item(2); w.underline = true; w.pointSize = 7; return true;`);
        const word = () => t.exec(`const w = app.activeDocument.pageItems.itemByID(${S.frame}).getElements()[0].paragraphs.item(1).words.item(2); return [w.underline, w.pointSize];`);
        const para = (styleName, extra = {}) => ({ styleName, itemId: S.frame, ...extra });

        // Lookup by name and path
        await reset();
        await t.check('plain name prefers the top-level style', 'apply_paragraph_style', para('Body', { endParagraph: 0 }), true, async () => (await firstStyle()) === 'Body');
        await t.check('path to a grouped style with the same name', 'apply_paragraph_style', para('G1/Body', { endParagraph: 0 }), true, async () => (await firstStyle()) === 'G1/Body');
        await t.check('name that only exists in a group', 'apply_paragraph_style', para('Only In Group', { endParagraph: 0 }), true, async () => (await firstStyle()) === 'G1/Only In Group');
        await t.check('nested group by plain name', 'apply_paragraph_style', para('Deep', { endParagraph: 0 }), true, async () => (await firstStyle()) === 'G1/Sub/Deep');
        await t.check('style name containing "/"', 'apply_paragraph_style', para('A / B', { endParagraph: 0 }), true, async () => (await firstStyle()) === 'G2/A / B');
        await t.check('ambiguous name lists the paths', 'apply_paragraph_style', para('Dup'), false, r => (r.text.includes('G1/Dup') && r.text.includes('G2/Dup')) || r.text);
        await t.check('a path resolves the ambiguity', 'apply_paragraph_style', para('G2/Dup', { endParagraph: 0 }), true, async () => (await firstStyle()) === 'G2/Dup');
        await t.check('missing name suggests similar styles', 'apply_paragraph_style', para('only in'), false, r => r.text.includes('G1/Only In Group') || r.text);
        await t.check('character style in a group', 'apply_character_style', { styleName: 'Emph', itemId: S.frame, startIndex: 0, endIndex: 2 }, true,
            async () => (await t.exec(`return app.activeDocument.pageItems.itemByID(${S.frame}).getElements()[0].characters.item(0).appliedCharacterStyle.name;`)) === 'Emph');
        await t.check('object style in a group, by path', 'apply_object_style', { styleName: 'Objs/Box', itemId: S.rect }, true,
            async () => (await t.exec(`return app.activeDocument.pageItems.itemByID(${S.rect}).getElements()[0].appliedObjectStyle.name;`)) === 'Box');
        await t.check('create_text_frame with grouped styles', 'create_text_frame',
            { content: 'a\rb', x: 130, y: 20, width: 50, height: 30, pageIndex: 0, paragraphStyle: 'Deep', characterStyle: 'Chars/Emph' }, true,
            r => (r.text.includes('G1/Sub/Deep') && r.text.includes('Chars/Emph')) || r.text);
        await t.check('create_text_frame reports a missing style', 'create_text_frame',
            { content: 'x', x: 130, y: 60, width: 50, height: 20, pageIndex: 0, paragraphStyle: 'Nope' }, true, r => r.text.includes('not found: Nope') || r.text);
        await t.check('list_styles shows grouped styles with paths', 'list_styles', { styleType: 'ALL' }, true,
            r => (r.text.includes('"path":"G1/Sub/Deep"') && r.text.includes('"path":"Chars/Emph"')) || r.text.slice(0, 200));
        await t.check('list_object_styles shows paths', 'list_object_styles', {}, true, r => r.text.includes('Objs/Box') || r.text.slice(0, 200));
        for (const st of ['PARAGRAPH', 'CHARACTER', 'OBJECT', 'TABLE', 'CELL']) {
            await t.check(`get_document_styles ${st}`, 'get_document_styles', { styleType: st }, true, r => st !== 'PARAGRAPH' || r.text.includes('G2/A / B') || r.text);
        }

        // Paragraph ranges and local formatting
        await reset();
        await t.check('all paragraphs by default, local formatting kept', 'apply_paragraph_style', para('Body'), true, async (r) => {
            const s = await styles(); const w = await word();
            return (r.data.paragraphs === 5 && s.every(n => n === 'Body') && w[0] === true && w[1] === 7) || { s, w };
        });
        await reset();
        await t.check('paragraph range 1-2', 'apply_paragraph_style', para('Body', { startParagraph: 1, endParagraph: 2 }), true, async () => {
            const s = await styles(); return s.join() === [S.base, 'Body', 'Body', S.base, S.base].join() || s;
        });
        await reset();
        await t.check('clearOverrides removes local formatting', 'apply_paragraph_style', para('Body', { clearOverrides: true }), true, async () => {
            const w = await word(); return (w[0] === false && w[1] !== 7) || w;
        });
        await t.check('paragraph range past the end', 'apply_paragraph_style', para('Body', { startParagraph: 3, endParagraph: 9 }), false);
        await t.check('empty frame: later text gets the style', 'apply_paragraph_style', { styleName: 'Body', itemId: S.empty }, true,
            async () => (await t.exec(`const f = app.activeDocument.pageItems.itemByID(${S.empty}).getElements()[0]; f.contents = 'later'; return f.paragraphs.item(0).appliedParagraphStyle.name;`)) === 'Body');
    },
};
