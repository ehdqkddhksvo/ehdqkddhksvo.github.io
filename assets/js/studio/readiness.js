/* ─────────────────────────────────────────────────────────────
   studio/readiness.js — '편집 시작' 준비 상태 (순수 함수)
   대표님 지시(2026-12-15 #132):
     "편집 시작 버튼은 영상·제목이 비어 있으면 버튼 바로 아래에 이유와 준비 상태를 보여줘."
   → 버튼 아래 체크리스트(영상 · 제목 · 선택 항목)와 부족한 이유를 같은 계산으로 그린다.
   ───────────────────────────────────────────────────────────── */

export const MODE_LABEL = Object.freeze({ talk: '토킹헤드', vlog: '브이로그·나레이션' });

export function computeReadiness({ mode = 'talk', videoCount = 0, title = '', script = '', hasCaptions = false } = {}){
  const vlog = mode === 'vlog';
  const needVideos = vlog ? 1 : 1;
  const titleLines = String(title || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const items = [
    {
      key: 'video', required: true,
      label: vlog ? '영상 클립' : '영상',
      ok: videoCount >= needVideos,
      detail: videoCount >= needVideos
        ? (vlog ? `클립 ${videoCount}개 · 순서대로 이어 붙입니다` : '영상 1개')
        : (vlog ? '클립을 1개 이상 넣어 주세요' : '영상을 1개 넣어 주세요')
    },
    {
      key: 'title', required: true,
      label: '제목',
      ok: titleLines.length > 0,
      detail: titleLines.length ? `${titleLines.length}줄 · ${titleLines.join(' / ')}` : '제목을 입력해 주세요(필수)'
    },
    {
      key: 'script', required: false,
      label: '대본',
      ok: true,
      detail: String(script || '').trim()
        ? '대본 있음 · 소리 구간에 맞춰 전사를 교정합니다'
        : '대본 없음 · 소리로 말한 구간을 찾아 자동 전사합니다'
    },
    {
      key: 'captions', required: false,
      label: '자막',
      ok: true,
      detail: hasCaptions ? '자막 준비됨' : '편집을 시작하면 대본/전사로 자막을 만듭니다'
    },
    {
      key: 'range', required: false,
      label: '컷편집 지침',
      ok: true,
      detail: '쉼 제거 · 숨소리 제거 · 세로 4K (지침 카드에서 바꿀 수 있음)'
    }
  ];
  const missing = items.filter(i => i.required && !i.ok);
  return {
    ready: missing.length === 0,
    items,
    missing: missing.map(i => i.key),
    reasons: missing.map(i => i.detail),
    buttonLabel: '편집 시작'
  };
}

/* 버튼 아래 한 줄 — 이유를 먼저, 준비 상태를 뒤에 */
export function readinessLine(r){
  if (!r) return '';
  if (r.ready) return '영상·제목이 준비됐습니다 · 누르면 컷편집·자막·미리보기를 만듭니다';
  return `아직 시작할 수 없습니다 · ${r.reasons.join(' · ')}`;
}
