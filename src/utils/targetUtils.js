/**
 * Script fragments that resolve which page or page item a tool acts on.
 *
 * Tools address items in two ways:
 * - pageIndex + an index among one kind of item on that page (e.g. the n-th text
 *   frame). Convenient, but the index changes as soon as items are added or moved.
 * - itemId: the item's InDesign ID, as returned by list_page_items and by the tools
 *   that create items. Stable for the life of the document, works on any page and
 *   for items inside groups.
 *
 * Every fragment expects `doc` to be defined and returns a { success: false, error }
 * result from the surrounding script when the target cannot be resolved. Values are
 * embedded with JSON.stringify and validated inside InDesign, so nothing a client
 * sends is spliced into the script as code.
 */

/**
 * Bind `page` to doc.pages.item(pageIndex). pageIndex is 0-based over the whole
 * document, independent of page numbering or sections.
 * @param {number|undefined} pageIndex - defaults to 0
 * @returns {string} UXP script fragment
 */
export function pageSnippet(pageIndex) {
    return `
            const _pageIndex = ${JSON.stringify(pageIndex ?? 0)};
            if (!Number.isInteger(_pageIndex) || _pageIndex < 0 || _pageIndex >= doc.pages.length) {
                return { success: false, error: 'pageIndex ' + _pageIndex + ' is out of range: the document has ' + doc.pages.length + ' pages (0-based)' };
            }
            const page = doc.pages.item(_pageIndex);
    `;
}

/**
 * Bind `varName` to the page item with the given ID, resolved to its specific type
 * (TextFrame, Rectangle, Image, ...). Finds items on any page, on master spreads,
 * inside groups and inside frames.
 * @param {string} varName - variable to declare
 * @param {number} itemId
 * @returns {string} UXP script fragment
 */
export function itemByIdSnippet(varName, itemId) {
    return `
            const _itemId = ${JSON.stringify(itemId)};
            if (!Number.isInteger(_itemId)) return { success: false, error: 'itemId must be an integer, got ' + _itemId };
            let ${varName} = null;
            try {
                const _ref = doc.pageItems.itemByID(_itemId);
                if (_ref.isValid) ${varName} = _ref.getElements()[0];
            } catch (e) { ${varName} = null; }
            if (!${varName}) return { success: false, error: 'No page item with itemId ' + _itemId };
    `;
}

/**
 * Bind `varName` to an item of one kind: by itemId when given, otherwise the n-th
 * item of `collection` on the page at pageIndex.
 * @param {string} varName - variable to declare
 * @param {object} target
 * @param {number} [target.itemId]
 * @param {number} [target.pageIndex] - used when itemId is not given; defaults to 0
 * @param {number} [target.index] - index within `collection` on that page; defaults to 0
 * @param {string} target.collection - page collection, e.g. 'textFrames', 'rectangles'
 * @param {string[]} target.types - accepted constructor names for an item found by ID
 * @param {string} target.label - item kind used in error messages, e.g. 'text frame'
 * @returns {string} UXP script fragment
 */
export function pageItemSnippet(varName, { itemId, pageIndex, index, collection, types, label }) {
    if (itemId !== undefined && itemId !== null) {
        return `
            ${itemByIdSnippet(varName, itemId)}
            if (!${JSON.stringify(types)}.includes(${varName}.constructorName)) {
                return { success: false, error: 'itemId ' + _itemId + ' is a ' + ${varName}.constructorName + ', not a ' + ${JSON.stringify(label)} };
            }
        `;
    }
    return `
            ${pageSnippet(pageIndex)}
            const _index = ${JSON.stringify(index ?? 0)};
            const _count = page.${collection}.length;
            if (!Number.isInteger(_index) || _index < 0 || _index >= _count) {
                return { success: false, error: ${JSON.stringify(label)} + ' index ' + _index + ' is out of range: page index ' + _pageIndex + ' has ' + _count + ' (0-based)' };
            }
            const ${varName} = page.${collection}.item(_index);
    `;
}

/**
 * Bind `varName` to any page item: by itemId when given, otherwise the item at
 * itemIndex in page.allPageItems of the page at pageIndex (that list includes items
 * inside groups and frames, and its order changes when items are added or moved).
 * @param {string} varName - variable to declare
 * @param {object} target
 * @param {number} [target.itemId]
 * @param {number} [target.pageIndex] - defaults to 0
 * @param {number} [target.itemIndex] - required when itemId is not given
 * @returns {string} UXP script fragment
 */
export function anyPageItemSnippet(varName, { itemId, pageIndex, itemIndex }) {
    if (itemId !== undefined && itemId !== null) return itemByIdSnippet(varName, itemId);
    return `
            ${pageSnippet(pageIndex)}
            const _itemIndex = ${JSON.stringify(itemIndex ?? null)};
            const _allItems = page.allPageItems;
            if (_itemIndex === null) return { success: false, error: 'Give itemId, or pageIndex and itemIndex' };
            if (!Number.isInteger(_itemIndex) || _itemIndex < 0 || _itemIndex >= _allItems.length) {
                return { success: false, error: 'itemIndex ' + _itemIndex + ' is out of range: page index ' + _pageIndex + ' has ' + _allItems.length + ' items (0-based)' };
            }
            const ${varName} = _allItems[_itemIndex];
    `;
}

/**
 * Expression giving where an item sits, for tool results: its ID and the name of
 * its page (null on the pasteboard or a master).
 * @param {string} varName - variable holding the item
 * @returns {string} UXP expression
 */
export function itemLocationExpr(varName) {
    return `{ itemId: ${varName}.id, pageName: (() => { try { const p = ${varName}.parentPage; return p && p.isValid ? p.name : null; } catch (e) { return null; } })() }`;
}

/** Schema properties shared by the tools that take a target. */
export const targetSchemaProperties = {
    pageIndex: {
        type: 'integer',
        description: 'Page index, 0-based over the whole document (not the printed page number). Ignored when itemId is given.',
        default: 0,
    },
    itemId: {
        type: 'integer',
        description: 'InDesign ID of the target item, as returned by list_page_items or by the tool that created it. Stable when items move and works on any page and inside groups. Takes precedence over pageIndex and the index.',
    },
};
