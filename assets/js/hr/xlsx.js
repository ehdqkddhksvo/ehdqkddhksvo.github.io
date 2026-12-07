/* ─────────────────────────────────────────────────────────────
   hr/xlsx.js — 엑셀 읽기 (지연 로딩 전용 · 이 모듈은 '+ 업로드' 를 누를 때만 import 된다)
   ─────────────────────────────────────────────────────────────
   · 외부 라이브러리 없이 .xlsx/.xlsm(ZIP+XML)·.xls(BIFF8/OLE2)·XML 스프레드시트를 읽는다.
     (SheetJS 같은 200KB 넘는 파일을 public/ 에 두면 단일 파일 예산 200KB 를 넘기 때문)
   · 매크로는 실행하지 않는다 — 파일 안의 vbaProject 바이너리를 읽지도 않는다.
   · 값만 읽는다: 수식은 캐시된 결과값, 날짜 서식 셀은 'YYYY-MM-DD'/'HH:MM' 문자열로 바꾼다.
   · 모든 파싱은 로컬(브라우저 메모리)에서 하고, 원본 바이트는 외부로 보내지 않는다.
   ───────────────────────────────────────────────────────────── */

export const XLSX_MAX_BYTES = 8 * 1024 * 1024;
export const XLSX_ACCEPT = '.xls,.xlsx,.xlsm,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel.sheet.macroEnabled.12';
const OK_EXT = /\.(xlsx|xlsm|xls)$/i;

/* ── 공용 ── */
function u16(dv, p){ return dv.getUint16(p, true); }
function u32(dv, p){ return dv.getUint32(p, true); }
function concat(parts){
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts){ out.set(p, o); o += p.length; }
  return out;
}
function decodeXmlText(s){
  return String(s).replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (m, g) => {
    if (g[0] === '#') return String.fromCodePoint(g[1] === 'x' || g[1] === 'X' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10));
    return { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[g] || m;
  });
}
function tagAttrs(s){
  const out = {};
  for (const m of String(s).matchAll(/([A-Za-z_:][\w:.-]*)\s*=\s*"([^"]*)"/g)) out[m[1]] = decodeXmlText(m[2]);
  return out;
}
function colIndex(ref){
  const m = /^([A-Z]+)/.exec(String(ref || '').toUpperCase());
  if (!m) return -1;
  let n = 0;
  for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
function textOf(xml){
  let out = '';
  for (const m of String(xml).matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>|<v>([\s\S]*?)<\/v>/g)){
    out += decodeXmlText(m[1] != null ? m[1] : m[2]);
  }
  return out;
}
function firstV(xml){
  const m = /<v>([\s\S]*?)<\/v>/.exec(String(xml));
  return m ? decodeXmlText(m[1]) : '';
}

/* 엑셀 1900 날짜 체계 → 문자열 */
export function serialToParts(n){
  const whole = Math.floor(n);
  const fracMs = Math.round((n - whole) * 86400) * 1000;
  if (n < 0) return { date: '', time: '' };
  const d = new Date(Date.UTC(1899, 11, 30) + whole * 86400000 + fracMs);
  const pad = v => String(v).padStart(2, '0');
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  return { date, time };
}
const DATE_FMT_RE = /(^|[^\\])[ymdhs]/i;
export function isDateFmt(code){
  const c = String(code || '').replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '');
  return DATE_FMT_RE.test(c) && !/^[#0.,%\s]+$/.test(c);
}
function fmtSerial(n, code){
  const p = serialToParts(n);
  const hasTime = /[hs]/i.test(String(code || '')) && !/[ymd]/i.test(String(code || ''));
  if (hasTime) return p.time;
  if (n < 1) return p.time;
  return p.date + (p.time !== '00:00' ? ' ' + p.time : '');
}

/* ── ZIP (.xlsx/.xlsm) ── */
async function inflateRaw(u8){
  if (typeof DecompressionStream !== 'function') throw new Error('이 브라우저는 압축 해제를 지원하지 않습니다');
  const blob = new Blob([u8]);
  const stream = blob.stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(bytes){
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  const stop = Math.max(0, bytes.length - 66000);
  for (let i = bytes.length - 22; i >= stop; i--){
    if (dv.getUint32(i, true) === 0x06054b50){ eocd = i; break; }
  }
  if (eocd < 0) throw new Error('엑셀 파일(ZIP) 구조를 찾지 못했습니다');
  const count = u16(dv, eocd + 10);
  let p = u32(dv, eocd + 16);
  const entries = [];
  for (let i = 0; i < count; i++){
    if (p + 46 > bytes.length || u32(dv, p) !== 0x02014b50) break;
    const method = u16(dv, p + 10);
    const csize = u32(dv, p + 20);
    const nl = u16(dv, p + 28), el = u16(dv, p + 30), cl = u16(dv, p + 32);
    const off = u32(dv, p + 42);
    const name = new TextDecoder('utf-8').decode(bytes.subarray(p + 46, p + 46 + nl));
    entries.push({ name, method, csize, off });
    p += 46 + nl + el + cl;
  }
  const files = new Map();
  for (const e of entries){
    if (!/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/i.test(e.name)) continue;
    if (u32(dv, e.off) !== 0x04034b50) continue;
    const nl = u16(dv, e.off + 26), el = u16(dv, e.off + 28);
    const start = e.off + 30 + nl + el;
    const raw = bytes.subarray(start, start + e.csize);
    const data = e.method === 0 ? raw : await inflateRaw(raw);
    files.set(e.name, new TextDecoder('utf-8').decode(data));
  }
  return files;
}

function stylesDates(xml){
  const custom = new Map();
  for (const m of String(xml || '').matchAll(/<numFmt\b([^>]*)\/?>/g)){
    const a = tagAttrs(m[1]);
    if (a.numFmtId) custom.set(Number(a.numFmtId), a.formatCode || '');
  }
  const builtinDate = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 36, 45, 46, 47, 50, 57]);
  const xfs = [];
  const block = (/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(String(xml || '')) || [null, ''])[1];
  for (const m of block.matchAll(/<xf\b([^>]*)/g)){
    const a = tagAttrs(m[1]);
    const id = Number(a.numFmtId || 0);
    xfs.push(builtinDate.has(id) || isDateFmt(custom.get(id)) ? { date: true, code: custom.get(id) || '' } : { date: false, code: '' });
  }
  return xfs;
}

function parseSheetXml(xml, sst, xfs){
  const rows = [];
  for (const rm of String(xml).matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)){
    const ra = tagAttrs(rm[1]);
    const rIdx = Number(ra.r || rows.length + 1) - 1;
    const cells = [];
    for (const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
      const a = tagAttrs(cm[1]);
      const inner = cm[2] || '';
      const col = colIndex(a.r);
      if (col < 0) continue;
      let v = '';
      if (a.t === 's') v = sst[Number(firstV(inner))] ?? '';
      else if (a.t === 'inlineStr' || a.t === 'str') v = textOf(inner);
      else if (a.t === 'e') v = textOf(inner);
      else if (a.t === 'b') v = firstV(inner) === '1';
      else {
        const raw = firstV(inner);
        const n = Number(raw);
        if (raw === '' || !Number.isFinite(n)) v = raw;
        else {
          const st = xfs[Number(a.s || 0)];
          v = st && st.date ? fmtSerial(n, st.code) : n;
        }
      }
      cells[col] = v;
    }
    rows[rIdx] = cells;
  }
  return rows;
}

async function readZipBook(bytes){
  const files = await unzip(bytes);
  const wbXml = files.get('xl/workbook.xml') || '';
  const rels = files.get('xl/_rels/workbook.xml.rels') || '';
  const relMap = new Map();
  for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)){
    const a = tagAttrs(m[1]);
    if (a.Id && a.Target) relMap.set(a.Id, a.Target);
  }
  const sstXml = files.get('xl/sharedStrings.xml') || '';
  const sst = [];
  for (const m of sstXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) sst.push(textOf(m[1]));
  const xfs = stylesDates(files.get('xl/styles.xml'));

  const sheets = [];
  for (const m of wbXml.matchAll(/<sheet\b([^>]*)\/?>/g)){
    const a = tagAttrs(m[1]);
    let target = relMap.get(a['r:id']) || '';
    if (!target) continue;
    const path = target.startsWith('/') ? target.slice(1) : ('xl/' + target.replace(/^\.\//, ''));
    const xml = files.get(path);
    if (xml == null) continue;
    sheets.push({ name: a.name || path, rows: parseSheetXml(xml, sst, xfs) });
  }
  if (!sheets.length) throw new Error('워크시트를 찾지 못했습니다');
  return { kind: 'zip', sheets };
}

/* ── OLE2 / BIFF8 (.xls) ── */
function cfbStreams(bytes){
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sig = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
  for (let i = 0; i < 8; i++) if (bytes[i] !== sig[i]) throw new Error('구형 엑셀(OLE2) 구조가 아닙니다');
  const secSize = 1 << u16(dv, 30);
  const miniSize = 1 << u16(dv, 32);
  const dirStart = u32(dv, 48);
  const miniCutoff = u32(dv, 56);
  const miniFatStart = u32(dv, 60);
  const difatStart = u32(dv, 68);
  const secOff = s => 512 + s * secSize;
  const fatSecs = [];
  for (let i = 0; i < 109; i++){
    const s = u32(dv, 76 + i * 4);
    if (s < 0xFFFFFFFA) fatSecs.push(s);
  }
  let ds = difatStart, guard = 0;
  while (ds < 0xFFFFFFFA && guard++ < 4096){
    const off = secOff(ds);
    for (let i = 0; i < secSize / 4 - 1; i++){
      const v = u32(dv, off + i * 4);
      if (v < 0xFFFFFFFA) fatSecs.push(v);
    }
    ds = u32(dv, off + secSize - 4);
  }
  const fat = [];
  for (const s of fatSecs){
    const off = secOff(s);
    for (let i = 0; i < secSize / 4; i++) fat.push(u32(dv, off + i * 4));
  }
  const chain = start => {
    const out = [];
    let c = start, g = 0;
    while (c < 0xFFFFFFFA && g++ < 200000){ out.push(c); c = fat[c] == null ? 0xFFFFFFFE : fat[c]; }
    return out;
  };
  const readChain = (start, size) => {
    const parts = chain(start).map(s => bytes.subarray(secOff(s), secOff(s) + secSize));
    const all = concat(parts);
    return size ? all.subarray(0, size) : all;
  };
  const dir = readChain(dirStart, 0);
  const ddv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
  const entries = [];
  for (let off = 0; off + 128 <= dir.length; off += 128){
    const nameLen = ddv.getUint16(off + 64, true);
    const type = dir[off + 66];
    if (!nameLen || nameLen > 64 || !type) continue;
    let name = '';
    for (let i = 0; i < nameLen - 2; i += 2) name += String.fromCharCode(ddv.getUint16(off + i, true));
    entries.push({ name, type, start: ddv.getUint32(off + 116, true), size: ddv.getUint32(off + 120, true) });
  }
  const root = entries.find(e => e.type === 5);
  const miniStream = root ? readChain(root.start, root.size) : new Uint8Array(0);
  const miniFatSecs = miniFatStart < 0xFFFFFFFA ? chain(miniFatStart) : [];
  const miniFat = [];
  for (const s of miniFatSecs){
    const off = secOff(s);
    for (let i = 0; i < secSize / 4; i++) miniFat.push(u32(dv, off + i * 4));
  }
  const readMini = (start, size) => {
    const parts = [];
    let c = start, g = 0;
    while (c < 0xFFFFFFFA && g++ < 200000){
      parts.push(miniStream.subarray(c * miniSize, c * miniSize + miniSize));
      c = miniFat[c] == null ? 0xFFFFFFFE : miniFat[c];
    }
    const all = concat(parts);
    return size ? all.subarray(0, size) : all;
  };
  return { entries, readChain, readMini, miniCutoff };
}

function biffRecords(buf){
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const out = [];
  let p = 0, guard = 0;
  while (p + 4 <= buf.length && guard++ < 500000){
    const type = dv.getUint16(p, true), len = dv.getUint16(p + 2, true);
    out.push({ type, at: p + 4, len });
    p += 4 + len;
  }
  return out;
}
function biffStr(buf, at){
  /* BIFF8 XLUnicodeString: cch u16, flags u8, chars */
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const cch = dv.getUint16(at, true);
  const flags = buf[at + 2];
  const isWide = (flags & 1) === 1;
  let s = '', p = at + 3;
  for (let i = 0; i < cch; i++){
    if (isWide){ s += String.fromCharCode(dv.getUint16(p, true)); p += 2; }
    else { s += String.fromCharCode(buf[p]); p += 1; }
  }
  return s;
}
function rkValue(rk){
  let n;
  if (rk & 0x02) n = (rk | 0) >> 2;
  else {
    const b = new DataView(new ArrayBuffer(8));
    b.setUint32(4, 0);
    b.setUint32(0, rk & 0xFFFFFFFC);
    n = b.getFloat64(0);
  }
  if (rk & 0x01) n = n / 100;
  return n;
}
function parseSst(segments){
  let seg = 0, p = 8;                       /* total·unique u32 두 개는 건너뛴다 */
  const cur = () => segments[seg] || null;
  const nextSeg = () => { seg++; p = 0; };
  const norm = () => { while (cur() && p >= cur().length) nextSeg(); };
  const u8 = () => { norm(); if (!cur()) return 0; return cur()[p++]; };
  const u16r = () => { const a = u8(), b = u8(); return a | (b << 8); };
  const u32r = () => { const a = u16r(), b = u16r(); return (a | (b << 16)) >>> 0; };
  const skip = n => { while (n > 0){ norm(); const c = cur(); if (!c) return; const t = Math.min(n, c.length - p); p += t; n -= t; } };
  const view = () => new DataView(cur().buffer, cur().byteOffset, cur().byteLength);
  /* 글자 읽기 — CONTINUE 경계에서는 남은 글자의 폭 플래그 1바이트가 앞에 붙는다 */
  const readChars = (cch, wide) => {
    let s = '', w = wide;
    while (cch > 0){
      norm();
      const c = cur();
      if (!c) break;
      const avail = c.length - p;
      const take = Math.min(cch, w ? Math.floor(avail / 2) : avail);
      if (take <= 0){ nextSeg(); if (!cur()) break; w = (cur()[p++] & 1) === 1; continue; }
      const dv = view();
      for (let i = 0; i < take; i++){
        s += w ? String.fromCharCode(dv.getUint16(p, true)) : String.fromCharCode(c[p]);
        p += w ? 2 : 1;
      }
      cch -= take;
      if (cch > 0){ nextSeg(); if (!cur()) break; w = (cur()[p++] & 1) === 1; }
    }
    return s;
  };
  const strings = [];
  norm();
  while (cur()){
    const cch = u16r();
    const flags = u8();
    const rich = (flags & 0x08) ? u16r() : 0;
    const ext = (flags & 0x04) ? u32r() : 0;
    const s = readChars(cch, (flags & 1) === 1);
    if (rich) skip(rich * 4);
    if (ext) skip(ext);
    strings.push(s);
    norm();
    if (strings.length > 200000) break;
  }
  return strings;
}

function readXlsBook(bytes){
  const { entries, readChain, readMini, miniCutoff } = cfbStreams(bytes);
  const wb = entries.find(e => /^(Workbook|Book)$/i.test(e.name));
  if (!wb) throw new Error('엑셀 워크북 스트림을 찾지 못했습니다');
  const stream = wb.size < miniCutoff ? readMini(wb.start, wb.size) : readChain(wb.start, wb.size);
  const dv = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);
  const recs = biffRecords(stream);
  const sheetsMeta = [];
  let sst = [];
  const xfFmt = [];
  const formats = new Map();
  const SST_SEGS = [];
  let inSst = false;
  for (const r of recs){
    if (inSst && r.type === 0x003C){ SST_SEGS.push(stream.subarray(r.at, r.at + r.len)); continue; }
    inSst = false;
    if (r.type === 0x0085){
      /* BOUNDSHEET: lbPlyPos u32 · grbit u16 · cch u8 · grbitChr u8 · rgch */
      const pos = dv.getUint32(r.at, true);
      const hidden = stream[r.at + 4];
      const cch = stream[r.at + 6];
      const wide = (stream[r.at + 7] & 1) === 1;
      let name = '';
      for (let i = 0; i < cch; i++){
        name += wide ? String.fromCharCode(dv.getUint16(r.at + 8 + i * 2, true)) : String.fromCharCode(stream[r.at + 8 + i]);
      }
      sheetsMeta.push({ name, pos, hidden });
    } else if (r.type === 0x00FC){
      SST_SEGS.length = 0;
      SST_SEGS.push(stream.subarray(r.at, r.at + r.len));
      inSst = true;
    } else if (r.type === 0x00E0){
      xfFmt.push(dv.getUint16(r.at + 2, true));
    } else if (r.type === 0x041E){
      const id = dv.getUint16(r.at, true);
      formats.set(id, biffStr(stream, r.at + 2));
    }
  }
  if (SST_SEGS.length) sst = parseSst(SST_SEGS);
  const builtinDate = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 36, 45, 46, 47, 50, 57]);
  const fmtOf = xf => {
    const id = xfFmt[xf] == null ? 0 : xfFmt[xf];
    const code = formats.get(id) || '';
    return builtinDate.has(id) || isDateFmt(code) ? { date: true, code } : { date: false, code };
  };
  const sheets = [];
  for (const meta of sheetsMeta){
    /* 숨김 시트도 읽는다 — 근무표 시트가 숨겨져 있을 수 있다 */
    const rows = [];
    let done = false;
    for (const r of recs){
      /* r.at 은 레코드 본문 시작(헤더 4바이트 뒤) — BOF 위치는 헤더부터 센다 */
      if (r.at - 4 < meta.pos) continue;
      if (done) break;
      if (r.type === 0x000A){ done = true; break; }
      let row = -1, col = -1, xf = 0, val;
      if (r.type === 0x0203){ row = dv.getUint16(r.at, true); col = dv.getUint16(r.at + 2, true); xf = dv.getUint16(r.at + 4, true); val = dv.getFloat64(r.at + 6, true); }
      else if (r.type === 0x027E){ row = dv.getUint16(r.at, true); col = dv.getUint16(r.at + 2, true); xf = dv.getUint16(r.at + 4, true); val = rkValue(dv.getUint32(r.at + 6, true)); }
      else if (r.type === 0x00BD){
        row = dv.getUint16(r.at, true);
        const c0 = dv.getUint16(r.at + 2, true);
        const n = Math.floor((r.len - 6) / 6);
        for (let i = 0; i < n; i++){
          const cx = c0 + i, xfx = dv.getUint16(r.at + 4 + i * 6, true), rk = dv.getUint32(r.at + 6 + i * 6, true);
          const f = fmtOf(xfx);
          const out = f.date ? fmtSerial(rkValue(rk), f.code) : rkValue(rk);
          if (!rows[row]) rows[row] = [];
          rows[row][cx] = out;
        }
        continue;
      }
      else if (r.type === 0x00FD){ row = dv.getUint16(r.at, true); col = dv.getUint16(r.at + 2, true); xf = dv.getUint16(r.at + 4, true); val = sst[dv.getUint32(r.at + 6, true)] ?? ''; }
      else if (r.type === 0x0204 || r.type === 0x00D6){ row = dv.getUint16(r.at, true); col = dv.getUint16(r.at + 2, true); xf = dv.getUint16(r.at + 4, true); val = biffStr(stream, r.at + 6); }
      else if (r.type === 0x0006){
        row = dv.getUint16(r.at, true); col = dv.getUint16(r.at + 2, true); xf = dv.getUint16(r.at + 4, true);
        if (r.len >= 14 && stream[r.at + 12] === 0xFF && stream[r.at + 13] === 0xFF) continue;
        val = dv.getFloat64(r.at + 6, true);
      }
      if (row < 0 || col < 0) continue;
      const f = fmtOf(xf);
      if (f.date && typeof val === 'number') val = fmtSerial(val, f.code);
      if (!rows[row]) rows[row] = [];
      rows[row][col] = val;
    }
    sheets.push({ name: meta.name, rows });
  }
  return { kind: 'biff', sheets };
}

/* ── XML 스프레드시트(.xls 로 저장된 XML) ── */
function readXmlBook(text){
  const sheets = [];
  for (const wm of String(text).matchAll(/<Worksheet\b([^>]*)>([\s\S]*?)<\/Worksheet>/g)){
    const a = tagAttrs(wm[1]);
    const rows = [];
    let ri = 0;
    for (const rm of wm[2].matchAll(/<Row\b([^>]*)>([\s\S]*?)<\/Row>/g)){
      const cells = [];
      let ci = 0;
      for (const cm of rm[2].matchAll(/<Cell\b([^>]*)>([\s\S]*?)<\/Cell>/g)){
        const ca = tagAttrs(cm[1]);
        const idx = ca.Index ? Number(ca.Index) - 1 : ci;
        const dm = /<Data\b[^>]*>([\s\S]*?)<\/Data>/.exec(cm[2]);
        const raw = dm ? decodeXmlText(dm[1]) : '';
        const n = Number(raw);
        cells[idx] = raw !== '' && Number.isFinite(n) ? n : raw;
        ci = idx + 1;
      }
      rows[ri++] = cells;
    }
    sheets.push({ name: a['ss:Name'] || 'Sheet' + (sheets.length + 1), rows });
  }
  if (!sheets.length) throw new Error('워크시트를 찾지 못했습니다');
  return { kind: 'xml', sheets };
}

/* ── 공개 API ── */
export function fileKind(name, bytes){
  const ext = (String(name || '').match(OK_EXT) || [''])[0].toLowerCase();
  if (bytes && bytes.length > 1 && bytes[0] === 0x50 && bytes[1] === 0x4B) return ext === '.xlsm' ? 'xlsm' : 'xlsx';
  if (bytes && bytes.length > 1 && bytes[0] === 0xD0 && bytes[1] === 0xCF) return 'xls';
  if (bytes && bytes.length > 5){
    const head = new TextDecoder('utf-8').decode(bytes.subarray(0, 60));
    if (/^\s*<\?xml|<Workbook/i.test(head)) return 'xml';
  }
  return '';
}

export async function readWorkbookBytes(bytes, name = ''){
  if (!bytes || !bytes.length) throw new Error('빈 파일입니다');
  if (bytes.length > XLSX_MAX_BYTES) throw new Error('파일이 너무 큽니다(' + (bytes.length / 1048576).toFixed(1) + 'MB) — 8MB 이하만 읽습니다');
  if (name && !OK_EXT.test(name)) throw new Error('엑셀 파일(.xls·.xlsx·.xlsm)만 읽습니다');
  const kind = fileKind(name, bytes);
  if (kind === 'xlsx' || kind === 'xlsm') return readZipBook(bytes);
  if (kind === 'xls') return readXlsBook(bytes);
  if (kind === 'xml') return readXmlBook(new TextDecoder('utf-8').decode(bytes));
  throw new Error('엑셀 형식이 아닙니다(.xls·.xlsx·.xlsm)');
}

export async function readWorkbookFile(file){
  if (!file) throw new Error('파일을 선택해 주세요');
  if (file.size > XLSX_MAX_BYTES) throw new Error('파일이 너무 큽니다(' + (file.size / 1048576).toFixed(1) + 'MB) — 8MB 이하만 읽습니다');
  if (!OK_EXT.test(file.name || '')) throw new Error('엑셀 파일(.xls·.xlsx·.xlsm)만 읽습니다');
  const buf = new Uint8Array(await file.arrayBuffer());
  return readWorkbookBytes(buf, file.name || '');
}
