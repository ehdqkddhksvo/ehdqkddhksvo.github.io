/* ui/toast.js — 짧은 안내. 화면 구조를 바꾸지 않는다. */
let timer = 0;
export function toast(msg, ms = 2200){
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = String(msg || '');
  el.classList.add('show');
  clearTimeout(timer);
  timer = setTimeout(() => el.classList.remove('show'), ms);
}
