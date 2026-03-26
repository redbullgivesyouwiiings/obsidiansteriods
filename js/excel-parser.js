/**
 * ExcelParser - Parses CSV and XLSX files without external dependencies.
 * XLSX parsing uses a minimal ZIP reader + browser DecompressionStream + DOMParser.
 * Attaches to window.ObsidianSteroids namespace.
 */
(function () {
  'use strict';

  class ExcelParser {
    constructor() {
      this._sheets = [];
    }

    // ─── CSV Parsing ───────────────────────────────────────────────

    /**
     * Parse CSV text into headers and rows.
     * Handles quoted fields, embedded commas, newlines inside quotes, and escaped quotes.
     * @param {string} text - Raw CSV text
     * @returns {{ headers: string[], rows: string[][], sheetName: string }}
     */
    parseCSV(text) {
      if (!text || typeof text !== 'string') {
        return { headers: [], rows: [], sheetName: 'Sheet1' };
      }

      const lines = this._tokenizeCSV(text);
      if (lines.length === 0) {
        return { headers: [], rows: [], sheetName: 'Sheet1' };
      }

      const headers = lines[0].map(h => h.trim());
      const rows = lines.slice(1).filter(r => r.some(cell => cell.trim() !== ''));

      return { headers, rows, sheetName: 'Sheet1' };
    }

    /**
     * Tokenize CSV text into a 2D array of strings.
     * RFC 4180 compliant with common extensions.
     */
    _tokenizeCSV(text) {
      const rows = [];
      let currentRow = [];
      let currentField = '';
      let inQuotes = false;
      let i = 0;

      while (i < text.length) {
        const ch = text[i];

        if (inQuotes) {
          if (ch === '"') {
            if (i + 1 < text.length && text[i + 1] === '"') {
              currentField += '"';
              i += 2;
            } else {
              inQuotes = false;
              i++;
            }
          } else {
            currentField += ch;
            i++;
          }
        } else {
          if (ch === '"') {
            inQuotes = true;
            i++;
          } else if (ch === ',') {
            currentRow.push(currentField);
            currentField = '';
            i++;
          } else if (ch === '\r') {
            currentRow.push(currentField);
            currentField = '';
            rows.push(currentRow);
            currentRow = [];
            if (i + 1 < text.length && text[i + 1] === '\n') {
              i += 2;
            } else {
              i++;
            }
          } else if (ch === '\n') {
            currentRow.push(currentField);
            currentField = '';
            rows.push(currentRow);
            currentRow = [];
            i++;
          } else {
            currentField += ch;
            i++;
          }
        }
      }

      // Push last field / row
      if (currentField !== '' || currentRow.length > 0) {
        currentRow.push(currentField);
        rows.push(currentRow);
      }

      return rows;
    }

    // ─── XLSX Parsing ──────────────────────────────────────────────

    /**
     * Parse an XLSX ArrayBuffer.
     * @param {ArrayBuffer} arrayBuffer
     * @returns {Promise<Array<{ headers: string[], rows: string[][], sheetName: string }>>}
     */
    async parseXLSX(arrayBuffer) {
      if (!arrayBuffer || arrayBuffer.byteLength === 0) {
        throw new Error('Empty or invalid XLSX data');
      }

      const entries = await this._readZip(arrayBuffer);

      // Parse shared strings
      const sharedStrings = this._parseSharedStrings(entries);

      // Parse workbook to get sheet names
      const sheetNames = this._parseWorkbook(entries);

      // Parse each worksheet
      const sheets = [];
      let sheetIndex = 1;

      while (true) {
        const path = 'xl/worksheets/sheet' + sheetIndex + '.xml';
        const entry = entries.get(path);
        if (!entry) break;

        const xml = this._decodeUTF8(entry);
        const parsed = this._parseWorksheet(xml, sharedStrings);
        const name = sheetNames[sheetIndex - 1] || ('Sheet' + sheetIndex);

        if (parsed.length > 0) {
          const headers = parsed[0].map(h => (h || '').trim());
          const rows = parsed.slice(1).filter(r => r.some(c => (c || '').trim() !== ''));
          sheets.push({ headers, rows, sheetName: name });
        } else {
          sheets.push({ headers: [], rows: [], sheetName: name });
        }

        sheetIndex++;
      }

      if (sheets.length === 0) {
        throw new Error('No worksheets found in XLSX file');
      }

      return sheets;
    }

    // ─── Minimal ZIP Reader ────────────────────────────────────────

    /**
     * Read a ZIP archive and return a Map of filename -> Uint8Array (decompressed).
     * Parses the central directory for reliability.
     */
    async _readZip(buffer) {
      const data = new Uint8Array(buffer);
      const view = new DataView(buffer);
      const entries = new Map();

      // Find End of Central Directory record (search from the end)
      let eocdOffset = -1;
      for (let i = data.length - 22; i >= 0 && i >= data.length - 65557; i--) {
        if (view.getUint32(i, true) === 0x06054b50) {
          eocdOffset = i;
          break;
        }
      }

      if (eocdOffset === -1) {
        throw new Error('Invalid ZIP: End of Central Directory not found');
      }

      const cdOffset = view.getUint32(eocdOffset + 16, true);
      const cdEntries = view.getUint16(eocdOffset + 10, true);

      let offset = cdOffset;

      for (let i = 0; i < cdEntries; i++) {
        if (view.getUint32(offset, true) !== 0x02014b50) {
          throw new Error('Invalid central directory entry');
        }

        const compressionMethod = view.getUint16(offset + 10, true);
        const compressedSize = view.getUint32(offset + 20, true);
        const uncompressedSize = view.getUint32(offset + 24, true);
        const nameLen = view.getUint16(offset + 28, true);
        const extraLen = view.getUint16(offset + 30, true);
        const commentLen = view.getUint16(offset + 32, true);
        const localHeaderOffset = view.getUint32(offset + 42, true);

        const nameBytes = data.slice(offset + 46, offset + 46 + nameLen);
        const fileName = this._decodeUTF8(nameBytes);

        // Read data from local file header
        const localView = new DataView(buffer, localHeaderOffset);
        if (localView.getUint32(0, true) !== 0x04034b50) {
          throw new Error('Invalid local file header for: ' + fileName);
        }

        const localNameLen = localView.getUint16(26, true);
        const localExtraLen = localView.getUint16(28, true);
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;

        const compressedData = data.slice(dataStart, dataStart + compressedSize);

        if (compressionMethod === 0) {
          // STORED
          entries.set(fileName, compressedData);
        } else if (compressionMethod === 8) {
          // DEFLATE
          try {
            const decompressed = await this._inflate(compressedData, uncompressedSize);
            entries.set(fileName, decompressed);
          } catch (e) {
            console.warn('Failed to decompress:', fileName, e);
          }
        }

        offset += 46 + nameLen + extraLen + commentLen;
      }

      return entries;
    }

    /**
     * Decompress DEFLATE data using the browser's DecompressionStream.
     */
    async _inflate(compressedData, expectedSize) {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      const reader = ds.readable.getReader();

      writer.write(compressedData);
      writer.close();

      const chunks = [];
      let totalLen = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        totalLen += value.length;
      }

      const result = new Uint8Array(totalLen);
      let pos = 0;
      for (const chunk of chunks) {
        result.set(chunk, pos);
        pos += chunk.length;
      }

      return result;
    }

    /**
     * Decode a Uint8Array as UTF-8 text.
     */
    _decodeUTF8(bytes) {
      return new TextDecoder('utf-8').decode(bytes);
    }

    // ─── XLSX XML Parsing ──────────────────────────────────────────

    /**
     * Parse shared strings from xl/sharedStrings.xml.
     */
    _parseSharedStrings(entries) {
      const xml = entries.get('xl/sharedStrings.xml');
      if (!xml) return [];

      const text = this._decodeUTF8(xml);
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      const siElements = doc.getElementsByTagName('si');
      const strings = [];

      for (let i = 0; i < siElements.length; i++) {
        // Collect all <t> text within each <si>
        const tElements = siElements[i].getElementsByTagName('t');
        let val = '';
        for (let j = 0; j < tElements.length; j++) {
          val += tElements[j].textContent || '';
        }
        strings.push(val);
      }

      return strings;
    }

    /**
     * Parse workbook.xml to extract sheet names in order.
     */
    _parseWorkbook(entries) {
      const xml = entries.get('xl/workbook.xml');
      if (!xml) return [];

      const text = this._decodeUTF8(xml);
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      const sheetEls = doc.getElementsByTagName('sheet');
      const names = [];

      for (let i = 0; i < sheetEls.length; i++) {
        names.push(sheetEls[i].getAttribute('name') || ('Sheet' + (i + 1)));
      }

      return names;
    }

    /**
     * Parse a worksheet XML and return a 2D array of cell values.
     */
    _parseWorksheet(xml, sharedStrings) {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const rows = doc.getElementsByTagName('row');
      const result = [];
      let maxCol = 0;

      for (let i = 0; i < rows.length; i++) {
        const rowEl = rows[i];
        const rowNum = parseInt(rowEl.getAttribute('r'), 10);
        const cells = rowEl.getElementsByTagName('c');
        const rowData = [];

        for (let j = 0; j < cells.length; j++) {
          const cell = cells[j];
          const ref = cell.getAttribute('r') || '';
          const colIndex = this._colRefToIndex(ref);
          const type = cell.getAttribute('t');
          const vEl = cell.getElementsByTagName('v')[0];
          let value = '';

          if (vEl) {
            const raw = vEl.textContent || '';
            if (type === 's') {
              // Shared string
              const idx = parseInt(raw, 10);
              value = sharedStrings[idx] || '';
            } else if (type === 'b') {
              value = raw === '1' ? 'TRUE' : 'FALSE';
            } else {
              value = raw;
            }
          } else {
            // Check for inline string
            const isEl = cell.getElementsByTagName('is')[0];
            if (isEl) {
              const tEl = isEl.getElementsByTagName('t')[0];
              value = tEl ? (tEl.textContent || '') : '';
            }
          }

          // Fill gaps
          while (rowData.length < colIndex) {
            rowData.push('');
          }
          rowData.push(value);
        }

        if (rowData.length > maxCol) maxCol = rowData.length;

        // Fill gaps in result rows
        while (result.length < rowNum - 1) {
          result.push([]);
        }
        result.push(rowData);
      }

      // Normalize row lengths
      for (let i = 0; i < result.length; i++) {
        while (result[i].length < maxCol) {
          result[i].push('');
        }
      }

      return result;
    }

    /**
     * Convert a cell reference like "B5" into a zero-based column index.
     */
    _colRefToIndex(ref) {
      let col = 0;
      for (let i = 0; i < ref.length; i++) {
        const ch = ref.charCodeAt(i);
        if (ch >= 65 && ch <= 90) {
          col = col * 26 + (ch - 64);
        } else if (ch >= 97 && ch <= 122) {
          col = col * 26 + (ch - 96);
        } else {
          break;
        }
      }
      return col - 1;
    }

    // ─── File Detection ────────────────────────────────────────────

    /**
     * Parse a File object (CSV or XLSX) based on extension.
     * @param {File} file
     * @returns {Promise<Array<{ headers: string[], rows: string[][], sheetName: string }>>}
     */
    async parseFile(file) {
      if (!file) throw new Error('No file provided');

      const name = file.name.toLowerCase();

      if (name.endsWith('.csv') || name.endsWith('.tsv') || name.endsWith('.txt')) {
        const text = await file.text();
        const sep = name.endsWith('.tsv') ? '\t' : ',';
        let csv;
        if (sep === '\t') {
          // For TSV, replace tabs with commas in a simple way — or just
          // adjust the tokenizer. We swap separator here for simplicity.
          csv = this._parseWithSeparator(text, sep);
        } else {
          csv = this.parseCSV(text);
        }
        return [csv];
      }

      if (name.endsWith('.xlsx')) {
        const buf = await file.arrayBuffer();
        return await this.parseXLSX(buf);
      }

      if (name.endsWith('.xls')) {
        throw new Error('Legacy .xls format is not supported. Please convert to .xlsx or .csv.');
      }

      throw new Error('Unsupported file type: ' + name);
    }

    /**
     * Parse text with a custom separator.
     */
    _parseWithSeparator(text, sep) {
      if (!text) return { headers: [], rows: [], sheetName: 'Sheet1' };

      const lines = text.split(/\r?\n/).filter(l => l.trim() !== '');
      if (lines.length === 0) return { headers: [], rows: [], sheetName: 'Sheet1' };

      const headers = lines[0].split(sep).map(h => h.trim());
      const rows = lines.slice(1).map(l => l.split(sep));

      return { headers, rows, sheetName: 'Sheet1' };
    }

    // ─── Dependency Analysis ───────────────────────────────────────

    /**
     * Analyze sheets and find dependencies.
     * @param {Array<{ headers: string[], rows: string[][], sheetName: string }>} sheets
     * @returns {{ nodes: Array, links: Array }}
     */
    findDependencies(sheets) {
      if (!sheets || sheets.length === 0) {
        return { nodes: [], links: [] };
      }

      const nodes = sheets.map((sheet, i) => ({
        id: i,
        label: sheet.sheetName,
        sheetName: sheet.sheetName,
        type: 'sheet',
        rowCount: sheet.rows.length,
        colCount: sheet.headers.length
      }));

      const links = [];
      const processed = new Set();

      for (let i = 0; i < sheets.length; i++) {
        for (let j = i + 1; j < sheets.length; j++) {
          const key = i + '-' + j;
          if (processed.has(key)) continue;
          processed.add(key);

          const dep = this._compareSheets(sheets[i], sheets[j], i, j);
          if (dep) {
            links.push(dep);
          }
        }
      }

      return { nodes, links };
    }

    /**
     * Compare two sheets and return a link descriptor if dependencies exist.
     */
    _compareSheets(sheetA, sheetB, idA, idB) {
      const matchingHeaders = [];
      const sharedValues = [];
      let strength = 0;

      // 1. Compare headers (case-insensitive, trimmed)
      const headersA = sheetA.headers.map(h => h.toLowerCase().trim());
      const headersB = sheetB.headers.map(h => h.toLowerCase().trim());

      for (let ai = 0; ai < headersA.length; ai++) {
        if (!headersA[ai]) continue;
        for (let bi = 0; bi < headersB.length; bi++) {
          if (!headersB[bi]) continue;
          if (headersA[ai] === headersB[bi]) {
            matchingHeaders.push({
              headerA: sheetA.headers[ai],
              headerB: sheetB.headers[bi],
              colA: ai,
              colB: bi
            });
            strength += 3;
          } else if (this._isSimilarHeader(headersA[ai], headersB[bi])) {
            matchingHeaders.push({
              headerA: sheetA.headers[ai],
              headerB: sheetB.headers[bi],
              colA: ai,
              colB: bi,
              fuzzy: true
            });
            strength += 1;
          }
        }
      }

      // 2. For matching headers, check shared values
      for (const match of matchingHeaders) {
        const valsA = new Set();
        for (const row of sheetA.rows) {
          const v = (row[match.colA] || '').trim();
          if (v) valsA.add(v.toLowerCase());
        }

        let sharedCount = 0;
        for (const row of sheetB.rows) {
          const v = (row[match.colB] || '').trim();
          if (v && valsA.has(v.toLowerCase())) {
            sharedCount++;
          }
        }

        if (sharedCount > 0) {
          sharedValues.push({
            header: match.headerA,
            count: sharedCount
          });
          strength += Math.min(sharedCount, 10);
        }
      }

      // 3. If no header matches, do a broader value scan on first few columns
      if (matchingHeaders.length === 0) {
        const colLimit = Math.min(5, headersA.length, headersB.length);
        for (let ai = 0; ai < Math.min(colLimit, headersA.length); ai++) {
          const valsA = new Set();
          for (const row of sheetA.rows) {
            const v = (row[ai] || '').trim();
            if (v && v.length > 1) valsA.add(v.toLowerCase());
          }
          if (valsA.size === 0) continue;

          for (let bi = 0; bi < Math.min(colLimit, headersB.length); bi++) {
            let matches = 0;
            for (const row of sheetB.rows) {
              const v = (row[bi] || '').trim();
              if (v && valsA.has(v.toLowerCase())) matches++;
            }
            if (matches >= 2) {
              sharedValues.push({
                header: sheetA.headers[ai] + ' / ' + sheetB.headers[bi],
                count: matches
              });
              strength += Math.min(matches, 5);
            }
          }
        }
      }

      if (strength === 0) return null;

      let label = '';
      if (matchingHeaders.length > 0) {
        label = matchingHeaders.map(m => m.headerA + (m.fuzzy ? ' ~' : '')).join(', ');
      }
      if (sharedValues.length > 0) {
        const svLabel = sharedValues.map(s => s.count + ' shared in "' + s.header + '"').join('; ');
        label = label ? label + ' | ' + svLabel : svLabel;
      }

      return {
        source: idA,
        target: idB,
        label,
        strength,
        matchingHeaders,
        sharedValues
      };
    }

    /**
     * Check if two header names are similar (common patterns).
     */
    _isSimilarHeader(a, b) {
      // Remove common suffixes/prefixes for comparison
      const normalize = s => s
        .replace(/[_\-\s]+/g, '')
        .replace(/^(fk|pk|id)/, '')
        .replace(/(id|key|code|num|no|number)$/, '');

      const na = normalize(a);
      const nb = normalize(b);

      if (na.length < 2 || nb.length < 2) return false;

      // One contains the other
      if (na.includes(nb) || nb.includes(na)) return true;

      // Check if one is a prefix of the other with common suffixes
      if (a.endsWith('id') && b.endsWith('id')) {
        const coreA = a.replace(/id$/, '');
        const coreB = b.replace(/id$/, '');
        if (coreA === coreB) return true;
      }

      if (a.endsWith('name') && b.endsWith('name')) {
        const coreA = a.replace(/name$/, '');
        const coreB = b.replace(/name$/, '');
        if (coreA === coreB) return true;
      }

      return false;
    }
  }

  // ─── Attach to namespace ───────────────────────────────────────

  window.ObsidianSteroids = window.ObsidianSteroids || {};
  window.ObsidianSteroids.ExcelParser = ExcelParser;

})();
