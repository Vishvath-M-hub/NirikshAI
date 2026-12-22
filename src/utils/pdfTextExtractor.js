/**
 * Lightweight browser-side PDF text & metadata extractor.
 * Supports plain text streams and FlateDecode streams via DecompressionStream.
 */

function decodePdfLiteralString(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === 'n') { out += '\n'; i++; }
      else if (next === 'r') { out += '\r'; i++; }
      else if (next === 't') { out += '\t'; i++; }
      else if (next === '(' || next === ')' || next === '\\') { out += next; i++; }
      else if (/[0-7]/.test(next)) {
        const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] || '';
        out += String.fromCharCode(parseInt(oct, 8));
        i += oct.length;
      } else {
        out += next;
        i++;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function extractTextOperators(streamStr) {
  const chunks = [];
  // Match BT ... ET blocks or standalone Tj / TJ calls
  const tjArrayRegex = /\[((?:[^[\]]|\([^)]*\))*)\]\s*TJ/g;
  let m;
  while ((m = tjArrayRegex.exec(streamStr)) !== null) {
    const inner = m[1];
    const strRegex = /\(((?:\\.|[^\\)])*)\)/g;
    let s;
    let line = '';
    while ((s = strRegex.exec(inner)) !== null) {
      line += decodePdfLiteralString(s[1]);
    }
    if (line.trim()) chunks.push(line.trim());
  }

  // Match simple (text) Tj or ' / "
  const tjSimpleRegex = /\(((?:\\.|[^\\)])*)\)\s*(?:Tj|'|")/g;
  while ((m = tjSimpleRegex.exec(streamStr)) !== null) {
    const text = decodePdfLiteralString(m[1]).trim();
    if (text) chunks.push(text);
  }

  return chunks;
}

async function tryInflateBytes(bytes) {
  if (typeof DecompressionStream === 'undefined') return null;
  for (const format of ['deflate', 'deflate-raw']) {
    try {
      const ds = new DecompressionStream(format);
      const writer = ds.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const reader = ds.readable.getReader();
      const parts = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        total += value.length;
      }
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const part of parts) {
        merged.set(part, offset);
        offset += part.length;
      }
      return new TextDecoder('latin1').decode(merged);
    } catch {
      // try next format
    }
  }
  return null;
}

function extractInfoField(rawText, key) {
  const regex = new RegExp(`/${key}\\s*\\(((?:\\\\.|[^\\\\)])*)\\)`, 'i');
  const match = rawText.match(regex);
  return match ? decodePdfLiteralString(match[1]).trim() : '';
}

export async function extractPdfContent(fileOrBuffer) {
  let buffer;
  if (fileOrBuffer instanceof ArrayBuffer) {
    buffer = fileOrBuffer;
  } else if (fileOrBuffer && typeof fileOrBuffer.arrayBuffer === 'function') {
    buffer = await fileOrBuffer.arrayBuffer();
  } else {
    return {
      text: '',
      lines: [],
      pageCount: 0,
      metadata: {},
      isCorrupted: true,
      hasExtractableText: false,
    };
  }

  const bytes = new Uint8Array(buffer);
  const latin1 = new TextDecoder('latin1').decode(bytes);
  const isPdfHeader = latin1.startsWith('%PDF-');

  if (!isPdfHeader && bytes.length > 0) {
    // Fallback if someone uploads a plain text file renamed as .pdf or invalid file
    return {
      text: '',
      lines: [],
      pageCount: 0,
      metadata: {},
      isCorrupted: true,
      hasExtractableText: false,
    };
  }

  const pageMatches = latin1.match(/\/Type\s*\/Page\b(?!s)/g);
  const pageCount = pageMatches ? pageMatches.length : 1;

  const metadata = {
    title: extractInfoField(latin1, 'Title'),
    author: extractInfoField(latin1, 'Author'),
    subject: extractInfoField(latin1, 'Subject'),
    creator: extractInfoField(latin1, 'Creator'),
    producer: extractInfoField(latin1, 'Producer'),
    creationDate: extractInfoField(latin1, 'CreationDate'),
    modDate: extractInfoField(latin1, 'ModDate'),
  };

  const extractedLines = [];

  // Iterate over stream ... endstream blocks
  const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n([\s\S]*?)\r?\n?endstream/g;
  let match;
  while ((match = streamRegex.exec(latin1)) !== null) {
    const dict = match[1];
    const bodyStart = match.index + match[0].indexOf(match[2]);
    const bodyEnd = bodyStart + match[2].length;

    if (/\/FlateDecode/i.test(dict)) {
      const slice = bytes.slice(bodyStart, bodyEnd);
      const inflated = await tryInflateBytes(slice);
      if (inflated) {
        extractedLines.push(...extractTextOperators(inflated));
      }
    } else {
      extractedLines.push(...extractTextOperators(match[2]));
    }
  }

  // Also check if any uncompressed Tj operators sit outside matched stream headers
  if (extractedLines.length === 0) {
    extractedLines.push(...extractTextOperators(latin1));
  }

  const deduplicated = extractedLines
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const fullText = deduplicated.join('\n');
  const hasExtractableText = fullText.trim().length > 15;
  const printableChars = (fullText.match(/[A-Za-z0-9\s.,:/()-]/g) || []).length;
  const printableRatio = fullText.length > 0 ? printableChars / fullText.length : 0;
  const extractionQuality = !hasExtractableText
    ? 0
    : Math.min(99, Math.round(45 + Math.min(fullText.length, 600) / 15 + printableRatio * 15));

  return {
    text: fullText,
    lines: deduplicated,
    pageCount,
    metadata,
    isCorrupted: !isPdfHeader,
    hasExtractableText,
    extractionQuality,
    isLowQualityScan: hasExtractableText && extractionQuality < 65,
  };
}
