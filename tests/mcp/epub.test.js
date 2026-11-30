/**
 * EPUB export: reflowable and fixed layout, metadata, cover, and the document's
 * EPUB settings left as they were.
 */
import { readFileSync } from 'node:fs';
import { readZip } from './harness.js';

export default {
    name: 'EPUB export',
    async run(t) {
        await t.newDocument(`
            doc.documentPreferences.pagesPerDocument = 2;
            const f = doc.pages.item(0).textFrames.add(); f.geometricBounds = [20, 20, 80, 120]; f.contents = 'Chapter text for the EPUB';
            return {};
        `);
        const file = (name) => `${t.tmp}/${name}.epub`;
        const zip = (name) => readZip(readFileSync(file(name)));
        const all = (z) => Object.entries(z).filter(([n]) => /\.(x?html|opf)$/.test(n)).map(([, b]) => b.toString('utf8')).join('\n');

        await t.check('reflowable EPUB with metadata', 'export_epub', { filePath: file('book'), title: 'Test Book', creator: 'Test Author' }, true, () => {
            const z = zip('book'); const text = all(z);
            return (z.mimetype?.toString() === 'application/epub+zip' && text.includes('Chapter text for the EPUB')
                && /<dc:title[^>]*>Test Book</.test(text) && /<dc:creator[^>]*>Test Author</.test(text)) || Object.keys(z);
        });
        await t.check('the document keeps its own EPUB settings', 'get_document_info', {}, true, async () => {
            const v = await t.exec('const p = app.activeDocument.epubExportPreferences; return [p.epubTitle, p.epubCreator];');
            return JSON.stringify(v) === '["",""]' || v;
        });
        await t.check('fixed-layout EPUB', 'export_epub', { filePath: file('fixed'), layout: 'FIXED' }, true, () => {
            const z = zip('fixed'); const opf = Object.entries(z).find(([n]) => n.endsWith('.opf'))?.[1].toString('utf8') || '';
            // Fixed layout keeps one XHTML file per page; text may be split into spans.
            const pages = Object.keys(z).filter(n => /\.xhtml$/.test(n) && !/(toc|nav|cover)/i.test(n));
            return (opf.includes('pre-paginated') && pages.length >= 2) || { pages, opf: opf.slice(-400) };
        });
        await t.check('no cover', 'export_epub', { filePath: file('nocover'), cover: 'NONE' }, true, () => {
            const z = zip('nocover'); return !Object.keys(z).some(n => /cover\.xhtml$/.test(n)) || Object.keys(z);
        });
        await t.check('relative path is refused', 'export_epub', { filePath: 'book.epub' }, false);
        await t.check('wrong extension is refused', 'export_epub', { filePath: file('book').replace('.epub', '.pdf') }, false);
        await t.check('invalid layout is refused', 'export_epub', { filePath: file('x'), layout: 'SCROLL' }, false);
    },
};
