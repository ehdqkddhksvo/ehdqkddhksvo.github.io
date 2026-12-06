/* ui/state.js — 4상태 + 오프라인 공통 상자. 문구는 고정(Issue #8 §상태 문구). */
import { esc } from '../core/format.js';
import { SETTOK } from '../data/sources.js';

const ICON = {
  none: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 15l6-6"/><path d="M8 8H6a4 4 0 0 0 0 8h2"/><path d="M16 16h2a4 4 0 0 0 0-8h-2"/><path d="M4 4l16 16" stroke-dasharray="2 3"/></svg>',
  error: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.2v.3"/></svg>',
  empty: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h9M5 17h6"/></svg>',
  denied: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10" width="15" height="10" rx="2"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10"/></svg>',
  offline: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9a14 14 0 0 1 18 0M6 12.5a9.5 9.5 0 0 1 12 0M9.5 16a5 5 0 0 1 5 0"/><path d="M12 19.5v.2"/></svg>'
};
const TITLE = {
  none: '아직 연결되지 않았습니다',
  error: '불러오지 못했습니다',
  empty: '표시할 항목이 없습니다',
  denied: '접근 권한이 없는 계정입니다',
  offline: '오프라인입니다'
};

/**
 * stateBox(kind, {sub, need, action, actionLabel})
 * kind: none | error | empty | denied | offline
 */
export function stateBox(kind, opts = {}){
  const k = TITLE[kind] ? kind : 'empty';
  const sub = opts.sub ? `<p>${esc(opts.sub)}</p>` : '';
  const need = opts.need ? `<div class="need"><b>필요한 것</b> · ${esc(opts.need)}</div>` : '';
  const act = opts.action
    ? `<div class="btnrow"><a class="btn sm ghost" href="${esc(opts.action)}"${/^https?:/.test(opts.action) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(opts.actionLabel || '열기')}</a></div>`
    : '';
  return `<div class="state ${k}" data-state="${k}">
    <span class="k">${ICON[k]}${TITLE[k]}</span>${sub}${need}${act}
  </div>`;
}

export function settokLink(label = '셋톡에서 연결 요청'){
  return `<div class="btnrow"><a class="btn sm ghost" href="${SETTOK}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a></div>`;
}

export function offlineNote(lastAt){
  const t = lastAt ? ` · 마지막 갱신 ${esc(lastAt)}` : '';
  return stateBox('offline', { sub: `연결이 끊겨 저장된 값으로 표시합니다${t}` });
}
