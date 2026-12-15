/* ─────────────────────────────────────────────────────────────
   studio/db.js — 영상 편집 공간이 쓰는 IndexedDB 하나(작업 영상·사운드 보관함·로고·프로젝트)
   · 브라우저 저장소라 서버로 올리지 않는다. 게시·예약 기능은 없다.
   · 스토어: files(작업 완성본) · sounds(보관함 소리 Blob) · assets(로고·PIP 사진) · projects(프로젝트 파일)
   · DB 판(version)을 올릴 때 없는 스토어만 만든다(기존 작업 목록을 지우지 않는다).
   ───────────────────────────────────────────────────────────── */

export const DB_NAME = 'pickle-studio';
export const DB_VERSION = 3;
export const STORES = Object.freeze({
  files: 'files',
  sounds: 'sounds',
  assets: 'assets',
  projects: 'projects'
});

export function openDb(){
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB 없음'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of Object.values(STORES)){
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB 열기 실패'));
  });
}

export async function idbPut(store, key, value){
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value, key);
    tx.oncomplete = () => { db.close(); resolve(true); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function idbGet(store, key){
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).get(key);
    req.onsuccess = () => { db.close(); resolve(req.result || null); };
    req.onerror = () => { db.close(); reject(req.error); };
  });
}

export async function idbDelete(store, key){
  try {
    const db = await openDb();
    await new Promise((resolve) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).delete(key);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
    });
  } catch (e){ /* 저장소가 없으면 지울 것도 없다 */ }
}

export async function idbKeys(store){
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).getAllKeys();
      req.onsuccess = () => { db.close(); resolve(req.result || []); };
      req.onerror = () => { db.close(); resolve([]); };
    });
  } catch (e){ return []; }
}
