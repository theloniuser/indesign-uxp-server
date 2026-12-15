/**
 * Export handlers
 */
import { statSync } from 'node:fs';
import { isAbsolute, sep } from 'node:path';
import { ScriptExecutor } from '../core/scriptExecutor.js';
import { formatResponse, formatErrorResponse, escapeJsxString } from '../utils/stringUtils.js';

/**
 * Parse a page range of 1-based page positions ("1,3,5-7") or "all".
 * Positions count pages in document order, independent of section numbering.
 * @returns {{ positions: number[]|null } | { error: string }} null positions = all pages
 */
function parsePagePositions(range) {
    const text = String(range ?? 'all').trim();
    if (text.toLowerCase() === 'all') return { positions: null };
    const positions = [];
    for (const part of text.split(',').map(s => s.trim()).filter(Boolean)) {
        const m = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
        const a = m && parseInt(m[1], 10);
        const b = m && (m[2] ? parseInt(m[2], 10) : a);
        if (!m || a < 1 || b < a) {
            return { error: `Invalid page range "${part}": use 1-based page positions like "1,3,5-7" or "all"` };
        }
        for (let n = a; n <= b; n++) if (!positions.includes(n)) positions.push(n);
    }
    if (positions.length === 0) return { error: 'Page range is empty' };
    return { positions };
}

/**
 * UXP expression resolving a built-in PDF preset. Preset names are localized
 * ("[Smallest File Size]" is "[Dimensioni file minime]" in Italian), so after the
 * English name the built-in presets are recognized by their settings.
 */
function builtInPdfPresetExpr(quality) {
    const english = { PRESS: '[Press Quality]', PRINT: '[High Quality Print]', SCREEN: '[Smallest File Size]', DIGITAL: '[High Quality Print]' }[quality];
    const test = {
        SCREEN: `p.colorBitmapSamplingDPI === 100 && String(p.colorBitmapQuality) === 'LOW'`,
        PRESS: `p.colorBitmapSamplingDPI === 300 && String(p.pdfColorSpace) === 'REPURPOSE_CMYK'`,
        PRINT: `p.colorBitmapSamplingDPI === 300 && String(p.pdfColorSpace) === 'UNCHANGED_COLOR_SPACE'`,
    }[quality === 'DIGITAL' ? 'PRINT' : quality];
    return `(() => {
                const byName = app.pdfExportPresets.itemByName(${JSON.stringify(english)});
                if (byName.isValid) return byName;
                for (let i = 0; i < app.pdfExportPresets.length; i++) {
                    const p = app.pdfExportPresets.item(i);
                    // Built-in presets have bracketed names; skip the PDF/X ones.
                    if (!/^\\[.*\\]$/.test(p.name) || String(p.standardsCompliance) !== 'NONE') continue;
                    try { if (${test}) return p; } catch (e) {}
                }
                return null;
            })()`;
}

export class ExportHandlers {
    /**
     * Export document to PDF
     */
    static async exportPDF(args) {
        const {
            filePath,
            pages = 'all',
            quality = 'PRINT',
            includeBleed = false,
            includeMarks = false,
            preset: presetName,
        } = args;

        // Built-in InDesign preset names guaranteed present across versions.
        const presetMap = {
            PRESS: '[Press Quality]',
            PRINT: '[High Quality Print]',
            SCREEN: '[Smallest File Size]',
            DIGITAL: '[High Quality Print]',
        };
        // Node (written-file check) and InDesign resolve relative paths differently.
        if (!isAbsolute(String(filePath || ''))) {
            return formatErrorResponse(`filePath must be absolute: ${filePath}`, "Export PDF");
        }
        if (!presetMap[quality]) {
            return formatErrorResponse('Invalid quality. Use: ' + Object.keys(presetMap).join(', '), "Export PDF");
        }
        const parsed = parsePagePositions(pages);
        if (parsed.error) return formatErrorResponse(parsed.error, "Export PDF");
        // "+n" addresses absolute page positions, so section numbering cannot pick other pages.
        const pageRange = parsed.positions ? parsed.positions.map(n => '+' + n).join(',') : 'All';
        const presetExpr = presetName
            ? `(() => { const p = app.pdfExportPresets.itemByName(${JSON.stringify(presetName)}); return p.isValid ? p : null; })()`
            : builtInPdfPresetExpr(quality);
        const presetLabel = presetName || presetMap[quality];

        const code = `
            const { ExportFormat } = require('indesign');
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const positions = ${JSON.stringify(parsed.positions)};
            if (positions) {
                const outOfRange = positions.filter(n => n > doc.pages.length);
                if (outOfRange.length) return { success: false, error: 'Pages out of range (document has ' + doc.pages.length + ' pages): ' + outOfRange.join(', ') };
            }
            const prefs = app.pdfExportPreferences;
            const presetObj = ${presetExpr};
            if (!presetObj) {
                const names = [];
                for (let i = 0; i < app.pdfExportPresets.length; i++) names.push(app.pdfExportPresets.item(i).name);
                return { success: false, error: 'PDF preset not found: ' + ${JSON.stringify(presetLabel)} + '. Available: ' + names.join(', ') };
            }
            // Copy the preset into the app prefs and export WITHOUT a preset argument:
            // a preset passed to the export overrides pageRange/bleed/marks (bleed was
            // silently dropped). The user's prefs are restored afterwards.
            const skip = { name: 1, parent: 1, index: 1, id: 1, isValid: 1, properties: 1,
                events: 1, eventListeners: 1 };
            const saved = {
                pageRange: prefs.pageRange,
                useDocumentBleedWithPDF: prefs.useDocumentBleedWithPDF,
                cropMarks: prefs.cropMarks,
            };
            const notCopied = [];
            try {
                for (const k of Object.keys(presetObj.properties)) {
                    if (skip[k]) continue;
                    const had = k in saved;
                    try { if (!had) saved[k] = prefs[k]; prefs[k] = presetObj[k]; }
                    catch (e) { if (!had) delete saved[k]; notCopied.push(k); }
                }
                // L6: pageRange/bleed/marks must be set before every export or InDesign
                // silently reuses whatever range was last used (often just page 1).
                prefs.pageRange = ${JSON.stringify(pageRange)};
                prefs.useDocumentBleedWithPDF = ${JSON.stringify(includeBleed)};
                prefs.cropMarks = ${JSON.stringify(includeMarks)};
                // InDesign 2027 (22.0) crashes (null deref after the PDF is written) on any
                // scripted doc.exportFile(pdfType). The background export does not.
                const task = doc.asynchronousExportFile(ExportFormat.pdfType, ${JSON.stringify(filePath)}, false);
                // waitForTask() takes no timeout and blocks until the task ends. In 22.0 it
                // returns 'COMPLETED' as a string; COMPLETED can include errors, but task.alerts
                // is unreadable once the task ends (error 30465), so alerts are best-effort.
                const state = String(task.waitForTask());
                let alerts = [];
                try { alerts = Array.from(task.alerts || []).map(String); } catch (e) {}
                if (state !== 'COMPLETED') {
                    return { success: false, error: 'Export did not complete (task state: ' + state + ')' };
                }
                if (alerts.length) {
                    return { success: false, error: 'Export finished with alerts: ' + alerts.join('; ') };
                }
                return { success: true, message: 'PDF exported to ' + ${JSON.stringify(filePath)} + ' with preset ' + presetObj.name + ' (pages: ' + ${JSON.stringify(pages)} + ')', presetPropsNotCopied: notCopied };
            } catch(e) {
                return { success: false, error: 'Export failed: ' + e.message };
            } finally {
                // Restore in reverse so dependent settings (PDF/X vs compatibility) unwind cleanly.
                for (const k of Object.keys(saved).reverse()) { try { prefs[k] = saved[k]; } catch (e) {} }
            }
        `;

        const started = Date.now();
        const result = await ScriptExecutor.executeViaUXP(code);
        if (!result?.success) {
            return formatErrorResponse(result?.error || 'Failed to export PDF', "Export PDF");
        }
        // COMPLETED can hide a failed export and task.alerts is unreadable afterwards, so confirm
        // the PDF was actually written by this call (1 s slack for filesystem mtime rounding).
        let st;
        try { st = statSync(filePath); } catch (e) { st = null; }
        if (!st || st.size === 0 || st.mtimeMs < started - 1000) {
            return formatErrorResponse(`InDesign reported success but no new PDF was written at ${filePath}`, "Export PDF");
        }
        return formatResponse(result.message, "Export PDF");
    }

    /**
     * Export the document as EPUB, reflowable or fixed layout.
     * InDesign 2027 cannot export EPUB in the background (unlike PDF), so this is a
     * synchronous export; it was tested on 22.0 without the crash seen with PDF.
     * Metadata and cover are set for this export only and restored afterwards.
     */
    static async exportEpub(args) {
        const { filePath, layout = 'REFLOWABLE', title, creator, cover = 'FIRST_PAGE' } = args;
        if (typeof filePath !== 'string' || !isAbsolute(filePath) || !/\.epub$/i.test(filePath)) {
            return formatErrorResponse('filePath must be an absolute path ending in .epub', "Export EPUB");
        }
        if (!['REFLOWABLE', 'FIXED'].includes(layout)) return formatErrorResponse('layout must be REFLOWABLE or FIXED', "Export EPUB");
        if (!['FIRST_PAGE', 'NONE'].includes(cover)) return formatErrorResponse('cover must be FIRST_PAGE or NONE', "Export EPUB");
        for (const [k, v] of Object.entries({ title, creator })) {
            if (v !== undefined && typeof v !== 'string') return formatErrorResponse(`${k} must be a string`, "Export EPUB");
        }

        const code = `
            const ID = require('indesign');
            if (app.documents.length === 0) return { success: false, error: 'No document open' };
            const doc = app.activeDocument;
            const fixed = ${layout === 'FIXED'};
            const prefs = fixed ? doc.epubFixedLayoutExportPreferences : doc.epubExportPreferences;
            const changes = {};
            ${title !== undefined ? `changes.epubTitle = ${JSON.stringify(title)};` : ''}
            ${creator !== undefined ? `changes.epubCreator = ${JSON.stringify(creator)};` : ''}
            const coverEnum = (ID.EpubCover || {})[${JSON.stringify(cover)}];
            if (coverEnum !== undefined) changes.epubCover = coverEnum;
            const saved = {};
            const wasModified = doc.modified;
            try {
                for (const k of Object.keys(changes)) { saved[k] = prefs[k]; prefs[k] = changes[k]; }
                await doc.exportFile(fixed ? ID.ExportFormat.FIXED_LAYOUT_EPUB : ID.ExportFormat.EPUB, ${JSON.stringify(filePath)}, false);
            } catch (e) {
                return { success: false, error: 'EPUB export failed: ' + e.message };
            } finally {
                for (const k of Object.keys(saved)) { try { prefs[k] = saved[k]; } catch (e) {} }
            }
            return { success: true, layout: fixed ? 'FIXED' : 'REFLOWABLE', coverApplied: coverEnum !== undefined, documentWasModified: wasModified };
        `;

        const started = Date.now();
        const result = await ScriptExecutor.executeViaUXP(code);
        if (!result?.success) return formatErrorResponse(result?.error || 'Failed to export EPUB', "Export EPUB");
        let st;
        try { st = statSync(filePath); } catch (e) { st = null; }
        if (!st || st.size === 0 || st.mtimeMs < started - 1000) {
            return formatErrorResponse(`InDesign reported success but no new EPUB was written at ${filePath}`, "Export EPUB");
        }
        return formatResponse({ message: `EPUB (${result.layout.toLowerCase()}) exported to ${filePath}`, sizeKb: Math.round(st.size / 1024), coverApplied: result.coverApplied }, "Export EPUB");
    }

    /**
     * Export pages as images
     */
    static async exportImages(args) {
        // The schema has always advertised outputPath/pages; the handler used to read
        // folderPath/pageRange, so every MCP call exported to "undefined". Accept both.
        const {
            outputPath,
            folderPath,
            format = 'JPEG',
            quality = 80,
            resolution = 300,
            pages,
            pageRange,
        } = args;
        const folder = outputPath ?? folderPath;
        const folderNoSep = String(folder ?? '').replace(/[\\/]+$/, '');
        const range = String(pages ?? pageRange ?? 'all').trim();
        const fmt = String(format).toUpperCase();

        if (!folder || !isAbsolute(String(folder))) {
            return formatErrorResponse(`outputPath must be an absolute folder path: ${folder}`, "Export Images");
        }
        if (!['JPEG', 'JPG', 'PNG'].includes(fmt)) {
            return formatErrorResponse(`Unsupported format: ${format}. InDesign exports pages as JPEG or PNG.`, "Export Images");
        }
        const parsed = parsePagePositions(range);
        if (parsed.error) return formatErrorResponse(parsed.error, "Export Images");
        const positions = parsed.positions; // 1-based page positions; null = all pages
        const isPng = fmt === 'PNG';
        const ext = isPng ? 'png' : 'jpg';
        // 1-100 quality mapped onto InDesign's four quality steps.
        const q = Number(quality);
        const qualityStep = q <= 25 ? 'LOW' : q <= 50 ? 'MEDIUM' : q <= 80 ? 'HIGH' : 'MAXIMUM';

        const code = `
            const ID = require('indesign');
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;
            const isPng = ${JSON.stringify(isPng)};
            // Page.exportFile does not exist in UXP: export the document with a one-page range.
            const exportFormat = isPng
                ? (ID.ExportFormat.PNG_FORMAT ?? ID.ExportFormat.pngType)
                : (ID.ExportFormat.JPG ?? ID.ExportFormat.jpegType);
            const prefs = isPng ? app.pngExportPreferences : app.jpegExportPreferences;
            const rangeKey = isPng ? 'pngExportRange' : 'jpegExportRange';
            const qualityKey = isPng ? 'pngQuality' : 'jpegQuality';
            const qualityEnum = isPng ? ID.PNGQualityEnum : ID.JPEGOptionsQuality;
            const total = doc.pages.length;
            const wanted = ${JSON.stringify(positions)} || Array.from({ length: total }, (_, i) => i + 1);
            const outOfRange = wanted.filter(n => n > total);
            if (outOfRange.length) {
                return { success: false, error: 'Pages out of range (document has ' + total + ' pages): ' + outOfRange.join(', ') };
            }
            const saved = {};
            for (const k of [rangeKey, 'pageString', 'exportResolution', qualityKey]) {
                try { saved[k] = prefs[k]; } catch (e) {}
            }
            const files = [];
            try {
                prefs[rangeKey] = ID.ExportRangeOrAllPages.EXPORT_RANGE;
                prefs.exportResolution = ${JSON.stringify(Number(resolution))};
                try { prefs[qualityKey] = qualityEnum[${JSON.stringify(qualityStep)}]; } catch (e) {}
                for (const n of wanted) {
                    const page = doc.pages.item(n - 1);
                    // "+n" addresses the absolute position, independent of section numbering.
                    prefs.pageString = '+' + n;
                    const file = ${JSON.stringify(folderNoSep)} + ${JSON.stringify(sep)} + 'page_' + n + '.' + ${JSON.stringify(ext)};
                    await doc.exportFile(exportFormat, file, false);
                    files.push({ position: n, name: page.name, file });
                }
                return { success: true, files };
            } catch (e) {
                return { success: false, error: 'Error exporting images: ' + e.message, exported: files };
            } finally {
                for (const k of Object.keys(saved)) { try { prefs[k] = saved[k]; } catch (e) {} }
            }
        `;

        const started = Date.now();
        const result = await ScriptExecutor.executeViaUXP(code);
        if (!result?.success) {
            return formatErrorResponse(result?.error || 'Failed to export images', "Export Images");
        }
        // Confirm each file was written by this call, as export_pdf does.
        const missing = result.files.filter(f => {
            try {
                const st = statSync(f.file);
                return st.size === 0 || st.mtimeMs < started - 1000;
            } catch (e) {
                return true;
            }
        });
        if (missing.length) {
            return formatErrorResponse(
                `InDesign reported success but these images were not written: ${missing.map(f => f.file).join(', ')}`,
                "Export Images"
            );
        }
        return formatResponse({
            message: `${result.files.length} page(s) exported as ${isPng ? 'PNG' : 'JPEG'} to ${folder}`,
            files: result.files,
        }, "Export Images");
    }

    /**
     * Package document for printing
     */
    static async packageDocument(args) {
        // The schema name is outputPath; folderPath is still accepted for older callers.
        const { outputPath, includeFonts = true, includeLinks = true, includeProfiles = true } = args;
        const folderPath = outputPath ?? args.folderPath;
        if (!folderPath || !isAbsolute(String(folderPath))) {
            return formatErrorResponse(`outputPath must be an absolute folder path: ${folderPath}`, "Package Document");
        }

        const code = `
            if (app.documents.length === 0) {
                return { success: false, error: 'No document open' };
            }
            const doc = app.activeDocument;

            try {
                // to, copyingFonts, copyingLinkedGraphics, copyingProfiles, updatingGraphics,
                // includingHiddenLayers, ignorePreflightErrors, creatingReport (required in UXP)
                await doc.packageForPrint(
                    ${JSON.stringify(folderPath)},
                    ${!!includeFonts},
                    ${!!includeLinks},
                    ${!!includeProfiles},
                    false,
                    false,
                    true,
                    false
                );
                return { success: true };
            } catch(e) {
                return { success: false, error: 'Error packaging document: ' + e.message };
            }
        `;

        const result = await ScriptExecutor.executeViaUXP(code);
        return result?.success ?
            formatResponse(`Document packaged successfully to: ${folderPath}`, "Package Document") :
            formatErrorResponse(result?.error || 'Failed to package document', "Package Document");
    }
} 