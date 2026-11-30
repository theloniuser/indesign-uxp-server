/**
 * Script fragments that find styles by name, including styles inside style groups.
 *
 * doc.paragraphStyles.itemByName() and its siblings only see top-level styles, but
 * most production templates keep their styles in groups. These fragments search
 * doc.allParagraphStyles (and the other all*Styles arrays) instead.
 *
 * A style is matched by its path first, then by its plain name:
 * - path: group names and the style name joined with '/', e.g. 'Body/Text'. A
 *   top-level style's path is its name, so plain names keep resolving to the
 *   top-level style when one exists, as itemByName() did.
 * - plain name: accepted when exactly one style has that name. When several groups
 *   hold a style with that name, the error lists their paths.
 * Style names may themselves contain '/', so paths are compared whole, never split.
 *
 * Every fragment expects `doc` to be defined.
 */

export const STYLE_KINDS = {
    paragraph: { all: 'allParagraphStyles', label: 'Paragraph style' },
    character: { all: 'allCharacterStyles', label: 'Character style' },
    object: { all: 'allObjectStyles', label: 'Object style' },
    table: { all: 'allTableStyles', label: 'Table style' },
    cell: { all: 'allCellStyles', label: 'Cell style' },
};

/**
 * UXP expression: a function giving a style's path ('Group/Sub/Style').
 */
export const stylePathFnExpr = `((s) => {
                const parts = [s.name];
                let p = s.parent;
                while (p && /StyleGroup$/.test(p.constructorName)) { parts.unshift(p.name); p = p.parent; }
                return parts.join('/');
            })`;

/**
 * UXP expression that evaluates to { style, path } or { error }.
 * Self-contained, so it can appear several times in one script.
 * @param {'paragraph'|'character'|'object'|'table'|'cell'} kind
 * @param {string} name - style name or path
 * @returns {string}
 */
export function styleLookupExpr(kind, name) {
    const { all, label } = STYLE_KINDS[kind];
    return `((wanted) => {
            const label = ${JSON.stringify(label)};
            if (typeof wanted !== 'string' || wanted === '') return { error: label + ' name is required' };
            const pathOf = ${stylePathFnExpr};
            const all = doc.${all};
            // Only styles whose own name could end the wanted path need a path check.
            const candidates = all.filter(s => s.name === wanted || wanted.endsWith('/' + s.name));
            let matches = candidates.filter(s => pathOf(s) === wanted);
            if (matches.length === 0) matches = candidates.filter(s => s.name === wanted);
            if (matches.length === 1) return { style: matches[0], path: pathOf(matches[0]) };
            if (matches.length > 1) {
                return { error: label + ' name "' + wanted + '" matches ' + matches.length + ' styles in different groups; use the path of one of: ' + matches.map(pathOf).join(', ') };
            }
            const lw = wanted.toLowerCase();
            const similar = all.filter(s => s.name && s.name.toLowerCase().includes(lw)).slice(0, 8).map(pathOf);
            return { error: label + ' not found: ' + wanted + (similar.length ? '. Similar: ' + similar.join(', ') : '') };
        })(${JSON.stringify(name)})`;
}

/**
 * Statements that bind `varName` to the style, or return { success: false, error }
 * from the surrounding script when it is not found or is ambiguous. Also binds
 * `${varName}Path` to the style's path.
 * @param {string} varName
 * @param {'paragraph'|'character'|'object'|'table'|'cell'} kind
 * @param {string} name - style name or path
 * @returns {string}
 */
export function styleLookupSnippet(varName, kind, name) {
    return `
            const _${varName}Found = ${styleLookupExpr(kind, name)};
            if (_${varName}Found.error) return { success: false, error: _${varName}Found.error };
            const ${varName} = _${varName}Found.style;
            const ${varName}Path = _${varName}Found.path;
    `;
}

/** Description for styleName schema properties. */
export function styleNameDescription(kindLabel) {
    return `${kindLabel} name, or its path through style groups (e.g. "Group/Style") when the name is used in more than one group. Styles inside groups are found too.`;
}
