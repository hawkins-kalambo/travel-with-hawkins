import { deflateRawSync } from "node:zlib";

// A small Excel (.xlsx) writer for our reports: styles, formulas, frozen
// titles, column widths and column charts. Written here because the usual
// package is no longer maintained and has open security warnings.
//
// A formula cell also carries its answer, so the totals show in phone and
// email previews, which don't calculate.

const FORMATS = { money: "#,##0;[Red]-#,##0;0", count: "#,##0", percent: "0%", one: "0.0" } as const;
type Look = { bold?: boolean; size?: number; color?: string; fill?: string; line?: "thin" | "top"; format?: keyof typeof FORMATS; align?: "right" | "center"; wrap?: boolean };
const NAVY = "0D2655";
const LOOKS = {
  plain: {},
  title: { bold: true, size: 18, color: NAVY },
  subtitle: { size: 11, color: "5B6B82" },
  head: { bold: true, color: "FFFFFF", fill: NAVY },
  headRight: { bold: true, color: "FFFFFF", fill: NAVY, align: "right" },
  section: { bold: true, color: NAVY, fill: "E4ECF7" },
  text: { line: "thin", wrap: true },
  money: { line: "thin", format: "money" },
  count: { line: "thin", format: "count" },
  percent: { line: "thin", format: "percent" },
  one: { line: "thin", format: "one" },
  right: { line: "thin", align: "right" },
  totalText: { bold: true, line: "top" },
  totalMoney: { bold: true, line: "top", format: "money" },
  totalCount: { bold: true, line: "top", format: "count" },
  keyText: { bold: true, size: 12, color: NAVY, fill: "FFF1E8", line: "top" },
  keyMoney: { bold: true, size: 12, color: NAVY, fill: "FFF1E8", line: "top", format: "money" },
  note: { color: "43566A", wrap: true },
  warning: { bold: true, color: "B34A00", fill: "FFF1E8", wrap: true },
} as const satisfies Record<string, Look>;
export type LookName = keyof typeof LOOKS;

export type Cell = null | { value: string | number | null; look?: LookName; /** Without the "=", for example SUM(B2:B5). */ formula?: string };
export type ColumnChart = {
  title: string;
  /** Cell ranges on the same sheet: the labels, and one range per colour. */
  labels: string;
  series: { name: string; values: string; color: string }[];
  stacked?: boolean;
  /** Zero-based column and row of the top left and bottom right corners. */
  from: [number, number];
  to: [number, number];
};
export type Sheet = { name: string; widths: number[]; rows: Cell[][]; frozenRows?: number; merges?: string[]; heights?: Record<number, number>; chart?: ColumnChart; landscape?: boolean };

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g;
const xml = (value: unknown) => String(value).replace(CONTROL, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export function columnLetter(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

function stylesXml(): string {
  const fonts: string[] = [];
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const borders = ["<border><left/><right/><top/><bottom/><diagonal/></border>"];
  const formats = Object.values(FORMATS);
  const add = (list: string[], item: string) => (list.includes(item) ? list.indexOf(item) : list.push(item) - 1);
  const cells = (Object.values(LOOKS) as Look[]).map((look) => {
    const font = add(fonts, `<font>${look.bold ? "<b/>" : ""}<sz val="${look.size ?? 11}"/><color rgb="FF${look.color ?? "0B1931"}"/><name val="Calibri"/><family val="2"/></font>`);
    const fill = look.fill ? add(fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${look.fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const border = look.line
      ? add(borders, look.line === "top" ? `<border><left/><right/><top style="medium"><color rgb="FF${NAVY}"/></top><bottom/><diagonal/></border>` : '<border><left/><right/><top/><bottom style="thin"><color rgb="FFDDE3EC"/></bottom><diagonal/></border>')
      : 0;
    const format = look.format ? 164 + formats.indexOf(FORMATS[look.format]) : 0;
    const align = look.align ?? (look.format ? "right" : null);
    return `<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${align ? ` horizontal="${align}"` : ""}${look.wrap ? ' wrapText="1"' : ""}/></xf>`;
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="${formats.length}">${formats.map((code, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xml(code)}"/>`).join("")}</numFmts><fonts count="${fonts.length}">${fonts.join("")}</fonts><fills count="${fills.length}">${fills.join("")}</fills><borders count="${borders.length}">${borders.join("")}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${cells.length}">${cells.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

function sheetXml(sheet: Sheet, first: boolean): string {
  const looks = Object.keys(LOOKS);
  const rows = sheet.rows.map((row, r) => {
    const height = sheet.heights?.[r];
    const cells = row.map((cell, c) => {
      if (!cell) return "";
      const at = `r="${columnLetter(c)}${r + 1}" s="${looks.indexOf(cell.look ?? "plain")}"`;
      if (cell.formula) return `<c ${at}${typeof cell.value === "string" ? ' t="str"' : ""}><f>${xml(cell.formula)}</f><v>${xml(cell.value ?? 0)}</v></c>`;
      if (cell.value === null || cell.value === "") return `<c ${at}/>`;
      // Words are always stored as words, so text that starts with "=" can never run.
      return typeof cell.value === "number" ? `<c ${at}><v>${cell.value}</v></c>` : `<c ${at} t="inlineStr"><is><t xml:space="preserve">${xml(cell.value)}</t></is></c>`;
    });
    return `<row r="${r + 1}"${height ? ` ht="${height}" customHeight="1"` : ""}>${cells.join("")}</row>`;
  });
  const frozen = sheet.frozenRows ? `<pane ySplit="${sheet.frozenRows}" topLeftCell="A${sheet.frozenRows + 1}" activePane="bottomLeft" state="frozen"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0"${first ? ' tabSelected="1"' : ""} workbookViewId="0">${frozen}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18" customHeight="1"/><cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows.join("")}</sheetData>${sheet.merges?.length ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : ""}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${sheet.landscape ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="${sheet.chart ? 1 : 0}"/>${sheet.chart ? '<drawing r:id="rId1"/>' : ""}</worksheet>`;
}

/** The values of a range such as B5:G5, kept in the chart so previews can draw it. */
function cached(sheet: Sheet, range: string): (string | number)[] {
  const cell = (ref: string): [number, number] => {
    const [, letters, digits] = ref.match(/^([A-Z]+)(\d+)$/)!;
    return [[...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1, Number(digits) - 1];
  };
  const [[c1, r1], [c2, r2]] = range.split(":").map(cell) as [[number, number], [number, number]];
  const values: (string | number)[] = [];
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) values.push(sheet.rows[r]?.[c]?.value ?? "");
  return values;
}

function chartXml(sheet: Sheet, chart: ColumnChart): string {
  const ref = (range: string) => `'${sheet.name.replace(/'/g, "''")}'!${range.replace(/([A-Z]+)(\d+)/g, "$$$1$$$2")}`;
  const points = (values: (string | number)[]) => `<c:ptCount val="${values.length}"/>${values.map((v, i) => `<c:pt idx="${i}"><c:v>${xml(v)}</c:v></c:pt>`).join("")}`;
  const words = (size: number, bold = false) => `<a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${size}" b="${bold ? 1 : 0}"><a:solidFill><a:srgbClr val="${bold ? NAVY : "43566A"}"/></a:solidFill></a:defRPr></a:pPr>`;
  const text = (size: number) => `<c:txPr>${words(size)}<a:endParaRPr lang="en-GB"/></a:p></c:txPr>`;
  const series = chart.series.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${xml(s.name)}</c:v></c:tx><c:spPr><a:solidFill><a:srgbClr val="${s.color}"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/><c:cat><c:strRef><c:f>${xml(ref(chart.labels))}</c:f><c:strCache>${points(cached(sheet, chart.labels))}</c:strCache></c:strRef></c:cat><c:val><c:numRef><c:f>${xml(ref(s.values))}</c:f><c:numCache><c:formatCode>#,##0</c:formatCode>${points(cached(sheet, s.values))}</c:numCache></c:numRef></c:val></c:ser>`);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart><c:title><c:tx><c:rich>${words(1300, true)}<a:r><a:rPr lang="en-GB" sz="1300" b="1"><a:solidFill><a:srgbClr val="${NAVY}"/></a:solidFill></a:rPr><a:t>${xml(chart.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="${chart.stacked ? "stacked" : "clustered"}"/><c:varyColors val="0"/>${series.join("")}<c:gapWidth val="70"/>${chart.stacked ? '<c:overlap val="100"/>' : ""}<c:axId val="111"/><c:axId val="112"/></c:barChart><c:catAx><c:axId val="111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>${text(1000)}<c:crossAx val="112"/><c:crosses val="autoZero"/></c:catAx><c:valAx><c:axId val="112"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E6EBF3"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="#,##0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${text(1000)}<c:crossAx val="111"/><c:crosses val="autoZero"/></c:valAx></c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/>${text(1000)}</c:legend><c:plotVisOnly val="1"/></c:chart></c:chartSpace>`;
}

const drawingXml = (chart: ColumnChart) => {
  const corner = ([col, row]: [number, number]) => `<xdr:col>${col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>0</xdr:rowOff>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:twoCellAnchor><xdr:from>${corner(chart.from)}</xdr:from><xdr:to>${corner(chart.to)}</xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Chart" descr="${xml(chart.title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`;
};

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function zip(files: [string, string][]): Buffer {
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [path, body] of files) {
    const name = Buffer.from(path);
    const data = Buffer.from(body);
    const packed = deflateRawSync(data);
    const crc = (data.reduce((c, byte) => CRC[(c ^ byte) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
    // Fixed date (1 Jan 1980), so the same report always gives the same file.
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0);
    shared.writeUInt16LE(0x0800, 2);
    shared.writeUInt16LE(8, 4);
    shared.writeUInt16LE(0, 6);
    shared.writeUInt16LE(33, 8);
    shared.writeUInt32LE(crc, 10);
    shared.writeUInt32LE(packed.length, 14);
    shared.writeUInt32LE(data.length, 18);
    shared.writeUInt16LE(name.length, 22);
    local.push(Buffer.from("PK\x03\x04", "latin1"), shared, name, packed);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), shared, tail, name);
    offset += 30 + name.length + packed.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", 0, "latin1");
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

export function workbook(sheets: Sheet[], about: { title: string; author: string }): Buffer {
  const rels = (items: [string, string, string][]) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([id, type, target]) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`).join("")}</Relationships>`;
  const DOC = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const files: [string, string][] = [];
  const types: string[] = [];
  sheets.forEach((sheet, i) => {
    const n = i + 1;
    files.push([`xl/worksheets/sheet${n}.xml`, sheetXml(sheet, i === 0)]);
    types.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    if (!sheet.chart) return;
    files.push([`xl/worksheets/_rels/sheet${n}.xml.rels`, rels([["rId1", `${DOC}/drawing`, `../drawings/drawing${n}.xml`]])]);
    files.push([`xl/drawings/drawing${n}.xml`, drawingXml(sheet.chart)], [`xl/drawings/_rels/drawing${n}.xml.rels`, rels([["rId1", `${DOC}/chart`, `../charts/chart${n}.xml`]])], [`xl/charts/chart${n}.xml`, chartXml(sheet, sheet.chart)]);
    types.push(`<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/><Override PartName="/xl/charts/chart${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
  });
  return zip([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${types.join("")}</Types>`],
    ["_rels/.rels", rels([["rId1", `${DOC}/officeDocument`, "xl/workbook.xml"], ["rId2", "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", "docProps/core.xml"]])],
    ["docProps/core.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(about.title)}</dc:title><dc:creator>${xml(about.author)}</dc:creator></cp:coreProperties>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${DOC}"><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ["xl/_rels/workbook.xml.rels", rels([...sheets.map((_, i): [string, string, string] => [`rId${i + 1}`, `${DOC}/worksheet`, `worksheets/sheet${i + 1}.xml`]), [`rId${sheets.length + 1}`, `${DOC}/styles`, "styles.xml"]])],
    ["xl/styles.xml", stylesXml()],
    ...files,
  ]);
}
