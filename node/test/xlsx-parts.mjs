// The parts of a small workbook, written by hand, for the xlsx kits' tests.
// Importing it also gives Node the DOMParser those kits read XML with.
import jsdomPkg from 'jsdom';

globalThis.DOMParser = new jsdomPkg.JSDOM('').window.DOMParser;

// Cells: a text, a number, a formula with its stored value.
export const str = (ref, t) => `<c r="${ref}" t="inlineStr"><is><t>${t}</t></is></c>`;
export const num = (ref, v) => `<c r="${ref}"><v>${v}</v></c>`;
export const fx = (ref, f, v = 0) => `<c r="${ref}"><f>${f}</f><v>${v}</v></c>`;
export const row = (r, cells) => `<row r="${r}">${cells.join('')}</row>`;
export const sheet = (rows, tail = '') => `<?xml version="1.0"?><worksheet xmlns="ws"><sheetData>${rows.join('')}</sheetData>${tail}</worksheet>`;

// A .rels part, one [id, type, target, mode] each.
export const rels = (list) => `<?xml version="1.0"?><Relationships xmlns="rel">${
  list.map(([id, type, target, mode]) => `<Relationship Id="${id}" Type=".../${type}" Target="${target}"${mode ? ` TargetMode="${mode}"` : ''}/>`).join('')}</Relationships>`;

// The parts of a workbook holding `sheets`, a name to its XML, in order:
// rId1 and sheet1.xml are the first. `tail` follows <sheets> in workbook.xml,
// and `links` are further relationships for it to name.
export const workbook = (sheets, { tail = '', links = [] } = {}) => {
  const names = Object.keys(sheets);
  return [
    ['[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="ct"/>'],
    ['xl/workbook.xml', `<?xml version="1.0"?><workbook xmlns="wb" xmlns:r="rel"><sheets>${
      names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${tail}</workbook>`],
    ['xl/_rels/workbook.xml.rels', rels([...names.map((n, i) => [`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`]), ...links])],
    ...names.map((n, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheets[n]]),
  ];
};

// The same parts with some replaced by path, `{ path: xml }`.
export const withParts = (parts, swaps) => parts.map(([p, xml]) => [p, swaps[p] ?? xml]);
