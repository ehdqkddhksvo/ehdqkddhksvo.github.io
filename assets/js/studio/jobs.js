/* ─────────────────────────────────────────────────────────────
   studio/jobs.js — 작업 목록(완성본 미리보기 · 처음부터 다시보기)
   · 목록 정보(제목·길이·자막·포스터)는 localStorage, 영상 Blob 은 IndexedDB 에 둔다.
     (영상은 수십 MB라 localStorage 에 넣을 수 없다)
   · 이 브라우저에만 남는다 — 서버로 올리지 않는다. 게시·예약 기능은 없다.
   ───────────────────────────────────────────────────────────── */

export const JOBS_KEY = 'pickleStudioJobs.v1';
export const DB_NAME = 'pickle-studio';
export const DB_STORE = 'files';
export const MAX_JOBS = 12;

const str = (v, d = '') => (typeof v === 'string' ? v : d);
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

/* 저장된 모양을 화면이 믿을 수 있는 모양으로 */
export function normalizeJob(j){
  if (!j || typeof j !== 'object' || !j.id) return null;
  return {
    id: str(j.id),
    title: str(j.title, '제목 없음').slice(0, 120),
    mode: j.mode === 'vlog' ? 'vlog' : 'talk',
    at: str(j.at, new Date(0).toISOString()),
    duration: Math.max(0, num(j.duration)),
    captionCount: Math.max(0, Math.round(num(j.captionCount))),
    srt: str(j.srt),
    mime: str(j.mime),
    ext: str(j.ext, 'webm'),
    size: Math.max(0, num(j.size)),
    status: ['done', 'ready', 'exporting', 'failed', 'sample'].includes(j.status) ? j.status : 'ready',
    poster: str(j.poster),
    note: str(j.note),
    error: str(j.error),
    hasFile: !!j.hasFile,
    width: Math.max(0, Math.round(num(j.width))),
    height: Math.max(0, Math.round(num(j.height)))
  };
}

export function sortJobs(jobs){
  return (jobs || []).filter(Boolean).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

export function listJobs(storage){
  try {
    const raw = storage && storage.getItem(JOBS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return sortJobs((Array.isArray(arr) ? arr : []).map(normalizeJob));
  } catch (e){ return []; }
}

/* 목록 쓰기 — 최근 MAX_JOBS 개만 남긴다 */
export function writeJobs(storage, jobs){
  const list = sortJobs((jobs || []).map(normalizeJob)).slice(0, MAX_JOBS);
  try { storage && storage.setItem(JOBS_KEY, JSON.stringify(list)); } catch (e){ /* */ }
  return list;
}

export function upsertJob(storage, job){
  const j = normalizeJob(job);
  if (!j) return listJobs(storage);
  const list = listJobs(storage).filter(x => x.id !== j.id);
  return writeJobs(storage, [j, ...list]);
}

export function removeJob(storage, id){
  return writeJobs(storage, listJobs(storage).filter(j => j.id !== id));
}

export function newJobId(){
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `job-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${Math.random().toString(36).slice(2, 6)}`;
}

export function jobLine(job){
  if (!job) return '';
  const mode = job.mode === 'vlog' ? '브이로그·나레이션' : '토킹헤드';
  const size = job.size ? ` · ${(job.size / 1048576).toFixed(1)}MB` : '';
  const dur = job.duration ? ` · ${job.duration.toFixed(1)}초` : '';
  return `${mode}${dur}${size} · 자막 ${job.captionCount}줄`;
}

export function statusLabel(status){
  return ({
    done: '완성', ready: '편집 준비', exporting: '내보내는 중', failed: '내보내기 실패', sample: '샘플'
  })[status] || '편집 준비';
}

/* ── 영상 Blob 저장(IndexedDB) ── */
function openDb(){
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB 없음'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB 열기 실패'));
  });
}

export async function putBlob(id, blob){
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(blob, id);
    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function getBlob(id){
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const req = tx.objectStore(DB_STORE).get(id);
    req.onsuccess = () => { db.close(); resolve(req.result || null); };
    req.onerror = () => { db.close(); reject(req.error); };
  });
}

export async function deleteBlob(id){
  try {
    const db = await openDb();
    await new Promise((resolve) => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).delete(id);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
    });
  } catch (e){ /* */ }
}
