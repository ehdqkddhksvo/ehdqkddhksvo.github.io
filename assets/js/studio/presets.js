/* ─────────────────────────────────────────────────────────────
   studio/presets.js — 채널별 프리셋(스타일+로고) · 프로젝트 저장/불러오기
   대표님 확정 스펙(Issue #44 · 2026-12-15 16:22):
     "채널별 프리셋(스타일+로고)과 프로젝트 설정을 저장해, 내보내기 후에도 자막·컷만 다시 수정할 수 있게"
   · 프리셋: 제목/자막 스타일 + 로고(워터마크) + 세이프존 + 오디오 옵션을 이름 붙여 여러 벌 저장(localStorage).
   · 프로젝트: 제목·대본·설정·자막·컷 계획·배속·사운드 배치·PIP 트랙·로고를 저장(localStorage, 파일 이름만).
     영상 파일 자체는 브라우저가 다시 열 수 없으므로 저장하지 않는다 — 불러온 뒤 영상을 다시 넣으면
     저장된 자막·컷·배속은 그대로 살아 있어 글자·컷만 다시 고칠 수 있다(이 한계는 화면·문서에 적는다).
   ───────────────────────────────────────────────────────────── */

export const PRESET_KEY = 'pickleStudioPresets.v1';
export const PROJECT_KEY = 'pickleStudioProjects.v1';
export const MAX_PRESETS = 30;
export const MAX_PROJECTS = 20;
export const PROJECT_SCHEMA = 1;

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
const str = (v, d = '') => (typeof v === 'string' ? v : d);

/* ── 채널별 기본 프리셋 3종 (슈슈 의견: 릴스 강조형·매장 홍보형·감성 브이로그)
   제목 yPct 는 2026-12-15 예은님 피드백으로 내렸다 — 각 프리셋의 글자 크기에서
   배경 박스 상단이 상단 세이프존(릴스 14%) 아래 16~17% 에 앉는 값.
   자막 yPct 는 2026-12-15 최예은 님 확정(v47) — 각 프리셋의 글자 크기·박스 여백에서
   자막 배경 박스 **하단**이 하단 세이프존(틱톡 70% - 2% 여유 = 68%) 위에 앉는 값.
   v48 — 자막 한 줄 7~8자 · 최대 2줄, 외곽선 1.25px, 강조색 연노랑(#FFF3A8), 소자막 스타일까지 함께 저장. ── */
export const BUILTIN_PRESETS = Object.freeze([
  {
    id: 'builtin-reels',
    name: '릴스 강조형',
    builtin: true,
    note: '큰 제목 · 연노랑 키워드 강조 · 세이프존 릴스',
    patch: {
      title: { sizePct: 11, weight: 900, italic: true, color: '#FFFFFF', boxOn: true, boxOpacity: 0.42, yPct: 29 },
      caption: { sizePct: 5.2, weight: 900, color: '#FFFFFF', strokeColor: '#000000', strokePx: 1.5, yPct: 63, zone: 'bottom', maxLines: 2, emphasisColor: '#FFF3A8' },
      subCaption: { sizePct: 3.4, weight: 800, boxOn: true, boxOpacity: 0.48, color: '#FFF3A8' },
      emphasize: { keywords: [], numbers: true, english: true, color: '#FFF3A8' },
      safezones: ['reels']
    }
  },
  {
    id: 'builtin-store',
    name: '매장 홍보형',
    builtin: true,
    note: '매장 이름·가격 강조 · 아래 여백 · 세이프존 틱톡',
    patch: {
      title: { sizePct: 9.5, weight: 900, italic: false, color: '#FFF3D6', boxOn: true, boxColor: '#0F2A22', boxOpacity: 0.55, yPct: 30 },
      caption: { sizePct: 4.8, weight: 800, color: '#FFFFFF', strokeColor: '#0F2A22', strokePx: 1.25, yPct: 62, zone: 'bottom', maxLines: 2, emphasisColor: '#FFF3A8', boxOn: true, boxColor: '#000000', boxOpacity: 0.32 },
      subCaption: { sizePct: 3, weight: 700, boxOn: true, boxOpacity: 0.4 },
      emphasize: { keywords: ['원', '할인', '신메뉴'], numbers: true, english: true, color: '#FFF3A8' },
      safezones: ['tiktok']
    }
  },
  {
    id: 'builtin-vlog',
    name: '감성 브이로그',
    builtin: true,
    note: '얇은 제목 · 자막 낮게 · 세이프존 네이버클립',
    patch: {
      title: { sizePct: 7.5, weight: 700, italic: false, color: '#FFFFFF', boxOn: false, yPct: 25 },
      caption: { sizePct: 4.2, weight: 700, color: '#FFFFFF', strokeColor: '#000000', strokePx: 1, yPct: 64, zone: 'bottom', maxLines: 2, emphasisColor: '#FFF3A8', boxOn: false },
      subCaption: { sizePct: 2.8, weight: 600, boxOn: false, color: '#FFFFFF' },
      emphasize: { keywords: [], numbers: false, english: false, color: '#FFF3A8' },
      safezones: ['naverclip']
    }
  }
]);

/* 스타일 섹션만 골라 합친다(폰트는 프리셋에 없으면 그대로) */
export function applyPresetPatch(settings, patch){
  const next = JSON.parse(JSON.stringify(settings || {}));
  for (const sec of ['title', 'caption', 'subCaption']){
    if (patch && patch[sec] && next[sec]){
      for (const [k, v] of Object.entries(patch[sec])){
        if (typeof v === 'boolean' || typeof v === 'number' || typeof v === 'string') next[sec][k] = v;
      }
    }
  }
  if (patch && patch.emphasize && next.emphasize){
    const { color, ...rest } = patch.emphasize;
    next.emphasize = { ...next.emphasize, ...rest };
    if (color) next.emphasize.color = color;
    if (color && next.caption) next.caption.emphasisColor = color;
  }
  if (patch && Array.isArray(patch.safezones)){
    next.safezones = patch.safezones.slice();
  }
  if (patch && patch.shortform && next.shortform){
    next.shortform = { ...next.shortform, ...patch.shortform };
  }
  return next;
}

export function presetLine(p){
  if (!p) return '';
  const n = p.patch && p.patch.caption && p.patch.caption.sizePct;
  return `${p.builtin ? '기본' : '내 프리셋'}${n ? ` · 자막 ${n}%` : ''}${p.note ? ' · ' + p.note : ''}`;
}

export function normalizePreset(p){
  if (!p || typeof p !== 'object' || !str(p.name)) return null;
  return {
    id: str(p.id, `pst-${Math.random().toString(36).slice(2, 8)}`),
    name: str(p.name).slice(0, 40),
    builtin: !!p.builtin,
    note: str(p.note).slice(0, 200),
    at: str(p.at),
    patch: p.patch && typeof p.patch === 'object' ? JSON.parse(JSON.stringify(p.patch)) : {}
  };
}

export function listPresets(storage){
  let mine = [];
  try {
    const raw = storage && storage.getItem(PRESET_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    mine = (Array.isArray(arr) ? arr : []).map(normalizePreset).filter(Boolean);
  } catch (e){ mine = []; }
  return [...mine, ...BUILTIN_PRESETS.map(normalizePreset).filter(Boolean)];
}

export function savePreset(storage, { name, settings }){
  const p = normalizePreset({
    id: `pst-${Date.now().toString(36)}`,
    name,
    at: new Date().toISOString(),
    patch: {
      title: settings.title,
      caption: settings.caption,
      subCaption: settings.subCaption,
      emphasize: settings.emphasize,
      safezones: settings.safezones,
      audio: settings.audio,
      shortform: settings.shortform
    }
  });
  if (!p) return listPresets(storage);
  let mine = [];
  try {
    const raw = storage && storage.getItem(PRESET_KEY);
    mine = raw ? JSON.parse(raw) : [];
  } catch (e){ mine = []; }
  mine = (Array.isArray(mine) ? mine : []).map(normalizePreset).filter(Boolean).filter(x => x.name !== p.name);
  mine.unshift(p);
  try { storage && storage.setItem(PRESET_KEY, JSON.stringify(mine.slice(0, MAX_PRESETS))); } catch (e){ /* */ }
  return listPresets(storage);
}

export function removePreset(storage, id){
  let mine = [];
  try {
    const raw = storage && storage.getItem(PRESET_KEY);
    mine = raw ? JSON.parse(raw) : [];
  } catch (e){ mine = []; }
  mine = (Array.isArray(mine) ? mine : []).map(normalizePreset).filter(Boolean).filter(x => x.id !== id);
  try { storage && storage.setItem(PRESET_KEY, JSON.stringify(mine)); } catch (e){ /* */ }
  return listPresets(storage);
}

/* 자막 강조 키워드까지 포함한 프리셋 저장용 패치 — 화면에서 그대로 쓴다 */
export function presetPatchFromSettings(settings){
  return {
    title: JSON.parse(JSON.stringify(settings.title || {})),
    caption: JSON.parse(JSON.stringify(settings.caption || {})),
    subCaption: JSON.parse(JSON.stringify(settings.subCaption || {})),
    emphasize: JSON.parse(JSON.stringify(settings.emphasize || {})),
    safezones: (settings.safezones || []).slice(),
    audio: JSON.parse(JSON.stringify(settings.audio || {})),
    shortform: JSON.parse(JSON.stringify(settings.shortform || {}))
  };
}

/* ── 프로젝트 ── */

export function projectFrom({ name, mode, title, script, settings, captions = [], cut = null, program = [], clips = [], speeds = [], placements = [], overlays = [], watermark = null, safezones = [] } = {}){
  return normalizeProject({
    id: `prj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    schema: PROJECT_SCHEMA,
    name: name || title || '프로젝트',
    at: new Date().toISOString(),
    mode,
    title,
    script,
    settings,
    captions,
    cut,
    program,
    clips,
    speeds,
    placements,
    overlays,
    watermark,
    safezones
  });
}

export function normalizeProject(p){
  if (!p || typeof p !== 'object' || !p.id) return null;
  return {
    id: str(p.id),
    schema: num(p.schema, PROJECT_SCHEMA),
    name: str(p.name, '프로젝트').slice(0, 80),
    at: str(p.at, new Date(0).toISOString()),
    mode: p.mode === 'vlog' ? 'vlog' : 'talk',
    title: str(p.title).slice(0, 400),
    script: str(p.script).slice(0, 8000),
    settings: p.settings && typeof p.settings === 'object' ? p.settings : null,
    captions: (Array.isArray(p.captions) ? p.captions : []).filter(c => c && String(c.text || '').trim()).map(c => ({
      index: num(c.index, 0), text: str(c.text).slice(0, 80), start: num(c.start, 0), end: num(c.end, 0)
    })),
    cut: p.cut && typeof p.cut === 'object' ? {
      keep: (Array.isArray(p.cut.keep) ? p.cut.keep : []).map(r => ({ start: num(r.start, 0), end: num(r.end, 0) })),
      removed: (Array.isArray(p.cut.removed) ? p.cut.removed : []).map(r => ({ start: num(r.start, 0), end: num(r.end, 0) }))
    } : null,
    program: (Array.isArray(p.program) ? p.program : []).map(x => ({
      clipIndex: num(x.clipIndex, 0), srcStart: num(x.srcStart, 0), srcEnd: num(x.srcEnd, 0),
      outStart: num(x.outStart, 0), duration: num(x.duration, 0), rate: num(x.rate, 1)
    })),
    clips: (Array.isArray(p.clips) ? p.clips : []).map(c => ({ name: str(c.name), start: num(c.start, 0), end: num(c.end, 0), duration: num(c.duration, 0) })),
    speeds: (Array.isArray(p.speeds) ? p.speeds : []).map(s => ({ start: num(s.start, 0), end: num(s.end, 0), rate: num(s.rate, 1) })),
    placements: (Array.isArray(p.placements) ? p.placements : []).slice(0, 60),
    overlays: (Array.isArray(p.overlays) ? p.overlays : []).slice(0, 40),
    watermark: p.watermark && typeof p.watermark === 'object' ? p.watermark : null,
    safezones: Array.isArray(p.safezones) ? p.safezones.slice(0, 6) : []
  };
}

export function listProjects(storage){
  try {
    const raw = storage && storage.getItem(PROJECT_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return (Array.isArray(arr) ? arr : []).map(normalizeProject).filter(Boolean)
      .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  } catch (e){ return []; }
}

/* 프로젝트 저장 — 같은 id 면 덮어쓴다. 영상 파일은 저장하지 않는다(다시 넣기) */
export function saveProject(storage, project){
  const p = normalizeProject(project);
  if (!p) return listProjects(storage);
  const list = listProjects(storage).filter(x => x.id !== p.id);
  list.unshift(p);
  try { storage && storage.setItem(PROJECT_KEY, JSON.stringify(list.slice(0, MAX_PROJECTS))); } catch (e){ /* */ }
  return listProjects(storage);
}

export function removeProject(storage, id){
  const list = listProjects(storage).filter(x => x.id !== id);
  try { storage && storage.setItem(PROJECT_KEY, JSON.stringify(list)); } catch (e){ /* */ }
  return list;
}

export function projectLine(p){
  if (!p) return '';
  const caps = (p.captions || []).length;
  const clips = (p.clips || []).length;
  return `${p.mode === 'vlog' ? '브이로그' : '토킹헤드'} · 자막 ${caps}줄 · 클립 ${clips}개 · ${new Date(p.at).toLocaleString('ko-KR')}`;
}

/* 자막만 다시 고치기 — 프로젝트의 자막을 그대로 불러와 편집 시간(초)을 유지한다 */
export function captionsOfProject(p){
  return (p && p.captions ? p.captions : []).map((c, i) => ({
    index: i + 1, text: c.text, start: c.start, end: c.end
  }));
}
