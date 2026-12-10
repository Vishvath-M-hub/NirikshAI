/**
 * Pure-JS PDF 1.4 byte generator (shared by browser SampleDocumentKit & Node generator script).
 * Every generated document is explicitly labeled SYNTHETIC — FOR TESTING ONLY.
 */

function escapePdfText(str) {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export function buildPdfBytes(lines, info = {}) {
  const safeLines = lines && lines.length > 0 ? lines : [' '];
  const linesPerPage = 42;
  const pages = [];
  for (let i = 0; i < safeLines.length; i += linesPerPage) {
    pages.push(safeLines.slice(i, i + linesPerPage));
  }

  const objects = [];
  const pageObjIds = [];
  const firstPageObjId = 5;

  pages.forEach((_, idx) => {
    pageObjIds.push(firstPageObjId + idx * 2 + 1);
  });

  objects.push({
    id: 1,
    body: '<< /Type /Catalog /Pages 2 0 R >>',
  });
  objects.push({
    id: 2,
    body: `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`,
  });
  objects.push({
    id: 3,
    body: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  });
  objects.push({
    id: 4,
    body: `<< /Title (${escapePdfText(info.title || 'AICTE Compliance Document — SYNTHETIC — FOR TESTING ONLY')}) /Author (${escapePdfText(info.author || 'NirikshAI Synthetic Generator')}) /Subject (${escapePdfText(info.subject || 'SYNTHETIC — FOR TESTING ONLY')}) /Producer (${escapePdfText(info.producer || 'NirikshAI Official Document Generator')}) /Creator (${escapePdfText(info.creator || 'NirikshAI')}) /CreationDate (${escapePdfText(info.creationDate || "D:20261025103000+05'30'")}) >>`,
  });

  pages.forEach((pageLines, idx) => {
    const contentId = firstPageObjId + idx * 2;
    const pageId = contentId + 1;

    const ops = ['BT', '/F1 10 Tf', '48 780 Td', '15 TL'];
    pageLines.forEach((line, lineIdx) => {
      const prefix = lineIdx === 0 ? '' : 'T* ';
      ops.push(`${prefix}(${escapePdfText(line)}) Tj`);
    });
    // Add clear footer label on every page
    ops.push('0 -40 Td');
    ops.push('/F1 8.5 Tf');
    ops.push(`(${escapePdfText(`SYNTHETIC — FOR TESTING ONLY | Page ${idx + 1} of ${pages.length}`)}) Tj`);
    ops.push('ET');
    const streamStr = ops.join('\n');

    objects.push({
      id: contentId,
      body: `<< /Length ${streamStr.length} >>\nstream\n${streamStr}\nendstream`,
    });
    objects.push({
      id: pageId,
      body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`,
    });
  });

  let pdf = '%PDF-1.4\n';
  const offsets = [0];

  for (const obj of objects) {
    offsets[obj.id] = pdf.length;
    pdf += `${obj.id} 0 obj\n${obj.body}\nendobj\n`;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}

export function buildBlankScanPdfBytes() {
  return new TextEncoder().encode(
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>\nendobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF\n',
  );
}
