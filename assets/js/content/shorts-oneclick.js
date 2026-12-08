/* ─────────────────────────────────────────────────────────────
   content/shorts-oneclick.js — 콘텐츠 > 숏폼 원클릭(영상다운 · 대본다운 · 영상업로드) 순수 계산
   ─────────────────────────────────────────────────────────────
   대표님 지시(2026-12-08, 회의실 -mxebgur7rtgz8)
   "@슈디 @슈슈 숏폼도 블로그처럼 영상다운, 대본다운, 영상업로드 이런식으로 원클릭에 이용할수있게해줘"

   · 화면(DOM)·네트워크 없이 계산만 한다 → node --test 로 검증한다.
   · 원본은 /secure/dashboard 의 shorts(시리즈·회차·상태) 그대로. 화면에서 등록한 값
     (영상 링크·대본·업로드 완료 표시)은 /secure/content/shortsState 에 따로 두고 읽을 때 합친다
     (blogPrepState 와 같은 방식 — 원본 시트/대시보드를 덮어쓰지 않는다).
   · 없는 값은 만들지 않는다: 영상 주소·대본이 없으면 hasVideo/hasScript=false 로 알리고
     화면은 '아직 등록되지 않았습니다'라고 말한다.
   ───────────────────────────────────────────────────────────── */

export const SHORTS_STATE_PATH = 'content/shortsState';    /* ← /secure/content/shortsState */
export const SHORTS_VERSION = '34';

/* 회차 한 건에서 영상 주소로 볼 수 있는 필드(대시보드가 어떤 이름으로 주든 받는다) */
export const VIDEO_FIELDS = [
  'videoUrl', 'videoURL', 'video_url', 'videoLink', 'videoSrc', 'videoFile',
  'fileUrl', 'fileURL', 'file', 'url', 'storageUrl', 'storagePath', 'path', 'driveUrl'
];
/* 대본으로 볼 수 있는 필드 — 제목은 대본이 아니다(따로 넣는다) */
export const SCRIPT_FIELDS = {
  hook: ['hook', 'hookLine', 'opening', '후킹', 'title_hook'],
  script: ['script', 'scriptText', 'script_text', '대본', 'narration', 'voiceover', 'voiceOver', 'body', 'lines', 'copy'],
  subtitle: ['subtitle', 'subtitles', 'captions', '자막', 'subs'],
  description: ['description', 'desc', '설명', 'caption'],
  hashtags: ['hashtags', 'tags', '해시태그'],
  cta: ['cta', 'closing', '마무리', 'outro']
};
export const FLAG_FIELDS = { video: 'video', audio: 'audio', final: 'final', upload: 'upload' };
export const VIDEO_EXTS = ['mp4', 'webm', 'mov', 'm4v', 'avi', 'mkv'];

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (v == null ? '' : String(v)).trim();

/** 값이 단순 문자열이면 그대로, 객체({url,name}·{href})면 안쪽 주소를 꺼낸다. */
export function urlFrom(v){
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return str(v);
  if (Array.isArray(v)) return urlFrom(v[0]);
  if (isObj(v)) return urlFrom(v.url || v.href || v.src || v.link || v.path || v.fileUrl || '');
  return '';
}

/** 회차 키 — 화면 등록 값의 저장 키. id → no → 자리(index) 순. */
export function itemKeyOf(item, index = 0){
  const o = isObj(item) ? item : {};
  const id = str(o.id || o.key || o.episodeId || o.rowId);
  if (id) return 'id' + safeStateId(id);
  const no = o.no != null ? str(o.no) : str(o.episode || o.ep);
  if (no) return 'ep' + safeStateId(no);
  return 'idx' + index;
}

/** RTDB 키에 쓸 수 없는 문자만 바꾼다(. # $ [ ] /) — 나머지는 그대로. */
export function safeStateId(key){
  return str(key).replace(/[.#$\[\]/]/g, '_').slice(0, 80) || 'item';
}

/** 회차 번호 표기 — 값이 없으면 ''(0편을 만들지 않는다). */
export function episodeLabel(item){
  const o = isObj(item) ? item : {};
  const no = o.no != null ? str(o.no) : str(o.episode || o.ep);
  return no ? no + '편' : '';
}

export function statusFlags(item){
  const o = isObj(item) ? item : {};
  const on = v => str(v) === 'O' || str(v) === '✓' || v === true;
  return {
    video: on(o[FLAG_FIELDS.video]),
    audio: on(o[FLAG_FIELDS.audio]),
    final: on(o[FLAG_FIELDS.final]),
    upload: on(o[FLAG_FIELDS.upload])
  };
}

/** 대시보드 회차에서 영상 주소 하나를 고른다. */
export function pickVideoUrl(item){
  const o = isObj(item) ? item : {};
  for (const f of VIDEO_FIELDS){
    const v = urlFrom(o[f]);
    if (v) return { url: v, field: f };
  }
  return { url: '', field: '' };
}

/** 대시보드 회차에서 대본 글을 고른다(필드별로 첫 값). */
export function pickScript(item){
  const o = isObj(item) ? item : {};
  const out = { hook: '', script: '', subtitle: '', description: '', hashtags: '', cta: '', fields: [] };
  for (const [slot, names] of Object.entries(SCRIPT_FIELDS)){
    for (const f of names){
      const v = o[f];
      if (v == null) continue;
      const text = Array.isArray(v) ? v.map(str).filter(Boolean).join(' ') : str(v);
      if (!text) continue;
      out[slot] = text;
      out.fields.push(f);
      break;
    }
  }
  return out;
}

/** 영상 상태 판정 — 원본(대시보드) 상태와 화면 등록 값을 합쳐 보여 준다. */
export function videoState(item, stateRec){
  const picked = pickVideoUrl(item);
  const rec = isObj(stateRec) ? stateRec : {};
  const stateUrl = urlFrom(rec.videoUrl);
  if (stateUrl) return { url: stateUrl, source: 'state', name: str(rec.videoName) };
  if (picked.url) return { url: picked.url, source: 'data', name: '' };
  return { url: '', source: '', name: '' };
}

/** 대본 상태 판정 — 화면에 붙여 넣은 대본이 원본보다 우선한다(원본의 다른 항목은 남긴다). */
export function scriptState(item, stateRec){
  const rec = isObj(stateRec) ? stateRec : {};
  const picked = pickScript(item);
  const stateScript = str(rec.script);
  const out = { hook: picked.hook, script: stateScript || picked.script, subtitle: picked.subtitle,
    description: picked.description, hashtags: picked.hashtags, cta: picked.cta, source: '' };
  out.source = stateScript ? 'state' : hasScriptBody(out) ? 'data' : '';
  return out;
}

export function hasScriptBody(picked){
  const p = isObj(picked) ? picked : {};
  return !!(str(p.hook) || str(p.script) || str(p.subtitle) || str(p.description) || str(p.cta));
}

/** 업로드 표시 — 원본 시트 값과 화면에서 누른 '업로드 완료' 표시를 구분해 돌려준다. */
export function uploadState(item, stateRec){
  const rec = isObj(stateRec) ? stateRec : {};
  const base = statusFlags(item).upload;
  const marked = rec.uploadDone === true;
  return {
    base,                                  /* 대시보드 원본 값 */
    marked,                                /* 화면에서 완료로 표시했는가 */
    done: base || marked,
    source: base ? 'data' : marked ? 'state' : ''
  };
}

/** 대시보드 + 화면 등록 값을 합친 회차 목록. 없는 값은 빈 문자열/false 로 둔다. */
export function mergeShorts(dash, stateVal){
  const d = isObj(dash) && isObj(dash.shorts) ? dash.shorts : null;
  const items = d && Array.isArray(d.items) ? d.items : [];
  const state = normalizeState(stateVal);
  const rows = items.map((item, i) => {
    const key = itemKeyOf(item, i);
    const rec = state[key] || null;
    const video = videoState(item, rec);
    const script = scriptState(item, rec);
    const upload = uploadState(item, rec);
    return {
      key,
      no: episodeLabel(item),
      title: str(item && (item.title || item.name || item.제목)) || '(제목 없음)',
      series: d ? str(d.series) : '',
      sub: d ? str(d.sub) : '',
      flags: statusFlags(item),
      upload,
      video,
      hasVideo: !!video.url,
      script,
      hasScript: hasScriptBody(script),
      state: rec
    };
  });
  return {
    series: d ? str(d.series) : '',
    sub: d ? str(d.sub) : '',
    updatedAt: d ? str(d.updatedAt || (isObj(dash) ? dash.updatedAt : '')) : '',
    summary: d && isObj(d.summary) ? d.summary : {},
    items: rows,
    hasData: !!d
  };
}

/* ── 화면 등록 값(/secure/content/shortsState) ─────────────── */

export function normalizeState(val){
  const out = {};
  if (!isObj(val)) return out;
  for (const [k, raw] of Object.entries(val)){
    if (!isObj(raw)) continue;
    const rec = {
      key: str(raw.key) || k,
      id: str(raw.id),
      no: str(raw.no),
      title: str(raw.title),
      videoUrl: urlFrom(raw.videoUrl),
      videoName: str(raw.videoName),
      videoSize: Number(raw.videoSize) || 0,
      script: str(raw.script),
      uploadDone: raw.uploadDone === true ? true : null,
      source: str(raw.source),
      updatedAt: str(raw.updatedAt),
      updatedBy: str(raw.updatedBy)
    };
    if (rec.videoUrl || rec.script || rec.uploadDone) out[k] = rec;
  }
  return out;
}

/** 저장 레코드 — 넘긴 값만 덮어쓰고 이전 값은 남긴다. */
export function stateRecord(prev, patch, { by = '', now = new Date().toISOString() } = {}){
  const p = isObj(prev) ? prev : {};
  const n = isObj(patch) ? patch : {};
  const rec = {
    key: str(p.key),
    id: str(p.id),
    no: str(p.no),
    title: str(p.title),
    videoUrl: urlFrom(p.videoUrl),
    videoName: str(p.videoName),
    videoSize: Number(p.videoSize) || 0,
    script: str(p.script),
    uploadDone: p.uploadDone === true ? true : null,
    source: str(p.source),
    updatedAt: str(p.updatedAt),
    updatedBy: str(p.updatedBy)
  };
  if (n.key !== undefined) rec.key = str(n.key);
  if (n.id !== undefined) rec.id = str(n.id);
  if (n.no !== undefined) rec.no = str(n.no);
  if (n.title !== undefined) rec.title = str(n.title);
  if (n.videoUrl !== undefined) rec.videoUrl = urlFrom(n.videoUrl);
  if (n.videoName !== undefined) rec.videoName = str(n.videoName);
  if (n.videoSize !== undefined) rec.videoSize = Number(n.videoSize) || 0;
  if (n.script !== undefined) rec.script = str(n.script);
  if (n.uploadDone !== undefined) rec.uploadDone = n.uploadDone ? true : null;
  if (n.source !== undefined) rec.source = str(n.source);
  rec.updatedAt = now;
  rec.updatedBy = str(by);
  return rec;
}

/* ── 영상 링크 ─────────────────────────────────────────────── */

/** 입력한 영상 링크를 검사한다. http(s) 또는 사이트 안 경로(/…)만 받는다. */
export function validateVideoLink(raw){
  const v = str(raw).replace(/^["'<]+|["'>]+$/g, '');
  if (!v) return { ok: false, url: '', kind: '', reason: '영상 링크를 입력해 주세요' };
  if (/^(javascript|data|vbscript):/i.test(v)) return { ok: false, url: '', kind: '', reason: 'http(s) 주소만 등록할 수 있습니다' };
  if (/^gs:\/\//i.test(v)) return { ok: false, url: '', kind: '', reason: '스토리지 경로(gs://)는 내려받을 수 있는 링크로 바꿔 주세요' };
  if (/^\/{1,2}[^/\s]/i.test(v) && !/^\/\//.test(v)) return { ok: true, url: v, kind: 'local', reason: '' };
  if (/^https?:\/\//i.test(v)){
    if (!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(v)) return { ok: false, url: '', kind: '', reason: '주소 형식을 확인해 주세요 (https://…)' };
    return { ok: true, url: v, kind: 'http', reason: '' };
  }
  return { ok: false, url: '', kind: '', reason: 'http(s)로 시작하는 링크를 붙여 넣어 주세요' };
}

/** 구글 드라이브 공유 링크 → 바로 내려받는 주소. 그 밖의 주소는 그대로 둔다. */
export function directDownloadUrl(raw){
  const v = str(raw);
  const m = v.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([A-Za-z0-9_-]{10,})/);
  if (m) return 'https://drive.google.com/uc?export=download&id=' + m[1];
  return v;
}

export function extOfUrl(raw){
  const v = str(raw).split('?')[0].split('#')[0];
  const m = v.match(/\.([A-Za-z0-9]{2,5})$/);
  const ext = m ? m[1].toLowerCase() : '';
  return VIDEO_EXTS.includes(ext) ? ext : '';
}

/** 파일 이름에 쓸 수 없는 글자만 걸러 낸다(한글·공백·숫자는 그대로). */
export function fileBase(title, limit = 60){
  const s = str(title)
    .replace(/[\u0000-\u001f]/g, ' ')
    .replace(/[\\/:*?"<>|#%&{}$!'@+`=~^\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '');
  const chars = [...s];
  return (chars.length > limit ? chars.slice(0, limit).join('').trim() : s) || '숏폼';
}

export function videoFileName(row, url = ''){
  const name = str(row && row.video && row.video.name);
  if (name && /\.(mp4|webm|mov|m4v|avi|mkv)$/i.test(name)) return fileBase(name.replace(/\.[^.]+$/, ''), 40) + '.' + extOfUrl(name);
  const ext = extOfUrl(url) || 'mp4';
  const parts = [str(row && (row.series || '')) || '', row && row.no ? String(row.no) : '', str(row && row.title)];
  return fileBase(parts.filter(Boolean).join('-')) + '.' + ext;
}

export function scriptFileName(row){
  const parts = [str(row && (row.series || '')) || '', row && row.no ? String(row.no) : '', str(row && row.title)];
  return fileBase(parts.filter(Boolean).join('-')) + '-대본.md';
}

/* ── 대본 파일 ─────────────────────────────────────────────── */

const CHECK = '✓';
const DASH = '—';

export function statusLine(row){
  const f = (row && row.flags) || {};
  const mark = v => (v ? CHECK : DASH);
  return '영상 ' + mark(f.video) + ' · 소리 ' + mark(f.audio) + ' · 완성본 ' + mark(f.final) + ' · 업로드 ' + mark(f.upload);
}

/** 대본 파일 본문 — 있는 항목만 담고, 없으면 hasScript=false 로 알린다. */
export function buildScript(row, meta = {}){
  const r = isObj(row) ? row : {};
  const s = isObj(r.script) ? r.script : {};
  const series = str(meta.series || r.series);
  const sub = str(meta.sub || '');
  const when = str(meta.now || '');
  const sections = [];
  const add = (title, body) => { const b = str(body); if (b) sections.push({ title, body: b }); };
  add('후킹', s.hook);
  add('대본', s.script);
  add('자막', s.subtitle);
  add('설명', s.description);
  add('마무리', s.cta);
  const hashtags = str(s.hashtags);
  const hasScript = hasScriptBody(s);
  if (!hasScript) return { text: '', hasScript: false, sections, chars: 0 };

  const head = ['# ' + (str(r.title) || '숏폼'), ''];
  if (series || sub) head.push('- 시리즈: ' + [series, sub].filter(Boolean).join(' · '));
  if (r.no) head.push('- 회차: ' + r.no);
  head.push('- 상태: ' + statusLine(r));
  if (when) head.push('- 내려받은 시각: ' + when + ' (KST)');
  const body = sections.map(x => '## ' + x.title + '\n' + x.body).join('\n\n');
  const tags = hashtags ? '\n\n## 해시태그\n' + hashtags : '';
  const foot = '\n\n---\n원본: 비서실 숏폼 대시보드(/secure/dashboard) · 화면에 등록된 영상 링크·대본만 담았습니다.';
  const text = head.join('\n').replace(/\n{3,}/g, '\n\n') + '\n\n' + body + tags + foot + '\n';
  return { text, hasScript: true, sections, chars: [...text].length };
}

/* ── 영상 다운로드 계획 ────────────────────────────────────── */

/** 화면이 어떻게 내려받을지 결정한다(실제 요청·저장은 화면 몫). */
export function downloadPlan(row, { origin = '' } = {}){
  const url = urlFrom(row && row.video && row.video.url);
  if (!url) return { kind: 'none', url: '', openUrl: '', name: '', reason: '이 회차는 영상 주소가 아직 등록되지 않았습니다 · 영상업로드에서 링크를 등록하면 바로 내려받을 수 있습니다' };
  const name = videoFileName(row || {}, url);
  const openUrl = directDownloadUrl(url);
  let sameOrigin = false;
  if (url.startsWith('/')) sameOrigin = true;
  else if (origin && url.startsWith(origin)) sameOrigin = true;
  if (/^https?:\/\/drive\.google\.com\//i.test(url)) return { kind: 'open', url, openUrl, name, reason: '' };
  return { kind: sameOrigin ? 'fetch' : 'fetch-then-open', url, openUrl, name, reason: '' };
}

/* ── 업로드 상태 표시·요약 ─────────────────────────────────── */

export function formatBytes(n){
  const v = Number(n) || 0;
  if (v <= 0) return '';
  if (v < 1024) return v + 'B';
  if (v < 1024 * 1024) return (v / 1024).toFixed(v < 10240 ? 1 : 0) + 'KB';
  return (v / 1024 / 1024).toFixed(1) + 'MB';
}

export function isVideoFile(name, type){
  const t = str(type);
  const n = str(name);
  if (/^video\//i.test(t)) return true;
  return /\.(mp4|webm|mov|m4v|avi|mkv)$/i.test(n);
}

/** 이 화면에서 등록한 값만 센다(대시보드 원본 숫자는 건드리지 않는다). */
export function countRegistered(rows){
  const list = Array.isArray(rows) ? rows : [];
  return {
    video: list.filter(r => r && r.video && r.video.source === 'state').length,
    script: list.filter(r => r && r.script && r.script.source === 'state').length,
    uploadDone: list.filter(r => r && r.upload && r.upload.source === 'state').length,
    total: list.length
  };
}

/** 회차 카드에 한 줄로 쓰는 안내 — 영상/대본이 없으면 왜 눌러도 안 되는지 먼저 말한다. */
export function cardHint(row){
  const r = isObj(row) ? row : {};
  const video = r.hasVideo ? '영상 링크 있음' : '영상 링크 없음';
  const script = r.hasScript ? '대본 ' + scriptChars(r) + '자' : '대본 없음';
  const bits = [video, script];
  if (r.upload && r.upload.source === 'state') bits.push('업로드 완료 표시(원본 ' + (r.upload.base ? 'O' : 'X') + ')');
  return bits.join(' · ');
}

export function scriptChars(row){
  const s = isObj(row) && isObj(row.script) ? row.script : {};
  return [...[s.hook, s.script, s.subtitle, s.description, s.cta].map(x => str(x)).join('')].length;
}
