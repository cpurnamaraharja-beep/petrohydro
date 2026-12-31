/**
 * ============================================================================
 * PETROHYDRO v3.1 — ZERO-DEPENDENCY OFFLINE EXCEL (.xlsx) EXPORTER
 * 100% Native Microsoft Excel LTSC 2024 / 365 / 2019 / LibreOffice Compatible:
 *   - Uses xl/sharedStrings.xml (t="s") — exact native Excel string table
 *   - Empty merged cells written as <c r="..." s="..."/> (zero inlineStr quirks)
 *   - Live Excel formulas (<f>) + pre-calculated cached values (<v>)
 *   - Strict ECMA-376 element order (sheets before calcPr, built-in numFmts)
 *   - 3 Worksheets: Hydraulic_Calc_Sheet, System_Curve_Data, Standards_Basis
 * ============================================================================
 */

(function (global) {
  'use strict';

  // ==================== MINIMAL PKZIP 2.0 WRITER (STORE, ASCII) ====================
  const CRC_TABLE = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[n] = c >>> 0;
  }

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function strToUtf8(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    const utf8 = unescape(encodeURIComponent(str));
    const arr = new Uint8Array(utf8.length);
    for (let i = 0; i < utf8.length; i++) arr[i] = utf8.charCodeAt(i);
    return arr;
  }

  function createZip(files) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const file of files) {
      const nameBytes = strToUtf8(file.name);
      const dataBytes = typeof file.content === 'string' ? strToUtf8(file.content) : file.content;
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local File Header (30 bytes + filename)
      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034B50, true); // Local file header signature
      lv.setUint16(4, 20, true);         // Version needed: 2.0
      lv.setUint16(6, 0, true);          // Flags: 0 (pure ASCII filenames)
      lv.setUint16(8, 0, true);          // Compression: 0 (STORE)
      lv.setUint16(10, 0x0000, true);    // Mod time
      lv.setUint16(12, 0x5421, true);    // Mod date
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      localParts.push(local, dataBytes);

      // Central Directory Header (46 bytes + filename)
      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014B50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0x0000, true);
      cv.setUint16(14, 0x5421, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);

      centralParts.push(central);
      offset += local.length + dataBytes.length;
    }

    const centralOffset = offset;
    let centralSize = 0;
    for (const c of centralParts) centralSize += c.length;

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054B50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, centralOffset, true);
    ev.setUint16(20, 0, true);

    const out = new Uint8Array(offset + centralSize + eocd.length);
    let pos = 0;
    for (const p of localParts) { out.set(p, pos); pos += p.length; }
    for (const p of centralParts) { out.set(p, pos); pos += p.length; }
    out.set(eocd, pos);
    return out;
  }

  // ==================== XML & SHARED STRINGS HELPERS ====================
  function escXmlText(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function colLetter(idx) {
    let s = '';
    let n = idx;
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function createSharedStrings() {
    const list = [];
    const map = new Map();
    let totalRefs = 0;
    return {
      add(str) {
        const key = String(str);
        totalRefs++;
        if (map.has(key)) return map.get(key);
        const idx = list.length;
        list.push(key);
        map.set(key, idx);
        return idx;
      },
      toXml() {
        let xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
        xml += `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${totalRefs}" uniqueCount="${list.length}">\n`;
        for (const s of list) {
          const needsPreserve = /^\s|\s$/.test(s);
          xml += needsPreserve
            ? `<si><t xml:space="preserve">${escXmlText(s)}</t></si>\n`
            : `<si><t>${escXmlText(s)}</t></si>\n`;
        }
        xml += '</sst>';
        return xml;
      }
    };
  }

  function buildSheetXml(rows, colWidths, merges, isFirstSheet, sst, hasDrawing) {
    const maxCol = colLetter(Math.max(colWidths.length, 1));
    const maxRow = Math.max(rows.length, 1);
    let xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    xml += '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">\n';
    xml += `<dimension ref="A1:${maxCol}${maxRow}"/>\n`;
    const tabSel = isFirstSheet ? ' tabSelected="1"' : '';
    xml += `<sheetViews><sheetView${tabSel} workbookViewId="0"/></sheetViews>\n`;
    xml += '<sheetFormatPr defaultRowHeight="16"/>\n';
    xml += '<cols>\n';
    colWidths.forEach((w, i) => {
      xml += `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>\n`;
    });
    xml += '</cols>\n<sheetData>\n';

    rows.forEach((row, rIdx) => {
      const rNum = rIdx + 1;
      const ht = row.height ? ` ht="${row.height}" customHeight="1"` : '';
      xml += `<row r="${rNum}"${ht}>`;
      row.cells.forEach((cell, cIdx) => {
        if (!cell) return;
        const ref = colLetter(cIdx + 1) + rNum;
        const sAttr = cell.s != null ? ` s="${cell.s}"` : '';

        if (cell.f) {
          const isStr = typeof cell.v === 'string';
          const isNum = typeof cell.v === 'number' && Number.isFinite(cell.v);
          const tAttr = isStr ? ' t="str"' : '';
          const vXml = isStr ? `<v>${escXmlText(cell.v)}</v>` : (isNum ? `<v>${cell.v}</v>` : '');
          xml += `<c r="${ref}"${sAttr}${tAttr}><f>${escXmlText(cell.f)}</f>${vXml}</c>`;
        } else if (typeof cell.v === 'number' && Number.isFinite(cell.v)) {
          xml += `<c r="${ref}"${sAttr}><v>${cell.v}</v></c>`;
        } else if (cell.v === '' || cell.v == null) {
          xml += `<c r="${ref}"${sAttr}/>`;
        } else {
          const idx = sst.add(cell.v);
          xml += `<c r="${ref}"${sAttr} t="s"><v>${idx}</v></c>`;
        }
      });
      xml += '</row>\n';
    });

    xml += '</sheetData>\n';
    if (merges && merges.length > 0) {
      xml += `<mergeCells count="${merges.length}">\n`;
      merges.forEach((m) => { xml += `<mergeCell ref="${m}"/>\n`; });
      xml += '</mergeCells>\n';
    }
    xml += '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>\n';
    if (hasDrawing) {
      xml += '<drawing r:id="rId1"/>\n';
    }
    xml += '</worksheet>';
    return xml;
  }

  function buildStylesXml() {
    // Uses built-in numFmtId 2 ("0.00") & 3 ("#,##0"), custom 164 ("0.000") & 165 ("0.00000")
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="0.000"/>
    <numFmt numFmtId="165" formatCode="0.00000"/>
  </numFmts>
  <fonts count="10">
    <font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><i/><sz val="10"/><color rgb="FFBAE6FD"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF0369A1"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF9A3412"/><name val="Calibri"/></font>
    <font><i/><sz val="9"/><color rgb="FF475569"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF047857"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFBE123C"/><name val="Calibri"/></font>
  </fonts>
  <fills count="9">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0284C7"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFF7ED"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFF1F2"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="20">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="2" fontId="5" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="3" fontId="5" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="2" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="2" fontId="6" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="6" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="7" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="8" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="6" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="9" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
  <dxfs count="0"/>
  <tableStyles count="0" defaultTableStyle="TableStyleMedium2" defaultPivotStyle="PivotStyleLight16"/>
</styleSheet>`;
  }

  // ==================== BUILD PETROHYDRO WORKBOOK ====================
  function generatePetroHydroWorkbook(r, meta) {
    const project = (meta && meta.project) || 'CPF Gathering Facility';
    const tag = (meta && meta.tag) || 'P-101A/B';
    const rev = (meta && meta.rev) || 'Rev. 0 (IFA)';
    const fluidName = (meta && meta.fluidName) || 'Medium Crude Oil';
    const dateStr = new Date().toISOString().slice(0, 10);
    const fitsS = (meta && meta.fitsS) || { elb90: 2, elb45: 0, teeT: 1, teeB: 0, gate: 1, ball: 0, str: 1, ent: 1 };
    const fitsD = (meta && meta.fitsD) || { elb90: 6, elb45: 2, teeT: 1, teeB: 1, chk: 1, gate: 2, globe: 0, exit: 1 };

    const sst = createSharedStrings();

    // ---------- SHEET 1: Hydraulic_Calc_Sheet ----------
    const rows = [];
    const merges = [];
    const R = {};

    function addRow(cells, height) {
      rows.push({ cells, height });
      return rows.length;
    }

    function addBanner(title, subtitle) {
      const r1 = addRow([{ v: title, s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }], 26);
      const r2 = addRow([{ v: subtitle, s: 2 }, { v: '', s: 2 }, { v: '', s: 2 }, { v: '', s: 2 }, { v: '', s: 2 }, { v: '', s: 2 }], 18);
      merges.push(`A${r1}:F${r1}`, `A${r2}:F${r2}`);
    }

    function addSection(title) {
      const rn = addRow([{ v: title, s: 3 }, { v: '', s: 3 }, { v: '', s: 3 }, { v: '', s: 3 }, { v: '', s: 3 }, { v: '', s: 3 }], 20);
      merges.push(`A${rn}:F${rn}`);
      return rn;
    }

    addBanner(
      'PETROHYDRO — OIL & GAS PUMP & PIPING HYDRAULIC CALCULATION SHEET',
      'Basis: API 610 • ASME B36.10M • ASME B31.4 (>1 km) • ASME B16.5 • API RP 14E • Crane TP-410 • HI 9.6.1 (Live Excel Formulas in SI)'
    );

    addRow([
      { v: 'Nama Proyek', s: 4 }, { v: project, s: 19 },
      { v: 'Tag Pompa', s: 4 }, { v: tag, s: 19 },
      { v: 'Revisi / Tanggal', s: 4 }, { v: `${rev} | ${dateStr}`, s: 19 }
    ], 19);
    addRow([
      { v: 'Fluida Proses', s: 4 }, { v: fluidName, s: 19 },
      { v: 'Sistem Satuan Sheet', s: 4 }, { v: 'SI / Metrik (Live Formula)', s: 14 },
      { v: 'Panjang Pipa Discharge', s: 4 }, { v: r.Ld_m >= 1000 ? `${(r.Ld_m / 1000).toFixed(2)} km (Long-Distance)` : `${r.Ld_m.toFixed(1)} m (In-Plant)`, s: 13 }
    ], 19);

    // SECTION A
    addSection('A. DATA FLUIDA PROSES & KONDISI OPERASI (INPUT BIRU DAPAT DIUBAH LANGSUNG DI EXCEL)');
    addRow([
      { v: 'Parameter', s: 4 }, { v: 'Simbol', s: 4 }, { v: 'Nilai', s: 4 },
      { v: 'Satuan', s: 4 }, { v: 'Standar / Acuan', s: 4 }, { v: 'Keterangan / Rumus', s: 4 }
    ], 18);

    R.Q_m3h = addRow([{ v: 'Debit Aliran Normal', s: 5 }, { v: 'Q', s: 14 }, { v: r.Q_m3h, s: 6 }, { v: 'm³/h', s: 14 }, { v: 'Process Basis', s: 15 }, { v: 'Input debit operasi normal', s: 15 }]);
    R.Q_m3s = addRow([{ v: 'Debit Aliran (SI)', s: 5 }, { v: 'Q_s', s: 14 }, { f: `C${R.Q_m3h}/3600`, v: r.Q_m3s, s: 10 }, { v: 'm³/s', s: 14 }, { v: 'SI Conversion', s: 15 }, { v: '= Q / 3600', s: 15 }]);
    R.temp  = addRow([{ v: 'Temperatur Operasi', s: 5 }, { v: 'T', s: 14 }, { v: r.temp_C, s: 6 }, { v: '°C', s: 14 }, { v: 'Process Basis', s: 15 }, { v: 'Temperatur fluida pemompaan', s: 15 }]);
    R.rho   = addRow([{ v: 'Densitas Fluida', s: 5 }, { v: 'ρ', s: 14 }, { v: r.rho_kgm3, s: 6 }, { v: 'kg/m³', s: 14 }, { v: 'ASTM D1298 / Process', s: 15 }, { v: 'Densitas pada temperatur operasi', s: 15 }]);
    R.visc  = addRow([{ v: 'Viskositas Dinamik', s: 5 }, { v: 'μ', s: 14 }, { v: r.visc_cP, s: 6 }, { v: 'cP', s: 14 }, { v: 'ASTM D445 / Process', s: 15 }, { v: '1 cP = 0.001 Pa·s', s: 15 }]);
    R.Pv    = addRow([{ v: 'Tekanan Uap (Vapor Pressure)', s: 5 }, { v: 'Pv', s: 14 }, { v: r.Pv_barA, s: 9 }, { v: 'bar(a)', s: 14 }, { v: 'HI 9.6.1 / API 610', s: 15 }, { v: 'Tekanan uap absolut pada T operasi', s: 15 }]);
    R.Patm  = addRow([{ v: 'Tekanan Atmosfer', s: 5 }, { v: 'Patm', s: 14 }, { v: r.Patm_barA, s: 9 }, { v: 'bar(a)', s: 14 }, { v: 'ISO 2533', s: 15 }, { v: 'Standar permukaan laut = 1.013 bar(a)', s: 15 }]);
    R.g     = addRow([{ v: 'Percepatan Gravitasi', s: 5 }, { v: 'g', s: 14 }, { v: 9.80665, s: 10 }, { v: 'm/s²', s: 14 }, { v: 'ISO 80000-3', s: 15 }, { v: 'Konstanta gravitasi standar', s: 15 }]);

    // SECTION B
    addSection('B. KONDISI BATAS (VESSEL), ELEVASI, HIGH POINT (>1 KM) & PARAMETER POMPA (API 610)');
    addRow([
      { v: 'Parameter', s: 4 }, { v: 'Simbol', s: 4 }, { v: 'Nilai', s: 4 },
      { v: 'Satuan', s: 4 }, { v: 'Standar / Acuan', s: 4 }, { v: 'Keterangan', s: 4 }
    ], 18);

    R.P1     = addRow([{ v: 'Tekanan Suction Vessel', s: 5 }, { v: 'P1', s: 14 }, { v: r.P1_barG, s: 6 }, { v: 'bar(g)', s: 14 }, { v: 'Inlet Boundary', s: 15 }, { v: 'Tekanan gauge di atas permukaan cairan suction', s: 15 }]);
    R.Z1     = addRow([{ v: 'Elevasi Permukaan Cairan Suction', s: 5 }, { v: 'Z1', s: 14 }, { v: r.Z1_m, s: 6 }, { v: 'm', s: 14 }, { v: 'Plot Plan / P&ID', s: 15 }, { v: 'Elevasi cairan terhadap datum', s: 15 }]);
    R.P2     = addRow([{ v: 'Tekanan Discharge Vessel / Header', s: 5 }, { v: 'P2', s: 14 }, { v: r.P2_barG, s: 6 }, { v: 'bar(g)', s: 14 }, { v: 'Outlet Boundary', s: 15 }, { v: 'Tekanan gauge pada titik tujuan akhir', s: 15 }]);
    R.Z2     = addRow([{ v: 'Elevasi Titik Tujuan Discharge', s: 5 }, { v: 'Z2', s: 14 }, { v: r.Z2_m, s: 6 }, { v: 'm', s: 14 }, { v: 'Plot Plan / P&ID', s: 15 }, { v: 'Elevasi nozzle tujuan terhadap datum', s: 15 }]);
    R.Zp     = addRow([{ v: 'Elevasi Centerline Pompa', s: 5 }, { v: 'Zp', s: 14 }, { v: r.Zp_m, s: 6 }, { v: 'm', s: 14 }, { v: 'API 610', s: 15 }, { v: 'Datum referensi centerline impeller', s: 15 }]);
    R.Zhigh  = addRow([{ v: 'Elevasi Puncak Bukit (High Point)', s: 5 }, { v: 'Z_high', s: 14 }, { v: r.hasHighPoint ? r.Zhigh_m : r.Z2_m, s: 6 }, { v: 'm', s: 14 }, { v: 'ASME B31.4 (HGL)', s: 15 }, { v: r.hasHighPoint ? 'Aktif — Cek slack-line & puncak HGL' : 'Tidak ada bukit > Z2 (sama dengan Z2)', s: 15 }]);
    R.Lhigh  = addRow([{ v: 'Jarak ke Puncak Bukit dari Pompa', s: 5 }, { v: 'L_high', s: 14 }, { v: r.hasHighPoint ? r.Lhigh_m : r.Ld_m, s: 6 }, { v: 'm', s: 14 }, { v: 'ASME B31.4 (HGL)', s: 15 }, { v: 'Jarak sepanjang pipa discharge ke titik Z_high', s: 15 }]);
    R.NPSHr  = addRow([{ v: 'NPSH Required Pompa', s: 5 }, { v: 'NPSHr', s: 14 }, { v: r.NPSHr_m, s: 6 }, { v: 'm', s: 14 }, { v: 'API 610 / Vendor', s: 15 }, { v: 'Berdasarkan kurva vendor pompa', s: 15 }]);
    R.effP   = addRow([{ v: 'Efisiensi Hidrolik Pompa', s: 5 }, { v: 'ηp', s: 14 }, { v: +(r.effP * 100).toFixed(2), s: 6 }, { v: '%', s: 14 }, { v: 'API 610', s: 15 }, { v: 'Efisiensi pompa pada titik operasi', s: 15 }]);
    R.effM   = addRow([{ v: 'Efisiensi Motor Penggerak', s: 5 }, { v: 'ηm', s: 14 }, { v: +(r.effM * 100).toFixed(2), s: 6 }, { v: '%', s: 14 }, { v: 'IEC 60034-30', s: 15 }, { v: 'Efisiensi motor listrik (IE3/IE4)', s: 15 }]);
    R.margin = addRow([{ v: 'Design Flow Margin', s: 5 }, { v: 'M_Q', s: 14 }, { v: r.marginPct, s: 6 }, { v: '%', s: 14 }, { v: 'API 610 Cl. 6.1', s: 15 }, { v: 'Umumnya +10% untuk titik Rated', s: 15 }]);
    R.cFac   = addRow([{ v: 'Faktor C Erosional', s: 5 }, { v: 'C', s: 14 }, { v: r.cFactor, s: 7 }, { v: '-', s: 14 }, { v: 'API RP 14E', s: 15 }, { v: '100=Kontinu, 125=Intermiten, 150=CRA', s: 15 }]);

    // SECTION C
    addSection('C. GEOMETRI PIPA & FITTINGS (ASME B36.10M & CRANE TP-410)');
    addRow([
      { v: 'Parameter Pipa', s: 4 }, { v: 'Simbol', s: 4 }, { v: 'Suction Line', s: 4 },
      { v: 'Discharge Line', s: 4 }, { v: 'Satuan', s: 4 }, { v: 'Standar / K-Factor', s: 4 }
    ], 18);

    R.L_m    = addRow([{ v: 'Actual Pipe Length (Panjang Aktual)', s: 5 }, { v: 'L_act', s: 14 }, { v: r.Ls_m, s: 6 }, { v: r.Ld_m, s: 6 }, { v: 'm', s: 14 }, { v: 'Isometric / Route (>1000 m = Long-Distance)', s: 15 }]);
    R.L_km   = addRow([{ v: 'Actual Pipe Length (Kilometer)', s: 5 }, { v: 'L_km', s: 14 }, { f: `C${R.L_m}/1000`, v: r.Ls_m / 1000, s: 9 }, { f: `D${R.L_m}/1000`, v: r.Ld_m / 1000, s: 9 }, { v: 'km', s: 14 }, { v: '= L_act / 1000', s: 15 }]);
    R.NPS    = addRow([{ v: 'Ukuran Nominal & Schedule', s: 5 }, { v: 'NPS', s: 14 }, { v: `${r.npsS}" Sch ${r.schS}`, s: 19 }, { v: `${r.npsD}" Sch ${r.schD}`, s: 19 }, { v: 'in / Sch', s: 14 }, { v: 'ASME B36.10M / B36.19M', s: 15 }]);
    R.ID_mm  = addRow([{ v: 'Inner Diameter (ID)', s: 5 }, { v: 'ID', s: 14 }, { v: r.idS_mm, s: 6 }, { v: r.idD_mm, s: 6 }, { v: 'mm', s: 14 }, { v: 'ASME B36.10M (OD - 2×WT)', s: 15 }]);
    R.eps_mm = addRow([{ v: 'Kekasaran Absolut Pipa', s: 5 }, { v: 'ε', s: 14 }, { v: r.epsS_mm, s: 9 }, { v: r.epsD_mm, s: 9 }, { v: 'mm', s: 14 }, { v: 'Crane TP-410 (CS Baru=0.045, Korosi=0.15)', s: 15 }]);

    R.fElb90 = addRow([{ v: 'Jumlah 90° Elbow (K=0.30)', s: 5 }, { v: 'n_90', s: 14 }, { v: fitsS.elb90 || 0, s: 7 }, { v: fitsD.elb90 || 0, s: 7 }, { v: 'pcs', s: 14 }, { v: 'Crane TP-410: K = 0.30', s: 15 }]);
    R.fElb45 = addRow([{ v: 'Jumlah 45° Elbow (K=0.16)', s: 5 }, { v: 'n_45', s: 14 }, { v: fitsS.elb45 || 0, s: 7 }, { v: fitsD.elb45 || 0, s: 7 }, { v: 'pcs', s: 14 }, { v: 'Crane TP-410: K = 0.16', s: 15 }]);
    R.fTeeT  = addRow([{ v: 'Jumlah Tee Through (K=0.20)', s: 5 }, { v: 'n_TT', s: 14 }, { v: fitsS.teeT || 0, s: 7 }, { v: fitsD.teeT || 0, s: 7 }, { v: 'pcs', s: 14 }, { v: 'Crane TP-410: K = 0.20', s: 15 }]);
    R.fTeeB  = addRow([{ v: 'Jumlah Tee Branch (K=1.00)', s: 5 }, { v: 'n_TB', s: 14 }, { v: fitsS.teeB || 0, s: 7 }, { v: fitsD.teeB || 0, s: 7 }, { v: 'pcs', s: 14 }, { v: 'Crane TP-410: K = 1.00', s: 15 }]);
    R.fGate  = addRow([{ v: 'Jumlah Gate Valve (K=0.15)', s: 5 }, { v: 'n_GV', s: 14 }, { v: fitsS.gate || 0, s: 7 }, { v: fitsD.gate || 0, s: 7 }, { v: 'pcs', s: 14 }, { v: 'Crane TP-410: K = 0.15', s: 15 }]);
    R.fBall  = addRow([{ v: 'Jumlah Ball Valve (K=0.05)', s: 5 }, { v: 'n_BV', s: 14 }, { v: fitsS.ball || 0, s: 7 }, { v: 0, s: 7 }, { v: 'pcs', s: 14 }, { v: 'Crane TP-410: K = 0.05', s: 15 }]);
    R.fStr   = addRow([{ v: 'Jumlah Strainer / Check Valve', s: 5 }, { v: 'n_SC', s: 14 }, { v: fitsS.str || 0, s: 7 }, { v: fitsD.chk || 0, s: 7 }, { v: 'pcs', s: 14 }, { v: 'Suction Strainer K=1.50 | Disch Check K=2.00', s: 15 }]);
    R.fGlobe = addRow([{ v: 'Jumlah Globe Valve (K=6.00)', s: 5 }, { v: 'n_Gl', s: 14 }, { v: 0, s: 7 }, { v: fitsD.globe || 0, s: 7 }, { v: 'pcs', s: 14 }, { v: 'Crane TP-410: K = 6.00', s: 15 }]);
    R.fEntEx = addRow([{ v: 'Entrance (Suc K=0.50) / Exit (Dis K=1.00)', s: 5 }, { v: 'n_EE', s: 14 }, { v: fitsS.ent || 0, s: 7 }, { v: fitsD.exit || 0, s: 7 }, { v: 'pcs', s: 14 }, { v: 'Crane TP-410: Ent K=0.50, Exit K=1.00', s: 15 }]);

    const sumKSFormula = `C${R.fElb90}*0.3+C${R.fElb45}*0.16+C${R.fTeeT}*0.2+C${R.fTeeB}*1+C${R.fGate}*0.15+C${R.fBall}*0.05+C${R.fStr}*1.5+C${R.fGlobe}*6+C${R.fEntEx}*0.5`;
    const sumKDFormula = `D${R.fElb90}*0.3+D${R.fElb45}*0.16+D${R.fTeeT}*0.2+D${R.fTeeB}*1+D${R.fGate}*0.15+D${R.fBall}*0.05+D${R.fStr}*2+D${R.fGlobe}*6+D${R.fEntEx}*1`;
    R.sumK = addRow([{ v: 'Total Koefisien Fittings (ΣK)', s: 4 }, { v: 'ΣK', s: 14 }, { f: sumKSFormula, v: r.sumKS, s: 8 }, { f: sumKDFormula, v: r.sumKD, s: 8 }, { v: '-', s: 14 }, { v: 'Σ(n_i × K_i) — Crane TP-410', s: 15 }]);

    R.dpCV = addRow([{ v: 'Control Valve ΔP (FCV)', s: 5 }, { v: 'ΔP_CV', s: 14 }, { v: 0, s: 6 }, { v: r.dpCV_bar, s: 6 }, { v: 'bar', s: 14 }, { v: 'ISA-75.01 / Process Allowance', s: 15 }]);
    R.dpEq = addRow([{ v: 'Equipment / HX / Filter ΔP', s: 5 }, { v: 'ΔP_Eq', s: 14 }, { v: r.dpEqS_bar, s: 6 }, { v: r.dpEqD_bar, s: 6 }, { v: 'bar', s: 14 }, { v: 'Equipment Datasheet Allowance', s: 15 }]);

    // SECTION D
    addSection('D. KALKULASI HIDROLIK PIPA — DARCY-WEISBACH, COLEBROOK-WHITE & EQUIVALENT LENGTH');
    addRow([
      { v: 'Parameter Hasil Hitung', s: 4 }, { v: 'Simbol', s: 4 }, { v: 'Suction Line', s: 4 },
      { v: 'Discharge Line', s: 4 }, { v: 'Satuan', s: 4 }, { v: 'Standar & Rumus Excel', s: 4 }
    ], 18);

    R.area = addRow([
      { v: 'Luas Penampang Dalam Pipa', s: 5 }, { v: 'A', s: 14 },
      { f: `PI()*(C${R.ID_mm}/1000)^2/4`, v: r.suc.area, s: 10 },
      { f: `PI()*(D${R.ID_mm}/1000)^2/4`, v: r.dis.area, s: 10 },
      { v: 'm²', s: 14 }, { v: 'A = π × (ID/1000)² / 4', s: 15 }
    ]);
    R.vel = addRow([
      { v: 'Kecepatan Aliran Fluida', s: 5 }, { v: 'v', s: 14 },
      { f: `$C$${R.Q_m3s}/C${R.area}`, v: r.suc.v, s: 8 },
      { f: `$C$${R.Q_m3s}/D${R.area}`, v: r.dis.v, s: 8 },
      { v: 'm/s', s: 14 }, { v: 'v = Q / A (Suction ideal 0.6–1.5 m/s)', s: 15 }
    ]);
    R.ve = addRow([
      { v: 'Kecepatan Erosional Maksimum', s: 5 }, { v: 'Ve', s: 14 },
      { f: `($C$${R.cFac}/SQRT($C$${R.rho}*0.06242796))/3.2808399`, v: r.suc.ve_ms, s: 8 },
      { f: `($C$${R.cFac}/SQRT($C$${R.rho}*0.06242796))/3.2808399`, v: r.dis.ve_ms, s: 8 },
      { v: 'm/s', s: 14 }, { v: 'API RP 14E: Ve(ft/s) = C / √ρ(lb/ft³)', s: 15 }
    ]);
    R.Re = addRow([
      { v: 'Bilangan Reynolds', s: 5 }, { v: 'Re', s: 14 },
      { f: `($C$${R.rho}*C${R.vel}*(C${R.ID_mm}/1000))/($C$${R.visc}*0.001)`, v: r.suc.Re, s: 11 },
      { f: `($C$${R.rho}*D${R.vel}*(D${R.ID_mm}/1000))/($C$${R.visc}*0.001)`, v: r.dis.Re, s: 11 },
      { v: '-', s: 14 }, { v: 'Re = ρ·v·D / μ', s: 15 }
    ]);
    R.regime = addRow([
      { v: 'Rezim Aliran', s: 5 }, { v: '-', s: 14 },
      { f: `IF(C${R.Re}<2300,"Laminar",IF(C${R.Re}<4000,"Transisi","Turbulen"))`, v: r.suc.regime, s: 14 },
      { f: `IF(D${R.Re}<2300,"Laminar",IF(D${R.Re}<4000,"Transisi","Turbulen"))`, v: r.dis.regime, s: 14 },
      { v: '-', s: 14 }, { v: 'Re<2300 Laminar; >4000 Turbulen', s: 15 }
    ]);
    R.relR = addRow([
      { v: 'Kekasaran Relatif (ε/D)', s: 5 }, { v: 'ε/D', s: 14 },
      { f: `C${R.eps_mm}/C${R.ID_mm}`, v: r.suc.relRough, s: 10 },
      { f: `D${R.eps_mm}/D${R.ID_mm}`, v: r.dis.relRough, s: 10 },
      { v: '-', s: 14 }, { v: 'ε / ID', s: 15 }
    ]);

    const fHaalandS = `IF(C${R.Re}<2300,0,-1.8*LOG10((C${R.relR}/3.7)^1.11+6.9/C${R.Re}))`;
    const fHaalandD = `IF(D${R.Re}<2300,0,-1.8*LOG10((D${R.relR}/3.7)^1.11+6.9/D${R.Re}))`;
    const x0S = r.suc.Re < 2300 ? 0 : -1.8 * Math.log10(Math.pow(r.suc.relRough / 3.7, 1.11) + 6.9 / r.suc.Re);
    const x0D = r.dis.Re < 2300 ? 0 : -1.8 * Math.log10(Math.pow(r.dis.relRough / 3.7, 1.11) + 6.9 / r.dis.Re);

    R.x0 = addRow([
      { v: 'Iterasi Awal Haaland (1/√f₀)', s: 5 }, { v: 'x₀', s: 14 },
      { f: fHaalandS, v: x0S, s: 10 },
      { f: fHaalandD, v: x0D, s: 10 },
      { v: '-', s: 14 }, { v: 'Haaland (1983) tebakan awal Colebrook-White', s: 15 }
    ]);

    const fCWS = `IF(C${R.Re}<2300,64/C${R.Re},1/(-2*LOG10(C${R.relR}/3.7+2.51*C${R.x0}/C${R.Re}))^2)`;
    const fCWD = `IF(D${R.Re}<2300,64/D${R.Re},1/(-2*LOG10(D${R.relR}/3.7+2.51*D${R.x0}/D${R.Re}))^2)`;
    R.fDarcy = addRow([
      { v: 'Faktor Friksi Darcy (Colebrook-White)', s: 5 }, { v: 'f', s: 14 },
      { f: fCWS, v: r.suc.f, s: 10 },
      { f: fCWD, v: r.dis.f, s: 10 },
      { v: '-', s: 14 }, { v: 'Laminar: 64/Re | Turbulen: Colebrook-White', s: 15 }
    ]);

    R.LeqFit = addRow([
      { v: 'Equivalent Length Belokan & Fittings', s: 5 }, { v: 'L_eq', s: 14 },
      { f: `IF(C${R.fDarcy}>0,(C${R.sumK}*(C${R.ID_mm}/1000))/C${R.fDarcy},0)`, v: r.suc.L_eq_fittings_m, s: 8 },
      { f: `IF(D${R.fDarcy}>0,(D${R.sumK}*(D${R.ID_mm}/1000))/D${R.fDarcy},0)`, v: r.dis.L_eq_fittings_m, s: 8 },
      { v: 'm', s: 14 }, { v: 'Crane TP-410: L_eq = (ΣK × D) / f', s: 15 }
    ]);
    R.LtotEq = addRow([
      { v: 'Total Equivalent Length (Actual + Fittings)', s: 4 }, { v: 'L_tot,eq', s: 14 },
      { f: `C${R.L_m}+C${R.LeqFit}`, v: r.suc.L_total_eq_m, s: 12 },
      { f: `D${R.L_m}+D${R.LeqFit}`, v: r.dis.L_total_eq_m, s: 12 },
      { v: 'm', s: 14 }, { v: 'L_actual + L_eq (panjang efektif hidrolik)', s: 15 }
    ]);
    R.LtotKm = addRow([
      { v: 'Total Equivalent Length (Kilometer)', s: 5 }, { v: 'L_tot,km', s: 14 },
      { f: `C${R.LtotEq}/1000`, v: r.suc.L_total_eq_m / 1000, s: 9 },
      { f: `D${R.LtotEq}/1000`, v: r.dis.L_total_eq_m / 1000, s: 9 },
      { v: 'km', s: 14 }, { v: '= (L_actual + L_eq) / 1000', s: 15 }
    ]);
    R.eqPct = addRow([
      { v: 'Kontribusi Belokan / Gangguan (% thd Actual)', s: 5 }, { v: '%L_eq', s: 14 },
      { f: `IF(C${R.L_m}>0,(C${R.LeqFit}/C${R.L_m})*100,0)`, v: r.suc.eqRatioPct, s: 8 },
      { f: `IF(D${R.L_m}>0,(D${R.LeqFit}/D${R.L_m})*100,0)`, v: r.dis.eqRatioPct, s: 8 },
      { v: '%', s: 14 }, { v: '= (L_eq / L_actual) × 100%', s: 15 }
    ]);

    R.vHead = addRow([
      { v: 'Velocity Head (v²/2g)', s: 5 }, { v: 'hv', s: 14 },
      { f: `C${R.vel}^2/(2*$C$${R.g})`, v: r.suc.vHead, s: 9 },
      { f: `D${R.vel}^2/(2*$C$${R.g})`, v: r.dis.vHead, s: 9 },
      { v: 'm', s: 14 }, { v: 'v² / (2·g)', s: 15 }
    ]);
    R.hf = addRow([
      { v: 'Friction Head Loss Pipa Lurus', s: 5 }, { v: 'hf', s: 14 },
      { f: `C${R.fDarcy}*(C${R.L_m}/(C${R.ID_mm}/1000))*C${R.vHead}`, v: r.suc.hf, s: 9 },
      { f: `D${R.fDarcy}*(D${R.L_m}/(D${R.ID_mm}/1000))*D${R.vHead}`, v: r.dis.hf, s: 9 },
      { v: 'm', s: 14 }, { v: 'Darcy-Weisbach: f·(L/D)·(v²/2g)', s: 15 }
    ]);
    R.hm = addRow([
      { v: 'Minor Fittings Head Loss', s: 5 }, { v: 'hm', s: 14 },
      { f: `C${R.sumK}*C${R.vHead}`, v: r.suc.hm, s: 9 },
      { f: `D${R.sumK}*D${R.vHead}`, v: r.dis.hm, s: 9 },
      { v: 'm', s: 14 }, { v: 'Crane TP-410: ΣK·(v²/2g)', s: 15 }
    ]);
    R.hExt = addRow([
      { v: 'Head Loss Control Valve & Equipment', s: 5 }, { v: 'h_ext', s: 14 },
      { f: `((C${R.dpCV}+C${R.dpEq})*100000)/($C$${R.rho}*$C$${R.g})`, v: r.suc.hExtra, s: 9 },
      { f: `((D${R.dpCV}+D${R.dpEq})*100000)/($C$${R.rho}*$C$${R.g})`, v: r.dis.hExtra, s: 9 },
      { v: 'm', s: 14 }, { v: '(ΔP_CV + ΔP_Eq) × 10⁵ / (ρ·g)', s: 15 }
    ]);
    R.hTot = addRow([
      { v: 'Total Head Loss Jalur Pipa', s: 4 }, { v: 'h_L', s: 14 },
      { f: `C${R.hf}+C${R.hm}+C${R.hExt}`, v: r.suc.hTotal, s: 12 },
      { f: `D${R.hf}+D${R.hm}+D${R.hExt}`, v: r.dis.hTotal, s: 12 },
      { v: 'm', s: 14 }, { v: 'hf + hm + h_ext', s: 15 }
    ]);
    R.dpTot = addRow([
      { v: 'Total Pressure Drop Jalur Pipa', s: 5 }, { v: 'ΔP_L', s: 14 },
      { f: `(C${R.hTot}*$C$${R.rho}*$C$${R.g})/100000`, v: r.suc.dpTotal_bar, s: 9 },
      { f: `(D${R.hTot}*$C$${R.rho}*$C$${R.g})/100000`, v: r.dis.dpTotal_bar, s: 9 },
      { v: 'bar', s: 14 }, { v: 'h_L · ρ · g / 10⁵', s: 15 }
    ]);
    R.dp100 = addRow([
      { v: 'Friction Pressure Drop per 100 m', s: 5 }, { v: 'ΔP/100m', s: 14 },
      { f: `IF(C${R.L_m}>0,((C${R.hf}*$C$${R.rho}*$C$${R.g})/100000)/C${R.L_m}*100,0)`, v: r.suc.dpPer100m_bar, s: 9 },
      { f: `IF(D${R.L_m}>0,((D${R.hf}*$C$${R.rho}*$C$${R.g})/100000)/D${R.L_m}*100,0)`, v: r.dis.dpPer100m_bar, s: 9 },
      { v: 'bar/100m', s: 14 }, { v: 'Target ekonomis migas ≤ 0.50 bar/100m', s: 15 }
    ]);

    // SECTION E
    addSection('E. RINGKASAN TDH, TEKANAN POMPA, NPSHa, FLANGE CLASS & MOTOR SIZING (API 610)');
    addRow([
      { v: 'Komponen Perhitungan Pompa', s: 4 }, { v: 'Simbol', s: 4 }, { v: 'Nilai', s: 4 },
      { v: 'Satuan', s: 4 }, { v: 'Standar / Acuan', s: 4 }, { v: 'Rumus / Basis', s: 4 }
    ], 18);

    R.hStatZ = addRow([{ v: 'Static Elevation Head', s: 5 }, { v: 'ΔZ', s: 14 }, { f: `C${R.Z2}-C${R.Z1}`, v: r.hStaticElev, s: 8 }, { v: 'm', s: 14 }, { v: 'Bernoulli', s: 15 }, { v: 'Z2 - Z1', s: 15 }]);
    R.hStatP = addRow([{ v: 'Static Pressure Head', s: 5 }, { v: 'Hp', s: 14 }, { f: `((C${R.P2}-C${R.P1})*100000)/(C${R.rho}*C${R.g})`, v: r.hStaticPress, s: 8 }, { v: 'm', s: 14 }, { v: 'Bernoulli', s: 15 }, { v: '(P2 - P1)×10⁵ / (ρ·g)', s: 15 }]);
    R.hStatT = addRow([{ v: 'Total Static Head', s: 5 }, { v: 'H_stat', s: 14 }, { f: `C${R.hStatZ}+C${R.hStatP}`, v: r.hStaticTotal, s: 8 }, { v: 'm', s: 14 }, { v: 'API 610', s: 15 }, { v: 'ΔZ + Hp', s: 15 }]);
    R.hDynT  = addRow([{ v: 'Total Dynamic Head Loss (Suc + Dis)', s: 5 }, { v: 'H_dyn', s: 14 }, { f: `C${R.hTot}+D${R.hTot}`, v: r.hDynamicTotal, s: 8 }, { v: 'm', s: 14 }, { v: 'Darcy-Weisbach', s: 15 }, { v: 'h_L,suction + h_L,discharge', s: 15 }]);
    R.TDH    = addRow([{ v: 'Total Dynamic Head (TDH Normal)', s: 4 }, { v: 'TDH', s: 14 }, { f: `C${R.hStatT}+C${R.hDynT}`, v: r.TDH_dest_m, s: 12 }, { v: 'm', s: 14 }, { v: 'API 610', s: 15 }, { v: 'H_stat + H_dyn (Tujuan)', s: 15 }]);
    R.TDHRat = addRow([{ v: 'TDH Rated (pada +Margin Flow)', s: 5 }, { v: 'TDH_R', s: 14 }, { f: `C${R.hStatT}+C${R.hDynT}*(1+C${R.margin}/100)^2`, v: r.TDH_rated_m, s: 8 }, { v: 'm', s: 14 }, { v: 'API 610 Rated', s: 15 }, { v: 'H_stat + H_dyn × (1 + Margin%)²', s: 15 }]);
    R.PsucG  = addRow([{ v: 'Tekanan Nozzle Suction (Gauge)', s: 5 }, { v: 'P_suc', s: 14 }, { f: `C${R.P1}+((C${R.Z1}-C${R.Zp})-C${R.hTot})*C${R.rho}*C${R.g}/100000`, v: r.Psuc_barG, s: 8 }, { v: 'bar(g)', s: 14 }, { v: 'API 610', s: 15 }, { v: 'P1 + [(Z1-Zp) - h_Ls]·ρ·g / 10⁵', s: 15 }]);
    R.PsucA  = addRow([{ v: 'Tekanan Nozzle Suction (Absolut)', s: 5 }, { v: 'P_suc,a', s: 14 }, { f: `C${R.PsucG}+C${R.Patm}`, v: r.Psuc_abs_bar, s: 8 }, { v: 'bar(a)', s: 14 }, { v: 'Flashing Check', s: 15 }, { v: 'P_suc + Patm (Harus > Pv)', s: 15 }]);
    R.dPPump = addRow([{ v: 'Differential Pressure Pompa', s: 4 }, { v: 'ΔP_pump', s: 14 }, { f: `(C${R.TDH}*C${R.rho}*C${R.g})/100000`, v: r.dpPump_bar, s: 12 }, { v: 'bar', s: 14 }, { v: 'API 610', s: 15 }, { v: 'TDH · ρ · g / 10⁵', s: 15 }]);
    R.PdisG  = addRow([{ v: 'Tekanan Nozzle Discharge (Normal)', s: 5 }, { v: 'P_dis', s: 14 }, { f: `C${R.PsucG}+C${R.dPPump}`, v: r.Pdis_barG, s: 8 }, { v: 'bar(g)', s: 14 }, { v: 'API 610', s: 15 }, { v: 'P_suc + ΔP_pump', s: 15 }]);
    R.Pshut  = addRow([{ v: 'Estimasi Shut-off Discharge Pressure', s: 5 }, { v: 'P_shut', s: 14 }, { f: `(C${R.P1}+(C${R.Z1}-C${R.Zp})*C${R.rho}*C${R.g}/100000)+(C${R.TDHRat}*1.22*C${R.rho}*C${R.g}/100000)`, v: r.Pshutoff_barG, s: 12 }, { v: 'bar(g)', s: 14 }, { v: 'API 610 / ASME B31.4', s: 15 }, { v: 'P_suc,max + 1.22 × TDH_rated (Dead-head)', s: 15 }]);
    R.Flange = addRow([{ v: 'Rekomendasi ASME Flange Rating', s: 5 }, { v: 'Class', s: 14 }, { f: `IF(C${R.Pshut}<=19.6,"Class 150#",IF(C${R.Pshut}<=51.1,"Class 300#",IF(C${R.Pshut}<=102.1,"Class 600#",IF(C${R.Pshut}<=153.2,"Class 900#",IF(C${R.Pshut}<=255.3,"Class 1500#","Class 2500#")))))`, v: r.flangeRec.cls, s: 13 }, { v: 'ASME #', s: 14 }, { v: 'ASME B16.5 (A105)', s: 15 }, { v: 'Berdasarkan P_shutoff (Carbon Steel Gr 1.1)', s: 15 }]);
    R.Ppeak  = addRow([{ v: 'Tekanan di Puncak Bukit (High Point)', s: 5 }, { v: 'P_peak', s: 14 }, { f: `(C${R.PdisG}+C${R.Patm})-((C${R.Zhigh}-C${R.Zp})+(D${R.hf}+D${R.hm})*(C${R.Lhigh}/MAX(D${R.L_m},1))+D${R.hExt})*C${R.rho}*C${R.g}/100000`, v: r.Ppeak_abs_bar, s: 8 }, { v: 'bar(a)', s: 14 }, { v: 'ASME B31.4 (HGL)', s: 15 }, { v: 'Harus > Pv agar tidak terjadi slack-line', s: 15 }]);
    R.NPSHa  = addRow([{ v: 'NPSH Available (NPSHa)', s: 4 }, { v: 'NPSHa', s: 14 }, { f: `((C${R.P1}+C${R.Patm}-C${R.Pv})*100000)/(C${R.rho}*C${R.g})+(C${R.Z1}-C${R.Zp})-C${R.hTot}`, v: r.NPSHa_m, s: 12 }, { v: 'm', s: 14 }, { v: 'HI 9.6.1 / API 610', s: 15 }, { v: '(P1a - Pv)/(ρg) + (Z1 - Zp) - h_Ls', s: 15 }]);
    R.NPSHM  = addRow([{ v: 'NPSH Margin (NPSHa - NPSHr)', s: 5 }, { v: 'ΔNPSH', s: 14 }, { f: `C${R.NPSHa}-C${R.NPSHr}`, v: r.NPSH_margin_m, s: 8 }, { v: 'm', s: 14 }, { v: 'HI 9.6.1', s: 15 }, { v: 'Rekomendasi migas ≥ +1.0 m', s: 15 }]);
    R.Ph     = addRow([{ v: 'Daya Hidrolik (Hydraulic Power)', s: 5 }, { v: 'Ph', s: 14 }, { f: `(C${R.rho}*C${R.g}*C${R.Q_m3s}*MAX(C${R.TDH},0))/1000`, v: r.hydPower_kW, s: 8 }, { v: 'kW', s: 14 }, { v: 'API 610', s: 15 }, { v: 'ρ · g · Q_s · TDH / 1000', s: 15 }]);
    R.Pb     = addRow([{ v: 'Daya Poros (Brake / Shaft Power)', s: 4 }, { v: 'Pb', s: 14 }, { f: `C${R.Ph}/(C${R.effP}/100)`, v: r.brakePower_kW, s: 12 }, { v: 'kW', s: 14 }, { v: 'API 610', s: 15 }, { v: 'Ph / η_pump', s: 15 }]);
    R.Pe     = addRow([{ v: 'Daya Listrik Input (Electrical Power)', s: 5 }, { v: 'Pe', s: 14 }, { f: `C${R.Pb}/(C${R.effM}/100)`, v: r.elecPower_kW, s: 8 }, { v: 'kW', s: 14 }, { v: 'IEC 60034', s: 15 }, { v: 'Pb / η_motor', s: 15 }]);
    R.Pdrv   = addRow([{ v: 'Daya Minimum Driver (API 610 Tbl 11)', s: 5 }, { v: 'P_drv', s: 14 }, { f: `C${R.Pb}*IF(C${R.Pb}<22,1.25,IF(C${R.Pb}<=55,1.15,1.1))`, v: r.motorRec.req_kW, s: 8 }, { v: 'kW', s: 14 }, { v: 'API 610 Table 11', s: 15 }, { v: '<22kW:+25% | 22-55kW:+15% | >55kW:+10%', s: 15 }]);
    R.Motor  = addRow([{ v: 'Rekomendasi Standard IEC Motor', s: 4 }, { v: 'Motor', s: 14 }, { v: r.motorRec.unit === 'kW' ? r.motorRec.value : Math.ceil(r.motorRec.req_kW), s: 12 }, { v: 'kW', s: 14 }, { v: 'IEC 60072 / API 610', s: 15 }, { v: `Standard frame rating ≥ P_drv (+${r.motorRec.marginPct}%)`, s: 15 }]);

    // SECTION F
    addSection('F. AUDIT VALIDASI STANDAR ENGINEERING MIGAS (LIVE EXCEL FORMULA)');
    addRow([
      { v: 'Item Pemeriksaan', s: 4 }, { v: 'Status', s: 4 }, { v: 'Nilai Aktual', s: 4 },
      { v: 'Batas Standar', s: 4 }, { v: 'Standar', s: 4 }, { v: 'Rekomendasi Engineering', s: 4 }
    ], 18);

    const badgeStyle = (st) => st === 'PASS' ? 16 : (st === 'WARN' ? 17 : 18);

    const stNPSH = r.NPSH_margin_m < 0 ? 'FAIL' : (r.NPSH_margin_m < 1.0 ? 'WARN' : 'PASS');
    addRow([
      { v: 'Keamanan Kavitasi (NPSH Margin)', s: 5 },
      { f: `IF(C${R.NPSHM}<0,"FAIL",IF(C${R.NPSHM}<1,"WARN","PASS"))`, v: stNPSH, s: badgeStyle(stNPSH) },
      { f: `C${R.NPSHM}`, v: r.NPSH_margin_m, s: 8 },
      { v: '≥ 1.00 m', s: 14 }, { v: 'HI 9.6.1 / API 610', s: 15 },
      { v: 'Jika FAIL/WARN: naikkan Z1, perbesar ID suction, atau turunkan Zp', s: 15 }
    ]);

    const stFlash = r.Psuc_abs_bar <= r.Pv_barA ? 'FAIL' : 'PASS';
    addRow([
      { v: 'Cek Flashing Pipa Suction', s: 5 },
      { f: `IF(C${R.PsucA}<=C${R.Pv},"FAIL","PASS")`, v: stFlash, s: badgeStyle(stFlash) },
      { f: `C${R.PsucA}`, v: r.Psuc_abs_bar, s: 8 },
      { v: `> ${r.Pv_barA.toFixed(3)} bar(a)`, s: 14 }, { v: 'Process Safety', s: 15 },
      { v: 'Tekanan absolut suction harus di atas Pv agar tidak menguap', s: 15 }
    ]);

    const stVs = r.suc.v > 1.8 ? 'FAIL' : ((r.suc.v > 1.5 || r.suc.v < 0.5) ? 'WARN' : 'PASS');
    addRow([
      { v: 'Kecepatan Pipa Suction', s: 5 },
      { f: `IF(C${R.vel}>1.8,"FAIL",IF(OR(C${R.vel}>1.5,C${R.vel}<0.5),"WARN","PASS"))`, v: stVs, s: badgeStyle(stVs) },
      { f: `C${R.vel}`, v: r.suc.v, s: 8 },
      { v: '0.60 – 1.50 m/s', s: 14 }, { v: 'Migas Piping Std', s: 15 },
      { v: 'Jaga kecepatan suction rendah untuk meminimalkan rugi NPSHa', s: 15 }
    ]);

    const ratioVe = r.dis.v / r.dis.ve_ms;
    const stVe = ratioVe >= 1.0 ? 'FAIL' : (ratioVe > 0.8 ? 'WARN' : 'PASS');
    addRow([
      { v: 'Batas Kecepatan Erosional Discharge', s: 5 },
      { f: `IF(D${R.vel}>=D${R.ve},"FAIL",IF(D${R.vel}>0.8*D${R.ve},"WARN","PASS"))`, v: stVe, s: badgeStyle(stVe) },
      { f: `D${R.vel}`, v: r.dis.v, s: 8 },
      { f: `D${R.ve}`, v: r.dis.ve_ms, s: 8 }, { v: 'API RP 14E', s: 15 },
      { v: 'v_discharge tidak boleh melebihi Ve = C/√ρ', s: 15 }
    ]);

    const stDP = r.dis.dpPer100m_bar > 0.7 ? 'WARN' : 'PASS';
    addRow([
      { v: 'Pressure Drop Ekonomis Discharge', s: 5 },
      { f: `IF(D${R.dp100}>0.7,"WARN","PASS")`, v: stDP, s: badgeStyle(stDP) },
      { f: `D${R.dp100}`, v: r.dis.dpPer100m_bar, s: 9 },
      { v: '≤ 0.50 bar/100m', s: 14 }, { v: 'Process Economics', s: 15 },
      { v: 'Untuk pipa panjang (>1 km), target optimal 0.15–0.40 bar/100m', s: 15 }
    ]);

    const stPeak = r.isSlackLine ? 'FAIL' : 'PASS';
    addRow([
      { v: 'Cek Puncak Bukit / Slack-Line (HGL)', s: 5 },
      { f: `IF(C${R.Ppeak}<=C${R.Pv}+0.1,"FAIL","PASS")`, v: stPeak, s: badgeStyle(stPeak) },
      { f: `C${R.Ppeak}`, v: r.Ppeak_abs_bar, s: 8 },
      { v: `> ${(r.Pv_barA + 0.1).toFixed(2)} bar(a)`, s: 14 }, { v: 'ASME B31.4', s: 15 },
      { v: 'Pastikan tekanan di puncak bukit > Pv (pasang back-pressure valve bila perlu)', s: 15 }
    ]);

    const stLong = r.Ld_m >= 1000 ? 'WARN' : 'PASS';
    addRow([
      { v: 'Evaluasi Pipa Jarak Jauh (> 1 km) & Surge', s: 5 },
      { f: `IF(D${R.L_m}>=1000,"WARN","PASS")`, v: stLong, s: badgeStyle(stLong) },
      { f: `D${R.L_km}`, v: r.Ld_m / 1000, s: 9 },
      { v: `Est. ΔP_surge ≈ ${r.surge.dpSurge_bar.toFixed(1)} bar`, s: 14 }, { v: 'ASME B31.4', s: 15 },
      { v: 'Pipa >1 km memerlukan analisis Surge/Water Hammer & profil termal', s: 15 }
    ]);

    const sheet1Xml = buildSheetXml(rows, [38, 12, 16, 16, 22, 46], merges, true, sst);

    // ---------- SHEET 2: System_Curve_Data ----------
    const s2Rows = [];
    const s2Merges = ['A1:F1', 'A2:F2'];
    s2Rows.push({ cells: [{ v: 'PETROHYDRO — SYSTEM CURVE, PUMP CURVE & NPSHa TABLE (0% – 150% FLOW)', s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }], height: 24 });
    s2Rows.push({ cells: [{ v: 'Seluruh kolom terhubung dengan live formula ke sheet Hydraulic_Calc_Sheet', s: 2 }, { v: '', s: 2 }, { v: '', s: 2 }, { v: '', s: 2 }, { v: '', s: 2 }, { v: '', s: 2 }], height: 18 });
    s2Rows.push({ cells: [{ v: '', s: 0 }] });
    s2Rows.push({
      cells: [
        { v: '% Normal Flow', s: 4 }, { v: 'Flow Rate Q (m³/h)', s: 4 },
        { v: 'System Head (m)', s: 4 }, { v: 'Est. Pump Curve (m)', s: 4 },
        { v: 'NPSHa (m)', s: 4 }, { v: 'NPSHr (m)', s: 4 }
      ],
      height: 20
    });

    const S1 = 'Hydraulic_Calc_Sheet';
    r.curvePoints.forEach((pt, idx) => {
      const rn = idx + 5;
      const frac = `A${rn}/100`;
      s2Rows.push({
        cells: [
          { v: pt.pct, s: 7 },
          { f: `${S1}!$C$${R.Q_m3h}*${frac}`, v: pt.q_m3h, s: 8 },
          { f: `${S1}!$C$${R.hStatT}+${S1}!$C$${R.hDynT}*(${frac})^2`, v: pt.hSys, s: 8 },
          { f: `MAX(${S1}!$C$${R.TDH}*1.22-(${S1}!$C$${R.TDH}*0.22)*(${frac})^2,0)`, v: pt.hPump, s: 8 },
          { f: `MAX(${S1}!$C$${R.NPSHa}+${S1}!$C$${R.hTot}*(1-(${frac})^2),0)`, v: pt.npsha, s: 8 },
          { f: `${S1}!$C$${R.NPSHr}`, v: r.NPSHr_m, s: 8 }
        ]
      });
    });

    const sheet2Xml = buildSheetXml(s2Rows, [16, 20, 20, 22, 18, 16], s2Merges, false, sst);

    // ---------- SHEET 3: Standards_Basis ----------
    const s3Rows = [];
    const s3Merges = ['A1:D1', 'A2:D2'];
    s3Rows.push({ cells: [{ v: 'PETROHYDRO — ENGINEERING STANDARDS & CALCULATION BASIS', s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }], height: 24 });
    s3Rows.push({ cells: [{ v: 'Referensi Rumus, Kode Internasional & Kriteria Desain Migas', s: 2 }, { v: '', s: 2 }, { v: '', s: 2 }, { v: '', s: 2 }], height: 18 });
    s3Rows.push({ cells: [{ v: '', s: 0 }] });
    s3Rows.push({ cells: [{ v: 'Standar / Kode', s: 4 }, { v: 'Topik', s: 4 }, { v: 'Persamaan / Kriteria Desain', s: 4 }, { v: 'Catatan Aplikasi Migas', s: 4 }], height: 20 });

    const basisItems = [
      ['Darcy-Weisbach', 'Friction Head Loss', 'hf = f · (L / D) · (v² / 2g)', 'Berlaku untuk seluruh rezim aliran (laminar, transisi, turbulen)'],
      ['Colebrook-White', 'Friction Factor (f)', '1/√f = -2·log10( (ε/D)/3.7 + 2.51/(Re·√f) )', 'Diselesaikan dengan iterasi Newton-Raphson (residual < 1e-8)'],
      ['Hagen-Poiseuille', 'Laminar Friction Factor', 'f = 64 / Re  (untuk Re < 2300)', 'Kritis untuk Heavy Crude Oil / fluida viskositas tinggi'],
      ['Crane TP-410', 'Minor Fittings Loss', 'hm = ΣK · (v² / 2g)', '90° Elb=0.30, 45°=0.16, Tee Thr=0.20, Tee Br=1.0, Gate=0.15, Check=2.0, Strainer=1.5'],
      ['Crane TP-410', 'Equivalent Length (Belokan & Fittings)', 'L_eq = (ΣK · D) / f  |  L_total,eq = L_actual + L_eq', 'Konversi seluruh belokan, valve & gangguan menjadi panjang pipa lurus ekuivalen'],
      ['API 610 (12th Ed.)', 'Motor Sizing (Table 11)', '<22 kW: +25% | 22–55 kW: +15% | >55 kW: +10%', 'Driver harus mampu mengcover daya hingga end-of-curve'],
      ['HI 9.6.1 / API 610', 'NPSH Margin', 'NPSHa = (P1a - Pv)/(ρg) + (Z1 - Zp) - hLs', 'Disarankan margin NPSHa - NPSHr ≥ 1.0 m (atau rasio ≥ 1.1–1.3)'],
      ['API RP 14E', 'Erosional Velocity', 'Ve (ft/s) = C / √ρ (lb/ft³)', 'C=100 (kontinu), C=125 (intermiten), C=150 (corrosion resistant alloy)'],
      ['ASME B36.10M / 19M', 'Dimensi Pipa Baja', 'ID = OD - 2 × Wall Thickness (WT)', 'Database mencakup NPS 1" hingga 36" (Sch 10S, 40, 80, 160, XXS)'],
      ['ASME B16.5', 'Flange Rating Class', 'A105 Gr 1.1: 150#(19.6), 300#(51.1), 600#(102.1), 900#(153.2) bar(g)', 'Dipilih berdasarkan tekanan shut-off (dead-head) pompa'],
      ['ASME B31.4', 'Long-Distance Pipeline (>1 km)', 'Cek HGL High Point (> Pv) & Joukowsky Surge ΔP = ρ·a·Δv', 'Wajib evaluasi water hammer, slack-line, dan pendinginan/waxing untuk >1 km']
    ];
    basisItems.forEach((item) => {
      s3Rows.push({ cells: [{ v: item[0], s: 4 }, { v: item[1], s: 5 }, { v: item[2], s: 15 }, { v: item[3], s: 5 }], height: 22 });
    });

    const sheet3Xml = buildSheetXml(s3Rows, [22, 24, 46, 52], s3Merges, false, sst, false);

    // ---------- SHEET 4: 2D_Elevation_Diagram (with Embedded 2D PNG) ----------
    const pngBytes = (meta && meta.diagramPngBytes) ||
      (global.PetroHydroDiagram && typeof document !== 'undefined' ? global.PetroHydroDiagram.renderElevationPngBytes(r, meta) : null);
    const hasImg = !!(pngBytes && pngBytes.length > 0);

    const s4Rows = [];
    const s4Merges = ['A1:G1', 'A2:G2'];
    s4Rows.push({ cells: [{ v: 'PETROHYDRO — 2D HYDRAULIC ELEVATION PROFILE & HGL DIAGRAM', s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }, { v: '', s: 1 }], height: 24 });
    s4Rows.push({ cells: [{ v: 'Visualisasi Elevasi Sumber (Z1), Pompa (Zp), Puncak Bukit (Z_high), Tujuan (Z2) & Garis Tekanan HGL', s: 2 }, { v: '', s: 2 }, { v: '', s: 2 }, { v: '', s: 2 }, { v: '', s: 2 }, { v: '', s: 2 }, { v: '', s: 2 }], height: 18 });
    s4Rows.push({
      cells: [
        { v: 'Z1 Sumber (m)', s: 4 }, { v: 'Zp Pompa (m)', s: 4 }, { v: 'Z_high Bukit (m)', s: 4 },
        { v: 'Z2 Tujuan (m)', s: 4 }, { v: 'Static ΔZ (m)', s: 4 }, { v: 'TDH Normal (m)', s: 4 }, { v: 'NPSHa (m)', s: 4 }
      ],
      height: 19
    });
    s4Rows.push({
      cells: [
        { f: `${S1}!$C$${R.Z1}`, v: r.Z1_m, s: 8 },
        { f: `${S1}!$C$${R.Zp}`, v: r.Zp_m, s: 8 },
        { f: `${S1}!$C$${R.Zhigh}`, v: r.hasHighPoint ? r.Zhigh_m : r.Z2_m, s: 8 },
        { f: `${S1}!$C$${R.Z2}`, v: r.Z2_m, s: 8 },
        { f: `${S1}!$C$${R.hStatZ}`, v: r.hStaticElev, s: 12 },
        { f: `${S1}!$C$${R.TDH}`, v: r.TDH_dest_m, s: 12 },
        { f: `${S1}!$C$${R.NPSHa}`, v: r.NPSHa_m, s: 12 }
      ],
      height: 20
    });
    const sheet4Xml = buildSheetXml(s4Rows, [16, 16, 18, 16, 16, 18, 16], s4Merges, false, sst, hasImg);

    // ---------- NATIVE MINIMAL OOXML PACKAGE ----------
    const pngContentType = hasImg ? '  <Default Extension="png" ContentType="image/png"/>\n' : '';
    const drawingOverride = hasImg ? '  <Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>\n' : '';

    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
${pngContentType}  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet4.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
${drawingOverride}</Types>`;

    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

    const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Hydraulic_Calc_Sheet" sheetId="1" r:id="rId1"/>
    <sheet name="2D_Elevation_Diagram" sheetId="2" r:id="rId4"/>
    <sheet name="System_Curve_Data" sheetId="3" r:id="rId2"/>
    <sheet name="Standards_Basis" sheetId="4" r:id="rId3"/>
  </sheets>
  <calcPr fullCalcOnLoad="1"/>
</workbook>`;

    const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet4.xml"/>
  <Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`;

    const zipEntries = [
      { name: '[Content_Types].xml', content: contentTypes },
      { name: '_rels/.rels', content: rootRels },
      { name: 'xl/workbook.xml', content: workbookXml },
      { name: 'xl/_rels/workbook.xml.rels', content: workbookRels },
      { name: 'xl/styles.xml', content: buildStylesXml() },
      { name: 'xl/sharedStrings.xml', content: sst.toXml() },
      { name: 'xl/worksheets/sheet1.xml', content: sheet1Xml },
      { name: 'xl/worksheets/sheet2.xml', content: sheet2Xml },
      { name: 'xl/worksheets/sheet3.xml', content: sheet3Xml },
      { name: 'xl/worksheets/sheet4.xml', content: sheet4Xml }
    ];

    if (hasImg) {
      const sheet4Rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`;

      const drawing1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <xdr:twoCellAnchor editAs="oneCell">
    <xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>5</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
    <xdr:to><xdr:col>8</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>27</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
    <xdr:pic>
      <xdr:nvPicPr>
        <xdr:cNvPr id="2" name="PetroHydro 2D Elevation Profile"/>
        <xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr>
      </xdr:nvPicPr>
      <xdr:blipFill>
        <a:blip r:embed="rId1"/>
        <a:stretch><a:fillRect/></a:stretch>
      </xdr:blipFill>
      <xdr:spPr>
        <a:xfrm><a:off x="0" y="0"/><a:ext cx="9906000" cy="4191000"/></a:xfrm>
        <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
      </xdr:spPr>
    </xdr:pic>
    <xdr:clientData/>
  </xdr:twoCellAnchor>
</xdr:wsDr>`;

      const drawing1Rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>
</Relationships>`;

      zipEntries.push(
        { name: 'xl/worksheets/_rels/sheet4.xml.rels', content: sheet4Rels },
        { name: 'xl/drawings/drawing1.xml', content: drawing1Xml },
        { name: 'xl/drawings/_rels/drawing1.xml.rels', content: drawing1Rels },
        { name: 'xl/media/image1.png', content: pngBytes }
      );
    }

    return createZip(zipEntries);
  }

  function downloadPetroHydroExcel(r, meta) {
    const bytes = generatePetroHydroWorkbook(r, meta);
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const safeTag = ((meta && meta.tag) || 'P-101').replace(/[^a-zA-Z0-9_-]/g, '_');
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `PetroHydro_${safeTag}_${dateStr}.xlsx`;

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
    return filename;
  }

  const PetroHydroExcel = {
    generatePetroHydroWorkbook,
    downloadPetroHydroExcel
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PetroHydroExcel;
  } else {
    global.PetroHydroExcel = PetroHydroExcel;
  }
})(typeof window !== 'undefined' ? window : globalThis);
