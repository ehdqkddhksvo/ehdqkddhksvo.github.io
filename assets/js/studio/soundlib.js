/* ─────────────────────────────────────────────────────────────
   studio/soundlib.js — '내 사운드 보관함' (효과음·BGM)
   대표님 확정 스펙(Issue #44 · 2026-12-15 16:22):
     "무료 효과음(SFX)·BGM 파일을 폴더나 파일로 올려 '내 사운드 보관함'에 저장하고,
      타임라인 원하는 위치에 바로 꽂을 수 있게"
   · 파일은 이 브라우저(IndexedDB)에만 저장한다 — 서버 업로드·내장 음원·스트리밍 없음.
   · 목록 정보(이름·종류·길이·크기)는 localStorage, 소리 Blob 은 IndexedDB(sounds)에 둔다.
   · 올린 파일은 대표님 것이므로 라이선스 걱정이 없다. 기본 내장 음원은 넣지 않는다.
   ───────────────────────────────────────────────────────────── */
import { idbPut, idbGet, idbDelete, STORES } from './db.js';

export const SOUNDS_KEY = 'pickleStudioSounds.v1';
export const MAX_SOUNDS = 120;

const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

export function formatBytes(n){
  const b = Math.max(0, num(n, 0));
  if (b < 1024) return `${b}B`;
  if (b < 1048576) return `${(b / 1024).toFixed(0)}KB`;
  return `${(b / 1048576).toFixed(1)}MB`;
}

export function formatDuration(sec){
  const s = Math.max(0, num(sec, 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m ? `${m}:${String(Math.round(r * 10) / 10).padStart(4, '0')}` : `${(Math.round(s * 10) / 10).toFixed(1)}초`;
}

/* 파일 이름으로 효과음/BGM 을 짐작한다 — 화면에서 바꿀 수 있다 */
export function guessSoundKind(name = ''){
  return /bgm|music|음악|배경|브금|ost|loop|ambience|ambient/i.test(String(name)) ? 'bgm' : 'sfx';
}

export function soundExt(name = ''){
  const m = /\.([a-z0-9]{1,5})$/i.exec(String(name));
  return m ? m[1].toLowerCase() : 'mp3';
}

export function normalizeSound(s){
  if (!s || typeof s !== 'object' || !s.id) return null;
  return {
    id: String(s.id),
    name: String(s.name || '소리').slice(0, 120),
    kind: s.kind === 'bgm' ? 'bgm' : 'sfx',
    mime: String(s.mime || 'audio/mpeg'),
    size: Math.max(0, num(s.size, 0)),
    duration: Math.max(0, num(s.duration, 0)),
    at: String(s.at || new Date(0).toISOString()),
    tag: String(s.tag || '').slice(0, 40)
  };
}

export function listSounds(storage){
  try {
    const raw = storage && storage.getItem(SOUNDS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return (Array.isArray(arr) ? arr : []).map(normalizeSound).filter(Boolean)
      .sort((a, b) => String(b.at).localeCompare(String(a.at)));
  } catch (e){ return []; }
}

export function writeSounds(storage, list){
  const out = (list || []).map(normalizeSound).filter(Boolean).slice(0, MAX_SOUNDS);
  try { storage && storage.setItem(SOUNDS_KEY, JSON.stringify(out)); } catch (e){ /* */ }
  return out;
}

export function newSoundId(){
  return `snd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/* 목록에 올리고 Blob 을 IndexedDB 에 저장한다 */
export async function addSound(storage, file, { kind, duration = 0, tag = '' } = {}){
  const id = newSoundId();
  const meta = normalizeSound({
    id,
    name: file.name,
    kind: kind || guessSoundKind(file.name),
    mime: file.type || 'audio/mpeg',
    size: file.size,
    duration,
    at: new Date().toISOString(),
    tag
  });
  await idbPut(STORES.sounds, id, file);
  writeSounds(storage, [meta, ...listSounds(storage)]);
  return meta;
}

export async function getSoundBlob(id){
  return idbGet(STORES.sounds, id);
}

export async function removeSound(storage, id){
  const list = listSounds(storage).filter(s => s.id !== id);
  writeSounds(storage, list);
  await idbDelete(STORES.sounds, id);
  return list;
}

export function soundBytes(list){
  return (list || []).reduce((n, s) => n + (s.size || 0), 0);
}

export function soundLine(s){
  if (!s) return '';
  return `${s.kind === 'bgm' ? 'BGM' : '효과음'} · ${formatDuration(s.duration)} · ${formatBytes(s.size)}${s.tag ? ' · ' + s.tag : ''}`;
}

/* 브라우저 저장 공간 남은양(지원 브라우저만) */
export async function storageEstimate(){
  try {
    if (!navigator.storage || !navigator.storage.estimate) return null;
    const e = await navigator.storage.estimate();
    return { usage: num(e.usage, 0), quota: num(e.quota, 0) };
  } catch (e){ return null; }
}

/* 올린 오디오 파일을 미리 들을 URL — 부를 때마다 새로 만든다(다 쓰면 revoke) */
export async function soundUrl(id){
  const blob = await getSoundBlob(id);
  if (!blob) return '';
  return URL.createObjectURL(blob);
}

/* 오디오 파일의 길이를 읽는다(보관함 목록에 표시) */
export function readAudioDuration(file){
  return new Promise((resolve) => {
    if (!file || typeof Audio === 'undefined') return resolve(0);
    const url = URL.createObjectURL(file);
    const a = new Audio();
    a.preload = 'metadata';
    const done = (v) => { try { URL.revokeObjectURL(url); } catch (e){ /* */ } resolve(Math.max(0, num(v, 0))); };
    a.onloadedmetadata = () => done(a.duration);
    a.onerror = () => done(0);
    a.src = url;
    setTimeout(() => done(a.duration || 0), 8000);
  });
}
