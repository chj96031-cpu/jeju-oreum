/**
 * 설문 엑셀 양식(.xlsx)을 만들고 읽는다. 외부 라이브러리 없이 브라우저 기능만 쓴다.
 *   SurveyXlsx.buildTemplate(example|null) → Uint8Array  (양식 파일 내용)
 *   SurveyXlsx.parse(arrayBuffer)          → Promise<{title, description, questions[]}>
 * 시트 구성: 작성 안내 / 기본정보 / 문항
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SurveyXlsx = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  var NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var SHEET_GUIDE = '작성 안내', SHEET_INFO = '기본정보', SHEET_Q = '문항';
  var HEADER = ['질문', '유형', '필수', '최대 선택 개수'];
  for (var n = 1; n <= 10; n++) HEADER.push('선택지' + n);
  var MAX_ROWS = 200;

  // ---------- 공통 ----------
  var crcTable = (function () {
    var t = [];
    for (var i = 0; i < 256; i++) { var c = i; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; }
    return t;
  })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function colName(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  function clean(v) { return v === undefined || v === null ? '' : String(v).trim(); }

  // ---------- 쓰기 ----------
  function zip(files) {
    var enc = new TextEncoder(), out = [], central = [], offset = 0;
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data), len = data.length;
      var lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true); lh.setUint32(18, len, true); lh.setUint32(22, len, true);
      lh.setUint16(26, name.length, true);
      out.push(new Uint8Array(lh.buffer), name, data);
      var ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true); ch.setUint32(20, len, true); ch.setUint32(24, len, true);
      ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + len;
    });
    var cdSize = 0; central.forEach(function (c) { cdSize += c.length; });
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    var all = out.concat(central, [new Uint8Array(end.buffer)]);
    var total = 0; all.forEach(function (p) { total += p.length; });
    var res = new Uint8Array(total), pos = 0;
    all.forEach(function (p) { res.set(p, pos); pos += p.length; });
    return res;
  }

  // style: 0 기본, 1 머리글, 2 줄바꿈, 3 큰 제목
  function sheetXml(rows, opts) {
    var x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="' + NS_MAIN + '">';
    if (opts.freezeHeader) x += '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
    x += '<cols>' + opts.widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>';
    rows.forEach(function (row, r) {
      x += '<row r="' + (r + 1) + '">';
      row.forEach(function (v, c) {
        var s = opts.style(r, c), ref = colName(c) + (r + 1);
        if (v === null || v === undefined || v === '') { if (s) x += '<c r="' + ref + '" s="' + s + '"/>'; return; }
        if (typeof v === 'number') x += '<c r="' + ref + '"' + (s ? ' s="' + s + '"' : '') + '><v>' + v + '</v></c>';
        else x += '<c r="' + ref + '" t="inlineStr"' + (s ? ' s="' + s + '"' : '') + '><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
      });
      x += '</row>';
    });
    x += '</sheetData>' + (opts.validations || '') + '</worksheet>';
    return x;
  }

  var STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="' + NS_MAIN + '">' +
    '<fonts count="3"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/></font><font><b/><sz val="14"/><color rgb="FF0B4F5C"/><name val="맑은 고딕"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F7C8A"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>';

  function listValidation(sqref, items) {
    return '<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="목록에서 고르세요" error="목록에 있는 값만 쓸 수 있어요." sqref="' + sqref + '"><formula1>"' + esc(items.join(',')) + '"</formula1></dataValidation>';
  }

  function buildTemplate(data) {
    data = data || {};
    var guide = ((typeof SURVEY_TEMPLATE !== 'undefined' && SURVEY_TEMPLATE.guideLines) || ['작성 안내']).map(function (l) { return [l]; });
    var qs = data.questions || [];
    var qrows = [HEADER];
    qs.forEach(function (q) {
      var row = [q.title, q.type, q.required, q.max === null || q.max === undefined ? '' : q.max];
      for (var i = 0; i < 10; i++) row.push((q.options && q.options[i]) || '');
      qrows.push(row);
    });
    var last = MAX_ROWS + 1;
    var validations = '<dataValidations count="3">' +
      listValidation('B2:B' + last, ['객관식', '체크박스', '주관식']) +
      listValidation('C2:C' + last, ['예', '아니오']) +
      '<dataValidation type="whole" operator="greaterThanOrEqual" allowBlank="1" showErrorMessage="1" errorTitle="숫자만" error="1 이상의 숫자를 쓰세요." sqref="D2:D' + last + '"><formula1>1</formula1></dataValidation></dataValidations>';

    var sheets = [
      sheetXml(guide, { widths: [110], style: function (r) { return r === 0 ? 3 : 2; } }),
      sheetXml([['항목', '내용'], ['설문 제목', data.title || ''], ['설명', data.description || '']],
        { widths: [16, 90], style: function (r, c) { return r === 0 ? 1 : (c === 1 ? 2 : 0); } }),
      sheetXml(qrows, { widths: [52, 12, 8, 16, 24, 24, 24, 24, 24, 24, 24, 24, 24, 24], freezeHeader: true, validations: validations,
        style: function (r) { return r === 0 ? 1 : 2; } })
    ];
    var names = [SHEET_GUIDE, SHEET_INFO, SHEET_Q];
    var files = [
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        names.map(function (_, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + NS_REL + '/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="' + NS_MAIN + '" xmlns:r="' + NS_REL + '"><sheets>' +
        names.map(function (nm, i) { return '<sheet name="' + esc(nm) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        names.map(function (_, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + NS_REL + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
        '<Relationship Id="rId' + (names.length + 1) + '" Type="' + NS_REL + '/styles" Target="styles.xml"/></Relationships>' },
      { name: 'xl/styles.xml', data: STYLES }
    ];
    sheets.forEach(function (s, i) { files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: s }); });
    return zip(files);
  }

  // ---------- 읽기 ----------
  async function inflateRaw(bytes) {
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function unzip(buf) {
    var u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), e = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('엑셀(.xlsx) 파일이 아니에요. 내려받은 양식으로 작성해 주세요.');
    var count = dv.getUint16(e + 10, true), off = dv.getUint32(e + 16, true), dec = new TextDecoder(), files = {};
    for (var k = 0; k < count; k++) {
      if (dv.getUint32(off, true) !== 0x02014b50) throw new Error('엑셀 파일이 손상된 것 같아요.');
      var method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true);
      var nl = dv.getUint16(off + 28, true), el = dv.getUint16(off + 30, true), cl = dv.getUint16(off + 32, true), lo = dv.getUint32(off + 42, true);
      var name = dec.decode(u8.subarray(off + 46, off + 46 + nl));
      var start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
      var raw = u8.subarray(start, start + csize);
      if (method === 0) files[name] = raw;
      else if (method === 8) files[name] = await inflateRaw(raw);
      else throw new Error('지원하지 않는 압축 방식이에요.');
      off += 46 + nl + el + cl;
    }
    return files;
  }

  function xmlDoc(files, path) {
    var f = files[path];
    if (!f) return null;
    var d = new DOMParser().parseFromString(new TextDecoder().decode(f), 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw new Error('엑셀 파일 내용을 읽지 못했어요.');
    return d;
  }
  function els(node, name) { return Array.prototype.slice.call(node.getElementsByTagNameNS('*', name)); }
  function textOf(node) { return els(node, 't').filter(function (t) { return t.parentNode.localName !== 'rPh'; }).map(function (t) { return t.textContent; }).join(''); }

  async function readSheets(buf) {
    var files = await unzip(buf);
    var wb = xmlDoc(files, 'xl/workbook.xml');
    if (!wb) throw new Error('엑셀(.xlsx) 파일이 아니에요.');
    var rels = {};
    els(xmlDoc(files, 'xl/_rels/workbook.xml.rels'), 'Relationship').forEach(function (r) {
      var t = r.getAttribute('Target');
      rels[r.getAttribute('Id')] = t.charAt(0) === '/' ? t.slice(1) : 'xl/' + t;
    });
    var ss = files['xl/sharedStrings.xml'] ? els(xmlDoc(files, 'xl/sharedStrings.xml'), 'si').map(textOf) : [];
    return els(wb, 'sheet').map(function (s) {
      var doc = xmlDoc(files, rels[s.getAttributeNS(NS_REL, 'id')]);
      var rows = [];
      if (doc) els(doc, 'c').forEach(function (c) {
        var m = /^([A-Z]+)(\d+)$/.exec(c.getAttribute('r') || '');
        if (!m) return;
        var col = 0; for (var i = 0; i < m[1].length; i++) col = col * 26 + m[1].charCodeAt(i) - 64;
        col--;
        var r = parseInt(m[2], 10) - 1, t = c.getAttribute('t'), v = els(c, 'v')[0], val = '';
        if (t === 'inlineStr') val = textOf(c);
        else if (v) val = t === 's' ? (ss[parseInt(v.textContent, 10)] || '') : t === 'b' ? (v.textContent === '1' ? 'TRUE' : 'FALSE') : v.textContent;
        (rows[r] = rows[r] || [])[col] = val;
      });
      for (var j = 0; j < rows.length; j++) rows[j] = rows[j] || [];
      return { name: s.getAttribute('name'), rows: rows };
    });
  }

  function toSpec(sheets) {
    function find(name, idx) { return sheets.filter(function (s) { return s.name === name; })[0] || sheets[idx]; }
    var info = find(SHEET_INFO, 1), qs = find(SHEET_Q, 2);
    if (!qs) throw new Error('"문항" 시트를 찾지 못했어요. 내려받은 양식으로 작성해 주세요.');
    var spec = { title: '', description: '', questions: [] };
    if (info) info.rows.forEach(function (r) {
      var label = clean(r[0]);
      if (label === '설문 제목') spec.title = clean(r[1]);
      else if (label === '설명') spec.description = clean(r[1]);
    });
    var errors = [];
    qs.rows.forEach(function (r, i) {
      if (i === 0) return;
      var title = clean(r[0]);
      var options = [];
      for (var c = 4; c < 14; c++) if (clean(r[c])) options.push(clean(r[c]));
      if (!title) { if (options.length) errors.push((i + 1) + '행: 질문 칸이 비어 있어요.'); return; }

      var t = clean(r[1]), type;
      if (!t) type = options.length ? 'single' : 'text';
      else if (/체크|복수|checkbox/i.test(t)) type = 'multi';
      else if (/주관|장문|서술|단답|text|paragraph/i.test(t)) type = 'text';
      else if (/객관|단일|radio|single|multiple/i.test(t)) type = 'single';
      else { errors.push((i + 1) + '행: 유형 "' + t + '"을(를) 알 수 없어요. (객관식/체크박스/주관식)'); return; }
      if (type !== 'text' && !options.length) { errors.push((i + 1) + '행: 선택지가 없어요. "' + title + '"'); return; }

      var req = clean(r[2]), required = type !== 'text';
      if (/^(예|y|yes|o|true|필수|1)$/i.test(req)) required = true;
      else if (/^(아니오|아니요|n|no|x|false|선택|0)$/i.test(req)) required = false;

      var max = parseInt(clean(r[3]), 10);
      spec.questions.push({ title: title, type: type, options: type === 'text' ? [] : options, required: required, max: type === 'multi' && max > 0 ? max : null });
    });
    if (errors.length) throw new Error(errors.join('\n'));
    if (!spec.questions.length) throw new Error('문항이 하나도 없어요. "문항" 시트에 질문을 적어 주세요.');
    return spec;
  }

  return {
    HEADER: HEADER,
    buildTemplate: buildTemplate,
    parse: async function (buf) { return toSpec(await readSheets(buf)); },
    _readSheets: readSheets
  };
});
