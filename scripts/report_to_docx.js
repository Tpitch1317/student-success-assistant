// Converts markdown (headings, paragraphs, bullets, checkboxes, pipe tables, blockquotes, *italic*, ---) into a Word
// document. Used for the report and the presentation notes; the title comes from the first file's "# " heading.
const fs = require("fs");
const path = require("path");
// Needs the docx package once: npm install docx@9.5.1
// Usage: node scripts/report_to_docx.js report/Student-Success-Assistant-Report.docx report/report.md report/ai_use_statement.md
const d = require("docx");
const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType,
  HeadingLevel, LevelFormat, AlignmentType, BorderStyle, Footer, PageNumber } = d;

const [, , outPath, ...mdPaths] = process.argv;
const FONT = "Calibri";
const VIOLET = "5B21B6";
const CONTENT_W = 9360; // US Letter, 1" margins

function runs(text, base = {}) {
  // **bold**, *italic*, `code`, [CONFIRM: ...] (highlighted so it can't be missed)
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*?\*|`[^`]+`|\[CONFIRM[^\]]*\])/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), font: FONT, ...base }));
    const t = m[0];
    if (t.startsWith("**")) out.push(new TextRun({ text: t.slice(2, -2).replace(/`/g, ""), bold: true, font: FONT, ...base }));
    else if (t.startsWith("*")) out.push(new TextRun({ text: t.slice(1, -1), italics: true, font: FONT, ...base }));
    else if (t.startsWith("`")) out.push(new TextRun({ text: t.slice(1, -1), font: "Consolas", size: 20, ...base }));
    else out.push(new TextRun({ text: t.replace(/`/g, ""), bold: true, shading: { type: ShadingType.CLEAR, color: "auto", fill: "FEF08A" }, font: FONT, ...base }));
    last = m.index + t.length;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), font: FONT, ...base }));
  return out;
}

function table(lines) {
  const rows = lines.filter((l) => !/^\|\s*-/.test(l)).map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
  const n = rows[0].length;
  // Share the width by text length, but never narrower than a column's longest word, so no word is split.
  const longestWord = (i) => Math.max(...rows.map((r) => Math.max(0, ...(r[i] || "").replace(/[*`]/g, "").split(/\s+/).map((w) => w.length))));
  const lens = Array.from({ length: n }, (_, i) => Math.max(...rows.map((r) => Math.min((r[i] || "").length, 60)), Math.ceil(longestWord(i) * 1.7) + 2, 6));
  const total = lens.reduce((a, b) => a + b, 0);
  const widths = lens.map((l) => Math.floor((CONTENT_W * l) / total));
  widths[n - 1] += CONTENT_W - widths.reduce((a, b) => a + b, 0);
  const border = { style: BorderStyle.SINGLE, size: 4, color: "D9D4EA" };
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: widths,
    rows: rows.map((r, ri) => new TableRow({
      tableHeader: ri === 0,
      children: r.map((c, ci) => new TableCell({
        width: { size: widths[ci], type: WidthType.DXA },
        borders: { top: border, bottom: border, left: border, right: border },
        shading: ri === 0 ? { type: ShadingType.CLEAR, color: "auto", fill: "EDE9FE" } : undefined,
        margins: { top: 60, bottom: 60, left: 100, right: 100 },
        children: [new Paragraph({ children: runs(c, { size: 19, bold: ri === 0 ? true : undefined, color: ri === 0 ? "3B0764" : undefined }) })],
      })),
    })),
  });
}

function convert(md) {
  const out = [];
  const lines = md.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim()) continue;
    if (l.startsWith("|")) {
      const block = [];
      while (i < lines.length && lines[i].startsWith("|")) block.push(lines[i++]);
      i--;
      out.push(table(block), new Paragraph({ spacing: { after: 120 }, children: [] }));
    } else if (l.startsWith("# ")) out.push(new Paragraph({ heading: HeadingLevel.TITLE, children: runs(l.slice(2)) }));
    else if (l.startsWith("## ")) out.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: runs(l.slice(3)) }));
    else if (l.startsWith("### ")) out.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: runs(l.slice(4)) }));
    else if (l.startsWith("> ")) out.push(new Paragraph({
      shading: { type: ShadingType.CLEAR, color: "auto", fill: "FEF3C7" },
      border: { left: { style: BorderStyle.SINGLE, size: 18, color: "F59E0B", space: 8 } },
      spacing: { after: 160 }, children: runs(l.slice(2), { color: "78350F" }),
    }));
    else if (/^-{3,}\s*$/.test(l)) out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "D9D4EA", space: 4 } }, spacing: { after: 200 }, children: [] }));
    else if (/^\s*- \[[ xX]\] /.test(l)) out.push(new Paragraph({ indent: { left: 360, hanging: 360 }, spacing: { after: 80 },
      children: [new TextRun({ text: /\[[xX]\]/.test(l) ? "☑  " : "☐  ", font: "Segoe UI Symbol", size: 24 }), ...runs(l.replace(/^\s*- \[[ xX]\] /, ""))] }));
    else if (/^\s*- /.test(l)) out.push(new Paragraph({ numbering: { reference: "bullets", level: 0 }, spacing: { after: 60 }, children: runs(l.replace(/^\s*- /, "")) }));
    else out.push(new Paragraph({ spacing: { after: 140 }, children: runs(l) }));
  }
  return out;
}

const children = [];
mdPaths.forEach((p, idx) => {
  let md = fs.readFileSync(p, "utf8");
  if (idx > 0) md = md.replace(/^# /, "## "); // appended documents become sections
  children.push(...convert(md));
});
// Section 7 in the report points to the separate file; it is appended here, so drop that pointer line.
const doc = new Document({
  creator: "Taylor Pitchell",
  title: ((fs.readFileSync(mdPaths[0], "utf8").match(/^# (.+)$/m) || [])[1] || "Student Success Assistant").replace(/[*`]/g, ""),
  styles: {
    default: { document: { run: { font: FONT, size: 22 }, paragraph: { spacing: { line: 276 } } } },
    paragraphStyles: [
      { id: "Title", name: "Title", basedOn: "Normal", next: "Normal", run: { font: FONT, size: 40, bold: true, color: VIOLET }, paragraph: { spacing: { before: 0, after: 120 }, keepNext: true } },
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 28, bold: true, color: VIOLET }, paragraph: { spacing: { before: 320, after: 120 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 24, bold: true, color: "17151F" }, paragraph: { spacing: { before: 220, after: 100 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [{ reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] }] },
  sections: [{
    properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ font: FONT, size: 18, color: "6B6782", children: ["Student Success Assistant · MOS 2198A · page ", PageNumber.CURRENT] })] })] }) },
    children,
  }],
});
Packer.toBuffer(doc).then((b) => { fs.writeFileSync(outPath, b); console.log("wrote", outPath, b.length, "bytes"); });
