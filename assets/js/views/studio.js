/* ─────────────────────────────────────────────────────────────
   views/studio.js — 영상 편집 공간 (2026-12-15 대표님 지시 #132)
   · 토킹헤드 / 브이로그·나레이션 두 모드
   · 제목(필수, 두 줄) · 대본(선택) → 대본 없으면 소리로 구간을 찾아 자동 전사, 있으면 전사를 교정
   · 컷편집 기본값(쉼·숨소리 제거, 세로 4K, 굵은 한글 폰트, 제목 크게·기울임, 자막 흰 글씨+검정 테두리·한 줄·턱 아래)
     을 바꾸면 '기본값으로 저장'으로 이 브라우저에 남긴다.
   · 제목 스타일과 자막 스타일은 완전히 따로 설정한다(폰트·색·테두리·박스·크기·자간·기울임·정렬·위치).
   · 이 공간에는 게시·예약이 없다 — 편집과 내려받기(SRT·영상·지침)만 한다.
   화면은 네 조각으로 나눈다: 미리보기 · 준비 상태/편집 시작 · 입력(영상·제목·대본) · 지침/스타일/내보내기/작업.
   ───────────────────────────────────────────────────────────── */
import { esc } from '../core/format.js';
import {
  DEFAULT_SETTINGS, OUTPUT_PRESETS, ALIGN_LABEL,
  loadSettings, saveSettings, clearSettings, normalizeSettings, diffFromDefault, settingsLine, applyInstruction,
  CAPTION_ZONES, CAPTION_ZONE_LABEL, CAPTION_TOP_DEFAULT_Y_PCT, CAPTION_STROKE_PX_DEFAULT, EMPHASIS_DEFAULT_COLOR,
  CAPTION_MAX_CHARS_CAP, CAPTION_MAX_CHARS_RANGE
} from '../studio/defaults.js';
import {
  FONTS, PENDING_FONTS, fontById, fontStack, weightsOf, nearestWeight, loadSampleFonts, ensureFont,
  allFonts, listCustomFonts, registerCustomFont, restoreCustomFonts, removeCustomFont,
  acceptsFontFile, isCustomFontId, CUSTOM_FONT_NOTE
} from '../studio/fonts.js';
import { layoutSummary, TEXT_REF } from '../studio/title-layout.js';
import {
  layoutFor, layoutForCaption, layoutSubCaption, drawSubCaption, subReservePx, drawBackdrop, drawTextBlock, drawChinGuide, hexToRgba,
  drawWatermark, drawOverlayMedia, drawCtaCard, drawChromaVideo, drawRichCaption, strokeWidthFor
} from '../studio/render.js';
import { computeReadiness, readinessLine, MODE_LABEL } from '../studio/readiness.js';
import { scriptToCaptions, transcriptToCaptions, captionAt, toSrt, srtFileName, captionSummary, chunkText, captionLines, captionBlockText } from '../studio/captions.js';
import {
  buildCutPlan, buildProgram, retimeCaptions, timelineOfClips, moveClip, clampTrim,
  ffmpegCommand, ffmpegSubtitleCommand, planJson, outputDuration, mergeRanges, subtractRanges
} from '../studio/cutplan.js';
import {
  analyzeFile, segmentsOf, extractAudioBlob, whisperTranscribe, micSpeechSupported,
  startMicSpeech, WHISPER_DEFAULT_ENDPOINT, pastedTranscriptItems
} from '../studio/transcribe.js';
import { buildWaveform, waveformHeights } from '../studio/audio-analysis.js';
import { exportProgram, exportCover, downloadText, saveBlob, exportLimitLines } from '../studio/exporter.js';
import {
  listJobs, upsertJob, removeJob, getBlob, putBlob, deleteBlob, newJobId, jobLine, statusLabel
} from '../studio/jobs.js';
import { resume, audioCtx, chainFor } from '../studio/audiobus.js';
import { audioPlanLine, denoiseParams, normalizationGainDb, loudnessFromFrames, loudnessLine, gatePoints, gateThresholdDb, normalizePlacements, placementLine, scheduleDucking, dbToGain, TARGET_LUFS, cutLoudness, cutGainLine, cutGainAt } from '../studio/audiomix.js';
import { DEFAULT_FILLERS, normalizeFillerWords, detectFillerRemovals, fillerRemovalRanges } from '../studio/filler.js';
import { applySpeedToProgram, normalizeSpeedSegments, retimeCaptionsForSpeed, speedLine, SPEED_MIN, SPEED_MAX, SPEED_PRESETS } from '../studio/timing.js';
import { listSounds, addSound, removeSound, getSoundBlob, soundLine, formatBytes, soundBytes, storageEstimate, readAudioDuration } from '../studio/soundlib.js';
import { SAFE_ZONES, normalizeSafeZones, safeZoneLine, SAFE_ZONE_NOTE, drawSafeZones } from '../studio/safezone.js';
import { listPresets, savePreset, removePreset, applyPresetPatch, presetLine, listProjects, saveProject, removeProject, projectFrom, projectLine } from '../studio/presets.js';
import { applyMinCaptionMs, shiftCaptions, captionRuns, normalizeKeywords } from '../studio/captions.js';
import { idbPut, idbGet, STORES } from '../studio/db.js';
import {
  AUTO_DEFAULTS, parseKeyword, titleFromBrief, buildScript, highlightWindows, restrictKeepToHighlights, motionCutUse,
  fitProgramToDuration, voiceSpans, tempoFromFrames, voiceFitLine, autoEditLine
} from '../studio/autoedit.js';
import {
  normalizeVoiceStudioUrl, decideVoiceSource, synthesizeSpeech, listVoices, isMobileEnv, voiceStudioLine
} from '../studio/voicestudio.js';
import { speechSpans as speechSpansOf } from '../studio/audio-analysis.js';
import {
  SHORTFORM_PRESETS, SHORTFORM_SEC_RANGE, SHORTFORM_CUT_RANGE, shortformById, applyShortformPreset,
  normalizeShortform, fitToShortform, remapCaptionsToProgram, shortformLine
} from '../studio/shortform.js';
import {
  buildFeedCaption, buildDubbingScript, captionPackText, captionGenLine, dubbingScriptText, DUB_SEC_RANGE, HASHTAG_COUNT
} from '../studio/captiongen.js';

const CSS_HREF = new URL('../../css/studio.css', import.meta.url).href;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const uid = () => 'c' + Math.random().toString(36).slice(2, 8);
const fmt = (v, n = 1) => (Math.round(v * 10 ** n) / 10 ** n).toFixed(n);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

const STYLE_CONTROLS = [
  { key: 'sizePct', label: '크기', kind: 'range', min: 2, max: 20, step: 0.1, unit: '%' },
  { key: 'color', label: '글자 색', kind: 'color' },
  { key: 'strokeColor', label: '테두리 색', kind: 'color' },
  { key: 'strokePx', label: '테두리(px)', kind: 'range', min: 0, max: 6, step: 0.05, unit: 'px' },
  { key: 'boxOn', label: '배경 박스', kind: 'toggle' },
  { key: 'boxColor', label: '박스 색', kind: 'color' },
  { key: 'boxOpacity', label: '박스 투명도', kind: 'range', min: 0, max: 1, step: 0.02, unit: '' },
  { key: 'boxPadPct', label: '박스 여백', kind: 'range', min: 0, max: 100, step: 1, unit: '%' },
  { key: 'letterSpacingPct', label: '자간', kind: 'range', min: -20, max: 40, step: 0.5, unit: '%' },
  { key: 'lineHeightPct', label: '줄 간격', kind: 'range', min: 0.8, max: 2.4, step: 0.02, unit: '' },
  { key: 'italic', label: '기울임', kind: 'toggle' },
  { key: 'align', label: '정렬', kind: 'align' },
  { key: 'yPct', label: '세로 위치', kind: 'range', min: 0, max: 100, step: 0.5, unit: '%' },
  { key: 'safeMarginPct', label: '안전 여백', kind: 'range', min: 0, max: 15, step: 0.5, unit: '%' }
];

function injectCss(){
  if (document.querySelector('link[data-studio-css]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = CSS_HREF;
  l.setAttribute('data-studio-css', '1');
  document.head.appendChild(l);
}

/* 모양 만들기 */
function styleRow(kind, c, style){
  const id = `st-${kind}-${c.key}`;
  const v = style[c.key];
  if (c.kind === 'range'){
    const val = Number.isFinite(Number(v)) ? Number(v) : 0;
    return `<label class="st-ctl st-ctl-${c.kind}" for="${id}">
      <span class="st-ctl-l">${esc(c.label)}</span>
      <input id="${id}" type="range" min="${c.min}" max="${c.max}" step="${c.step}" value="${val}"
        data-style="${kind}" data-key="${c.key}">
      <output data-out="${kind}-${c.key}">${val}${c.unit || ''}</output>
    </label>`;
  }
  if (c.kind === 'color'){
    return `<label class="st-ctl st-ctl-color" for="${id}">
      <span class="st-ctl-l">${esc(c.label)}</span>
      <input id="${id}" type="color" value="${esc(v)}" data-style="${kind}" data-key="${c.key}">
      <output data-out="${kind}-${c.key}">${esc(v)}</output>
    </label>`;
  }
  if (c.kind === 'toggle'){
    return `<label class="st-ctl st-ctl-toggle" for="${id}">
      <input id="${id}" type="checkbox" ${v ? 'checked' : ''} data-style="${kind}" data-key="${c.key}">
      <span class="st-ctl-l">${esc(c.label)}</span>
    </label>`;
  }
  if (c.kind === 'align'){
    return `<div class="st-ctl st-ctl-align" data-aligngroup="${kind}">
      <span class="st-ctl-l">${esc(c.label)}</span>
      ${['left', 'center', 'right'].map(a => `<button type="button" class="st-seg" data-style="${kind}" data-key="align" data-val="${a}" aria-pressed="${style.align === a}">${ALIGN_LABEL[a]}</button>`).join('')}
    </div>`;
  }
  return '';
}

function fontPicker(kind, style){
  const cur = fontById(style.font);
  const custom = listCustomFonts(window.localStorage);
  const shown = allFonts();
  return `<div class="st-fontwrap">
    <div class="st-ctl st-ctl-font">
      <span class="st-ctl-l">폰트</span>
      <button type="button" class="st-fontcur" data-font-open="${kind}" aria-expanded="false">
        <b style="font-family:${esc(cur.stack)}">${esc(cur.name)}</b><span>${esc(cur.latin)} ▾</span>
      </button>
    </div>
    <div class="st-fontlist" data-fontlist="${kind}" hidden>
      ${shown.map(f => `<button type="button" class="st-fontitem" data-font-pick="${f.id}" data-kind="${kind}" data-font-id="${f.id}" aria-pressed="${style.font === f.id}">
        <span class="st-fontsample" style="font-family:${esc(f.stack)}">${esc(f.name)} 가나다 Aa</span>
        <span class="st-fontmeta">${esc(f.latin)} · ${esc(f.license)}${f.missing ? ' · 이 기기에 파일 없음' : ''}</span>
      </button>`).join('')}
      <p class="st-fontnote">상업용 무료(SIL Open Font License 1.1)만 기본으로 넣었습니다. 이름만 말한 폰트는 확인 후 추가합니다 — ${PENDING_FONTS.map(p => esc(p.name)).join(', ')} 확인 대기.</p>
    </div>
    <div class="st-row st-row-wrap">
      <label class="st-file st-file-sm"><input type="file" accept=".ttf,.otf,.woff2,font/ttf,font/otf,font/woff2" data-font-file hidden><span>＋ 내 폰트 파일(.ttf/.otf/.woff2)</span></label>
      <span class="st-hint" data-font-status>${custom.length ? `올린 폰트 ${custom.length}개` : '기본 13종 + 내 폰트'}</span>
    </div>
    <p class="st-fontnote">${esc(CUSTOM_FONT_NOTE)}</p>
    <div class="st-ctl st-ctl-weight">
      <span class="st-ctl-l">굵기</span>
      ${weightsOf(style.font).map(w => `<button type="button" class="st-seg" data-style="${kind}" data-key="weight" data-val="${w}" aria-pressed="${String(style.weight) === String(w)}">${w}</button>`).join('')}
    </div>
  </div>`;
}

function stylePanel(kind, style){
  const title = kind === 'title' ? '제목 스타일' : '자막 스타일';
  const sub = kind === 'title'
    ? '두 줄은 같은 크기로 함께 커지고, 배경 박스는 가장 긴 줄 기준 하나의 직사각형입니다'
    : `흰 글씨 + 검정 테두리 ${CAPTION_STROKE_PX_DEFAULT}px · 한 줄 7~8자 · 최대 2줄 · 아래/위 안전영역`;
  const zoneRow = kind === 'caption'
    ? `<div class="st-ctl st-ctl-align" data-zonegroup="caption">
        <span class="st-ctl-l">자막 위치</span>
        ${CAPTION_ZONES.map(z => `<button type="button" class="st-seg" data-style="caption" data-key="zone" data-val="${z}" aria-pressed="${(style.zone || 'bottom') === z}">${esc(CAPTION_ZONE_LABEL[z])}</button>`).join('')}
      </div>`
    : '';
  return `<section class="st-card st-style" data-panel="${kind}" data-card="${kind}">
    <div class="st-cardhead"><b>${title}</b><span class="st-hint">${sub}</span></div>
    ${fontPicker(kind, style)}
    ${zoneRow}
    <div class="st-ctls">${STYLE_CONTROLS.map(c => styleRow(kind, c, style)).join('')}</div>
    <p class="st-note" data-layoutnote="${kind}"></p>
  </section>`;
}


/* ── v46 카드(화면 조각) ─────────────────────────────────────── */

function soundCard(S){
  const bytes = soundBytes(S.sounds);
  return `<section class="st-card" data-card="sound">
    <div class="st-cardhead"><b>내 사운드 보관함</b><span class="st-hint" data-soundbytes>${bytes ? formatBytes(bytes) + ' · ' + S.sounds.length + '개' : '올린 소리 없음'}</span></div>
    <div class="st-row st-row-wrap">
      <label class="st-file st-file-sm"><input type="file" accept="audio/*" multiple data-sound-file hidden><span>＋ 효과음·BGM 파일</span></label>
      <label class="st-file st-file-sm" title="폴더를 통째로 넣으면 그 안의 오디오 파일만 보관함에 담습니다"><input type="file" accept="audio/*" webkitdirectory multiple data-sound-folder hidden><span>＋ 폴더째 넣기</span></label>
    </div>
    <div data-soundlist class="st-soundlist"></div>
    <div data-placementlist class="st-placelist"></div>
    <p class="st-note">올린 파일은 이 브라우저(IndexedDB)에만 저장합니다 — 서버 업로드·내장 음원·스트리밍 없음. 재생 위치에 꽂으면 편집 타임라인에 붙고, 말하는 구간에서는 BGM 이 자동으로 낮아집니다.</p>
  </section>`;
}

function audioCard(S){
  const a = S.settings.audio;
  return `<section class="st-card" data-card="audio">
    <div class="st-cardhead"><b>오디오 보정</b><span class="st-hint">${esc(audioPlanLine(S.settings))}</span></div>
    <label class="st-ctl st-ctl-toggle"><input type="checkbox" data-audio="duckOn" ${a.duckOn ? 'checked' : ''}><span class="st-ctl-l">말할 때 BGM 자동 낮춤(덕킹)</span></label>
    <label class="st-ctl st-ctl-range"><span class="st-ctl-l">덕킹 깊이</span>
      <input type="range" min="6" max="12" step="0.5" value="${a.duckDb}" data-audio="duckDb"><output data-out="audio-duckDb">${a.duckDb}dB</output></label>
    <label class="st-field st-field-sm"><span>주변 잡음 제거(Web Audio)</span>
      <select data-audio="denoise">${[['off', '끔'], ['low', '약'], ['mid', '중'], ['high', '강']].map(([k, l]) => `<option value="${k}" ${a.denoise === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="st-ctl st-ctl-toggle"><input type="checkbox" data-audio="normalizeOn" ${a.normalizeOn ? 'checked' : ''}><span class="st-ctl-l">클립별 음량 자동 맞춤(근사 -14 LUFS)</span></label>
    <div class="st-subhead"><b>컷별 음량 균일화</b><span class="st-hint">현장 소리를 살린 채 컷마다 게인</span></div>
    <label class="st-ctl st-ctl-toggle"><input type="checkbox" data-audio="uniformCuts" ${a.uniformCuts ? 'checked' : ''}><span class="st-ctl-l">컷(구간)마다 RMS·근사 LUFS 로 음량을 고르게</span></label>
    <div class="st-row st-row-wrap">
      <label class="st-ctl st-ctl-range" style="flex:1"><span class="st-ctl-l">보정 폭</span>
        <input type="range" min="1" max="12" step="0.5" value="${a.cutMaxDb}" data-audio="cutMaxDb"><output data-out="audio-cutMaxDb">±${a.cutMaxDb}dB</output></label>
      <label class="st-ctl st-ctl-toggle"><input type="checkbox" data-audio="keepAmbient" ${a.keepAmbient ? 'checked' : ''}><span class="st-ctl-l">현장 소리 유지</span></label>
    </div>
    <p class="st-note" data-cutgain-line>${esc(S.cutGainLine || '편집을 시작하면 컷마다 잰 음량과 맞춘 값이 나옵니다.')}</p>
    <div data-cutgainlist class="st-loudlist"></div>
    <div data-loudlist class="st-loudlist"></div>
    <p class="st-note">잡음 제거는 하이패스·노치·컴프레서와 세기 기반 게이트입니다. 음량은 ITU-R BS.1770 을 옮긴 <b>근사</b> LUFS 입니다(정밀 측정기 아님). 컷별 균일화는 컷 음량의 중간값에 맞춰 ±${a.cutMaxDb}dB 안에서만 움직여 말소리가 펌핑되지 않게 하고, 원본(현장) 소리를 없애지 않습니다.</p>
  </section>`;
}

function reviewCard(S){
  return `<section class="st-card" data-card="review">
    <div class="st-cardhead"><b>컷 검토 · 웨이브폼</b><span class="st-hint" data-cutsummary>편집을 시작하면 지울 구간이 여기 보입니다</span></div>
    <div class="st-wavewrap"><canvas data-wave width="960" height="132" aria-label="소리 파형과 지울 구간"></canvas></div>
    <div class="st-row st-row-wrap">
      <label class="st-ctl st-ctl-range" style="flex:1"><span class="st-ctl-l">무음 판정</span>
        <input type="range" min="0" max="18" step="1" value="${S.analysisOptions.noiseMarginDb}" data-analysis="noiseMarginDb"><output data-out="analysis-noiseMarginDb">+${S.analysisOptions.noiseMarginDb}dB</output></label>
      <label class="st-ctl st-ctl-range" style="flex:1"><span class="st-ctl-l">최소 무음</span>
        <input type="range" min="80" max="600" step="20" value="${S.analysisOptions.minSilenceMs}" data-analysis="minSilenceMs"><output data-out="analysis-minSilenceMs">${S.analysisOptions.minSilenceMs}ms</output></label>
    </div>
    <div data-cutlist class="st-cutlist"></div>
    <div class="st-cardhead"><b>간투사 지우기</b><span class="st-hint">체크를 풀면 그 구간은 살립니다</span></div>
    <label class="st-field st-field-sm"><span>간투사 목록(쉼표로 구분)</span>
      <input type="text" data-filler-words value="${esc(S.settings.cutsV46.fillerWords)}" spellcheck="false"></label>
    <div data-fillerlist class="st-fillerlist"></div>
    <p class="st-note">글자에서 지운 간투사는 영상 구간도 함께 잘립니다. 한국어 형태소 분석 없이 '낱말 하나가 간투사일 때'만 찾으므로, 지우기 전에 목록에서 확인하세요. 단어별 실제 발화 시각이 없어 자막 한 줄 안에서 글자 위치에 비례해 나눕니다(근사).</p>
  </section>`;
}

function retentionCard(S){
  const c = S.settings.cutsV46;
  const wm = S.settings.watermark;
  return `<section class="st-card" data-card="retention">
    <div class="st-cardhead"><b>리텐션 보조</b><span class="st-hint">컷 줌 · PIP · 배속 · 워터마크 · 표지 · 엔딩 카드</span></div>
    <label class="st-ctl st-ctl-toggle"><input type="checkbox" data-v46="zoomOn" ${c.zoomOn ? 'checked' : ''}><span class="st-ctl-l">컷 전환 미세 줌</span></label>
    <label class="st-ctl st-ctl-range"><span class="st-ctl-l">줌 크기</span>
      <input type="range" min="0" max="12" step="0.5" value="${c.zoomPct}" data-v46="zoomPct"><output data-out="v46-zoomPct">${c.zoomPct}%</output></label>

    <div class="st-subhead"><b>PIP · B-roll 트랙</b><span class="st-hint">구간 위에 제품 사진·비교 컷</span></div>
    <div class="st-row st-row-wrap">
      <label class="st-file st-file-sm"><input type="file" accept="image/*,video/*" multiple data-pip-file hidden><span>＋ 사진·영상 넣기</span></label>
      <button type="button" class="st-mini" data-pip-current>현재 위치 3초 구간으로</button>
    </div>
    <div data-piplist class="st-mediatrack"></div>

    <div class="st-subhead"><b>구간 배속</b><span class="st-hint">0.8~1.5x · 음정 유지(preservesPitch)</span></div>
    <div class="st-row st-row-wrap">
      <label class="st-field st-field-sm" style="width:74px"><span>시작(초)</span><input type="number" step="0.1" min="0" value="0" data-speed-start></label>
      <label class="st-field st-field-sm" style="width:74px"><span>끝(초)</span><input type="number" step="0.1" min="0.2" value="3" data-speed-end></label>
      <label class="st-field st-field-sm" style="width:86px"><span>배속</span><select data-speed-rate>${SPEED_PRESETS.map(r => `<option value="${r}" ${r === 1.25 ? 'selected' : ''}>${r}x</option>`).join('')}</select></label>
      <button type="button" class="st-mini" data-speed-add>구간 추가</button>
    </div>
    <div data-speedlist class="st-speedlist"></div>

    <div class="st-subhead"><b>로고 워터마크</b><span class="st-hint">투명 PNG · 위치·크기·투명도</span></div>
    <div class="st-row st-row-wrap">
      <label class="st-file st-file-sm"><input type="file" accept="image/png,image/*" data-wm-file hidden><span>＋ 로고 PNG</span></label>
      <label class="st-ctl st-ctl-toggle"><input type="checkbox" data-wm="on" ${wm.on ? 'checked' : ''}><span class="st-ctl-l">표시</span></label>
      <span class="st-hint" data-wmname>${wm.name ? esc(wm.name) : '로고 없음'}</span>
    </div>
    <div class="st-row st-row-wrap">
      <label class="st-field st-field-sm" style="width:110px"><span>넣을 곳</span><select data-wm="target">${[['both', '영상 + 표지'], ['video', '영상만'], ['cover', '표지 PNG 만']].map(([k, l]) => `<option value="${k}" ${wm.target === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="st-field st-field-sm" style="width:96px"><span>위치</span><select data-wm="position">${[['br', '오른쪽 아래'], ['bl', '왼쪽 아래'], ['tr', '오른쪽 위'], ['tl', '왼쪽 위']].map(([k, l]) => `<option value="${k}" ${wm.position === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="st-ctl st-ctl-range" style="flex:1"><span class="st-ctl-l">크기</span><input type="range" min="4" max="40" step="1" value="${wm.sizePct}" data-wm="sizePct"><output data-out="wm-sizePct">${wm.sizePct}%</output></label>
      <label class="st-ctl st-ctl-range" style="flex:1"><span class="st-ctl-l">투명도</span><input type="range" min="0.05" max="1" step="0.05" value="${wm.opacity}" data-wm="opacity"><output data-out="wm-opacity">${wm.opacity}</output></label>
    </div>

    <div class="st-subhead"><b>표지(커버) PNG</b><span class="st-hint">현재 위치 프레임 + 제목</span></div>
    <div class="st-row st-row-wrap">
      <button type="button" class="st-btn" data-save-cover>표지 PNG 저장</button>
      <span class="st-hint" data-cover-note>세이프존은 넣지 않습니다</span>
    </div>

    <div class="st-subhead"><b>엔딩 CTA 카드</b><span class="st-hint">마지막 정지 화면(선택)</span></div>
    <label class="st-ctl st-ctl-toggle"><input type="checkbox" data-v46="ctaOn" ${c.ctaOn ? 'checked' : ''}><span class="st-ctl-l">엔딩 카드 넣기</span></label>
    <div class="st-row st-row-wrap">
      <label class="st-field st-field-sm" style="flex:1"><span>문구</span><input type="text" value="${esc(c.ctaText)}" data-v46="ctaText"></label>
      <label class="st-field st-field-sm" style="flex:1"><span>작은 글씨</span><input type="text" value="${esc(c.ctaSub)}" data-v46="ctaSub"></label>
      <label class="st-ctl st-ctl-range"><span class="st-ctl-l">길이</span><input type="range" min="1" max="6" step="0.5" value="${c.ctaSec}" data-v46="ctaSec"><output data-out="v46-ctaSec">${c.ctaSec}초</output></label>
    </div>

    <div class="st-subhead"><b>단색 크로마키</b><span class="st-hint">초록 배경 제거(픽셀 판정)</span></div>
    <label class="st-ctl st-ctl-toggle"><input type="checkbox" data-v46="chromaOn" ${c.chromaOn ? 'checked' : ''}><span class="st-ctl-l">크로마키 켜기</span></label>
    <div class="st-row st-row-wrap">
      <label class="st-field st-field-sm" style="width:96px"><span>키 색</span><input type="color" value="${c.chromaColor}" data-v46="chromaColor"></label>
      <label class="st-ctl st-ctl-range" style="flex:1"><span class="st-ctl-l">허용치</span><input type="range" min="0.05" max="0.9" step="0.01" value="${c.chromaTolerance}" data-v46="chromaTolerance"><output data-out="v46-chromaTolerance">${c.chromaTolerance}</output></label>
    </div>
    <p class="st-note">크로마키는 캔버스 픽셀 거리로만 판정합니다 — AI 매팅이 아니라서 머리카락·반투명 가장자리는 거칠고, 4K 내보내기에서는 프레임이 떨어질 수 있습니다(1080 권장).</p>
  </section>`;
}

function captionV46Card(S){
  const tr = S.settings.transcript;
  const st = S.settings;
  return `<section class="st-card" data-card="captionv46">
    <div class="st-cardhead"><b>자막 강조 · 싱크 · 세이프존</b><span class="st-hint" data-safeline>${esc(safeZoneLine(st.safezones))}</span></div>
    <label class="st-field st-field-sm"><span>색으로 강조할 단어(쉼표로 구분)</span>
      <input type="text" value="${esc(tr.keywordText)}" data-transcript="keywordText" placeholder="예: 신메뉴, 원, 할인"></label>
    <div class="st-row st-row-wrap">
      <label class="st-ctl st-ctl-toggle"><input type="checkbox" data-transcript="emphasizeNumbers" ${tr.emphasizeNumbers ? 'checked' : ''}><span class="st-ctl-l">숫자 자동 강조</span></label>
      <label class="st-ctl st-ctl-toggle"><input type="checkbox" data-transcript="emphasizeEnglish" ${tr.emphasizeEnglish ? 'checked' : ''}><span class="st-ctl-l">영문 자동 강조</span></label>
      <label class="st-ctl st-ctl-color"><span class="st-ctl-l">강조 색</span><input type="color" value="${esc(st.caption.emphasisColor)}" data-style="caption" data-key="emphasisColor"><output data-out="caption-emphasisColor">${esc(st.caption.emphasisColor)}</output></label>
    </div>
    <label class="st-ctl st-ctl-range"><span class="st-ctl-l">자막 최소 노출</span>
      <input type="range" min="200" max="1500" step="50" value="${tr.minCaptionMs}" data-transcript="minCaptionMs"><output data-out="transcript-minCaptionMs">${(tr.minCaptionMs / 1000).toFixed(2)}초</output></label>
    <div class="st-row st-row-wrap">
      <span class="st-hint">싱크 미세 조정(전체 ±0.1초)</span>
      <button type="button" class="st-mini" data-sync="-0.1">−0.1초</button>
      <button type="button" class="st-mini" data-sync="0.1">+0.1초</button>
      <button type="button" class="st-mini" data-sync="reset">0으로</button>
      <span class="st-hint" data-syncval>${tr.offsetMs > 0 ? '+' : ''}${tr.offsetMs}ms</span>
    </div>
    <div class="st-subhead"><b>세이프존 가이드</b><span class="st-hint">미리보기 전용 · 내보내기 제외</span></div>
    <div class="st-safezones" data-safezones>
      ${SAFE_ZONES.map(z => `<label class="st-seg st-seg-check" title="${esc(z.note)}"><input type="checkbox" data-safezone="${z.id}" ${st.safezones.includes(z.id) ? 'checked' : ''}><span>${esc(z.name)}${z.estimate ? ' (추정)' : ''}</span></label>`).join('')}
    </div>
    <p class="st-note">${esc(SAFE_ZONE_NOTE)} 네이버클립 값은 추정입니다(실측 확인 필요).</p>
  </section>`;
}

function presetCard(S){
  return `<section class="st-card" data-card="preset">
    <div class="st-cardhead"><b>채널 프리셋 · 프로젝트</b><span class="st-hint">스타일+로고 저장 · 내보낸 뒤 자막·컷만 다시 수정</span></div>
    <div class="st-row st-row-wrap">
      <select data-preset-select style="flex:1">${S.presets.map(p => `<option value="${esc(p.id)}">${esc(p.name)}${p.builtin ? ' (기본)' : ''}</option>`).join('')}</select>
      <button type="button" class="st-mini" data-preset-apply>프리셋 적용</button>
      <button type="button" class="st-mini danger" data-preset-delete>내 프리셋 삭제</button>
    </div>
    <p class="st-note" data-preset-note></p>
    <div class="st-row st-row-wrap">
      <input type="text" data-preset-name placeholder="프리셋 이름(예: 금화점 릴스)" style="flex:1">
      <button type="button" class="st-mini" data-preset-save>현재 스타일 저장</button>
    </div>
    <div class="st-subhead"><b>프로젝트</b><span class="st-hint">영상 파일은 저장하지 않습니다(다시 넣기)</span></div>
    <div class="st-row st-row-wrap">
      <input type="text" data-project-name placeholder="프로젝트 이름" style="flex:1">
      <button type="button" class="st-mini" data-project-save>프로젝트 저장</button>
    </div>
    <div data-projectlist class="st-projects"></div>
    <p class="st-note">영상 파일 자체는 브라우저가 다시 열 수 없어 저장하지 않습니다. 불러온 뒤 영상을 다시 넣으면 저장된 자막·컷·배속·사운드 배치가 그대로 살아 있어 글자·컷만 다시 고칠 수 있습니다.</p>
  </section>`;
}

/* ── v47 카드: 원클릭 자동편집 (한 줄 키워드 → 컷·대본·10자 자막·제목) ───── */
function autoCard(S){
  const a = S.settings.autoedit;
  const loop = isMobileEnv(window) ? ' · 모바일은 VoiceStudio 건너뜀' : '';
  return `<section class="st-card st-auto" data-card="auto">
    <div class="st-cardhead">
      <b>원클릭 자동편집</b>
      <span class="st-hint">키워드 한 줄 → 컷편집 · 대본 · 10자 자막 · 세이프존 안전 제목</span>
    </div>
    <label class="st-auto-input" for="st-auto-keyword">
      <span>한 줄 키워드 · 상황 설명</span>
      <input id="st-auto-keyword" type="text" data-auto-keyword value="${esc(S.autoKeyword || a.keyword || '')}"
        placeholder="예: 도미노 피자 신메뉴 시식, 바삭한 도우 강조" autocomplete="off" spellcheck="false">
    </label>
    <div class="st-auto-row">
      <button type="button" class="st-auto-btn" data-auto-run>원클릭 자동편집</button>
      <span class="st-auto-state" data-auto-state aria-live="polite">${esc(S.autoStatus || '영상을 넣고 키워드만 적으면 한 번에 만듭니다')}</span>
    </div>
    <ul class="st-auto-draft" data-auto-draft ${S.autoDraft || S.autoStatus ? '' : 'hidden'}>
      ${S.autoDraft ? S.autoDraft.map(l => `<li>${esc(l)}</li>`).join('') : `<li>${esc(S.autoStatus || '')}</li>`}
    </ul>
    <details class="st-details st-vs">
      <summary>로컬 VoiceStudio 로 음성까지 (선택 · 기본 꺼짐${loop})</summary>
      <label class="st-ctl st-ctl-toggle">
        <input type="checkbox" data-vs="on" ${a.voiceStudioOn ? 'checked' : ''}>
        <span class="st-ctl-l">이 PC의 VoiceStudio 서버 사용</span>
      </label>
      <label class="st-field st-field-sm">
        <span>로컬 VoiceStudio 주소</span>
        <input type="text" data-vs="url" value="${esc(a.voiceStudioUrl)}" placeholder="http://localhost:8000" spellcheck="false">
      </label>
      <div class="st-row st-row-wrap">
        <label class="st-field st-field-sm" style="min-width:120px"><span>음성 이름 (선택)</span>
          <input type="text" data-vs="voice" value="${esc(a.voiceStudioVoice)}" placeholder="서버 기본" spellcheck="false"></label>
        <label class="st-field st-field-sm" style="min-width:120px"><span>모델 (선택)</span>
          <input type="text" data-vs="model" value="${esc(a.voiceStudioModel)}" placeholder="서버 기본" spellcheck="false"></label>
        <label class="st-field st-field-sm" style="min-width:96px"><span>형식</span>
          <select data-vs="format">
            <option value="wav" ${a.voiceStudioFormat === 'wav' ? 'selected' : ''}>wav</option>
            <option value="mp3" ${a.voiceStudioFormat === 'mp3' ? 'selected' : ''}>mp3</option>
          </select></label>
      </div>
      <div class="st-row st-row-wrap">
        <button type="button" class="st-mini" data-vs-test>연결 확인</button>
        <span class="st-hint" data-vs-status></span>
      </div>
      <p class="st-note">VoiceStudio 는 대표님 PC 에서 직접 띄우는 오픈소스 음성 서버입니다(원격 서비스 아님). 주소를 끄거나 비우면 아무 데도 요청하지 않습니다. 실패·미연결·모바일에서는 올린 음성 파일 → BGM·무음으로 자연스럽게 돌아갑니다. 서버가 CORS 를 허용해야 합니다.</p>
    </details>
  </section>`;
}

/* ── v48 카드: 숏폼 규격 · 키워드 캡션·더빙 대본 · 소자막 ────────────────── */
function shortformCard(S){
  const sf = S.settings.shortform;
  const out = S.settings.output;
  const line = S.shortformStats ? shortformLine(S.shortformStats, { width: out.width, height: out.height })
    : `${out.width}×${out.height} · 목표 ${sf.targetSec}초(${sf.minSec}~${sf.maxSec}초) · 컷 ${sf.cutSec}초`;
  return `<section class="st-card" data-card="shortform">
    <div class="st-cardhead"><b>숏폼 규격 · 길이</b><span class="st-hint">1080×1920 9:16 · 15~30초 · 빠른 컷</span></div>
    <label class="st-field st-field-sm"><span>프리셋</span>
      <select data-shortform="presetId">
        ${SHORTFORM_PRESETS.map(p => `<option value="${esc(p.id)}" ${sf.presetId === p.id ? 'selected' : ''}>${esc(p.label)} — ${esc(p.note)}</option>`).join('')}
      </select></label>
    <label class="st-ctl st-ctl-toggle"><input type="checkbox" data-shortform="on" ${sf.on ? 'checked' : ''}><span class="st-ctl-l">목표 길이(15~30초)에 맞춰 자동으로 덜어 내기</span></label>
    <div class="st-row st-row-wrap">
      <label class="st-ctl st-ctl-range" style="flex:1"><span class="st-ctl-l">목표</span>
        <input type="range" min="${SHORTFORM_SEC_RANGE[0]}" max="${SHORTFORM_SEC_RANGE[1]}" step="1" value="${sf.targetSec}" data-shortform="targetSec"><output data-out="shortform-targetSec">${sf.targetSec}초</output></label>
      <label class="st-ctl st-ctl-range" style="flex:1"><span class="st-ctl-l">컷 길이</span>
        <input type="range" min="${SHORTFORM_CUT_RANGE[0]}" max="${SHORTFORM_CUT_RANGE[1]}" step="0.1" value="${sf.cutSec}" data-shortform="cutSec"><output data-out="shortform-cutSec">${sf.cutSec}초</output></label>
    </div>
    <p class="st-note" data-shortform-line>${esc(line)}</p>
    <p class="st-note">영상이 목표보다 길면 컷을 짧게 나눠 시간축에 고르게 덜어 냅니다(앞부분만 남기지 않음). 목표보다 짧으면 억지로 늘리지 않고 그대로 둡니다 — 프리셋을 바꾸면 출력 규격·fps 도 함께 바뀝니다.</p>
  </section>`;
}

function captionGenCard(S){
  const g = S.gen || {};
  const sec = S.settings.captionGen.seconds;
  return `<section class="st-card st-gen" data-card="gen">
    <div class="st-cardhead">
      <b>키워드 → 피드 캡션 · 더빙 대본</b>
      <span class="st-hint">친구에게 말하듯 · 유료 API 없이 브라우저 안에서</span>
    </div>
    <label class="st-auto-input" for="st-gen-keyword">
      <span>키워드 한 줄</span>
      <input id="st-gen-keyword" type="text" data-gen-keyword value="${esc(g.keyword || S.settings.captionGen.keyword || '')}"
        placeholder="예: 딸기라떼 신메뉴, 달콤함 강조" autocomplete="off" spellcheck="false">
    </label>
    <div class="st-auto-row">
      <button type="button" class="st-auto-btn" data-gen-run>캡션 · 대본 만들기</button>
      <label class="st-ctl st-ctl-range" style="flex:1;min-width:140px"><span class="st-ctl-l">더빙 길이</span>
        <input type="range" min="${DUB_SEC_RANGE[0]}" max="${DUB_SEC_RANGE[1]}" step="1" value="${sec}" data-gen="seconds"><output data-out="gen-seconds">${sec}초</output></label>
    </div>
    <p class="st-auto-state" data-gen-state aria-live="polite">${esc(g.status || '키워드만 적으면 피드 캡션과 20초 더빙 대본을 만듭니다')}</p>
    <div class="st-genout" data-gen-feedwrap ${g.feed ? '' : 'hidden'}>
      <div class="st-cardhead"><b>피드 캡션</b><span class="st-hint" data-gen-feedmeta>${g.feed ? esc(`해시태그 ${g.feed.tags.length}개 · ${g.feed.intentLabel}`) : ''}</span></div>
      <pre class="st-gentext" data-gen-feed>${esc(g.feed ? g.feed.text : '')}</pre>
      <div class="st-row st-row-wrap">
        <button type="button" class="st-mini" data-gen-copy="feed">캡션 복사</button>
        <button type="button" class="st-mini" data-gen-sub="feed">소자막에 넣기</button>
      </div>
    </div>
    <div class="st-genout" data-gen-dubwrap ${g.dub ? '' : 'hidden'}>
      <div class="st-cardhead"><b>20초 더빙 대본</b><span class="st-hint" data-gen-dubmeta>${g.dub ? esc(`${g.dub.seconds}초 · ${g.dub.chars}자(예산 ${g.dub.budget}자) · ${g.dub.lines.length}문장`) : ''}</span></div>
      <pre class="st-gentext" data-gen-dub>${esc(g.dub ? g.dub.text : '')}</pre>
      <div class="st-row st-row-wrap">
        <button type="button" class="st-mini" data-gen-copy="dub">대본 복사</button>
        <button type="button" class="st-mini" data-gen-apply-script>대본 칸에 넣기</button>
      </div>
    </div>
    <div class="st-row st-row-wrap">
      <button type="button" class="st-mini" data-gen-copy="both">둘 다 복사</button>
      <span class="st-hint" data-gen-copied></span>
    </div>
    <p class="st-note">같은 키워드면 같은 문장이 나옵니다. 대본을 대본 칸에 넣으면 7~8자 · 2줄 자막으로 쪼개집니다. 피드 캡션은 첫 줄 후킹 · 본문 줄바꿈 · 저장 유도 · 해시태그 ${HASHTAG_COUNT}개 순서입니다.</p>
  </section>`;
}

function subCaptionCard(S){
  const sc = S.settings.subCaption;
  return `<section class="st-card st-style" data-panel="subCaption" data-card="subCaption">
    <div class="st-cardhead"><b>소자막(큰 자막 위 보조 자막)</b><span class="st-hint">별도 폰트·배경 박스 · 큰 자막 바로 위</span></div>
    <label class="st-ctl st-ctl-toggle"><input type="checkbox" data-sub="on" ${sc.on ? 'checked' : ''}><span class="st-ctl-l">소자막 표시</span></label>
    <label class="st-field st-field-sm"><span>소자막 글</span>
      <input type="text" data-sub="text" value="${esc(sc.text)}" placeholder="예: 오늘만 이 가격 · 파주 금화초점" maxlength="60"></label>
    <div class="st-row st-row-wrap">
      <label class="st-field st-field-sm" style="min-width:130px"><span>보일 때</span>
        <select data-sub="when">
          <option value="caption" ${sc.when !== 'always' ? 'selected' : ''}>큰 자막이 보일 때</option>
          <option value="always" ${sc.when === 'always' ? 'selected' : ''}>영상 내내</option>
        </select></label>
      <label class="st-ctl st-ctl-range" style="flex:1"><span class="st-ctl-l">간격</span>
        <input type="range" min="0" max="6" step="0.1" value="${sc.gapPct}" data-sub="gapPct"><output data-out="sub-gapPct">${sc.gapPct}%</output></label>
    </div>
    ${fontPicker('subCaption', sc)}
    <div class="st-ctls">${STYLE_CONTROLS.map(c => styleRow('subCaption', c, sc)).join('')}</div>
    <p class="st-note" data-layoutnote="subCaption"></p>
    <p class="st-note">큰 자막 박스 위쪽에서 ${sc.gapPct}% 떨어진 자리에 앉고, 화면 위로 넘치면 상단 안전선(14%) 아래로 붙습니다. 미리보기와 내보내기 캔버스가 같은 계산을 씁니다.</p>
  </section>`;
}

function shell(S){
  const st = S.settings;
  return `<div class="st" data-root>
  <header class="st-head">
    <div>
      <h1>영상 편집 공간</h1>
      <p>영상을 넣으면 대표님 지침대로 컷편집·자막·제목을 맞춥니다 · <b>게시·예약은 없습니다</b></p>
    </div>
    <span class="st-badge">편집 전용</span>
  </header>

  <div class="st-modes" role="tablist" aria-label="편집 모드">
    <button type="button" class="st-mode" role="tab" data-mode="talk" aria-selected="${S.mode === 'talk'}">
      <b>토킹헤드</b><span>한 사람이 말하는 영상 1개</span>
    </button>
    <button type="button" class="st-mode" role="tab" data-mode="vlog" aria-selected="${S.mode === 'vlog'}">
      <b>브이로그·나레이션</b><span>클립 순서·자르기·보이스오버</span>
    </button>
  </div>

  ${autoCard(S)}
  ${captionGenCard(S)}

  <div class="st-main">
    <div class="st-col">
      <section class="st-card st-stagecard" data-card="stage">
        <div class="st-cardhead">
          <b>9:16 미리보기</b>
          <span class="st-hint" data-stagesrc>샘플 배경</span>
          <button type="button" class="st-mini" data-preview-mode aria-pressed="false" title="누르면 내보내기와 같은 캔버스 그리기로 바뀝니다">글자 렌더: DOM</button>
        </div>
        <div class="st-stage">
          <div class="st-frame" data-frame>
            <div class="st-scaler" data-scaler>
              <canvas data-canvas width="1080" height="1920" aria-label="9대16 미리보기"></canvas>
              <canvas class="st-guides" data-guidecanvas width="1080" height="1920" aria-hidden="true"></canvas>
              <div class="st-overlay" data-overlay>
                <div class="st-chin" data-chin hidden></div>
                <div class="st-box st-titlebox" data-title-box></div>
                <div class="st-box st-subcapbox" data-subcap-box hidden></div>
                <div class="st-box st-capbox" data-cap-box></div>
                <span class="st-example" data-example hidden>예시</span>
              </div>
            </div>
          </div>
        </div>
        <div class="st-transport">
          <button type="button" class="st-btn" data-play>▶ 미리보기</button>
          <button type="button" class="st-btn" data-rewind>⟲ 처음부터</button>
          <input type="range" class="st-scrub" data-scrub min="0" max="1000" value="0" aria-label="재생 위치">
          <span class="st-time" data-time>0.0 / 0.0초</span>
        </div>
        <p class="st-note" data-stage-summary></p>
        <div class="st-safequick" data-safequick>
          ${SAFE_ZONES.map(z => `<button type="button" class="st-seg" data-safezone-quick="${z.id}" aria-pressed="${st.safezones.includes(z.id)}">${esc(z.name)} 가이드</button>`).join('')}
        </div>
        <p class="st-note" data-guide-note hidden>노란 점선은 자막 기준선입니다 — 하단 세이프존(틱톡 70%) 위 64%에 맞춰 두었습니다.</p>
      </section>

      <section class="st-card st-readycard" data-card="ready">
        <button type="button" class="st-start" data-start>편집 시작</button>
        <p class="st-why" data-why aria-live="polite"></p>
        <ul class="st-check" data-check></ul>
      </section>

      <div data-source data-card="source"></div>

      <section class="st-card" data-card="text">
        <div class="st-cardhead"><b>제목 · 대본</b><span class="st-hint">제목은 필수 · 대본은 선택</span></div>
        <label class="st-field">
          <span>제목 <em>필수</em> — 두 줄까지</span>
          <textarea data-title rows="2" placeholder="첫 줄 제목&#10;둘째 줄 제목">${esc(S.title)}</textarea>
        </label>
        <p class="st-note" data-titlehint></p>
        <label class="st-field">
          <span>대본 <em>선택</em> — 있으면 전사를 교정, 없으면 자동 전사</span>
          <textarea data-script rows="4" placeholder="대본을 붙여넣으면 이 글자로 자막을 만들고, 시간은 실제로 말한 구간에 맞춥니다.">${esc(S.script)}</textarea>
        </label>
        <div class="st-transcribe">
          <div class="st-row">
            <button type="button" class="st-btn" data-transcribe="auto">자동 전사 · 소리 구간</button>
            <button type="button" class="st-btn" data-transcribe="mic" ${micSpeechSupported() ? '' : 'disabled'}>마이크 받아쓰기</button>
          </div>
          <details class="st-details">
            <summary>Whisper · 전사문 붙여넣기 (선택)</summary>
            <label class="st-field st-field-sm">
              <span>Whisper 주소</span>
              <input type="text" data-whisper-endpoint value="${esc(S.whisperEndpoint || WHISPER_DEFAULT_ENDPOINT)}" spellcheck="false">
            </label>
            <label class="st-field st-field-sm">
              <span>Whisper API 키 — 이 브라우저에만 저장</span>
              <input type="password" data-whisper-key value="${esc(S.whisperKey || '')}" autocomplete="off" spellcheck="false">
            </label>
            <div class="st-row">
              <button type="button" class="st-btn" data-transcribe="whisper">Whisper로 전사</button>
            </div>
            <label class="st-field st-field-sm">
              <span>전사문 붙여넣기 — 줄마다 그대로 자막 한 줄</span>
              <textarea data-paste rows="3" placeholder="전사한 글을 줄 단위로 붙여넣으면 말한 구간에 순서대로 얹습니다."></textarea>
            </label>
            <div class="st-row"><button type="button" class="st-btn" data-transcribe="paste">붙여넣은 전사문 적용</button></div>
            <p class="st-note">Whisper는 이 브라우저에서 대표님이 넣은 주소로 파일을 직접 보냅니다. 정적 사이트에는 전사 서버가 없습니다. 마이크 받아쓰기(Web Speech)는 파일을 읽는 것이 아니라 마이크로 말한 것을 받아씁니다.</p>
          </details>
          <p class="st-note" data-transcribe-status></p>
        </div>
      </section>
            <section class="st-card" data-card="export">
        <div class="st-cardhead"><b>내보내기</b><span class="st-hint">MP4/WebM · SRT · 지침 JSON</span></div>
        <div class="st-row st-row-wrap">
          <button type="button" class="st-btn primary" data-export="video">영상 내보내기</button>
          <button type="button" class="st-btn" data-export="srt">SRT 내려받기</button>
          <button type="button" class="st-btn" data-export="plan">지침 JSON</button>
          <button type="button" class="st-btn" data-export="ffmpeg">FFmpeg 명령</button>
        </div>
        <div class="st-progress" data-progress hidden><i data-bar></i></div>
        <p class="st-note" data-export-status></p>
        <ul class="st-limits">${exportLimitLines().map(l => `<li>${esc(l)}</li>`).join('')}</ul>
        <pre class="st-pre" data-ffmpeg-out hidden></pre>
      </section>
      <section class="st-card" data-card="jobs">
        <div class="st-cardhead"><b>작업 목록</b><span class="st-hint">완성본 미리보기 · 처음부터 다시보기</span></div>
        <div data-jobs></div>
      </section>

    </div>

    <div class="st-col">
      ${shortformCard(S)}
      <section class="st-card" data-card="guide">        <div class="st-cardhead"><b>컷편집 지침</b><span class="st-hint">바꾼 값은 '기본값으로 저장'으로 남깁니다</span></div>
        <label class="st-ctl st-ctl-toggle">
          <input type="checkbox" data-cut="removePauses" ${st.cuts.removePauses ? 'checked' : ''}>
          <span class="st-ctl-l">문장 사이 쉼 완전히 제거</span>
        </label>
        <label class="st-ctl st-ctl-toggle">
          <input type="checkbox" data-cut="removeBreaths" ${st.cuts.removeBreaths ? 'checked' : ''}>
          <span class="st-ctl-l">숨소리 제거</span>
        </label>
        <label class="st-field st-field-sm">
          <span>출력 규격</span>
          <select data-output="preset">
            ${OUTPUT_PRESETS.map(p => `<option value="${p.id}" ${st.output.preset === p.id ? 'selected' : ''}>${esc(p.label)} — ${esc(p.note)}</option>`).join('')}
          </select>
        </label>
        <label class="st-ctl st-ctl-range">
          <span class="st-ctl-l">자막 한 줄 글자 수 <em>띄어쓰기 포함</em></span>
          <input type="range" min="${CAPTION_MAX_CHARS_RANGE[0]}" max="${CAPTION_MAX_CHARS_RANGE[1]}" step="1" value="${st.transcript.maxChars}" data-transcript="maxChars">
          <output data-out="transcript-maxChars">${st.transcript.maxChars}자</output>
        </label>
        <p class="st-hint">한 줄 7~8자(최대 2줄)로 확정된 규칙입니다 — 8자를 넘겨 고를 수 없습니다.</p>
        <label class="st-field st-field-sm">
          <span>내 지침 문장 — 쓰고 '지침 문장 적용'을 누르면 아래 설정에 반영되고 기본값과 함께 저장됩니다</span>
          <textarea data-note rows="2" placeholder="예: 제목은 노란 글씨, 자막은 8자까지, 기울임 없이">${esc(st.note)}</textarea>
        </label>
        <div class="st-row st-row-wrap">
          <button type="button" class="st-mini" data-apply-note>지침 문장 적용</button>
          <span class="st-hint" data-note-result></span>
        </div>
        <div class="st-row">
          <button type="button" class="st-btn primary" data-save-defaults>기본값으로 저장</button>
          <button type="button" class="st-btn" data-reset-defaults>기본값 복원</button>
        </div>
        <p class="st-note" data-defaults-status></p>
        <p class="st-note">현재 지침 · <span data-settings-line>${esc(settingsLine(st))}</span></p>
      </section>

      ${stylePanel('title', st.title)}
      ${stylePanel('caption', st.caption)}
      ${subCaptionCard(S)}
      ${soundCard(S)}
      ${audioCard(S)}
      ${captionV46Card(S)}
      ${reviewCard(S)}
      ${retentionCard(S)}
      ${presetCard(S)}


    </div>
  </div>
  <div data-hidden class="st-hidden"></div>
  <p class="st-foot">이 공간은 편집만 합니다 — 게시·예약 기능은 넣지 않았습니다. 완성본은 이 브라우저(IndexedDB)에만 저장됩니다.</p>
  </div>`;
}

/* ── 화면 ── */
export async function mount(el, ctx){
  injectCss();
  document.body.classList.add('studio-active');
  const loaded = loadSettings(window.localStorage);
  const S = {
    mode: 'talk',
    video: null,
    clips: [],
    voice: { mode: 'mix', originalGain: 0.5, voiceGain: 1, file: null, url: '', el: null, name: '' },
    title: '',
    script: '',
    settings: loaded.settings,
    savedAt: loaded.saved,
    analysis: null,
    cut: null,
    program: [],
    captions: [],
    captionSource: '',
    transcriptItems: [],
    whisperKey: '',
    whisperEndpoint: WHISPER_DEFAULT_ENDPOINT,
    previewTime: 0,
    playing: false,
    previewMode: 'dom',
    busy: '',
    progress: 0,
    jobs: listJobs(window.localStorage),
    mic: null,
    exportInfo: null,
    error: '',
    /* ── v46 ── */
    sounds: listSounds(window.localStorage),
    placements: [],
    soundEls: new Map(),
    previewing: null,
    pipUrls: [],
    overlays: [],
    speeds: [],
    watermarkImg: null,
    coverTime: 0,
    analysisOptions: { noiseMarginDb: 6, minSilenceMs: 180 },
    clipFrames: [],
    clipLoud: {},
    clipGains: {},
    clipGate: {},
    keepOrphans: new Set(),
    fillerSkipped: new Set(),
    fillers: [],
    fillerLine: '',
    wave: null,
    presets: listPresets(window.localStorage),
    projects: listProjects(window.localStorage),
    projectId: '',
    audioStatus: '',
    lastExport: null,
    /* ── v47 원클릭 자동편집 ── */
    autoKeyword: '',
    autoStatus: '',
    autoDraft: null,
    autoScript: null,
    motion: null,
    motionKeep: {},
    motionSilent: [],
    motionBpm: AUTO_DEFAULTS.bpm,
    voiceFit: null,
    voiceSource: 'none',
    vsResult: null,
    vsLine: '',
    /* ── v48 숏폼 규격 · 소자막 · 컷별 음량 · 키워드 캐션 ── */
    shortformStats: null,
    cutLoud: null,
    cutGains: [],
    cutGainLine: '',
    customFonts: listCustomFonts(window.localStorage),
    gen: { keyword: '', feed: null, dub: null, status: '' }
  };
  let raf = 0;
  let lastTs = 0;
  let currentVideo = null;
  const urls = [];

  el.innerHTML = shell(S);
  const root = $('[data-root]', el);
  const canvas = $('[data-canvas]', root);
  const context2d = canvas.getContext('2d');
  const hidden = $('[data-hidden]', root);

  const guideCanvas = $('[data-guidecanvas]', root);
  const guideCtx = guideCanvas ? guideCanvas.getContext('2d') : null;

  /* ── v46: 편집 파이프라인(분석 → 컷 → 간투사 → 프로그램 → 배속 → 자막) ── */
  const clipList = () => (S.mode === 'vlog' ? S.clips : (S.video ? [S.video] : []));
  const speechSpansOut = () => (S.analysis ? S.analysis.segments.filter(x => x.kind === 'speech').map(x => ({ start: x.start, end: x.end })) : []);
  const fillerWordList = () => normalizeFillerWords(S.settings.cutsV46.fillerWords) || DEFAULT_FILLERS;
  const keywordList = () => normalizeKeywords(S.settings.transcript.keywordText);
  const ctaSeconds = () => (S.settings.cutsV46.ctaOn ? Math.min(8, Math.max(0.5, Number(S.settings.cutsV46.ctaSec) || 0)) : 0);
  const baseProgramTime = () => S.program.reduce((n, p) => n + Math.max(0, p.duration), 0);

  function keepWithOrphans(base){
    const add = [];
    for (const key of S.keepOrphans){
      const m = /^([\d.]+)-([\d.]+)$/.exec(key);
      if (m) add.push({ start: Number(m[1]), end: Number(m[2]) });
    }
    return add.length ? mergeRanges([...(base || []), ...add], 0) : (base || []);
  }

  /* 소리 분석 결과를 옵션만 바꿔 다시 판정한다(임계값 슬라이더) */
  function recomputeAnalysis(){
    if (!S.clipFrames.length) return;
    const timeline = S.analysis ? S.analysis.timeline : timelineOfClips(clipList().map(c => ({ id: c.id, name: c.name, start: c.start, end: c.end })));
    const all = [];
    const silentClips = [];
    let stats = { speechSec: 0, silenceSec: 0, breathCount: 0, speechCount: 0 };
    const waveFrames = [];
    S.clipFrames.forEach((cf, i) => {
      const seg = segmentsOf(cf.frames, S.analysisOptions);
      const clip = clipList()[i];
      const item = timeline.items[i];
      const off = item ? item.outStart - (clip ? clip.start : 0) : 0;
      for (const sg of seg.segments){
        const a = Math.max(clip ? clip.start : 0, sg.start);
        const b = Math.min(clip ? clip.end : sg.end, sg.end);
        if (b <= a) continue;
        all.push({ start: a + off, end: b + off, kind: sg.kind });
      }
      stats = {
        speechSec: stats.speechSec + (seg.stats.speechSec || 0),
        silenceSec: stats.silenceSec + (seg.stats.silenceSec || 0),
        breathCount: stats.breathCount + (seg.stats.breathCount || 0),
        speechCount: stats.speechCount + (seg.stats.speechCount || 0)
      };
      if (cf.noAudio || !seg.stats.speechCount) silentClips.push(i);
      for (const f of cf.frames){
        if (f.t < (clip ? clip.start : 0) || f.t > (clip ? clip.end : f.t)) continue;
        waveFrames.push({ t: f.t + off, db: f.db });
      }
    });
    S.analysis = { ...S.analysis, segments: all, stats, duration: timeline.total, timeline, silentClips, waveFrames };
    S.wave = buildWaveform(waveFrames, 480);
  }

  /* 자막·프로그램 다시 계산 — 설정(간투사·배속·최소 노출·싱크·검토 체크)이 바뀔 때마다 */
  function rebuildEdit({ silent = false } = {}){
    if (!S.analysis) return null;
    /* v47 — 음성이 있으면 영상 길이 대신 음성 총 길이가 기준이다(자막도 음성 발화 구간에 붙는다) */
    const voiceFit = S.voiceFit && S.voiceFit.on && S.voiceFit.duration > 0.2 ? S.voiceFit : null;
    const duration = voiceFit ? S.voiceFit.duration : S.analysis.duration;
    /* 말소리가 없는 클립은 소리 기준 컷(buildCutPlan) 대상에서 통째로 빼 둔다 —
       말이 없으니 keep 이 비어 있어 소리 기준으로 자르면 클립이 통째로 사라졌다(v47 교차검수 P1) */
    const silentClips = (S.analysis.silentClips || []).map(Number).filter(i => S.analysis.timeline.items[i]);
    const preserve = silentClips.map(i => ({ start: S.analysis.timeline.items[i].outStart, end: S.analysis.timeline.items[i].outEnd }));
    const cut = buildCutPlan({ segments: S.analysis.segments, duration: S.analysis.duration, cuts: S.settings.cuts, preserve });
    let keep = keepWithOrphans(cut.keep);

    /* 0) v47 — 말소리가 없는 클립은 화면 움직임으로 고른 핵심 컷만 남긴다(창을 못 고른 클립은 통째로) */
    if (silentClips.length){
      keep = restrictKeepToHighlights(keep, S.analysis.timeline, S.motionKeep || {}, silentClips);
    }

    /* 1) 간투사 — 글자에서 지운 곳의 시간을 영상에서도 자른다 */
    const rawCaps = voiceFit ? buildCaptionsForVoice() : buildCaptionsFrom(S.captionMode || 'auto');
    const det = voiceFit
      ? { captions: rawCaps, removals: [], line: voiceFitLine({ voice: voiceFit.duration, program: voiceFit.duration, captions: rawCaps.length, source: voiceFit.source }) }
      : detectFillerRemovals(rawCaps, { words: fillerWordList(), enabled: S.settings.cutsV46.fillerOn });
    S.fillerLine = det.line;
    S.fillers = det.removals;
    const activeFillers = det.removals.filter(r => !S.fillerSkipped.has(`${r.captionIndex}:${r.charStart}`));
    if (activeFillers.length) keep = subtractRanges(keep, fillerRemovalRanges(activeFillers), { minKeepMs: 80 });

    /* 2) 프로그램 + 구간 배속 (+ v47 음성 길이에 맞춤) */
    const preDur = outputDuration(keep);
    let program = buildProgram(S.analysis.timeline, keep);
    const speeds = voiceFit ? [] : normalizeSpeedSegments(S.speeds, { duration: preDur });
    if (speeds.length) program = applySpeedToProgram(program, speeds);
    if (voiceFit) program = fitProgramToDuration(program, voiceFit.duration);
    const beforeShortDur = program.reduce((n, p) => n + Math.max(0, p.duration), 0);

    /* 2-b) v48 — 숏폼 길이(15~30초)에 맞춰 컷을 고르게 덜어 낸다. 음성이 있으면 음성 길이가 우선이다. */
    let shortStats = null;
    if (S.settings.shortform.on){
      if (voiceFit){
        shortStats = { mode: 'voice', kept: Math.round(beforeShortDur * 10) / 10, total: Math.round(beforeShortDur * 10) / 10, cuts: program.length, trimmed: 0, belowMin: false, min: S.settings.shortform.minSec, max: S.settings.shortform.maxSec, target: S.settings.shortform.targetSec, cutSec: S.settings.shortform.cutSec };
      } else {
        const fitted = fitToShortform(program, S.settings.shortform);
        program = fitted.program;
        shortStats = fitted.stats;
      }
    }

    /* 3) 자막 — 글자(간투사 제거) → 컷 시간 → 배속 시간 → 숏폼 덜어 내기 → 싱크 → 최소 노출 */
    let caps;
    if (voiceFit){
      /* 음성 모드: 글자는 대본/전사, 시간은 음성 발화 구간(콘깉은 음성 시간) */
      caps = rawCaps.map(c => ({ ...c }));
    } else {
      caps = det.captions.filter(c => String(c.text || '').trim() || String(c.text2 || '').trim());
      caps = retimeCaptions(caps, keep);
      if (speeds.length) caps = retimeCaptionsForSpeed(caps, speeds, { duration: preDur });
    }
    const off = Number(S.settings.transcript.offsetMs) || 0;
    if (off) caps = shiftCaptions(caps, off / 1000, { duration: beforeShortDur });
    caps = applyMinCaptionMs(caps, S.settings.transcript.minCaptionMs, { maxEnd: beforeShortDur })
      .filter(c => c.end - c.start > 0.02);
    /* 숏폼으로 덜어 낸 뒤 — 자막도 새 타임라인에 다시 맞춘다(사라진 구간의 자막은 버린다) */
    if (shortStats && shortStats.mode === 'trimmed' && shortStats.trimmed > 0.01){
      caps = remapCaptionsToProgram(caps, program, { minSec: 0.12 });
      caps = applyMinCaptionMs(caps, S.settings.transcript.minCaptionMs, { maxEnd: program.reduce((n, p) => n + Math.max(0, p.duration), 0) });
    }
    const outDur = program.reduce((n, p) => n + Math.max(0, p.duration), 0);

    /* 4) v48 — 컷별 음량 균일화(현장 소리 유지) — 실측 프레임이 있을 때만 */
    if (S.settings.audio.uniformCuts && S.clipFrames.length && program.length){
      const loud = cutLoudness(program, S.clipFrames, { maxDb: S.settings.audio.cutMaxDb });
      S.cutLoud = loud;
      S.cutGains = loud.gains;
      S.cutGainLine = loud.line;
    } else {
      S.cutLoud = null;
      S.cutGains = [];
      S.cutGainLine = '';
    }
    S.shortformStats = shortStats;

    S.cut = cut;
    S.keep = keep;
    S.speedsApplied = speeds;
    S.program = program;
    S.captions = caps;
    S.captionSource = (S.autoScript && S.script === S.autoScript.script) ? '키워드 대본'
      : S.script.trim() ? '대본 교정' : (S.transcriptItems.length ? '전사문' : '없음');
    if (voiceFit) S.voiceFit.spans = S.voiceFit.spans;
    if (!silent){
      refreshCutList();
      refreshFillerList();
      refreshWave();
      refreshLoud();
      refreshCutGains();
      refreshShortformLine();
      refreshPlacements();
      refreshExport();
      refreshTranscribeStatus();
      drawCanvas(S.previewTime);
    }
    return { cut, keep, program, caps };
  }

  /* v47 — 음성에 맞춘 자막: 시간은 음성 발화 구간, 글자는 대본(우선)·전사 */
  function buildCaptionsForVoice(){
    const spans = (S.voiceFit && S.voiceFit.spans) || [];
    const total = S.voiceFit ? S.voiceFit.duration : 0;
    const maxChars = S.settings.transcript.maxChars;
    const text = S.script.trim() || S.transcriptItems.map(i => i.text).join(' ').trim();
    if (!text) return [];
    return scriptToCaptions(text, { spans, duration: total, maxChars });
  }

  /* ── 웨이브폼 · 컷 검토 ── */
  function refreshWave(){
    const c = $('[data-wave]', root);
    if (!c) return;
    const g = c.getContext('2d');
    const w = c.width, h = c.height;
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.04)';
    g.fillRect(0, 0, w, h);
    const total = S.analysis ? S.analysis.duration : 0;
    if (!S.wave || !total){
      g.fillStyle = 'rgba(255,255,255,0.4)';
      g.font = '600 16px system-ui, sans-serif';
      g.fillText('편집을 시작하면 소리 파형과 지울 구간이 여기에 그려집니다', 16, h / 2);
      return;
    }
    /* 지운 구간 색 */
    const removedRanges = [];
    for (const r of S.cut ? S.cut.removed : []) removedRanges.push(r);
    for (const f of fillerRanges()) removedRanges.push(f);
    const kept = keepWithOrphans(S.cut ? S.cut.keep : []);
    const keptRanges = S.keep || [];
    const xOf = t => (t / total) * w;
    /* 배경: 남긴 구간 표시 */
    g.fillStyle = 'rgba(124,227,176,0.10)';
    for (const r of keptRanges) g.fillRect(xOf(r.start), 0, Math.max(1, xOf(r.end) - xOf(r.start)), h);
    /* 파형 */
    const heights = waveformHeights(S.wave, { floorDb: -60 });
    const bw = w / Math.max(1, heights.length);
    for (let i = 0; i < heights.length; i++){
      const t = (i + 0.5) / heights.length * total;
      const inKeep = keptRanges.some(r => t >= r.start && t <= r.end);
      g.fillStyle = inKeep ? 'rgba(143,211,182,0.95)' : 'rgba(255,120,120,0.55)';
      const bh = Math.max(1, heights[i] * (h - 8));
      g.fillRect(i * bw, (h - bh) / 2, Math.max(1, bw - 0.5), bh);
    }
    /* 지운 구간 표시선 */
    g.strokeStyle = 'rgba(255,120,120,0.85)';
    g.setLineDash([3, 3]);
    for (const r of removedRanges){
      g.beginPath();
      g.moveTo(xOf(r.start), 0);
      g.lineTo(xOf(r.start), h);
      g.stroke();
    }
    g.setLineDash([]);
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(0, h - 20, 138, 20);
    g.fillStyle = '#fff';
    g.font = '600 11px system-ui, sans-serif';
    g.fillText(`파형 ${total.toFixed(1)}초 · 초록=남김 · 빨강=지움`, 6, h - 6);
  }

  function fillerRanges(){
    return fillerRemovalRanges(S.fillers.filter(r => !S.fillerSkipped.has(`${r.captionIndex}:${r.charStart}`)));
  }

  function refreshCutList(){
    const host = $('[data-cutlist]', root);
    const sum = $('[data-cutsummary]', root);
    if (!host) return;
    if (!S.cut){
      host.innerHTML = '<p class="st-note">아직 분석하지 않았습니다 — 위의 영상을 넣고 \'편집 시작\'을 누르면 지울 구간이 나옵니다.</p>';
      if (sum) sum.textContent = '편집을 시작하면 지울 구간이 여기 보입니다';
      return;
    }
    const segs = S.analysis ? S.analysis.segments : [];
    const items = S.cut.removed.map(r => {
      const overlap = segs.filter(sg => Math.min(sg.end, r.end) - Math.max(sg.start, r.start) > 0.01);
      const kind = overlap.some(sg => sg.kind === 'breath') ? '숨소리' : '쉼';
      const key = `${r.start.toFixed(3)}-${r.end.toFixed(3)}`;
      const kept = S.keepOrphans.has(key);
      return `<label class="st-cutitem"><input type="checkbox" data-orphan="${key}" ${kept ? 'checked' : ''}>
        <span>${kind} ${r.start.toFixed(2)}–${r.end.toFixed(2)}초 (${(r.end - r.start).toFixed(2)}초)</span></label>`;
    }).join('');
    host.innerHTML = items || '<p class="st-note">지울 쉼·숨소리가 없습니다.</p>';
    if (sum){
      const st = S.cut.stats;
      const outSec = S.program.length ? baseProgramTime() : (S.keep ? outputDuration(S.keep) : st.keepSec);
      const basis = S.voiceFit && S.voiceFit.on ? ` (음성 ${S.voiceFit.duration.toFixed(1)}초 기준)` : '';
      /* 화면 핵심 컷은 '고른 창'이 아니라 **최종 keep 에 실제로 살아남은 컷·초** 로 표시한다(v47 교차검수 P1) */
      const use = motionCutUse(S.keep || [], S.analysis ? S.analysis.timeline : null, S.motionKeep || {}, S.analysis ? S.analysis.silentClips : []);
      const motion = use.cuts ? ` · 화면 핵심 컷 ${use.cuts}군데(${use.keptSec.toFixed(1)}초)` : '';
      sum.textContent = `원본 ${S.cut.duration.toFixed(1)}초 → 결과 ${outSec.toFixed(1)}초${basis} · 지운 곳 ${S.cut.removed.length}군데(살린 곳 ${S.keepOrphans.size})${motion}`;
    }
  }

  function refreshFillerList(){
    const host = $('[data-fillerlist]', root);
    if (!host) return;
    if (!S.fillers.length){
      host.innerHTML = `<p class="st-note">${esc(S.fillerLine || '편집을 시작하면 전사문에서 간투사를 찾습니다')}</p>`;
      return;
    }
    const byCaption = new Map();
    for (const r of S.fillers){
      const key = r.captionIndex;
      if (!byCaption.has(key)) byCaption.set(key, []);
      byCaption.get(key).push(r);
    }
    const items = [];
    for (const [idx, list] of byCaption){
      const words = list.map(r => r.word).join(', ');
      const keys = list.map(r => `${r.captionIndex}:${r.charStart}`);
      const kept = keys.every(k => S.fillerSkipped.has(k));
      const text = (S.captionBefore && S.captionBefore[idx]) || '';
      items.push(`<label class="st-filleritem"><input type="checkbox" data-filler-keep="${keys.join('|')}" ${kept ? 'checked' : ''}>
        <span><b>${esc(words)}</b> ${text ? '· ' + esc(text.slice(0, 30)) : ''}</span></label>`);
    }
    host.innerHTML = `<p class="st-note">${esc(S.fillerLine)}</p>` + items.join('');
  }

  /* ── 사운드 보관함 · 배치 ── */
  function refreshSounds(){
    const host = $('[data-soundlist]', root);
    const bytes = $('[data-soundbytes]', root);
    if (bytes) bytes.textContent = S.sounds.length ? `${formatBytes(soundBytes(S.sounds))} · ${S.sounds.length}개` : '올린 소리 없음';
    if (!host) return;
    if (!S.sounds.length){
      host.innerHTML = '<p class="st-note">효과음·BGM 파일을 올리면 여기에 쌓입니다.</p>';
      return;
    }
    host.innerHTML = S.sounds.map(s => `<div class="st-sound" data-sound-id="${esc(s.id)}">
      <div class="st-soundhead"><b>${esc(s.name)}</b><span>${esc(soundLine(s))}</span></div>
      <div class="st-row st-row-tight">
        <button type="button" class="st-mini" data-sound-play="${esc(s.id)}">▶ 듣기</button>
        <button type="button" class="st-mini" data-sound-place="${esc(s.id)}">＋ 재생 위치에 꽂기</button>
        <button type="button" class="st-mini danger" data-sound-del="${esc(s.id)}">지우기</button>
      </div>
    </div>`).join('');
  }

  async function addSoundFiles(files){
    const list = Array.from(files || []).filter(f => /^audio\//.test(f.type) || /\.(mp3|m4a|wav|aac|ogg|opus|flac|webm)$/i.test(f.name));
    if (!list.length){ ctx.toast('오디오 파일이 없습니다'); return; }
    for (const f of list){
      const dur = await readAudioDuration(f);
      const meta = await addSound(window.localStorage, f, { duration: dur });
      S.sounds = listSounds(window.localStorage);
      ctx.toast(`${meta.name} 보관함에 넣었습니다`);
    }
    refreshSounds();
  }

  async function previewSound(id){
    if (S.previewing){ try { S.previewing.pause(); } catch (e){ /* */ } S.previewing = null; }
    const blob = await getSoundBlob(id);
    if (!blob){ ctx.toast('소리 파일이 이 기기에 없습니다'); return; }
    const url = URL.createObjectURL(blob);
    const a = new Audio(url);
    S.previewing = a;
    a.onended = () => { URL.revokeObjectURL(url); S.previewing = null; };
    try { await a.play(); ctx.toast('듣는 중…'); } catch (e){ ctx.toast('재생하지 못했습니다'); }
  }

  async function placeSound(id, at){
    const meta = S.sounds.find(s => s.id === id);
    if (!meta) return;
    const blob = await getSoundBlob(id);
    if (!blob){ ctx.toast('소리 파일이 이 기기에 없습니다'); return; }
    const url = URL.createObjectURL(blob);
    S.pipUrls.push(url);
    const el = new Audio(url);
    el.preload = 'auto';
    el.loop = meta.kind === 'bgm';
    S.soundEls.set(id + ':' + (at || 0), el);
    const placement = {
      id: `${id}-${Date.now().toString(36)}`,
      soundId: id,
      name: meta.name,
      kind: meta.kind,
      start: Math.max(0, Math.round((at == null ? S.previewTime : at) * 10) / 10),
      duration: Math.max(0.2, meta.duration || 3),
      offset: 0,
      gainDb: meta.kind === 'bgm' ? S.settings.audio.bgmGainDb : S.settings.audio.sfxGainDb,
      duck: meta.kind === 'bgm',
      loop: meta.kind === 'bgm',
      fadeIn: 0.4,
      fadeOut: 0.6,
      el,
      url
    };
    S.placements.push(placement);
    S.placements = normalizePlacements(S.placements, { duration: baseProgramTime() || S.settings.output.height });
    refreshPlacements();
    ctx.toast(`${meta.name} 을 ${placement.start}초에 꽂았습니다`);
  }

  function refreshPlacements(){
    const host = $('[data-placementlist]', root);
    if (!host) return;
    if (!S.placements.length){ host.innerHTML = ''; return; }
    host.innerHTML = `<div class="st-subhead"><b>타임라인에 꽂은 소리</b><span class="st-hint">BGM 은 말할 때 자동으로 낮아집니다</span></div>`
      + S.placements.map(p => `<div class="st-place" data-place-id="${esc(p.id)}">
        <div class="st-placehead"><b>${p.kind === 'bgm' ? 'BGM' : '효과음'}</b><span>${esc(p.name)}</span>
          <button type="button" class="st-mini danger" data-place-del="${esc(p.id)}">빼기</button></div>
        <div class="st-row st-row-wrap">
          <label class="st-field st-field-sm" style="width:76px"><span>시작(초)</span><input type="number" step="0.1" min="0" value="${p.start}" data-place="start" data-id="${esc(p.id)}"></label>
          <label class="st-field st-field-sm" style="width:76px"><span>길이(초)</span><input type="number" step="0.1" min="0.2" value="${p.duration}" data-place="duration" data-id="${esc(p.id)}"></label>
          <label class="st-ctl st-ctl-range" style="flex:1"><span class="st-ctl-l">음량</span><input type="range" min="-30" max="6" step="0.5" value="${p.gainDb}" data-place="gainDb" data-id="${esc(p.id)}"><output data-out="place-${esc(p.id)}">${p.gainDb}dB</output></label>
          ${p.kind === 'bgm' ? `<label class="st-ctl st-ctl-toggle"><input type="checkbox" data-place="duck" data-id="${esc(p.id)}" ${p.duck ? 'checked' : ''}><span class="st-ctl-l">덕킹</span></label>` : ''}
        </div>
        <p class="st-note">${esc(placementLine(p))}</p>
      </div>`).join('');
  }

  /* ── v48 컷별 음량 ── */
  function refreshCutGains(){
    const line = $('[data-cutgain-line]', root);
    if (line) line.textContent = S.cutGainLine || '편집을 시작하면 컷마다 잰 음량과 맞춘 값이 나옵니다.';
    const host = $('[data-cutgainlist]', root);
    if (!host) return;
    const cuts = (S.cutLoud && S.cutLoud.cuts ? S.cutLoud.cuts : []).filter(c => Number.isFinite(c.lufs));
    if (!cuts.length){ host.innerHTML = ''; return; }
    host.innerHTML = cuts.slice(0, 24).map(c => `<div class="st-loud"><b>컷 ${c.index}</b><span>${c.start.toFixed(1)}–${c.end.toFixed(1)}초 · 약 ${c.lufs.toFixed(1)} LUFS · 피크 ${c.peakDb.toFixed(0)}dB</span><b>${c.gainDb > 0 ? '+' : ''}${c.gainDb}dB</b></div>`).join('')
      + (cuts.length > 24 ? `<p class="st-note">… 컷 ${cuts.length}곳 중 24곳만 보여 줍니다</p>` : '');
  }

  /* ── v48 숏폼 규격 한 줄 ── */
  function refreshShortformLine(){
    const el = $('[data-shortform-line]', root);
    if (!el) return;
    const st = S.settings;
    el.textContent = S.shortformStats
      ? shortformLine(S.shortformStats, { width: st.output.width, height: st.output.height })
      : `${st.output.width}×${st.output.height} · 목표 ${st.shortform.targetSec}초(${st.shortform.minSec}~${st.shortform.maxSec}초) · 컷 ${st.shortform.cutSec}초`;
  }

  /* ── 오디오 음량·게이트 ── */
  function refreshLoud(){
    const host = $('[data-loudlist]', root);
    if (!host) return;
    const clips = clipList();
    if (!clips.length || !Object.keys(S.clipLoud).length){
      host.innerHTML = '<p class="st-note">편집을 시작하면 클립별 근사 LUFS 와 맞춤 값이 나옵니다.</p>';
      return;
    }
    host.innerHTML = clips.map((c, i) => {
      const m = S.clipLoud[i];
      const g = S.clipGains[i] || 0;
      return `<div class="st-loud"><b>${i + 1}. ${esc(c.name)}</b><span>${esc(loudnessLine(m, { target: S.settings.audio.targetLufs }))}${g ? ` · 적용 ${g > 0 ? '+' : ''}${g}dB` : ''}</span></div>`;
    }).join('');
  }

  /* ── PIP ── */
  function refreshPip(){
    const host = $('[data-piplist]', root);
    if (!host) return;
    if (!S.overlays.length){ host.innerHTML = '<p class="st-note">사진을 넣으면 구간·위치·크기를 정해 얹습니다.</p>'; return; }
    host.innerHTML = S.overlays.map(ov => `<div class="st-over" data-over-id="${esc(ov.id)}">
      <div class="st-overhead"><b>${esc(ov.name)}</b><button type="button" class="st-mini danger" data-pip-del="${esc(ov.id)}">빼기</button></div>
      <div class="st-row st-row-wrap">
        <label class="st-field st-field-sm" style="width:70px"><span>시작</span><input type="number" step="0.1" min="0" value="${ov.start}" data-pip="start" data-id="${esc(ov.id)}"></label>
        <label class="st-field st-field-sm" style="width:70px"><span>끝</span><input type="number" step="0.1" min="0.2" value="${ov.end}" data-pip="end" data-id="${esc(ov.id)}"></label>
        <label class="st-field st-field-sm" style="width:84px"><span>위치</span><select data-pip="pos" data-id="${esc(ov.id)}">${[['tl', '왼쪽 위'], ['tr', '오른쪽 위'], ['ml', '가운데'], ['bl', '왼쪽 아래'], ['br', '오른쪽 아래']].map(([k, l]) => `<option value="${k}" ${ov.pos === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="st-ctl st-ctl-range" style="flex:1"><span class="st-ctl-l">크기</span><input type="range" min="0.2" max="0.95" step="0.05" value="${ov.sizePct}" data-pip="sizePct" data-id="${esc(ov.id)}"><output data-out="pip-${esc(ov.id)}">${Math.round(ov.sizePct * 100)}%</output></label>
      </div>
    </div>`).join('');
  }

  /* PIP 기본 자리 — 제목(위)·자막(아래 64%)을 가리지 않는 곳 */
  const PIP_POS = { tl: { x: 0.04, y: 0.26 }, tr: { x: 0.58, y: 0.26 }, ml: { x: 0.28, y: 0.38 }, bl: { x: 0.04, y: 0.55 }, br: { x: 0.58, y: 0.55 } };
  function pipRect(ov){
    const p = PIP_POS[ov.pos] || PIP_POS.tr;
    const w = Math.max(0.2, Math.min(0.95, ov.sizePct || 0.4));
    return { x: p.x, y: p.y, w, h: w * 1.1 };
  }

  async function addPip(files){
    const list = Array.from(files || []).filter(f => /^image\//.test(f.type) || /^video\//.test(f.type));
    if (!list.length){ ctx.toast('사진·영상 파일이 아닙니다'); return; }
    for (const f of list){
      const url = URL.createObjectURL(f);
      S.pipUrls.push(url);
      const isVideo = /^video\//.test(f.type);
      const media = isVideo ? document.createElement('video') : new Image();
      media.src = url;
      if (isVideo){ media.muted = true; media.playsInline = true; media.loop = true; media.preload = 'auto'; }
      else { await new Promise(res => { media.onload = res; media.onerror = res; setTimeout(res, 5000); }); }
      S.overlays.push({
        id: 'ov' + Math.random().toString(36).slice(2, 7),
        name: f.name,
        kind: isVideo ? 'video' : 'image',
        media, url,
        start: Math.round(S.previewTime * 10) / 10,
        end: Math.round((S.previewTime + 3) * 10) / 10,
        pos: 'tr', sizePct: 0.32, opacity: 1
      });
    }
    refreshPip();
    drawCanvas(S.previewTime);
  }

  /* ── 배속 ── */
  function refreshSpeeds(){
    const host = $('[data-speedlist]', root);
    if (!host) return;
    if (!S.speeds.length){ host.innerHTML = '<p class="st-note">배속 구간이 없습니다(전 구간 1x).</p>'; return; }
    host.innerHTML = S.speeds.map((sp, i) => `<div class="st-speed">
      <span>${sp.start.toFixed(1)}–${sp.end.toFixed(1)}초 × ${sp.rate}</span>
      <button type="button" class="st-mini danger" data-speed-del="${i}">빼기</button></div>`).join('');
  }

  /* ── 프리셋·프로젝트 ── */
  function refreshPresets(){
    const sel = $('[data-preset-select]', root);
    if (sel){
      sel.innerHTML = S.presets.map(p => `<option value="${esc(p.id)}">${esc(p.name)}${p.builtin ? ' (기본)' : ''}</option>`).join('');
    }
    const note = $('[data-preset-note]', root);
    if (note){
      const cur = S.presets.find(p => p.id === sel?.value) || S.presets[0];
      note.textContent = cur ? presetLine(cur) : '';
    }
  }

  function refreshProjects(){
    const host = $('[data-projectlist]', root);
    if (!host) return;
    if (!S.projects.length){ host.innerHTML = '<p class="st-note">저장한 프로젝트가 없습니다.</p>'; return; }
    host.innerHTML = S.projects.map(p => `<div class="st-project" data-project-id="${esc(p.id)}">
      <div class="st-projecthead"><b>${esc(p.name)}</b><span>${esc(projectLine(p))}</span></div>
      <div class="st-row st-row-tight">
        <button type="button" class="st-mini" data-project-load="${esc(p.id)}">불러오기(자막·컷만)</button>
        <button type="button" class="st-mini danger" data-project-del="${esc(p.id)}">지우기</button>
      </div>
    </div>`).join('');
  }

  /* 사운드 요소를 내보내기용으로 미리 만들어 둔다 */
  async function ensureSoundEls(){
    const sounds = [];
    for (const p of S.placements){
      let el = p.el;
      if (!el){
        const blob = await getSoundBlob(p.soundId);
        if (!blob) continue;
        const url = URL.createObjectURL(blob);
        S.pipUrls.push(url);
        el = new Audio(url);
        el.preload = 'auto';
        p.el = el;
      }
      el.loop = !!p.loop;
      const spans = speechSpansOut()
        .filter(sp => sp.end > p.start && sp.start < p.start + p.duration)
        .map(sp => ({ start: Math.max(0, sp.start - p.start + p.offset), end: Math.max(0, Math.min(p.duration, sp.end - p.start + p.offset)) }));
      sounds.push({
        el,
        gainDb: p.gainDb,
        duck: p.duck && S.settings.audio.duckOn,
        duckDb: S.settings.audio.duckDb,
        spans,
        duration: p.duration,
        offset: p.offset,
        playAt: p.start
      });
    }
    return sounds;
  }

  /* ── 준비 상태 ── */
  const readiness = () => computeReadiness({
    mode: S.mode,
    videoCount: S.mode === 'vlog' ? S.clips.length : (S.video ? 1 : 0),
    title: S.title,
    script: S.script,
    hasCaptions: S.captions.length > 0
  });

  function refreshReady(){
    const r = readiness();
    const why = $('[data-why]', root);
    const check = $('[data-check]', root);
    const btn = $('[data-start]', root);
    if (why) why.textContent = readinessLine(r);
    if (why) why.className = 'st-why ' + (r.ready ? 'ok' : 'bad');
    /* 준비가 덜 돼도 누를 수 있다 — 누르면 버튼 아래에 부족한 이유를 보여 준다(대표님 지시) */
    if (btn){ btn.disabled = !!S.busy; btn.setAttribute('data-ready', r.ready ? '1' : '0'); }
    if (check){
      check.innerHTML = r.items.map(i => `<li class="${i.ok ? 'ok' : (i.required ? 'bad' : 'opt')}">
        <i>${i.ok ? '✓' : (i.required ? '!' : '·')}</i>
        <b>${esc(i.label)}</b><span>${esc(i.detail)}</span>
        ${i.required ? '<em>필수</em>' : '<em class="soft">선택</em>'}
      </li>`).join('');
    }
  }

  /* ── 미리보기 ── */
  function clipVideo(idx){
    const list = S.mode === 'vlog' ? S.clips : (S.video ? [S.video] : []);
    const c = list[idx];
    return c ? c.video : null;
  }
  function rawProgram(){
    if (S.mode === 'vlog') return buildProgram(timelineOfClips(S.clips), S.clips.length ? [{ start: 0, end: timelineOfClips(S.clips).total }] : []);
    if (!S.video) return [];
    return [{ clipIndex: 0, clipId: 'main', srcStart: 0, srcEnd: S.video.duration, outStart: 0, duration: S.video.duration }];
  }
  const activeProgram = () => (S.program.length ? S.program : rawProgram());
  const totalTime = () => outputDuration(activeProgram().map(p => ({ start: 0, end: p.duration }))) + ctaSeconds();

  function itemAt(program, t){
    for (const p of program) if (t >= p.outStart - 0.0001 && t < p.outStart + p.duration + 0.0001) return p;
    return program.length ? program[program.length - 1] : null;
  }

  function styleOf(kind){ return S.settings[kind]; }

  function boxStyle(layout, style){
    const bg = style.boxOn && style.boxOpacity > 0 ? hexToRgba(style.boxColor, style.boxOpacity) : 'transparent';
    return `left:${layout.box.x}px;top:${layout.box.y}px;width:${layout.box.w}px;height:${layout.box.h}px;`
      + `background:${bg};border-radius:${Math.min(layout.padding * 0.6, layout.box.h / 2)}px;`;
  }

  function lineHtml(line, layout, style){
    const strokePx = strokeWidthFor(style, layout.fontSize);
    const skew = style.italic ? 'transform:skewX(-8deg);' : '';
    return `<div class="st-line" style="left:${line.x - layout.box.x}px;top:${line.top - layout.box.y}px;width:${line.width}px;`
      + `height:${line.height}px;line-height:${line.height}px;font-size:${layout.fontSize}px;`
      + `letter-spacing:${layout.letterSpacing}px;font-family:${esc(fontStack(style.font))};font-weight:${nearestWeight(style.font, style.weight)};`
      + `color:${esc(style.color)};${strokePx ? `-webkit-text-stroke:${strokePx}px ${esc(style.strokeColor)};` : ''}${skew}">${esc(line.text)}</div>`;
  }

  /* 강조 낱말이 있는 줄 — 같은 배치·같은 폰트로 낱말만 색을 바꾼다 */
  function lineHtmlRich(line, layout, style, runs){
    const strokePx = strokeWidthFor(style, layout.fontSize);
    const skew = style.italic ? 'transform:skewX(-8deg);' : '';
    const spans = (runs || []).map(r => r.emphasis
      ? `<span style="color:${esc(style.emphasisColor || EMPHASIS_DEFAULT_COLOR)}">${esc(r.text)}</span>`
      : esc(r.text)).join('');
    return `<div class="st-line" style="left:${line.x - layout.box.x}px;top:${line.top - layout.box.y}px;width:${line.width}px;`
      + `height:${line.height}px;line-height:${line.height}px;font-size:${layout.fontSize}px;`
      + `letter-spacing:${layout.letterSpacing}px;font-family:${esc(fontStack(style.font))};font-weight:${nearestWeight(style.font, style.weight)};`
      + `color:${esc(style.color)};${strokePx ? `-webkit-text-stroke:${strokePx}px ${esc(style.strokeColor)};` : ''}${skew}">${spans}</div>`;
  }

  function captionTextFor(t){
    if (S.captions.length){
      const c = captionAt(S.captions, t);
      return c ? { text: captionLines(c).join('\n'), real: true, caption: c } : { text: '', real: true, caption: null };
    }
    const sample = (chunkText(S.script, S.settings.transcript.maxChars)[0]) || '자막은 이렇게 보여요';
    return { text: sample, real: false, caption: null };
  }

  /* v48 — 자막 줄별 강조 runs */
  function captionRunsPerLine(lines){
    return (lines || []).map(line => captionRuns(line, {
      keywords: keywordList(),
      emphasizeNumbers: S.settings.transcript.emphasizeNumbers,
      emphasizeEnglish: S.settings.transcript.emphasizeEnglish
    }));
  }

  function paintOverlay(t){
    const overlay = $('[data-overlay]', root);
    const titleBox = $('[data-title-box]', root);
    const capBox = $('[data-cap-box]', root);
    const subBox = $('[data-subcap-box]', root);
    const chin = $('[data-chin]', root);
    const example = $('[data-example]', root);
    const hasVideo = !!clipVideo((itemAt(activeProgram(), t) || {}).clipIndex || 0);
    if (!overlay) return;

    const titleText = S.title.trim() || '첫 줄 제목\n둘째 줄 제목';
    const titleStyle = styleOf('title');
    const tl = layoutFor(context2d, titleStyle, titleText, { width: TEXT_REF.w, height: TEXT_REF.h, maxLines: 2 });
    titleBox.style.cssText = boxStyle(tl, titleStyle);
    titleBox.innerHTML = tl.lines.map(l => lineHtml(l, tl, titleStyle)).join('');
    titleBox.dataset.lines = String(tl.lines.length);
    titleBox.dataset.fits = tl.fits ? '1' : '0';
    titleBox.dataset.scale = String(Math.round(tl.scale * 100));
    titleBox.dataset.box = [tl.box.x, tl.box.y, tl.box.w, tl.box.h].map(v => Math.round(v)).join(',');
    example.hidden = !!(S.title.trim());

    const capStyle = styleOf('caption');
    const cap = captionTextFor(t);
    /* v48 — 소자막(큰 자막 박스 바로 위, 별도 폰트·박스)
       교차검수 P2: 위 위치에서는 소자막이 앉을 자리를 미리 비워 두고 큰 자막을 배치한다 */
    const subStyle = styleOf('subCaption');
    const subText = String(subStyle.text || '').trim();
    const subShown = !!(subStyle.on && subText);
    const subReserve = subShown ? subReservePx(context2d, subStyle, subText, { width: TEXT_REF.w, height: TEXT_REF.h }) : 0;
    let cl = null;
    if (cap.text){
      const lines = String(cap.text).split('\n').filter(Boolean);
      cl = layoutForCaption(context2d, capStyle, lines, { width: TEXT_REF.w, height: TEXT_REF.h, maxLines: capStyle.maxLines || 2, titleLayout: tl, reserveTopPx: subReserve });
      capBox.style.cssText = boxStyle(cl, capStyle) + (cap.real ? '' : 'opacity:.62;');
      const runsPerLine = captionRunsPerLine(lines);
      const hasEmphasis = runsPerLine.some(runs => runs.some(r => r.emphasis));
      capBox.innerHTML = cl.lines.map((l, i) => (hasEmphasis ? lineHtmlRich(l, cl, capStyle, runsPerLine[i] || []) : lineHtml(l, cl, capStyle))).join('');
      capBox.dataset.text = cap.text;
      capBox.dataset.lines = String(cl.lines.length);
      capBox.dataset.box = [cl.box.x, cl.box.y, cl.box.w, cl.box.h].map(v => Math.round(v)).join(',');
      capBox.dataset.sample = cap.real ? '0' : '1';
    } else {
      capBox.style.cssText = 'display:none';
      capBox.innerHTML = '';
    }
    /* v48 — 소자막(큰 자막 박스 바로 위, 별도 폰트·박스) */
    const subOn = subStyle.on && subText && (subStyle.when === 'always' || !!cl);
    if (subBox){
      if (subOn){
        const sl = layoutSubCaption(context2d, subStyle, subText, { width: TEXT_REF.w, height: TEXT_REF.h, mainLayout: cl, gapPct: subStyle.gapPct, titleLayout: tl });
        if (sl && sl.ok){
          subBox.style.cssText = boxStyle(sl, subStyle);
          subBox.innerHTML = sl.lines.map(l => lineHtml(l, sl, subStyle)).join('');
          subBox.dataset.box = [sl.box.x, sl.box.y, sl.box.w, sl.box.h].map(v => Math.round(v)).join(',');
          subBox.dataset.lines = String(sl.lines.length);
          subBox.hidden = false;
        } else { subBox.hidden = true; }
      } else {
        subBox.hidden = true;
        subBox.innerHTML = '';
        subBox.dataset.box = '';
      }
    }
    chin.hidden = S.previewMode === 'canvas' || hasVideo || S.mode !== 'talk' || S.settings.caption.zone === 'top';
    /* 기준선은 자막 바로 위(인물 턱 자리) — 자막 글자를 가로지르지 않게 */
    chin.style.top = (capBox.dataset.box ? Number(String(capBox.dataset.box).split(',')[1]) - 10 : S.settings.caption.yPct / 100 * TEXT_REF.h) + 'px';
    const guideNote = $('[data-guide-note]', root);
    if (guideNote) guideNote.hidden = hasVideo || S.mode !== 'talk' || S.settings.caption.zone === 'top';
    overlay.hidden = S.previewMode === 'canvas';

    const note = $('[data-layoutnote="title"]', root);
    if (note) note.textContent = `제목 배치 · ${layoutSummary(tl)}${tl.autoShrunk ? ' (두 줄 같은 비율)' : ''}`;
    const cnote = $('[data-layoutnote="caption"]', root);
    if (cnote){
      cnote.textContent = cap.text
        ? `자막 배치 · ${layoutSummary(cl || layoutForCaption(context2d, capStyle, cap.text, { width: TEXT_REF.w, height: TEXT_REF.h, maxLines: capStyle.maxLines || 2, titleLayout: tl, reserveTopPx: subReserve }))} · ${capStyle.zone === 'top' ? '상단' : '하단'} 안전영역`
        : '자막 없음';
    }
    const snote = $('[data-layoutnote="subCaption"]', root);
    if (snote){
      snote.textContent = subOn
        ? (() => { const sl = layoutSubCaption(context2d, subStyle, subText, { width: TEXT_REF.w, height: TEXT_REF.h, mainLayout: cl, gapPct: subStyle.gapPct, titleLayout: tl }); return sl ? `소자막 배치 · ${layoutSummary(sl)}` : '소자막 없음'; })()
        : (subStyle.on ? '소자막 글을 적으면 큰 자막 위에 올라갑니다' : '소자막 꺼짐');
    }
  }

  /* PIP/B-roll — 이 시각에 보이는 것만 */
  function drawOverlaysAt(t, ctx2, width, height){
    for (const ov of S.overlays){
      if (t < ov.start - 0.001 || t >= ov.end + 0.001) continue;
      if (!ov.media) continue;
      drawOverlayMedia(ctx2, ov.media, { width, height, rect: pipRect(ov), opacity: ov.opacity == null ? 1 : ov.opacity, border: true });
    }
  }

  function syncOverlayVideos(t){
    for (const ov of S.overlays){
      if (ov.kind !== 'video' || !ov.media) continue;
      const active = t >= ov.start && t < ov.end;
      if (active){
        const target = Math.max(0, t - ov.start);
        if (Math.abs((ov.media.currentTime || 0) - target) > 0.4){
          try { ov.media.currentTime = target; } catch (e){ /* */ }
        }
        if (ov.media.paused) ov.media.play().catch(() => {});
      } else if (!ov.media.paused) ov.media.pause();
    }
  }

  /* 컷 전환 미세 줌 — 그 구간이 시작한 직후 0.35초 동안만 */
  function previewZoom(t, item){
    if (!S.settings.cutsV46.zoomOn || !item) return 1;
    const local = t - item.outStart;
    const z = Math.max(0, Number(S.settings.cutsV46.zoomPct) || 0) / 100;
    if (!z || local < 0 || local > 0.35) return 1;
    return 1 + z * (1 - local / 0.35);
  }

  function drawSafezones(){
    if (!guideCtx) return;
    guideCtx.clearRect(0, 0, guideCanvas.width, guideCanvas.height);
    if (S.settings.safezones.length) drawSafeZones(guideCtx, guideCanvas.width, guideCanvas.height, S.settings.safezones);
  }

  function drawCanvas(t){
    const program = activeProgram();
    const base = baseProgramTime();
    const inCta = ctaSeconds() > 0 && t >= base - 0.001 && program.length > 0;
    const item = inCta ? null : itemAt(program, t);
    const v = item ? clipVideo(item.clipIndex) : null;
    const rate = item && Number(item.rate) ? Number(item.rate) : 1;
    const want = item ? item.srcStart + clamp(t - item.outStart, 0, item.duration) * rate : 0;
    if (v && !S.playing && Math.abs(v.currentTime - want) > 0.06){
      try { v.currentTime = want; } catch (e){ /* */ }
      /* 프레임이 준비되면 한 번 더 그린다(멈춘 상태에서도 영상이 보이게) */
      v.addEventListener('seeked', () => { if (!S.playing) drawCanvas(S.previewTime); }, { once: true });
    }
    if (inCta){
      drawCtaCard(context2d, { width: TEXT_REF.w, height: TEXT_REF.h, text: S.settings.cutsV46.ctaText, sub: S.settings.cutsV46.ctaSub, style: S.settings.title });
    } else {
      let drew = false;
      const zoom = previewZoom(t, item);
      context2d.save();
      if (zoom !== 1){
        context2d.translate(TEXT_REF.w / 2, TEXT_REF.h / 2);
        context2d.scale(zoom, zoom);
        context2d.translate(-TEXT_REF.w / 2, -TEXT_REF.h / 2);
      }
      if (v && v.readyState >= 2 && S.settings.cutsV46.chromaOn){
        try { drew = drawChromaVideo(context2d, v, { width: TEXT_REF.w, height: TEXT_REF.h, key: S.settings.cutsV46.chromaColor, tolerance: S.settings.cutsV46.chromaTolerance, mode: S.mode }); }
        catch (e){ drew = false; }
        if (!drew) drawBackdrop(context2d, { width: TEXT_REF.w, height: TEXT_REF.h, video: null, mode: S.mode, t, label: true });
      } else {
        if (v && v.readyState >= 2){
          try { drew = drawBackdrop(context2d, { width: TEXT_REF.w, height: TEXT_REF.h, video: v, mode: S.mode, t, label: false }); }
          catch (e){ drew = false; }
        }
        if (!drew) drawBackdrop(context2d, { width: TEXT_REF.w, height: TEXT_REF.h, video: null, mode: S.mode, t, label: true });
      }
      context2d.restore();
      if (S.mode === 'talk' && !drew && S.previewMode === 'canvas'){
        drawChinGuide(context2d, TEXT_REF.w, TEXT_REF.h, { yPct: S.settings.caption.yPct, label: true });
      }
      drawOverlaysAt(t, context2d, TEXT_REF.w, TEXT_REF.h);
      syncOverlayVideos(t);
    }

    if (S.previewMode === 'canvas'){
      if (!inCta){
        const titleText = S.title.trim() || '첫 줄 제목\n둘째 줄 제목';
        const tl = layoutFor(context2d, styleOf('title'), titleText, { width: TEXT_REF.w, height: TEXT_REF.h, maxLines: 2 });
        drawTextBlock(context2d, tl, styleOf('title'), 1);
        const cap = captionTextFor(t);
        const subStyle = styleOf('subCaption');
        const subText = String(subStyle.text || '').trim();
        const subReserve = subStyle.on && subText ? subReservePx(context2d, subStyle, subText, { width: TEXT_REF.w, height: TEXT_REF.h }) : 0;
        let cl = null;
        if (cap.text){
          const lines = String(cap.text).split('\n').filter(Boolean);
          cl = layoutForCaption(context2d, styleOf('caption'), lines, { width: TEXT_REF.w, height: TEXT_REF.h, maxLines: styleOf('caption').maxLines || 2, titleLayout: tl, reserveTopPx: subReserve });
          const runsPerLine = captionRunsPerLine(lines);
          if (runsPerLine.some(runs => runs.some(r => r.emphasis))){
            drawRichCaption(context2d, cl, styleOf('caption'), runsPerLine, { scale: 1, emphasisColor: styleOf('caption').emphasisColor });
          } else drawTextBlock(context2d, cl, styleOf('caption'), 1);
        }
        if (subStyle.on && subText && (subStyle.when === 'always' || !!cl)){
          const sl = layoutSubCaption(context2d, subStyle, subText, { width: TEXT_REF.w, height: TEXT_REF.h, mainLayout: cl, gapPct: subStyle.gapPct, titleLayout: tl });
          if (sl && sl.ok) drawSubCaption(context2d, sl, subStyle, 1);
        }
      }
    }
    if (S.settings.watermark.on && S.watermarkImg && S.settings.watermark.target !== 'cover'){
      drawWatermark(context2d, S.watermarkImg, { width: TEXT_REF.w, height: TEXT_REF.h, ...S.settings.watermark });
    }
    paintOverlay(t);
    drawSafezones();

    const srcLabel = $('[data-stagesrc]', root);
    if (srcLabel){
      const clips = S.mode === 'vlog' ? S.clips : (S.video ? [S.video] : []);
      srcLabel.textContent = clips.length
        ? (S.program.length ? `편집본 · 잘라낸 뒤 ${fmt(totalTime())}초${S.speedsApplied && S.speedsApplied.length ? ' · 배속 적용' : ''}` : `${clips.length}개 클립 · ${fmt(totalTime())}초`)
        : '샘플 배경 · 영상을 넣으면 여기에 그려집니다';
    }
    const summary = $('[data-stage-summary]', root);
    if (summary){
      summary.textContent = S.cut
        ? `컷편집 적용 · 원본 ${fmt(S.cut.duration)}초 → 결과 ${fmt(base)}초 (${S.cut.stats.cutCount}군데 잘라냄${S.cut.stats.breathCount ? `, 숨소리 ${S.cut.stats.breathCount}개` : ''}${S.fillers.length ? `, 간투사 ${S.fillers.filter(r => !S.fillerSkipped.has(`${r.captionIndex}:${r.charStart}`)).length}개` : ''}) · 자막 ${captionSummary(S.captions)}${S.settings.cutsV46.ctaOn ? ` · 엔딩 ${ctaSeconds()}초` : ''}`
        : (S.settings.note ? `지침 · ${S.settings.note}` : '편집을 시작하면 컷편집·자막이 적용된 결과로 미리보기 합니다.');
    }
    const timeEl = $('[data-time]', root);
    if (timeEl) timeEl.textContent = `${fmt(t)} / ${fmt(totalTime())}초`;
    const scrub = $('[data-scrub]', root);
    if (scrub && document.activeElement !== scrub) scrub.value = String(Math.round((totalTime() ? t / totalTime() : 0) * 1000));
  }

  function scaleStage(){
    const frame = $('[data-frame]', root);
    const scaler = $('[data-scaler]', root);
    if (!frame || !scaler) return;
    const w = frame.clientWidth || 300;
    scaler.style.transform = `scale(${w / TEXT_REF.w})`;
  }

  /* ── 재생 ── */
  const previewChains = new WeakMap();

  /* 미리보기에서도 클립 음량 자동 맞춤·잡음 제거가 들리게 한다(내보내기와 같은 체인) */
  async function applyPreviewAudio(v, clipIndex){
    if (!v) return;
    try {
      const ch = chainFor(v);
      if (!ch) return;
      const normDb = S.settings.audio.normalizeOn ? (S.clipGains[clipIndex] || 0) : 0;
      const audible = S.voice.mode === 'replace' || S.voice.mode === 'mute' ? 0 : S.voice.originalGain;
      ch.gain.gain.value = Math.max(0, Math.min(1, audible * dbToGain(normDb)));
      const level = S.settings.audio.denoise;
      let chain = previewChains.get(v);
      if (level && level !== 'off' && !chain){
        const ac = audioCtx();
        if (ac){
          chain = buildVoiceChain(ac, { denoise: level, gainDb: 0 });
          try { ch.source.disconnect(); } catch (e){ /* */ }
          ch.source.connect(chain.input);
          chain.output.connect(ch.gain);
          previewChains.set(v, chain);
        }
      } else if (chain){
        chain.setDenoise(level);
      }
    } catch (e){ /* 미리보기 소리는 실패해도 화면은 계속 */ }
  }

  /* 미리보기 BGM·효과음 — 재생 위치를 따라 시작·정지(덕킹 포함) */
  function stopPreviewSounds(){
    for (const p of S.placements){
      if (p.el && !p.el.paused){ try { p.el.pause(); } catch (e){ /* */ } }
      p._startedAt = null;
    }
  }
  function syncPreviewSounds(t){
    if (!S.playing) return;
    for (const p of S.placements){
      if (!p.el) continue;
      const active = t >= p.start && t < p.start + p.duration;
      if (active){
        const target = Math.max(0, p.offset + (t - p.start));
        if (p._startedAt == null || Math.abs((p.el.currentTime || 0) - target) > 0.5){
          try {
            p.el.currentTime = target;
            if (S.settings.audio.duckOn && p.duck){
              const ch = chainFor(p.el);
              if (ch){
                const spans = speechSpansOut()
                  .filter(sp => sp.end > p.start && sp.start < p.start + p.duration)
                  .map(sp => ({ start: Math.max(0, sp.start - p.start + p.offset), end: Math.max(0, Math.min(p.duration, sp.end - p.start + p.offset)) }));
                scheduleDucking(ch.gain.gain, spans, { depthDb: S.settings.audio.duckDb, duration: p.duration });
              }
            }
            p.el.volume = 1;
            p.el.play().catch(() => {});
            p._startedAt = t;
          } catch (e){ /* */ }
        }
      } else if (!p.el.paused){
        try { p.el.pause(); } catch (e){ /* */ }
        p._startedAt = null;
      }
    }
  }

  function stopPlay(){
    S.playing = false;
    cancelAnimationFrame(raf);
    raf = 0;
    if (currentVideo){ try { currentVideo.pause(); } catch (e){ /* */ } }
    stopPreviewSounds();
    const b = $('[data-play]', root);
    if (b) b.textContent = '▶ 미리보기';
  }

  function playFrom(t){
    const program = activeProgram();
    const total = totalTime();
    if (!program.length || !total) return;
    S.previewTime = clamp(t, 0, total);
    S.playing = true;
    lastTs = 0;
    const b = $('[data-play]', root);
    if (b) b.textContent = '❚❚ 멈춤';
    resume();
    const step = (ts) => {
      if (!S.playing) return;
      const item = itemAt(program, S.previewTime);
      const v = item ? clipVideo(item.clipIndex) : null;
      const rate = item && Number(item.rate) ? Number(item.rate) : 1;
      if (v && v !== currentVideo){
        if (currentVideo) { try { currentVideo.pause(); } catch (e){ /* */ } }
        currentVideo = v;
        const want = item.srcStart + Math.max(0, S.previewTime - item.outStart) * rate;
        if (Math.abs(v.currentTime - want) > 0.4) { try { v.currentTime = want; } catch (e){ /* */ } }
        try { v.preservesPitch = true; v.webkitPreservesPitch = true; v.playbackRate = rate; } catch (e){ /* */ }
        applyPreviewAudio(v, item.clipIndex);
        v.play().catch(() => {});
      }
      if (v && item){
        const want = item.srcStart + Math.max(0, S.previewTime - item.outStart) * rate;
        if (Math.abs(v.currentTime - want) > 0.3) { try { v.currentTime = want; } catch (e){ /* */ } }
        try { if (Math.abs((v.playbackRate || 1) - rate) > 0.01) v.playbackRate = rate; } catch (e){ /* */ }
      }
      syncPreviewSounds(S.previewTime);
      /* v48 — 컷별 음량 균일화를 미리보기 소리에도 반영 */
      if (v && item && S.settings.audio.uniformCuts && S.cutGains.length){
        const ch = chainFor(v);
        if (ch){
          const normDb = S.settings.audio.normalizeOn ? (S.clipGains[item.clipIndex] || 0) : 0;
          const cutDb = cutGainAt(S.previewTime, S.cutGains);
          const audible = S.voice.mode === 'replace' || S.voice.mode === 'mute' ? 0 : S.voice.originalGain;
          const target = Math.max(0, Math.min(1, audible * dbToGain(normDb + cutDb)));
          try { if (Math.abs(ch.gain.gain.value - target) > 0.012) ch.gain.gain.value = target; } catch (e){ /* */ }
        }
      }
      drawCanvas(S.previewTime);
      if (lastTs){
        S.previewTime += Math.min(0.25, (ts - lastTs) / 1000);
        if (S.previewTime >= total){ S.previewTime = total; drawCanvas(total); stopPlay(); return; }
      }
      lastTs = ts;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  /* ── 영상 넣기 ── */
  async function videoMeta(v){
    return new Promise((resolve, reject) => {
      if (v.readyState >= 1) return resolve(v.duration);
      v.addEventListener('loadedmetadata', () => resolve(v.duration), { once: true });
      v.addEventListener('error', () => reject(new Error('영상을 열지 못했습니다')), { once: true });
      setTimeout(() => reject(new Error('영상을 여는 데 너무 오래 걸립니다')), 12000);
    });
  }

  async function addFiles(files){
    const list = Array.from(files || []).filter(f => /^video\//.test(f.type) || /\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(f.name));
    if (!list.length){ ctx.toast('영상 파일이 아닙니다'); return; }
    for (const f of list){
      const url = URL.createObjectURL(f);
      urls.push(url);
      const v = document.createElement('video');
      v.src = url;
      v.playsInline = true;
      v.preload = 'auto';
      v.crossOrigin = 'anonymous';
      v.className = 'st-hiddenvideo';
      hidden.appendChild(v);
      try {
        const dur = await videoMeta(v);
        const clip = { id: uid(), name: f.name, file: f, url, duration: dur, start: 0, end: dur, video: v };
        if (S.mode === 'talk'){
          if (S.video){ try { S.video.video.remove(); } catch (e){ /* */ } URL.revokeObjectURL(S.video.url); }
          S.video = clip;
        } else S.clips.push(clip);
      } catch (e){
        ctx.toast(String(e.message || e));
      }
    }
    resetEdit();
    refreshSource();
    drawCanvas(S.previewTime);
    refreshReady();
  }

  function resetEdit(){
    S.analysis = null;
    S.cut = null;
    S.program = [];
    S.captions = [];
    S.captionSource = '';
    S.captionMode = '';
    S.transcriptItems = [];
    S.clipFrames = [];
    S.clipLoud = {};
    S.clipGains = {};
    S.clipGate = {};
    S.keepOrphans = new Set();
    S.fillerSkipped = new Set();
    S.fillers = [];
    S.wave = null;
    /* v47 — 새 영상을 넣으면 자동편집 계산(모션 컷·음성 싱크·키워드 대본)도 새로 한다 */
    S.motion = null;
    S.motionKeep = {};
    S.motionSilent = [];
    S.voiceFit = null;
    S.vsResult = null;
    S.autoDraft = null;
    /* v48 — 숏폼·컷 음량 다시 계산 */
    S.shortformStats = null;
    S.cutLoud = null;
    S.cutGains = [];
    S.cutGainLine = '';
    if (S.autoScript && S.script === S.autoScript.script){ S.script = ''; S.autoScript = null; }
    S.previewTime = 0;
    stopPlay();
    stopPreviewSounds();
  }

  /* ── 입력 카드(모드별) ── */
  function refreshSource(){
    const host = $('[data-source]', root);
    if (!host) return;
    const vlog = S.mode === 'vlog';
    const clips = vlog ? S.clips : (S.video ? [S.video] : []);
    host.innerHTML = `<section class="st-card">
      <div class="st-cardhead"><b>${vlog ? '영상 클립' : '영상'}</b><span class="st-hint">${vlog ? '여러 클립을 순서대로 이어 붙입니다' : '영상 1개'}</span></div>
      <label class="st-file">
        <input type="file" accept="video/*" data-file ${vlog ? 'multiple' : ''} hidden>
        <span>＋ ${vlog ? '클립 넣기(여러 개)' : '영상 넣기'}</span>
      </label>
      <div class="st-clips" data-cliplist>
        ${clips.length ? clips.map((c, i) => clipRow(c, i, vlog)).join('') : '<p class="st-note">영상을 넣으면 여기에 목록이 생깁니다.</p>'}
      </div>
      ${vlog ? voiceBlock() : ''}
      <p class="st-note">파일은 이 브라우저를 떠나지 않습니다(서버 업로드 없음).</p>
    </section>`;
    const input = $('[data-file]', host);
    if (input) input.addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
    wireVoice(host);
  }

  function clipRow(c, i, vlog){
    const d = c.end - c.start;
    return `<div class="st-clip" data-clip="${c.id}">
      <div class="st-cliphead">
        <b>${vlog ? `${i + 1}. ` : ''}${esc(c.name)}</b>
        <span>${fmt(c.duration)}초${vlog && (c.start > 0 || c.end < c.duration) ? ` · 자른 구간 ${fmt(d)}초` : ''}</span>
      </div>
      ${vlog ? `<div class="st-trim">
        <label>시작 <input type="range" min="0" max="${Math.max(0.1, c.duration).toFixed(2)}" step="0.05" value="${c.start}" data-trim="start" data-id="${c.id}"></label>
        <label>끝 <input type="range" min="0" max="${Math.max(0.1, c.duration).toFixed(2)}" step="0.05" value="${c.end}" data-trim="end" data-id="${c.id}"></label>
        <span class="st-trimval" data-trimval="${c.id}">${fmt(c.start)}–${fmt(c.end)}초</span>
      </div>
      <div class="st-row st-row-tight">
        <button type="button" class="st-mini" data-clip-move="up" data-id="${c.id}">↑ 위로</button>
        <button type="button" class="st-mini" data-clip-move="down" data-id="${c.id}">↓ 아래로</button>
        <button type="button" class="st-mini danger" data-clip-remove="${c.id}">빼기</button>
      </div>` : `<div class="st-row st-row-tight"><button type="button" class="st-mini danger" data-clip-remove="${c.id}">빼기</button></div>`}
    </div>`;
  }

  function voiceBlock(){
    const v = S.voice;
    return `<div class="st-voice">
      <div class="st-cardhead"><b>보이스오버 · 원본 소리</b><span class="st-hint">녹음·교체·볼륨 믹스</span></div>
      <div class="st-row st-row-wrap">
        <label class="st-file st-file-sm"><input type="file" accept="audio/*" data-voice-file hidden><span>＋ 오디오 파일</span></label>
        <button type="button" class="st-btn" data-mic>${S.mic ? '■ 녹음 멈춤' : '● 마이크로 녹음'}</button>
        <span class="st-hint" data-voicename>${v.name ? esc(v.name) : '보이스오버 없음'}</span>
      </div>
      <div class="st-mix">
        ${[['mix', '믹스(원본+보이스오버)'], ['replace', '보이스오버로 교체'], ['original', '원본 소리만'], ['mute', '소리 없음']]
          .map(([k, l]) => `<button type="button" class="st-seg" data-voicemode="${k}" aria-pressed="${v.mode === k}">${l}</button>`).join('')}
      </div>
      <label class="st-ctl st-ctl-range"><span class="st-ctl-l">원본 볼륨</span>
        <input type="range" min="0" max="1" step="0.05" value="${v.originalGain}" data-gain="original"><output data-out="gain-original">${Math.round(v.originalGain * 100)}%</output></label>
      <label class="st-ctl st-ctl-range"><span class="st-ctl-l">보이스오버 볼륨</span>
        <input type="range" min="0" max="1" step="0.05" value="${v.voiceGain}" data-gain="voice"><output data-out="gain-voice">${Math.round(v.voiceGain * 100)}%</output></label>
      <p class="st-note">${micSpeechSupported() ? '' : '이 브라우저는 Web Speech 를 지원하지 않습니다(마이크 받아쓰기 제한). '}녹음은 MediaRecorder 로 이 브라우저에서만 합니다. HTTPS(또는 localhost)에서 마이크를 쓸 수 있습니다 — 지원하지 않는 브라우저는 오디오 파일로 넣어 주세요.</p>
    </div>`;
  }

  function wireVoice(host){
    const fileInput = $('[data-voice-file]', host);
    if (fileInput) fileInput.addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      if (!/^audio\//.test(f.type) && !/\.(mp3|m4a|wav|aac|ogg|webm)$/i.test(f.name)){ ctx.toast('오디오 파일이 아닙니다'); return; }
      const url = URL.createObjectURL(f);
      urls.push(url);
      const a = new Audio(url);
      a.preload = 'auto';
      S.voice.file = f;
      S.voice.url = url;
      S.voice.el = a;
      S.voice.name = f.name;
      refreshSource();
      ctx.toast('보이스오버를 넣었습니다');
    });
    $$('[data-voicemode]', host).forEach(b => b.addEventListener('click', () => {
      S.voice.mode = b.dataset.voicemode;
      refreshSource();
    }));
    $$('[data-gain]', host).forEach(input => input.addEventListener('input', () => {
      const k = input.dataset.gain;
      const v = clamp(Number(input.value), 0, 1);
      if (k === 'original') S.voice.originalGain = v; else S.voice.voiceGain = v;
      const out = $(`[data-out="gain-${k}"]`, host);
      if (out) out.textContent = Math.round(v * 100) + '%';
    }));
    const mic = $('[data-mic]', host);
    if (mic) mic.addEventListener('click', toggleMic);
  }

  async function toggleMic(){
    if (S.mic){ try { S.mic.stop(); } catch (e){ /* */ } S.mic = null; refreshSource(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){ ctx.toast('이 브라우저는 마이크 녹음을 지원하지 않습니다'); return; }
    if (typeof MediaRecorder === 'undefined'){ ctx.toast('이 브라우저는 MediaRecorder 를 지원하지 않습니다'); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e){ ctx.toast('마이크를 열지 못했습니다 · ' + String(e.message || e)); return; }
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
    const rec = new MediaRecorder(stream, { mimeType: mime });
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(chunks, { type: 'audio/webm' });
      const url = URL.createObjectURL(blob);
      urls.push(url);
      S.voice.file = new File([blob], '녹음.webm', { type: 'audio/webm' });
      S.voice.url = url;
      S.voice.el = new Audio(url);
      S.voice.name = '녹음 ' + new Date().toLocaleTimeString('ko-KR');
      S.mic = null;
      refreshSource();
      ctx.toast('보이스오버 녹음을 넣었습니다');
    };
    rec.start(200);
    S.mic = { rec, stop(){ try { rec.stop(); } catch (e){ /* */ } S.mic = null; refreshSource(); } };
    refreshSource();
  }

  /* ── 편집 시작 ── */
  async function analyzeSources(){
    const clips = clipList();
    const timeline = timelineOfClips(clips.map(c => ({ id: c.id, name: c.name, start: c.start, end: c.end })));
    const all = [];
    const silentClips = [];
    S.clipFrames = [];
    S.clipLoud = {};
    S.clipGains = {};
    S.clipGate = {};
    /* 이전 클립의 모션 분석 결과가 남아 다른 편집에 섞이지 않게 비운다(원클릭은 분석 뒤 ensureMotion 이 다시 채운다) */
    S.motion = null;
    S.motionKeep = {};
    S.motionSilent = [];
    const waveFrames = [];
    let stats = { speechSec: 0, silenceSec: 0, breathCount: 0, speechCount: 0 };
    const denoise = denoiseParams(S.settings.audio.denoise);
    for (let i = 0; i < clips.length; i++){
      const c = clips[i];
      S.busy = `소리 분석 ${i + 1}/${clips.length}`;
      S.progress = 0;
      setBusy();
      const res = await analyzeFile(c.file, { onProgress: p => { S.progress = (i + p) / clips.length; setBusy(); } });
      const seg = segmentsOf(res.frames, S.analysisOptions);
      const off = timeline.items[i] ? timeline.items[i].outStart - c.start : 0;
      for (const sg of seg.segments){
        const a = Math.max(c.start, sg.start);
        const b = Math.min(c.end, sg.end);
        if (b <= a) continue;
        all.push({ start: a + off, end: b + off, kind: sg.kind });
      }
      stats = {
        speechSec: stats.speechSec + (seg.stats.speechSec || 0),
        silenceSec: stats.silenceSec + (seg.stats.silenceSec || 0),
        breathCount: stats.breathCount + (seg.stats.breathCount || 0),
        speechCount: stats.speechCount + (seg.stats.speechCount || 0)
      };
      if (res.noAudio || !seg.stats.speechCount) silentClips.push(i);
      /* 클립별 근사 LUFS · 자동 맞춤 값 · 잡음 게이트 곡선 */
      const loud = loudnessFromFrames(res.frames);
      S.clipLoud[i] = loud;
      S.clipGains[i] = S.settings.audio.normalizeOn
        ? normalizationGainDb(loud.lufs, S.settings.audio.targetLufs)
        : 0;
      if (denoise.id !== 'off'){
        S.clipGate[i] = gatePoints(res.frames, {
          thresholdDb: gateThresholdDb(res.frames),
          reduction: denoise.gate || 0.25
        });
      } else S.clipGate[i] = [];
      S.clipFrames.push({ clipIndex: i, frames: res.frames, duration: res.duration || (c.end - c.start), noAudio: !!res.noAudio });
      for (const f of res.frames){
        if (f.t < c.start || f.t > c.end) continue;
        waveFrames.push({ t: f.t + off, db: f.db });
      }
    }
    const wave = buildWaveform(waveFrames, 480);
    return { segments: all, stats, duration: timeline.total, timeline, silentClips, waveFrames, wave };
  }

  function setBusy(){
    const p = $('[data-progress]', root);
    const bar = $('[data-bar]', root);
    if (p) p.hidden = !S.busy;
    if (bar) bar.style.width = Math.round(S.progress * 100) + '%';
    const stat = $('[data-export-status]', root);
    if (stat){
      if (S.busy) stat.textContent = `${S.busy} · ${Math.round(S.progress * 100)}%`;
      else if (stat.textContent.includes('·') && /%$/.test(stat.textContent.trim())) stat.textContent = '편집을 마쳤습니다 · 아래에서 SRT·영상을 내려받으세요';
    }
    const btn = $('[data-start]', root);
    if (btn){ btn.disabled = !!S.busy; btn.textContent = S.busy ? S.busy + '…' : '편집 시작'; }
  }

  function buildCaptionsFrom(source){
    const spans = (S.analysis ? S.analysis.segments.filter(s => s.kind === 'speech') : []).map(s => ({ start: s.start, end: s.end }));
    const maxChars = S.settings.transcript.maxChars;
    const usePaste = source === 'paste';
    if (usePaste && S.transcriptItems.length){
      return transcriptToCaptions(S.transcriptItems, { maxChars });
    }
    if (S.script.trim()){
      return scriptToCaptions(S.script, { spans, duration: S.analysis ? S.analysis.duration : totalTime(), maxChars });
    }
    if (S.transcriptItems.length) return transcriptToCaptions(S.transcriptItems, { maxChars });
    return [];
  }

  async function startEdit(){
    const r = readiness();
    if (!r.ready){
      refreshReady();
      const why = $('[data-why]', root);
      if (why) why.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    S.busy = '컷편집 준비';
    S.progress = 0;
    S.error = '';
    S.keepOrphans = new Set();
    S.fillerSkipped = new Set();
    setBusy();
    try {
      const analysis = await analyzeSources();
      S.analysis = analysis;
      S.wave = analysis.wave;
      S.captionBefore = buildCaptionsFrom('auto').map(c => c.text);
      S.busy = '컷편집 계산';
      S.progress = 0.9; setBusy();
      const res = rebuildEdit({ silent: true });
      const cut = res.cut;
      const outDur = res.program.reduce((n, p) => n + p.duration, 0);
      const job = {
        id: newJobId(),
        title: S.title.split(/\r?\n/).filter(Boolean)[0] || '제목 없음',
        mode: S.mode,
        at: new Date().toISOString(),
        duration: Math.round(outDur * 10) / 10,
        captionCount: S.captions.length,
        srt: toSrt(S.captions),
        status: 'ready',
        note: settingsLine(S.settings),
        width: S.settings.output.width,
        height: S.settings.output.height
      };
      S.currentJob = job;
      S.jobs = upsertJob(window.localStorage, job);
      S.progress = 1;
      S.busy = '';
      setBusy();
      refreshJobs();
      refreshCutList();
      refreshFillerList();
      refreshWave();
      refreshLoud();
      refreshCutGains();
      refreshShortformLine();
      refreshExport();
      drawCanvas(0);
      ctx.toast(`편집 준비 완료 · ${fmt(outDur)}초 · 자막 ${S.captions.length}줄${S.fillers.length ? ` · 간투사 ${S.fillers.length}개 발견` : ''}`);
      if (cut.stats.noSpeech){
        const st = $('[data-transcribe-status]', root);
        if (st) st.textContent = '소리로 말한 구간을 찾지 못해 컷편집 없이 전체를 씁니다 — 대본·전사문이 있으면 자막은 영상 길이에 고르게 얹습니다.';
      }
      if (!S.captions.length){
        const st = $('[data-transcribe-status]', root);
        if (st) st.textContent = '글자 전사가 없어 자막은 비어 있습니다 — 대본을 넣거나 마이크/Whisper/붙여넣기로 전사를 넣어 주세요. 컷편집·영상은 그대로 만들 수 있습니다.';
      }
    } catch (e){
      S.error = String(e.message || e);
      S.busy = '';
      setBusy();
      ctx.toast('편집을 시작하지 못했습니다 · ' + S.error);
      const st = $('[data-export-status]', root);
      if (st) st.textContent = '편집 실패 · ' + S.error;
    }
    refreshReady();
    refreshTranscribeStatus();
  }

  /* ── v47 원클릭 자동편집 ──────────────────────────────────── */
  function autoEls(){
    return { kw: $('[data-auto-keyword]', root), state: $('[data-auto-state]', root), draft: $('[data-auto-draft]', root), btn: $('[data-auto-run]', root) };
  }

  function setAutoStatus(msg, kind = ''){
    S.autoStatus = String(msg || '');
    const { state } = autoEls();
    if (state){ state.textContent = S.autoStatus; state.dataset.kind = kind || ''; }
  }

  function setAutoDraft(lines){
    S.autoDraft = Array.isArray(lines) && lines.length ? lines : null;
    const { draft } = autoEls();
    if (!draft) return;
    if (!S.autoDraft){ draft.hidden = true; draft.innerHTML = ''; return; }
    draft.hidden = false;
    draft.innerHTML = S.autoDraft.map(l => `<li>${esc(l)}</li>`).join('');
  }

  function setVsStatus(msg, kind = ''){
    const el = $('[data-vs-status]', root);
    if (!el) return;
    el.textContent = String(msg || '');
    el.dataset.kind = kind || '';
  }

  /* 영상 클립의 화면을 작은 격자로 여러 번 찍어 밝기 변화를 남긴다(말 없는 클립용) */
  async function sampleClipMotion(clip, { cols = 6, rows = 9, width = 48, height = 80 } = {}){
    const v = clip && clip.video;
    if (!v) return [];
    const dur = Math.max(0.2, clip.end - clip.start);
    const fps = clamp(AUTO_DEFAULTS.motionFps, 1, Math.max(1, AUTO_DEFAULTS.maxSamples / dur));
    const step = 1 / fps;
    const canvasEl = document.createElement('canvas');
    canvasEl.width = width; canvasEl.height = height;
    const g = canvasEl.getContext('2d', { willReadFrequently: true });
    if (!g) return [];
    const seekTo = (t) => new Promise(resolve => {
      let done = false;
      const finish = () => { if (done) return; done = true; v.removeEventListener('seeked', finish); resolve(); };
      v.addEventListener('seeked', finish);
      try { v.pause(); v.currentTime = t; } catch (e){ finish(); }
      setTimeout(finish, 900);
    });
    const out = [];
    try { v.pause(); } catch (e){ /* */ }
    const cw = Math.max(1, Math.floor(width / cols));
    const ch = Math.max(1, Math.floor(height / rows));
    for (let t = 0; t < dur - 0.02; t += step){
      await seekTo(clip.start + t);
      try { g.drawImage(v, 0, 0, width, height); } catch (e){ break; }
      let data;
      try { data = g.getImageData(0, 0, width, height).data; } catch (e){ break; }   /* 다른 출처 영상은 못 읽는다 */
      const cells = [];
      let sum = 0;
      for (let r = 0; r < rows; r++){
        for (let k = 0; k < cols; k++){
          let acc = 0, cnt = 0;
          for (let y = r * ch; y < Math.min(height, (r + 1) * ch); y += 2){
            for (let x = k * cw; x < Math.min(width, (k + 1) * cw); x += 2){
              const i = (y * width + x) * 4;
              acc += (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255;
              cnt++;
            }
          }
          const m = cnt ? acc / cnt : 0;
          cells.push(Math.round(m * 1000) / 1000);
          sum += m;
        }
      }
      out.push({ t: Math.round(t * 100) / 100, cells, mean: Math.round((sum / Math.max(1, cells.length)) * 1000) / 1000 });
    }
    return out;
  }

  /* BGM 이 보관함에 있으면 박자를 잰다(없으면 일정 템포 120BPM) */
  async function bgmTempo(){
    const fallback = AUTO_DEFAULTS.bpm;
    if (S.settings.autoedit.tempoSnapOn === false) return fallback;
    const bgm = (S.sounds || []).find(s => s && s.kind === 'bgm');
    if (!bgm) return fallback;
    try {
      const blob = await getSoundBlob(bgm.id);
      if (!blob) return fallback;
      const file = new File([blob], bgm.name || 'bgm', { type: blob.type || 'audio/mpeg' });
      const an = await analyzeFile(file, {});
      const t = tempoFromFrames(an.frames);
      return t.confidence >= 0.05 ? t.bpm : fallback;
    } catch (e){ return fallback; }
  }

  /* 말소리가 없는 클립만 화면 움직임으로 핵심 컷 선별 */
  async function ensureMotion(analysis){
    S.motion = null; S.motionKeep = {}; S.motionSilent = [];
    const silent = (analysis && analysis.silentClips ? analysis.silentClips : []).slice();
    if (!silent.length) return null;
    /* 말 없는 클립 목록은 모션 컷이 꺼져 있어도 남긴다 — 소리 기준 컷에서 통째로 사라지지 않게 */
    S.motionSilent = silent.map(Number);
    if (!S.settings.autoedit.motionCutOn) return null;
    const a = S.settings.autoedit;
    const bpm = await bgmTempo();
    S.motionBpm = bpm;
    const windows = {};
    const stats = [];
    for (const idx of silent){
      const clip = clipList()[idx];
      if (!clip) continue;
      setAutoStatus(`말 없는 클립 ${stats.length + 1}/${silent.length} 화면 움직임 분석 중…`);
      const samples = await sampleClipMotion(clip);
      const dur = Math.max(0.2, clip.end - clip.start);
      const r = highlightWindows(samples, { duration: dur, cutSec: a.cutSec, keepRatio: a.keepRatio, bpm, snap: a.tempoSnapOn !== false });
      stats.push({ clipIndex: idx, name: clip.name || '', duration: Math.round(dur * 10) / 10, ...r.stats });
      if (r.windows.length) windows[idx] = r.windows;
    }
    S.motion = { windows, stats, bpm };
    S.motionKeep = windows;
    return S.motion;
  }

  /* 음성 준비 — 올린 음성 파일 → 로컬 VoiceStudio → 없음 (실패는 이유와 함께 폴백) */
  async function prepareVoice(brief, analysis, clipsDur){
    S.voiceFit = null; S.vsResult = null; S.vsLine = '';
    const a = S.settings.autoedit;
    const mobile = isMobileEnv(window);
    let plan = decideVoiceSource({ voiceStudio: { on: a.voiceStudioOn, url: a.voiceStudioUrl }, hasUploadedVoice: !!S.voice.file, mobile });
    let line = plan.reason;
    S.voiceSource = plan.plan;
    if (plan.plan === 'voicestudio'){
      setAutoStatus('로컬 VoiceStudio 에서 음성을 만듭니다…');
      const text = S.script.trim() || S.transcriptItems.map(i => i.text).join(' ').trim()
        || buildScript(brief, { duration: Math.max(4, analysis.stats.speechSec || clipsDur), mode: S.mode }).script;
      const res = await synthesizeSpeech({ base: plan.url, text, voice: a.voiceStudioVoice, model: a.voiceStudioModel, format: a.voiceStudioFormat, timeoutMs: 25000 });
      S.vsResult = res;
      setVsStatus(voiceStudioLine(res), res.ok ? 'ok' : 'bad');
      if (res.ok){
        const ext = /mpeg|mp3/i.test(res.mime) ? 'mp3' : 'wav';
        const file = new File([res.blob], `voicestudio.${ext}`, { type: res.mime });
        const url = URL.createObjectURL(file);
        urls.push(url);
        S.voice.file = file;
        S.voice.url = url;
        S.voice.el = new Audio(url);
        S.voice.name = 'VoiceStudio 음성';
        S.voiceSource = 'voicestudio';
        line = voiceStudioLine(res);
      } else {
        S.voiceSource = S.voice.file ? 'upload' : 'none';
        line = voiceStudioLine(res, S.voice.file ? '올린 음성으로 계속합니다' : '음성 없이 진행합니다');
      }
    }
    S.vsLine = line;
    if (!S.voice.file || S.voiceSource === 'none') return { fit: null, line };
    setAutoStatus('음성의 발화 구간을 재는 중입니다…');
    let dur = 0;
    let spans = [];
    try {
      const an = await analyzeFile(S.voice.file, {});
      dur = an.duration || 0;
      const seg = segmentsOf(an.frames, S.analysisOptions);
      spans = voiceSpans(speechSpansOf(seg.segments), dur);
    } catch (e){
      S.voiceDebug = String(e && e.message ? e.message : e);
      dur = await readAudioDuration(S.voice.file);
      spans = dur > 0.2 ? [{ start: 0, end: dur }] : [];
      line += ` · 발화 구간을 읽지 못해 전체 길이로 맞춥니다(${S.voiceDebug.slice(0, 60)})`;
    }
    if (!(dur > 0.2)) return { fit: null, line: line + ' · 음성이 너무 짧아 쓰지 않았습니다' };
    S.voiceFit = { on: true, duration: Math.round(dur * 1000) / 1000, spans, source: S.voiceSource };
    if (spans.length === 1 && spans[0].start === 0 && Math.abs(spans[0].end - dur) < 0.05) S.voiceFit.noSpans = true;
    line = voiceFitLine({ voice: dur, program: dur, captions: 0, source: S.voiceSource });
    S.vsLine = line;
    return { fit: S.voiceFit, line };
  }

  /* 한 번 누르면 — 소리·화면 분석 → 대본/제목 → 음성 싱크 → 컷·자막 배치 */
  async function runAutoEdit(){
    const clips = clipList();
    const { kw: kwEl, btn } = autoEls();
    const kw = String(kwEl ? kwEl.value : (S.autoKeyword || '')).trim();
    if (!clips.length){
      setAutoStatus('먼저 영상을 넣어 주세요 — 아래 입력 카드에서 영상을 고르면 됩니다', 'bad');
      const src = $('[data-source]', root);
      if (src) src.scrollIntoView({ block: 'center', behavior: 'smooth' });
      ctx.toast('영상을 먼저 넣어 주세요');
      return;
    }
    const brief = parseKeyword(kw || S.title || '');
    if (brief.empty){
      setAutoStatus('한 줄 키워드를 적어 주세요 — 예: "도미노 피자 신메뉴 시식, 바삭한 도우 강조"', 'bad');
      if (kwEl) kwEl.focus();
      return;
    }
    S.autoKeyword = kw || brief.text;
    S.settings.autoedit.keyword = S.autoKeyword;
    S.keepOrphans = new Set();
    S.fillerSkipped = new Set();
    S.error = '';
    S.busy = '원클릭 자동편집'; S.progress = 0.02;
    setBusy();
    if (btn) btn.disabled = true;
    setAutoDraft(null);
    try {
      setAutoStatus('영상 소리를 분석합니다…');
      const analysis = await analyzeSources();
      S.analysis = analysis;
      S.wave = analysis.wave;
      S.progress = 0.35; setBusy();
      const clipsDur = clips.reduce((n, c) => n + Math.max(0, c.end - c.start), 0);

      const voice = await prepareVoice(brief, analysis, clipsDur);
      S.progress = 0.55; setBusy();

      /* 대본·제목 — 대표님이 쓴 대본이 있으면 그게 우선 */
      const targetSec = voice.fit ? voice.fit.duration : (analysis.stats.speechSec > 1 ? analysis.stats.speechSec : clipsDur);
      const userScript = !!S.script.trim();
      const draft = buildScript(brief, { duration: Math.max(3, targetSec), mode: S.mode });
      if (!userScript && !S.transcriptItems.length){
        S.script = draft.script;
        S.autoScript = draft;
        const sEl = $('[data-script]', root);
        if (sEl) sEl.value = draft.script;
      }
      let titleNote = `대표님이 쓴 제목 유지(〃${S.title.split(/\r?\n/)[0]}〃)`;
      if (!S.title.trim()){
        S.title = draft.title.join('\n');
        const tEl = $('[data-title]', root);
        if (tEl) tEl.value = S.title;
        titleNote = `제목 자동 생성 「${draft.title.join(' / ')}」`;
      }

      setAutoStatus('말 없는 클립의 화면 움직임을 봅니다…');
      await ensureMotion(analysis);
      S.progress = 0.85; setBusy();

      const res = rebuildEdit({ silent: true });
      const outDur = res.program.reduce((n, p) => n + p.duration, 0);
      const job = {
        id: newJobId(),
        title: S.title.split(/\r?\n/).filter(Boolean)[0] || '제목 없음',
        mode: S.mode,
        at: new Date().toISOString(),
        duration: Math.round(outDur * 10) / 10,
        captionCount: S.captions.length,
        srt: toSrt(S.captions),
        status: 'ready',
        note: `${autoEditLine({ captions: S.captions.length, duration: outDur })} · ${settingsLine(S.settings)}`,
        width: S.settings.output.width,
        height: S.settings.output.height
      };
      S.currentJob = job;
      S.jobs = upsertJob(window.localStorage, job);
      S.progress = 1; S.busy = '';
      setBusy();
      refreshJobs(); refreshCutList(); refreshFillerList(); refreshWave(); refreshLoud(); refreshCutGains(); refreshShortformLine(); refreshExport(); drawCanvas(0); refreshReady(); refreshTranscribeStatus();

      /* 음성이 원본 소리를 덮을지 — 말 없는 영상이면 음성만, 말이 있으면 믹스 */
      if (voice.fit){
        const allSilent = (analysis.silentClips || []).length >= clipList().length;
        if (allSilent) S.voice.mode = 'replace';
        else if (S.voice.mode === 'original' || S.voice.mode === 'mute') S.voice.mode = 'mix';
        refreshSource();
      }

      const over10 = S.captions.filter(c => [...String(c.text)].length > S.settings.transcript.maxChars).length;
      /* 화면 핵심 컷은 고른 창이 아니라 실제로 살아남은 컷·초로 적는다(v47 교차검수 P1) */
      const mUse = motionCutUse(S.keep || [], analysis.timeline, S.motionKeep || {}, S.motionSilent);
      const lines = [
        `키워드 「${brief.text}」 → ${brief.intentLabel}`,
        `대본 ${draft.chars}자 · 훅 「${draft.hook}」 · 마무리 「${draft.outro}」`,
        titleNote,
        `컷편집 · 쉼·숨소리 ${S.cut ? S.cut.removed.length : 0}군데 · 화면 핵심 컷 ${mUse.cuts}군데(${mUse.keptSec.toFixed(1)}초 · 말 없는 클립 ${S.motionSilent.length}개 · ${Math.round(S.motionBpm)}BPM 기준)`,
        `음성 · ${voice.line}`,
        `자막 ${S.captions.length}줄 (10자 초과 ${over10}건) · 결과 ${outDur.toFixed(1)}초 · 미리보기에서 재생해 확인하세요`
      ];
      /* 말이 있는 영상인데 대본·전사가 없으면 키워드 대본으로 자막을 만든다 — 실제 발화와 다를 수 있다고 알린다 */
      if (!userScript && !S.transcriptItems.length && analysis.stats.speechSec > 1){
        lines.push('주의 · 대본·전사가 없어 키워드로 자막을 만들었습니다 — 실제로 말한 내용과 다를 수 있으니 대본이나 전사문을 넣으면 그 글로 바뀝니다');
      }
      setAutoDraft(lines);
      setAutoStatus(`원클릭 자동편집 완료 — ${S.captions.length}줄 · ${outDur.toFixed(1)}초`, 'ok');
      ctx.toast(`자동편집 완료 · 자막 ${S.captions.length}줄 · ${outDur.toFixed(1)}초`);
    } catch (e){
      S.busy = '';
      setBusy();
      setAutoStatus('자동편집 실패 · ' + String(e && e.message ? e.message : e), 'bad');
      ctx.toast('자동편집을 마치지 못했습니다 · ' + String(e && e.message ? e.message : e));
    } finally {
      if (btn) btn.disabled = false;
      refreshReady();
      refreshTranscribeStatus();
    }
  }

  /* VoiceStudio 연결 확인 — 목소리 목록이 오면 연결된 것으로 본다 */
  async function testVoiceStudio(){
    const a = S.settings.autoedit;
    const url = normalizeVoiceStudioUrl(a.voiceStudioUrl);
    if (!url){ setVsStatus('주소를 입력해 주세요 — 예: http://localhost:8000', 'bad'); return; }
    setVsStatus('연결을 확인하는 중…');
    const r = await listVoices({ base: url });
    if (r.ok) setVsStatus(`${r.message} · ${r.voices.slice(0, 3).map(v => v.name || v.id).join(', ')}`.trim(), 'ok');
    else setVsStatus(`${r.message} · 서버가 켜져 있는지, CORS 를 허용하는지 확인해 주세요`, 'bad');
  }

  function wireAuto(){
    const { kw, btn } = autoEls();
    if (kw) kw.addEventListener('input', () => { S.autoKeyword = kw.value; });
    if (kw) kw.addEventListener('keydown', (e) => { if (e.key === 'Enter'){ e.preventDefault(); runAutoEdit(); } });
    if (btn) btn.addEventListener('click', () => runAutoEdit());
    $$('[data-vs]', root).forEach(el => {
      const key = el.dataset.vs;
      const apply = () => {
        const a = S.settings.autoedit;
        if (key === 'on') a.voiceStudioOn = !!el.checked;
        else if (key === 'url') a.voiceStudioUrl = el.value;
        else if (key === 'voice') a.voiceStudioVoice = el.value;
        else if (key === 'model') a.voiceStudioModel = el.value;
        else if (key === 'format') a.voiceStudioFormat = el.value;
      };
      el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', apply);
    });
    const test = $('[data-vs-test]', root);
    if (test) test.addEventListener('click', () => testVoiceStudio());
    const urlEl = $('[data-vs="url"]', root);
    if (urlEl) urlEl.addEventListener('blur', () => {
      const n = normalizeVoiceStudioUrl(urlEl.value);
      if (n && n !== urlEl.value){ urlEl.value = n; S.settings.autoedit.voiceStudioUrl = n; }
      setVsStatus(n ? (isMobileEnv(window) ? '모바일에서는 자동 호출을 건너뜁니다' : '') : '주소 형식이 아닙니다(비우면 꺼짐)');
    });
  }

  function refreshTranscribeStatus(){
    const p = $('[data-transcribe-status]', root);
    if (!p) return;
    if (S.analysis){
      const st = S.analysis.stats;
      p.textContent = `${S.captionSource === '없음' ? '컷편집만 적용' : `전사 ${S.captionSource}`} · 말한 구간 ${st.speechCount}개 · 숨소리 ${st.breathCount}개 · 자막 ${S.captions.length}줄`;
    } else if (!p.textContent){
      p.textContent = '대본이 없으면 소리로 말한 구간을 찾고(서버 전사 없음), 대본이 있으면 그 글자로 전사를 교정합니다.';
    }
  }

  /* ── 전사 ── */
  async function transcribe(kind){
    if (kind === 'auto'){
      if (!S.video && !S.clips.length){ ctx.toast('먼저 영상을 넣어 주세요'); return; }
      await startEdit();
      return;
    }
    if (kind === 'paste'){
      const ta = $('[data-paste]', root);
      const text = ta ? ta.value : '';
      if (!String(text).trim()){ ctx.toast('전사문을 붙여넣어 주세요'); return; }
      const spans = S.analysis ? S.analysis.segments.filter(s => s.kind === 'speech').map(s => ({ start: s.start, end: s.end })) : [];
      S.transcriptItems = spans.length ? pastedTranscriptItems(text, spans) : [];
      if (!spans.length){
        /* 소리 분석 전이면 영상 길이에 고르게 — 편집 시작 때 다시 계산된다 */
        const lines = String(text).split(/\n+/).map(s => s.trim()).filter(Boolean);
        const dur = totalTime() || lines.length;
        S.transcriptItems = lines.map((l, i) => ({ text: l, start: dur * i / lines.length, end: dur * (i + 1) / lines.length }));
      }
      S.captionMode = 'paste';
      if (S.analysis && S.cut){ S.captionBefore = buildCaptionsFrom('paste').map(c => c.text); rebuildEdit(); }
      else {
        S.captions = retimeCaptions(transcriptToCaptions(S.transcriptItems, { maxChars: S.settings.transcript.maxChars }), S.cut ? S.cut.keep : [{ start: 0, end: totalTime() }]);
        drawCanvas(S.previewTime);
      }
      S.captionSource = '붙여넣은 전사문';
      refreshTranscribeStatus();
      ctx.toast(`전사문 ${S.captions.length}줄 적용`);
      return;
    }
    if (kind === 'mic'){
      if (S.mic){ S.mic.stop(); S.mic = null; }
      if (!micSpeechSupported()){ ctx.toast('이 브라우저는 Web Speech 를 지원하지 않습니다'); return; }
      try {
        S.mic = startMicSpeech({
          onItem: item => {
            S.transcriptItems.push(item);
            if (S.analysis && S.cut){ S.captionBefore = buildCaptionsFrom('auto').map(c => c.text); rebuildEdit({ silent: true }); drawCanvas(S.previewTime); }
            else {
              S.captions = retimeCaptions(transcriptToCaptions(S.transcriptItems, { maxChars: S.settings.transcript.maxChars }), S.cut ? S.cut.keep : [{ start: 0, end: Math.max(1, totalTime()) }]);
              drawCanvas(S.previewTime);
            }
            S.captionSource = '마이크 받아쓰기';
            refreshTranscribeStatus();
          },
          onEnd: () => { S.mic = null; ctx.toast('마이크 받아쓰기를 마쳤습니다'); },
          onError: err => { ctx.toast('받아쓰기 오류 · ' + err); S.mic = null; }
        });
        ctx.toast('마이크로 받아쓰기를 시작했습니다 · 말씀하세요');
      } catch (e){ ctx.toast(String(e.message || e)); }
      return;
    }
    if (kind === 'whisper'){
      const keyEl = $('[data-whisper-key]', root);
      const endEl = $('[data-whisper-endpoint]', root);
      const apiKey = keyEl ? keyEl.value.trim() : '';
      const endpoint = endEl ? endEl.value.trim() : '';
      if (!apiKey){ ctx.toast('Whisper API 키를 넣어 주세요'); return; }
      const media = S.mode === 'vlog' ? (S.clips[0] && S.clips[0].video) : (S.video && S.video.video);
      if (!media){ ctx.toast('먼저 영상을 넣어 주세요'); return; }
      S.busy = 'Whisper 전사'; S.progress = 0; setBusy();
      try {
        const blob = await extractAudioBlob(media, {});
        const items = await whisperTranscribe({ blob, apiKey, endpoint, fileName: 'audio.webm' });
        S.transcriptItems = items;
        S.captionMode = 'auto';
        if (S.analysis && S.cut){ S.captionBefore = buildCaptionsFrom('auto').map(c => c.text); rebuildEdit(); }
        else S.captions = retimeCaptions(transcriptToCaptions(items, { maxChars: S.settings.transcript.maxChars }), S.cut ? S.cut.keep : [{ start: 0, end: totalTime() }]);
        S.captionSource = 'Whisper';
        ctx.toast(`Whisper 전사 ${items.length}조각`);
      } catch (e){
        ctx.toast('Whisper 실패 · ' + String(e.message || e));
      }
      S.busy = ''; setBusy();
      drawCanvas(S.previewTime);
      refreshTranscribeStatus();
    }
  }

  /* ── 내보내기 ── */
  function refreshExport(){
    const srtBtn = $('[data-export="srt"]', root);
    if (srtBtn) srtBtn.disabled = !S.captions.length;
  }

  function planNow(){
    const cuts = S.settings.cuts;
    const files = S.mode === 'vlog' ? S.clips.map(c => c.name) : (S.video ? [S.video.name] : ['sample']);
    const timeline = S.analysis ? S.analysis.timeline : timelineOfClips(S.mode === 'vlog' ? S.clips : (S.video ? [S.video] : []));
    /* 실제로 쓰는 keep(S.keep = 모션 핵심 컷·간투사 반영)을 지침에 남긴다 */
    const keep = S.cut ? (S.keep || S.cut.keep) : (timeline.total ? [{ start: 0, end: timeline.total }] : []);
    const program = S.cut ? S.program
      : (S.mode === 'vlog' ? timeline.items.map(it => ({ clipIndex: it.clipIndex, srcStart: it.srcStart, srcEnd: it.srcEnd, outStart: it.outStart, duration: it.duration }))
        : (S.video ? [{ clipIndex: 0, srcStart: 0, srcEnd: S.video.duration, outStart: 0, duration: S.video.duration }] : []));
    const titleLines = S.title.split(/\r?\n/).map(s => s.trim()).filter(Boolean).slice(0, 2);
    const ff = ffmpegCommand({ program, files, output: S.settings.output, title: { lines: titleLines, ...S.settings.title } });
    const srt = toSrt(S.captions);
    const subs = ffmpegSubtitleCommand({ srtName: srtFileName(titleLines[0] || '자막'), inName: '편집본.mp4', outName: '편집본+자막.mp4', caption: S.settings.caption, output: S.settings.output });
    return planJson({
      mode: S.mode, note: S.settings.note, settings: S.settings,
      voice: S.voiceFit ? { source: S.voiceSource, duration: S.voiceFit.duration, spans: S.voiceFit.spans } : null,
      auto: S.autoDraft ? { keyword: S.autoKeyword, draft: S.autoDraft, motion: S.motion || null } : null,
      shortform: S.shortformStats ? { ...S.settings.shortform, stats: S.shortformStats } : S.settings.shortform,
      subCaption: { ...S.settings.subCaption },
      cutGains: S.cutGains.length ? S.cutGains : null,
      gen: (S.gen && (S.gen.feed || S.gen.dub)) ? { keyword: S.gen.keyword, feed: S.gen.feed, dub: S.gen.dub } : null,
      files, clips: S.mode === 'vlog' ? S.clips.map(c => ({ name: c.name, start: c.start, end: c.end })) : [],
      timeline, analysis: S.analysis ? { stats: S.analysis.stats, segments: S.analysis.segments } : null,
      cut: S.cut ? { keep, removed: S.cut.removed, stats: S.cut.stats } : null,
      program, captions: S.captions, srt, title: { lines: titleLines, style: S.settings.title },
      output: S.settings.output, ffmpeg: ff, ffmpegSubtitles: subs
    });
  }

  async function doExport(kind){
    if (kind === 'srt'){
      if (!S.captions.length){ ctx.toast('자막이 없습니다 — 대본을 넣거나 전사를 해 주세요'); return; }
      downloadText(toSrt(S.captions), srtFileName(S.title.split(/\r?\n/)[0] || '자막'), 'application/x-subrip;charset=utf-8');
      ctx.toast('SRT를 내려받았습니다');
      return;
    }
    if (kind === 'plan'){
      downloadText(JSON.stringify(planNow(), null, 2), (S.title.split(/\r?\n/)[0] || '영상') + '-지침.json', 'application/json;charset=utf-8');
      ctx.toast('지침 JSON을 내려받았습니다');
      return;
    }
    if (kind === 'ffmpeg'){
      const plan = planNow();
      const text = `#!/bin/sh\n# 피클오피스 영상 편집 지침 — 파일 이름을 같은 폴더에 두고 실행하세요\n# ${settingsLine(S.settings)}\n\n${plan.ffmpeg}\n\n# 자막 굽기(선택)\n${plan.ffmpegSubtitles}\n`;
      downloadText(text, (S.title.split(/\r?\n/)[0] || '영상') + '-ffmpeg.sh', 'text/x-shellscript;charset=utf-8');
      const pre = $('[data-ffmpeg-out]', root);
      if (pre){ pre.hidden = false; pre.textContent = text; }
      ctx.toast('FFmpeg 명령을 내려받았습니다');
      return;
    }
    /* 영상 내보내기 */
    const r = readiness();
    if (!S.program.length){
      ctx.toast('먼저 편집을 시작해 주세요(영상·제목 필요)');
      const why = $('[data-why]', root);
      if (why) why.scrollIntoView({ block: 'center' });
      return;
    }
    S.busy = '영상 내보내기';
    S.progress = 0;
    setBusy();
    try {
      const program = S.program;
      const sounds = await ensureSoundEls();
      /* v48 — 현장 소리 유지: 원본을 0(무음)으로 두지 않는다 */
      const keepAmbient = S.settings.audio.keepAmbient !== false;
      let audioMode = (S.voice.mode === 'replace' && !S.voice.el) ? 'original' : S.voice.mode;
      if (keepAmbient && audioMode === 'mute') audioMode = 'original';
      const originalGain = keepAmbient ? Math.max(0.35, S.voice.originalGain) : S.voice.originalGain;
      const info = await exportProgram({
        program,
        getVideo: idx => clipVideo(idx),
        width: S.settings.output.width,
        height: S.settings.output.height,
        fps: S.settings.output.fps,
        mode: S.mode,
        title: { text: S.title.trim(), style: S.settings.title },
        captionStyle: S.settings.caption,
        captionMaxLines: S.settings.caption.maxLines,
        subCaption: { style: S.settings.subCaption, text: S.settings.subCaption.text, when: S.settings.subCaption.when },
        captionAt: t => captionAt(S.captions, t),
        keywords: keywordList(),
        emphasizeNumbers: S.settings.transcript.emphasizeNumbers,
        emphasizeEnglish: S.settings.transcript.emphasizeEnglish,
        emphasisColor: S.settings.caption.emphasisColor,
        format: S.settings.output.format,
        zoom: { enabled: S.settings.cutsV46.zoomOn, zoomPct: S.settings.cutsV46.zoomPct },
        cta: {
          on: S.settings.cutsV46.ctaOn,
          text: S.settings.cutsV46.ctaText,
          sub: S.settings.cutsV46.ctaSub,
          sec: S.settings.cutsV46.ctaSec
        },
        chroma: {
          on: S.settings.cutsV46.chromaOn,
          color: S.settings.cutsV46.chromaColor,
          tolerance: S.settings.cutsV46.chromaTolerance
        },
        overlays: S.overlays.map(ov => ({ ...ov, rect: pipRect(ov) })),
        watermarkImage: S.settings.watermark.on && S.settings.watermark.target !== 'cover' ? S.watermarkImg : null,
        watermark: S.settings.watermark,
        audio: {
          /* 음성 파일이 없는데 '교체'로 남아 있으면 원본 소리로 되돌린다(무음 트랙 방지) */
          mode: audioMode,
          originalGain,
          voiceGain: S.voice.voiceGain,
          voiceEl: S.voice.el,
          clipGains: S.clipGains,
          cutGains: S.settings.audio.uniformCuts ? S.cutGains : [],
          denoise: S.settings.audio.denoise,
          gate: S.settings.audio.denoise === 'off' ? {} : S.clipGate,
          duration: baseProgramTime(),
          sounds
        },
        onProgress: (p, label) => { S.progress = p; S.busy = '영상 내보내기' + (label ? ' ' + label : ''); setBusy(); }
      });
      S.exportInfo = info;
      const name = (S.title.split(/\r?\n/)[0] || '편집본').replace(/[\\/:*?"<>|]+/g, ' ') + '.' + info.ext;
      saveBlob(info.blob, name);
      const job = {
        id: newJobId(),
        title: S.title.split(/\r?\n/).filter(Boolean)[0] || '제목 없음',
        mode: S.mode,
        at: new Date().toISOString(),
        duration: info.duration,
        captionCount: S.captions.length,
        srt: toSrt(S.captions),
        mime: info.mime,
        ext: info.ext,
        size: info.size,
        status: 'done',
        poster: info.poster,
        note: settingsLine(S.settings),
        hasFile: true,
        width: info.width,
        height: info.height
      };
      try { await putBlob(job.id, info.blob); } catch (e){ job.hasFile = false; }
      S.jobs = upsertJob(window.localStorage, job);
      refreshJobs();
      const note = info.fallback
        ? `완성본 저장(${info.ext}) · 이 브라우저는 MP4 인코딩을 지원하지 않아 WebM으로 저장했습니다. MP4는 FFmpeg 지침으로 만드세요.`
        : `완성본 저장(${info.ext}) · ${info.duration}초 · ${(info.size / 1048576).toFixed(1)}MB`;
      const st = $('[data-export-status]', root);
      if (st) st.textContent = note;
      ctx.toast('완성본을 내려받고 작업 목록에 저장했습니다', 3200);
    } catch (e){
      const st = $('[data-export-status]', root);
      if (st) st.textContent = '내보내기 실패 · ' + String(e.message || e);
      ctx.toast('내보내지 못했습니다 · ' + String(e.message || e), 3200);
    }
    S.busy = '';
    S.progress = 0;
    setBusy();
  }

  /* 표지(커버) PNG — 미리보기 위치의 프레임 + 제목·로고. 세이프존 제외 */
  async function saveCover(){
    const program = activeProgram();
    const t = Math.min(S.previewTime, Math.max(0, baseProgramTime() - 0.05));
    const item = itemAt(program, t);
    const v = item ? clipVideo(item.clipIndex) : null;
    if (item && v){
      try {
        v.pause();
        v.currentTime = item.srcStart + Math.max(0, t - item.outStart) * (Number(item.rate) || 1);
      } catch (e){ /* */ }
    }
    S.busy = '표지 PNG';
    setBusy();
    try {
      const info = await exportCover({
        video: v,
        time: v ? (v.currentTime || 0) : 0,
        width: S.settings.output.width,
        height: S.settings.output.height,
        mode: S.mode,
        title: { text: S.title.trim(), style: S.settings.title },
        captionStyle: S.settings.caption,
        captionMaxLines: S.settings.caption.maxLines,
        subCaption: { style: S.settings.subCaption, text: S.settings.subCaption.text, when: 'always' },
        captionAt: tb => captionAt(S.captions, t),
        keywords: keywordList(),
        emphasizeNumbers: S.settings.transcript.emphasizeNumbers,
        emphasizeEnglish: S.settings.transcript.emphasizeEnglish,
        emphasisColor: S.settings.caption.emphasisColor,
        overlays: S.overlays.map(ov => ({ ...ov, rect: pipRect(ov) })),
        chroma: { on: S.settings.cutsV46.chromaOn, color: S.settings.cutsV46.chromaColor, tolerance: S.settings.cutsV46.chromaTolerance },
        watermarkImage: S.settings.watermark.on && S.settings.watermark.target !== 'video' ? S.watermarkImg : null,
        watermark: S.settings.watermark
      });
      const name = (S.title.split(/\r?\n/)[0] || '표지').replace(/[\\/:*?"<>|]+/g, ' ') + '-표지.png';
      saveBlob(info.blob, name);
      const note = $('[data-cover-note]', root);
      if (note) note.textContent = `표지 저장 · ${info.width}×${info.height} · ${(info.size / 1024).toFixed(0)}KB · 세이프존 없음`;
      ctx.toast('표지 PNG 를 내려받았습니다');
    } catch (e){
      ctx.toast('표지를 만들지 못했습니다 · ' + String(e.message || e));
    }
    S.busy = '';
    setBusy();
  }

  /* ── 작업 목록 ── */
  function refreshJobs(){
    const host = $('[data-jobs]', root);
    if (!host) return;
    const jobs = S.jobs;
    if (!jobs.length){
      host.innerHTML = '<p class="st-note">아직 작업이 없습니다. 편집을 시작하고 영상을 내보내면 여기에 쌓입니다.</p>';
      return;
    }
    host.innerHTML = jobs.map(j => `<article class="st-job" data-job="${esc(j.id)}">
      <div class="st-jobhead">
        <b>${esc(j.title)}</b>
        <span class="st-jobstatus ${j.status}">${statusLabel(j.status)}</span>
      </div>
      ${j.poster ? `<img class="st-poster" src="${esc(j.poster)}" alt="">` : ''}
      <p class="st-note">${esc(jobLine(j))} · ${esc(new Date(j.at).toLocaleString('ko-KR'))}</p>
      <div class="st-row st-row-tight">
        ${j.hasFile ? `<button type="button" class="st-mini" data-job-play="${esc(j.id)}">완성본 미리보기</button>
        <button type="button" class="st-mini" data-job-restart="${esc(j.id)}">⟲ 처음부터 다시보기</button>` : `<button type="button" class="st-mini" data-job-stage="${esc(j.id)}">미리보기(타임라인)</button>`}
        ${j.srt ? `<button type="button" class="st-mini" data-job-srt="${esc(j.id)}">SRT</button>` : ''}
        <button type="button" class="st-mini danger" data-job-del="${esc(j.id)}">지우기</button>
      </div>
      <div class="st-jobstage" data-jobstage="${esc(j.id)}"></div>
    </article>`).join('');
  }

  async function jobPlay(id, restart){
    const job = S.jobs.find(j => j.id === id);
    if (!job) return;
    const host = $(`[data-jobstage="${id}"]`, root);
    if (!host) return;
    let blob = null;
    try { blob = await getBlob(id); } catch (e){ blob = null; }
    if (!blob){
      host.innerHTML = '<p class="st-note">이 기기에 완성본 파일이 없습니다(브라우저 저장이 지워졌을 수 있습니다). SRT는 남아 있습니다.</p>';
      return;
    }
    const url = URL.createObjectURL(blob);
    host.innerHTML = `<video class="st-jobvideo" controls playsinline preload="auto" src="${url}"></video>`;
    const v = $('video', host);
    if (!v) return;
    /* MediaRecorder 로 만든 WebM 은 길이가 Infinity 로 보인다 — 끝까지 감았다가 0으로 되돌려 길이를 읽게 한다 */
    const fixDuration = () => {
      if (v.duration !== Infinity) return;
      v.currentTime = 1e6;
      v.addEventListener('timeupdate', function once(){
        v.removeEventListener('timeupdate', once);
        try { v.currentTime = 0; } catch (e){ /* */ }
      }, { once: true });
    };
    v.addEventListener('loadedmetadata', fixDuration, { once: true });
    if (restart){ try { v.currentTime = 0; } catch (e){ /* */ } }
    try { await v.play(); } catch (e){ /* 자동재생 차단 시 컨트롤로 */ }
    v.addEventListener('ended', () => { try { v.currentTime = 0; } catch (e){ /* */ } });
  }

  /* ── 기본값 ── */
  function refreshDefaultsStatus(){
    const p = $('[data-defaults-status]', root);
    if (!p) return;
    const diff = diffFromDefault(S.settings);
    const saved = S.savedAt ? new Date(S.savedAt).toLocaleString('ko-KR') : '';
    p.textContent = saved
      ? `저장된 기본값 ${saved}${diff.length ? ` · 저장본과 다른 항목 ${diff.length}개` : ' · 저장본과 같습니다'}`
      : `기본값 사용 중(대표님 지침 그대로)${diff.length ? ` · 바꾼 항목 ${diff.length}개 — '기본값으로 저장'을 누르면 다음에도 이 값으로 시작합니다` : ''}`;
    const line = $('[data-settings-line]', root);
    if (line) line.textContent = settingsLine(S.settings);
  }

  /* 드래그로 제목·자막 세로 위치 옮기기 */
  let drag = null;
  const onDragMove = (e) => {
    if (!drag) return;
    const frame = $('[data-frame]', root);
    const rect = frame ? frame.getBoundingClientRect() : null;
    if (!rect || !rect.height) return;
    const yPct = clamp(((e.clientY - rect.top) / rect.height) * 100, 0, 100);
    S.settings[drag.kind].yPct = Math.round(yPct * 2) / 2;
    const input = $(`[data-style="${drag.kind}"][data-key="yPct"]`, root);
    if (input) input.value = String(S.settings[drag.kind].yPct);
    const out = $(`[data-out="${drag.kind}-yPct"]`, root);
    if (out) out.textContent = S.settings[drag.kind].yPct + '%';
    drawCanvas(S.previewTime);
  };
  const onDragUp = () => { if (drag){ drag = null; refreshDefaultsStatus(); } };
  function installDrag(){
    root.addEventListener('pointerdown', (e) => {
      const box = e.target.closest('[data-title-box], [data-cap-box]');
      if (!box) return;
      drag = { kind: box.hasAttribute('data-title-box') ? 'title' : 'caption' };
      e.preventDefault();
    });
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragUp);
  }

  /* ── v46 이벤트 ── */
  function readImageFile(file){
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('그림을 열지 못했습니다'));
        img.src = String(r.result);
      };
      r.onerror = () => reject(new Error('파일을 읽지 못했습니다'));
      r.readAsDataURL(file);
    });
  }

  function refreshSafezoneUI(){
    const line = $('[data-safeline]', root);
    if (line) line.textContent = safeZoneLine(S.settings.safezones);
    $$('[data-safezone]', root).forEach(cb => { cb.checked = S.settings.safezones.includes(cb.dataset.safezone); });
    $$('[data-safezone-quick]', root).forEach(b => b.setAttribute('aria-pressed', String(S.settings.safezones.includes(b.dataset.safezoneQuick))));
  }

  function toggleSafezone(id){
    const set = new Set(S.settings.safezones);
    if (set.has(id)) set.delete(id); else set.add(id);
    S.settings.safezones = normalizeSafeZones([...set]);
    refreshSafezoneUI();
    drawCanvas(S.previewTime);
  }

  function applyWatermarkImage(img){
    S.watermarkImg = img;
    drawCanvas(S.previewTime);
  }

  async function loadWatermarkAsset(){
    const id = S.settings.watermark.assetId;
    if (!id) return;
    try {
      const rec = await idbGet(STORES.assets, id);
      if (!rec || !rec.dataUrl) return;
      const img = new Image();
      img.onload = () => applyWatermarkImage(img);
      img.src = rec.dataUrl;
    } catch (e){ /* */ }
  }

  async function saveWatermarkFile(file){
    const img = await readImageFile(file);
    const id = `wm-${Date.now().toString(36)}`;
    const reader = new FileReader();
    reader.readAsDataURL(file);
    const dataUrl = await new Promise(res => { reader.onload = () => res(String(reader.result)); reader.onerror = () => res(''); });
    try { await idbPut(STORES.assets, id, { id, name: file.name, dataUrl }); } catch (e){ /* */ }
    S.settings.watermark.assetId = id;
    S.settings.watermark.name = file.name;
    S.settings.watermark.on = true;
    applyWatermarkImage(img);
    const nameEl = $('[data-wmname]', root);
    if (nameEl) nameEl.textContent = file.name;
    const onEl = $('[data-wm="on"]', root);
    if (onEl) onEl.checked = true;
    ctx.toast('로고를 넣었습니다 — 위치·크기·투명도를 맞춰 보세요');
  }

  function wireV46(){
    $$('[data-sound-file],[data-sound-folder]', root).forEach(inp => inp.addEventListener('change', e => {
      addSoundFiles(e.target.files);
      e.target.value = '';
    }));
    const pipInput = $('[data-pip-file]', root);
    if (pipInput) pipInput.addEventListener('change', e => { addPip(e.target.files); e.target.value = ''; });
    const wmInput = $('[data-wm-file]', root);
    if (wmInput) wmInput.addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try { await saveWatermarkFile(f); } catch (err){ ctx.toast(String(err.message || err)); }
    });

    /* 목록·카드 안의 버튼(위임) */
    root.addEventListener('click', async (e) => {
      const play = e.target.closest('[data-sound-play]');
      if (play) return previewSound(play.dataset.soundPlay);
      const place = e.target.closest('[data-sound-place]');
      if (place) return placeSound(place.dataset.soundPlace);
      const delSound = e.target.closest('[data-sound-del]');
      if (delSound){
        S.sounds = await removeSound(window.localStorage, delSound.dataset.soundDel);
        refreshSounds();
        ctx.toast('보관함에서 지웠습니다');
        return;
      }
      const placeDel = e.target.closest('[data-place-del]');
      if (placeDel){
        S.placements = S.placements.filter(p => p.id !== placeDel.dataset.placeDel);
        refreshPlacements();
        return;
      }
      const pipDel = e.target.closest('[data-pip-del]');
      if (pipDel){
        const ov = S.overlays.find(o => o.id === pipDel.dataset.pipDel);
        if (ov){ try { URL.revokeObjectURL(ov.url); } catch (err){ /* */ } }
        S.overlays = S.overlays.filter(o => o.id !== pipDel.dataset.pipDel);
        refreshPip();
        drawCanvas(S.previewTime);
        return;
      }
      const pipCurrent = e.target.closest('[data-pip-current]');
      if (pipCurrent){
        const ov = S.overlays[S.overlays.length - 1];
        if (!ov){ ctx.toast('먼저 사진을 넣어 주세요'); return; }
        ov.start = Math.round(S.previewTime * 10) / 10;
        ov.end = Math.round((S.previewTime + 3) * 10) / 10;
        refreshPip();
        drawCanvas(S.previewTime);
        return;
      }
      const speedDel = e.target.closest('[data-speed-del]');
      if (speedDel){
        S.speeds.splice(Number(speedDel.dataset.speedDel), 1);
        refreshSpeeds();
        rebuildEdit();
        return;
      }
      const speedAdd = e.target.closest('[data-speed-add]');
      if (speedAdd){
        const a = Number($('[data-speed-start]', root)?.value || 0);
        const b = Number($('[data-speed-end]', root)?.value || 0);
        const rate = Number($('[data-speed-rate]', root)?.value || 1);
        if (!(b > a + 0.1)){ ctx.toast('끝 시간이 시작보다 커야 합니다'); return; }
        S.speeds = normalizeSpeedSegments([...S.speeds, { start: a, end: b, rate }], { duration: outputDuration(S.keep || []) || baseProgramTime() });
        refreshSpeeds();
        rebuildEdit();
        ctx.toast(`배속 구간 ${a}–${b}초 ×${rate}`);
        return;
      }
      const sync = e.target.closest('[data-sync]');
      if (sync){
        const v = sync.dataset.sync;
        if (v === 'reset') S.settings.transcript.offsetMs = 0;
        else S.settings.transcript.offsetMs = Math.max(-2000, Math.min(2000, Math.round((Number(S.settings.transcript.offsetMs || 0) + Number(v) * 1000) / 100) * 100));
        const label = $('[data-syncval]', root);
        if (label) label.textContent = `${S.settings.transcript.offsetMs > 0 ? '+' : ''}${S.settings.transcript.offsetMs}ms`;
        rebuildEdit();
        return;
      }
      const quick = e.target.closest('[data-safezone-quick]');
      if (quick){ toggleSafezone(quick.dataset.safezoneQuick); return; }
      const presetApply = e.target.closest('[data-preset-apply]');
      if (presetApply){
        const sel = $('[data-preset-select]', root);
        const p = S.presets.find(x => x.id === (sel ? sel.value : ''));
        if (!p) return;
        S.settings = normalizeSettings(applyPresetPatch(S.settings, p.patch));
        redrawSettingsInputs();
        refreshSafezoneUI();
        drawCanvas(S.previewTime);
        ctx.toast(`${p.name} 프리셋을 적용했습니다`);
        return;
      }
      const presetSave = e.target.closest('[data-preset-save]');
      if (presetSave){
        const nameEl = $('[data-preset-name]', root);
        const name = (nameEl ? nameEl.value : '').trim();
        if (!name){ ctx.toast('프리셋 이름을 적어 주세요'); return; }
        S.presets = savePreset(window.localStorage, { name, settings: S.settings });
        refreshPresets();
        ctx.toast(`프리셋 '${name}' 을 저장했습니다`);
        return;
      }
      const presetDel = e.target.closest('[data-preset-delete]');
      if (presetDel){
        const sel = $('[data-preset-select]', root);
        const p = S.presets.find(x => x.id === (sel ? sel.value : ''));
        if (!p || p.builtin){ ctx.toast('기본 프리셋은 지울 수 없습니다'); return; }
        S.presets = removePreset(window.localStorage, p.id);
        refreshPresets();
        ctx.toast('프리셋을 지웠습니다');
        return;
      }
      const cover = e.target.closest('[data-save-cover]');
      if (cover) return saveCover();
      const prjSave = e.target.closest('[data-project-save]');
      if (prjSave){
        const nameEl = $('[data-project-name]', root);
        const name = (nameEl ? nameEl.value : '').trim() || (S.title.split(/\r?\n/)[0] || '프로젝트');
        const p = projectFrom({
          name,
          mode: S.mode,
          title: S.title,
          script: S.script,
          settings: S.settings,
          captions: S.captions,
          cut: S.cut ? { keep: S.keep, removed: S.cut.removed } : null,
          program: S.program,
          clips: clipList().map(c => ({ name: c.name, start: c.start, end: c.end, duration: c.duration })),
          speeds: S.speeds,
          placements: S.placements.map(p2 => ({ id: p2.id, soundId: p2.soundId, name: p2.name, kind: p2.kind, start: p2.start, duration: p2.duration, offset: p2.offset, gainDb: p2.gainDb, duck: p2.duck, loop: p2.loop })),
          overlays: S.overlays.map(o => ({ id: o.id, name: o.name, kind: o.kind, start: o.start, end: o.end, pos: o.pos, sizePct: o.sizePct, opacity: o.opacity })),
          watermark: S.settings.watermark,
          safezones: S.settings.safezones
        });
        S.projectId = p.id;
        S.projects = saveProject(window.localStorage, p);
        refreshProjects();
        ctx.toast(`프로젝트 '${name}' 을 저장했습니다 — 영상 파일은 다시 넣어야 합니다`);
        return;
      }
      const prjLoad = e.target.closest('[data-project-load]');
      if (prjLoad){
        const p = S.projects.find(x => x.id === prjLoad.dataset.projectLoad);
        if (!p) return;
        S.settings = normalizeSettings(p.settings || S.settings);
        S.title = p.title;
        S.script = p.script;
        S.captions = p.captions;
        S.speeds = p.speeds || [];
        S.projectId = p.id;
        const titleEl = $('[data-title]', root);
        if (titleEl) titleEl.value = S.title;
        const scriptEl = $('[data-script]', root);
        if (scriptEl) scriptEl.value = S.script;
        redrawSettingsInputs();
        refreshSpeeds();
        refreshSafezoneUI();
        drawCanvas(S.previewTime);
        ctx.toast(`'${p.name}' 을 불러왔습니다 — 영상을 다시 넣으면 저장된 자막·컷을 그대로 고칠 수 있습니다`);
        return;
      }
      const prjDel = e.target.closest('[data-project-del]');
      if (prjDel){
        S.projects = removeProject(window.localStorage, prjDel.dataset.projectDel);
        refreshProjects();
        ctx.toast('프로젝트를 지웠습니다');
      }
    });

    /* 값 바꾸기(위임) */
    root.addEventListener('input', (e) => {
      const audio = e.target.closest('[data-audio]');
      if (audio){
        const k = audio.dataset.audio;
        if (k === 'denoise'){
          S.settings.audio.denoise = audio.value;
          S.clipGate = {};
          if (S.clipFrames.length){
            const lvl = denoiseParams(audio.value);
            S.clipFrames.forEach((cf, i) => {
              S.clipGate[i] = lvl.id === 'off' ? [] : gatePoints(cf.frames, { thresholdDb: gateThresholdDb(cf.frames), reduction: lvl.gate || 0.25 });
            });
          }
        } else if (k === 'normalizeOn'){
          S.settings.audio.normalizeOn = audio.checked;
          Object.keys(S.clipLoud).forEach(i => { S.clipGains[i] = audio.checked ? normalizationGainDb(S.clipLoud[i].lufs, S.settings.audio.targetLufs) : 0; });
          refreshLoud();
        } else if (k === 'duckOn'){
          S.settings.audio.duckOn = audio.checked;
        } else if (k === 'duckDb'){
          S.settings.audio.duckDb = Number(audio.value);
          const out = $('[data-out="audio-duckDb"]', root);
          if (out) out.textContent = audio.value + 'dB';
        }
        refreshDefaultsStatus();
        return;
      }
      const v46 = e.target.closest('[data-v46]');
      if (v46){
        const k = v46.dataset.v46;
        const v = v46.type === 'checkbox' ? v46.checked : (v46.type === 'number' || v46.type === 'range' ? Number(v46.value) : v46.value);
        S.settings.cutsV46[k] = v;
        const out = $(`[data-out="v46-${k}"]`, root);
        if (out) out.textContent = k === 'ctaSec' ? v + '초' : v + (k === 'zoomPct' ? '%' : '');
        refreshDefaultsStatus();
        drawCanvas(S.previewTime);
        return;
      }
      const wm = e.target.closest('[data-wm]');
      if (wm){
        const k = wm.dataset.wm;
        const v = wm.type === 'checkbox' ? wm.checked : (wm.type === 'range' ? Number(wm.value) : wm.value);
        S.settings.watermark[k] = v;
        const out = $(`[data-out="wm-${k}"]`, root);
        if (out) out.textContent = k === 'sizePct' ? v + '%' : String(v);
        refreshDefaultsStatus();
        drawCanvas(S.previewTime);
        return;
      }
      const tr = e.target.closest('[data-transcript]');
      if (tr){
        const k = tr.dataset.transcript;
        if (k === 'keywordText') S.settings.transcript.keywordText = tr.value;
        else if (k === 'emphasizeNumbers' || k === 'emphasizeEnglish') S.settings.transcript[k] = tr.checked;
        else if (k === 'minCaptionMs'){
          S.settings.transcript.minCaptionMs = Number(tr.value);
          const out = $('[data-out="transcript-minCaptionMs"]', root);
          if (out) out.textContent = (Number(tr.value) / 1000).toFixed(2) + '초';
          if (S.analysis) rebuildEdit();
          return;
        }
        refreshDefaultsStatus();
        drawCanvas(S.previewTime);
        return;
      }
      const fw = e.target.closest('[data-filler-words]');
      if (fw){
        S.settings.cutsV46.fillerWords = fw.value;
        if (S.analysis){ S.fillerSkipped = new Set(); rebuildEdit(); }
        return;
      }
      const an = e.target.closest('[data-analysis]');
      if (an){
        const k = an.dataset.analysis;
        const v = k === 'minSilenceMs' ? Number(an.value) : Number(an.value);
        S.analysisOptions[k] = v;
        const out = $(`[data-out="analysis-${k}"]`, root);
        if (out) out.textContent = k === 'noiseMarginDb' ? `+${v}dB` : `${v}ms`;
        if (S.analysis){ recomputeAnalysis(); S.keepOrphans = new Set(); rebuildEdit(); }
        return;
      }
      const pl = e.target.closest('[data-place]');
      if (pl){
        const p = S.placements.find(x => x.id === pl.dataset.id);
        if (!p) return;
        const k = pl.dataset.place;
        if (k === 'duck') p.duck = pl.checked;
        else if (k === 'gainDb'){
          p.gainDb = Number(pl.value);
          const out = $(`[data-out="place-${p.id}"]`, root);
          if (out) out.textContent = pl.value + 'dB';
        } else p[k] = Number(pl.value);
        refreshPlacements();
        return;
      }
      const pip = e.target.closest('[data-pip]');
      if (pip){
        const ov = S.overlays.find(x => x.id === pip.dataset.id);
        if (!ov) return;
        const k = pip.dataset.pip;
        ov[k] = (k === 'start' || k === 'end' || k === 'sizePct') ? Number(pip.value) : pip.value;
        const out = $(`[data-out="pip-${ov.id}"]`, root);
        if (out) out.textContent = Math.round((ov.sizePct || 0) * 100) + '%';
        drawCanvas(S.previewTime);
        return;
      }
    });

    /* 체크박스류(change) */
    root.addEventListener('change', (e) => {
      const orphan = e.target.closest('[data-orphan]');
      if (orphan){
        if (orphan.checked) S.keepOrphans.add(orphan.dataset.orphan);
        else S.keepOrphans.delete(orphan.dataset.orphan);
        rebuildEdit();
        return;
      }
      const fk = e.target.closest('[data-filler-keep]');
      if (fk){
        const keys = String(fk.dataset.fillerKeep).split('|');
        for (const k of keys){
          if (fk.checked) S.fillerSkipped.add(k);
          else S.fillerSkipped.delete(k);
        }
        rebuildEdit();
        return;
      }
      const sz = e.target.closest('[data-safezone]');
      if (sz){
        toggleSafezone(sz.dataset.safezone);
        return;
      }
      const sel = e.target.closest('[data-preset-select]');
      if (sel){
        const p = S.presets.find(x => x.id === sel.value);
        const note = $('[data-preset-note]', root);
        if (note) note.textContent = p ? presetLine(p) : '';
        return;
      }
      const audio = e.target.closest('[data-audio]');
      if (audio && audio.tagName === 'SELECT'){
        S.settings.audio.denoise = audio.value;
        S.clipGate = {};
        if (S.clipFrames.length){
          const lvl = denoiseParams(audio.value);
          S.clipFrames.forEach((cf, i) => {
            S.clipGate[i] = lvl.id === 'off' ? [] : gatePoints(cf.frames, { thresholdDb: gateThresholdDb(cf.frames), reduction: lvl.gate || 0.25 });
          });
        }
        return;
      }
    });
  }

  /* ── v48 이벤트: 숏폼 규격 · 키워드 캐션 · 소자막 · 사용자 폰트 ── */
  function setGenStatus(msg, kind = ''){
    S.gen = { ...(S.gen || {}), status: String(msg || '') };
    const el = $('[data-gen-state]', root);
    if (el){ el.textContent = S.gen.status; el.dataset.kind = kind || ''; }
  }

  function renderGen(){
    const feed = S.gen && S.gen.feed;
    const dub = S.gen && S.gen.dub;
    const fw = $('[data-gen-feedwrap]', root);
    const dw = $('[data-gen-dubwrap]', root);
    if (fw){ fw.hidden = !feed; const pre = $('[data-gen-feed]', fw); if (pre) pre.textContent = feed ? feed.text : ''; const meta = $('[data-gen-feedmeta]', fw); if (meta) meta.textContent = feed ? `해시태그 ${feed.tags.length}개 · ${feed.intentLabel}` : ''; }
    if (dw){ dw.hidden = !dub; const pre = $('[data-gen-dub]', dw); if (pre) pre.textContent = dub ? dub.text : ''; const meta = $('[data-gen-dubmeta]', dw); if (meta) meta.textContent = dub ? `${dub.seconds}초 · ${dub.chars}자(예산 ${dub.budget}자) · ${dub.lines.length}문장` : ''; }
    const state = $('[data-gen-state]', root);
    if (state) state.textContent = S.gen && S.gen.status ? S.gen.status : '키워드만 적으면 피드 캡션과 20초 더빙 대본을 만듭니다';
  }

  function runGen(){
    const el = $('[data-gen-keyword]', root);
    const kw = String(el ? el.value : '').trim();
    if (!kw){ setGenStatus('키워드를 적어 주세요 — 예: "딸기라떼 신메뉴, 달콤함 강조"', 'bad'); if (el) el.focus(); return; }
    const brief = parseKeyword(kw);
    const sec = S.settings.captionGen.seconds;
    const feed = buildFeedCaption(brief, { seconds: sec });
    const dub = buildDubbingScript(brief, { seconds: sec, cutSec: S.settings.shortform.cutSec });
    S.gen = { keyword: kw, feed, dub, status: `생성 완료 — ${captionGenLine(feed, dub)}` };
    S.settings.captionGen.keyword = kw;
    renderGen();
    ctx.toast(`캡션 · 더빙 대본을 만들었습니다 (해시태그 ${feed.tags.length}개 · ${dub.seconds}초)`);
  }

  async function copyText(text, label){
    const value = String(text == null ? '' : text);
    if (!value){ ctx.toast('복사할 내용이 없습니다'); return false; }
    let ok = false;
    try { await navigator.clipboard.writeText(value); ok = true; }
    catch (e){
      try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch (e2){ ok = false; }
    }
    const note = $('[data-gen-copied]', root);
    if (note) note.textContent = ok ? `${label || '내용'} 복사 완료` : '복사하지 못했습니다 — 글을 직접 선택해 주세요';
    ctx.toast(ok ? `${label || '내용'}을 복사했습니다` : '복사하지 못했습니다');
    return ok;
  }

  function applyGenScript(){
    const dub = S.gen && S.gen.dub;
    if (!dub){ ctx.toast('먼저 대본을 만들어 주세요'); return; }
    S.script = dubbingScriptText(dub);
    S.autoScript = null;
    const el = $('[data-script]', root);
    if (el) el.value = S.script;
    refreshReady();
    if (S.analysis && S.cut){
      S.captionBefore = buildCaptionsFrom('auto').map(c => c.text);
      rebuildEdit();
    } else drawCanvas(S.previewTime);
    ctx.toast(`더빙 대본을 대본 칸에 넣었습니다 — 자막 ${S.captions.length}블록`);
  }

  function applyGenSub(){
    const feed = S.gen && S.gen.feed;
    if (!feed){ ctx.toast('먼저 캡션을 만들어 주세요'); return; }
    S.settings.subCaption.text = String(feed.hook || '').slice(0, 40);
    S.settings.subCaption.on = true;
    const input = $('[data-sub="text"]', root);
    if (input) input.value = S.settings.subCaption.text;
    const on = $('[data-sub="on"]', root);
    if (on) on.checked = true;
    drawCanvas(S.previewTime);
    ctx.toast('후킹 문장을 소자막에 넣었습니다');
  }

  async function addFontFile(file){
    const check = acceptsFontFile(file);
    const status = $('[data-font-status]', root);
    if (!check.ok){ if (status) status.textContent = check.reason; ctx.toast(check.reason); return; }
    try {
      const meta = await registerCustomFont(file, window.localStorage);
      S.customFonts = listCustomFonts(window.localStorage);
      /* 올린 폰트를 자막 폰트로 바로 적용해 결과를 눈으로 확인할 수 있게 */
      S.settings.caption.font = meta.id;
      S.settings.caption.weight = nearestWeight(meta.id, S.settings.caption.weight);
      await ensureFont(meta.id, `${S.title} ${S.script} 가나다라마바사`);
      redrawStyles('caption');
      redrawStyles('subCaption');
      drawCanvas(S.previewTime);
      if (status) status.textContent = `${meta.name} 등록됨 · 자막 폰트로 적용`;
      ctx.toast(`${meta.name} 을(를) 등록했습니다 — 자막 폰트에 적용`);
    } catch (e){
      if (status) status.textContent = String(e.message || e);
      ctx.toast(String(e.message || e));
    }
  }

  function wireV48(){
    const sf = (k) => $(`[data-shortform="${k}"]`, root);
    const onPreset = () => {
      const el = sf('presetId');
      if (!el) return;
      const applied = applyShortformPreset(el.value);
      S.settings.shortform = normalizeShortform(applied.shortform);
      S.settings.output = { ...S.settings.output, ...applied.output };
      const on = sf('on'); if (on) on.checked = S.settings.shortform.on;
      const t = sf('targetSec'); if (t) t.value = String(S.settings.shortform.targetSec);
      const c = sf('cutSec'); if (c) c.value = String(S.settings.shortform.cutSec);
      const to = $('[data-out="shortform-targetSec"]', root); if (to) to.textContent = S.settings.shortform.targetSec + '초';
      const co = $('[data-out="shortform-cutSec"]', root); if (co) co.textContent = S.settings.shortform.cutSec + '초';
      const op = $('[data-output="preset"]', root); if (op) op.value = S.settings.output.preset;
      refreshDefaultsStatus();
      refreshShortformLine();
      if (S.analysis && S.cut) rebuildEdit();
      else drawCanvas(S.previewTime);
      ctx.toast(`${shortformById(el.value).label} 로 규격을 바꿨습니다`);
    };
    if (sf('presetId')) sf('presetId').addEventListener('change', onPreset);
    if (sf('on')) sf('on').addEventListener('change', () => {
      S.settings.shortform.on = sf('on').checked;
      refreshDefaultsStatus(); refreshShortformLine();
      if (S.analysis && S.cut) rebuildEdit();
    });
    ['targetSec', 'cutSec'].forEach(k => {
      const el = sf(k);
      if (!el) return;
      el.addEventListener('input', () => {
        S.settings.shortform[k] = Number(el.value);
        const out = $(`[data-out="shortform-${k}"]`, root);
        if (out) out.textContent = Number(el.value) + '초';
        refreshDefaultsStatus();
        refreshShortformLine();
        if (S.analysis && S.cut) rebuildEdit();
      });
    });

    /* 키워드 캡션 · 더빙 */
    const gk = $('[data-gen-keyword]', root);
    if (gk) gk.addEventListener('input', () => { S.gen.keyword = gk.value; });
    if (gk) gk.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); runGen(); } });
    const gr = $('[data-gen-run]', root);
    if (gr) gr.addEventListener('click', runGen);
    const gsec = $('[data-gen="seconds"]', root);
    if (gsec) gsec.addEventListener('input', () => {
      S.settings.captionGen.seconds = Number(gsec.value);
      const out = $('[data-out="gen-seconds"]', root);
      if (out) out.textContent = Number(gsec.value) + '초';
    });
    $$('[data-gen-copy]', root).forEach(b => b.addEventListener('click', () => {
      const kind = b.dataset.genCopy;
      const feed = S.gen && S.gen.feed;
      const dub = S.gen && S.gen.dub;
      const text = kind === 'feed' ? (feed && feed.text) : kind === 'dub' ? (dub && dub.text) : captionPackText(feed, dub);
      copyText(text, kind === 'feed' ? '피드 캡션' : kind === 'dub' ? '더빙 대본' : '캡션·대본');
    }));
    const applyScript = $('[data-gen-apply-script]', root);
    if (applyScript) applyScript.addEventListener('click', applyGenScript);
    $$('[data-gen-sub]', root).forEach(b => b.addEventListener('click', applyGenSub));

    /* 소자막 */
    $$('[data-sub]', root).forEach(el => {
      const k = el.dataset.sub;
      const evt = el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'text' ? 'input' : 'input';
      el.addEventListener(evt, () => {
        if (k === 'on') S.settings.subCaption.on = el.checked;
        else if (k === 'text') S.settings.subCaption.text = el.value;
        else if (k === 'when') S.settings.subCaption.when = el.value === 'always' ? 'always' : 'caption';
        else if (k === 'gapPct'){
          S.settings.subCaption.gapPct = Number(el.value);
          const out = $('[data-out="sub-gapPct"]', root);
          if (out) out.textContent = Number(el.value) + '%';
        }
        refreshDefaultsStatus();
        drawCanvas(S.previewTime);
      });
    });

    /* 오디오 — 컷별 균일화 */
    const uOn = $('[data-audio="uniformCuts"]', root);
    if (uOn) uOn.addEventListener('change', () => {
      S.settings.audio.uniformCuts = uOn.checked;
      refreshDefaultsStatus();
      if (S.analysis && S.cut) rebuildEdit();
      else refreshCutGains();
    });
    const uMax = $('[data-audio="cutMaxDb"]', root);
    if (uMax) uMax.addEventListener('input', () => {
      S.settings.audio.cutMaxDb = Number(uMax.value);
      const out = $('[data-out="audio-cutMaxDb"]', root);
      if (out) out.textContent = `±${Number(uMax.value)}dB`;
      if (S.analysis && S.cut) rebuildEdit();
    });
    const kAmb = $('[data-audio="keepAmbient"]', root);
    if (kAmb) kAmb.addEventListener('change', () => {
      S.settings.audio.keepAmbient = kAmb.checked;
      refreshDefaultsStatus();
    });

    /* 사용자 폰트 파일 */
    root.addEventListener('change', (e) => {
      const inp = e.target.closest('[data-font-file]');
      if (!inp) return;
      const f = inp.files && inp.files[0];
      inp.value = '';
      if (f) addFontFile(f);
    });
  }

  /* ── 이벤트 ── */
  function wire(){
    $$('[data-mode]', root).forEach(b => b.addEventListener('click', () => {
      const m = b.dataset.mode;
      if (m === S.mode) return;
      S.mode = m;
      stopPlay();
      resetEdit();
      $$('[data-mode]', root).forEach(x => x.setAttribute('aria-selected', String(x.dataset.mode === m)));
      refreshSource();
      drawCanvas(0);
      refreshReady();
      refreshTranscribeStatus();
    }));

    const titleEl = $('[data-title]', root);
    if (titleEl) titleEl.addEventListener('input', () => {
      S.title = titleEl.value;
      const hint = $('[data-titlehint]', root);
      const lines = S.title.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      if (hint) hint.textContent = lines.length > 2 ? '제목은 두 줄까지입니다 — 세 번째 줄부터는 쓰이지 않습니다' : (lines.length ? '' : '제목을 입력하면 미리보기에 바로 반영됩니다');
      drawCanvas(S.previewTime);
      refreshReady();
    });
    const scriptEl = $('[data-script]', root);
    if (scriptEl) scriptEl.addEventListener('input', () => {
      S.script = scriptEl.value;
      refreshReady();
      if (S.analysis && S.cut){
        S.captionBefore = buildCaptionsFrom('auto').map(c => c.text);
        rebuildEdit();
      }
    });
    const noteEl = $('[data-note]', root);
    if (noteEl) noteEl.addEventListener('input', () => { S.settings.note = noteEl.value; refreshDefaultsStatus(); });
    $('[data-apply-note]', root)?.addEventListener('click', () => {
      const res = applyInstruction(noteEl ? noteEl.value : '', S.settings);
      S.settings = res.settings;
      const out = $('[data-note-result]', root);
      if (out) out.textContent = res.applied.length
        ? '적용: ' + res.applied.join(' · ')
        : '알아들은 항목이 없습니다 — 아래 항목별 설정으로 조절해 주세요';
      redrawSettingsInputs();
      refreshDefaultsStatus();
      drawCanvas(S.previewTime);
      ctx.toast(res.applied.length ? `지침 ${res.applied.length}항목을 설정에 넣었습니다` : '지침에서 알아들은 항목이 없습니다');
    });
    const keyEl = $('[data-whisper-key]', root);
    if (keyEl) keyEl.addEventListener('input', () => { S.whisperKey = keyEl.value; });
    const endEl = $('[data-whisper-endpoint]', root);
    if (endEl) endEl.addEventListener('input', () => { S.whisperEndpoint = endEl.value; });

    $$('[data-cut]', root).forEach(c => c.addEventListener('change', () => {
      S.settings.cuts[c.dataset.cut] = c.checked;
      refreshDefaultsStatus();
      if (S.analysis) rebuildEdit();
    }));
    const presetSel = $('[data-output="preset"]', root);
    if (presetSel) presetSel.addEventListener('change', () => {
      const p = OUTPUT_PRESETS.find(x => x.id === presetSel.value) || OUTPUT_PRESETS[0];
      S.settings.output.preset = p.id;
      S.settings.output.width = p.w;
      S.settings.output.height = p.h;
      refreshDefaultsStatus();
    });
    const chars = $('[data-transcript="maxChars"]', root);
    if (chars) chars.addEventListener('input', () => {
      /* v48 교차검수 P2-3 — 확정 상한(8자)을 화면에서도 넘기지 않는다 */
      S.settings.transcript.maxChars = clamp(Number(chars.value), CAPTION_MAX_CHARS_RANGE[0], CAPTION_MAX_CHARS_CAP);
      if (Number(chars.value) !== S.settings.transcript.maxChars) chars.value = String(S.settings.transcript.maxChars);
      const out = $('[data-out="transcript-maxChars"]', root);
      if (out) out.textContent = S.settings.transcript.maxChars + '자';
      refreshDefaultsStatus();
      if (S.analysis && S.cut){ S.captionBefore = buildCaptionsFrom(S.captionMode || 'auto').map(c => c.text); rebuildEdit(); }
      else drawCanvas(S.previewTime);
    });

    const startBtn = $('[data-start]', root);
    if (startBtn) startBtn.addEventListener('click', startEdit);
    $$('[data-transcribe]', root).forEach(b => b.addEventListener('click', () => transcribe(b.dataset.transcribe)));

    $$('[data-export]', root).forEach(b => b.addEventListener('click', () => doExport(b.dataset.export)));
    $$('[data-save-defaults]', root).forEach(b => b.addEventListener('click', () => {
      const payload = saveSettings(window.localStorage, S.settings);
      S.savedAt = payload.savedAt;
      refreshDefaultsStatus();
      ctx.toast('이 설정을 기본값으로 저장했습니다');
    }));
    $$('[data-reset-defaults]', root).forEach(b => b.addEventListener('click', () => {
      clearSettings(window.localStorage);
      S.settings = normalizeSettings(DEFAULT_SETTINGS);
      S.savedAt = null;
      redrawSettingsInputs();
      refreshDefaultsStatus();
      drawCanvas(S.previewTime);
      ctx.toast('기본값(대표님 지침)으로 되돌렸습니다');
    }));

    $('[data-play]', root)?.addEventListener('click', () => {
      if (S.playing) stopPlay();
      else playFrom(S.previewTime >= totalTime() - 0.05 ? 0 : S.previewTime);
    });
    $('[data-rewind]', root)?.addEventListener('click', () => { stopPlay(); S.previewTime = 0; drawCanvas(0); });
    $('[data-scrub]', root)?.addEventListener('input', e => {
      stopPlay();
      const total = totalTime();
      S.previewTime = (Number(e.target.value) / 1000) * total;
      drawCanvas(S.previewTime);
    });
    $('[data-preview-mode]', root)?.addEventListener('click', () => {
      S.previewMode = S.previewMode === 'dom' ? 'canvas' : 'dom';
      const b = $('[data-preview-mode]', root);
      if (b){ b.textContent = '글자 렌더: ' + (S.previewMode === 'dom' ? 'DOM' : '캔버스'); b.setAttribute('aria-pressed', String(S.previewMode === 'canvas')); }
      drawCanvas(S.previewTime);
    });

    installDrag();
    wireStylePanel('title');
    wireStylePanel('caption');
    wireStylePanel('subCaption');
    wireV46();
    wireV48();

    /* 작업 목록(위임) */
    root.addEventListener('click', (e) => {
      const play = e.target.closest('[data-job-play]');
      if (play) return jobPlay(play.dataset.jobPlay, false);
      const restart = e.target.closest('[data-job-restart]');
      if (restart) return jobPlay(restart.dataset.jobRestart, true);
      const stage = e.target.closest('[data-job-stage]');
      if (stage){ S.previewTime = 0; playFrom(0); return; }
      const srt = e.target.closest('[data-job-srt]');
      if (srt){
        const j = S.jobs.find(x => x.id === srt.dataset.jobSrt);
        if (j && j.srt) downloadText(j.srt, srtFileName(j.title), 'application/x-subrip;charset=utf-8');
        return;
      }
      const del = e.target.closest('[data-job-del]');
      if (del){
        const id = del.dataset.jobDel;
        S.jobs = removeJob(window.localStorage, id);
        deleteBlob(id);
        refreshJobs();
        ctx.toast('작업을 지웠습니다');
      }
    });

    /* 클립 순서·자르기·빼기(위임) */
    root.addEventListener('click', (e) => {
      const mv = e.target.closest('[data-clip-move]');
      if (mv){
        const i = S.clips.findIndex(c => c.id === mv.dataset.id);
        if (i >= 0) S.clips = moveClip(S.clips, i, mv.dataset.clipMove);
        resetEdit();
        refreshSource();
        drawCanvas(0);
        return;
      }
      const rm = e.target.closest('[data-clip-remove]');
      if (rm){
        const id = rm.dataset.clipRemove;
        if (S.mode === 'vlog') S.clips = S.clips.filter(c => c.id !== id);
        else if (S.video && S.video.id === id) S.video = null;
        resetEdit();
        refreshSource();
        drawCanvas(0);
        refreshReady();
      }
    });
    root.addEventListener('input', (e) => {
      const tr = e.target.closest('[data-trim]');
      if (!tr) return;
      const id = tr.dataset.id;
      const clip = S.clips.find(c => c.id === id);
      if (!clip) return;
      const start = tr.dataset.trim === 'start' ? Number(tr.value) : clip.start;
      const end = tr.dataset.trim === 'end' ? Number(tr.value) : clip.end;
      const t = clampTrim(clip, start, end, clip.duration);
      clip.start = t.start;
      clip.end = t.end;
      const val = $(`[data-trimval="${id}"]`, root);
      if (val) val.textContent = `${fmt(clip.start)}–${fmt(clip.end)}초`;
      resetEdit();
      drawCanvas(0);
    });

    const ro = new ResizeObserver(() => { scaleStage(); drawCanvas(S.previewTime); });
    ro.observe($('[data-frame]', root));
    window.addEventListener('resize', scaleStage);
    ctx.setDirty(() => S.clips.length > 0 || !!S.video);
  }

  function redrawStyles(kind){
    const host = $(`[data-panel="${kind}"]`, root);
    if (!host) return;
    const style = S.settings[kind];
    const wrap = host.querySelector('.st-fontwrap');
    if (wrap) wrap.outerHTML = fontPicker(kind, style);
    const ctls = host.querySelector('.st-ctls');
    if (ctls) ctls.innerHTML = STYLE_CONTROLS.map(c => styleRow(kind, c, style)).join('');
    host.querySelectorAll('[data-key="zone"]').forEach(b => b.setAttribute('aria-pressed', String((style.zone || 'bottom') === b.dataset.val)));
    wireStylePanel(kind);
  }

  function wireStylePanel(kind){
    const host = $(`[data-panel="${kind}"]`, root);
    if (!host) return;
    $$('[data-style]', host).forEach(inp => {
      if (inp.tagName === 'BUTTON') return;
      const evt = inp.type === 'range' ? 'input' : 'change';
      inp.addEventListener(evt, () => {
        const key = inp.dataset.key;
        const style = S.settings[kind];
        const v = inp.type === 'checkbox' ? inp.checked : (inp.type === 'color' ? inp.value : Number(inp.value));
        style[key] = v;
        const out = $(`[data-out="${kind}-${key}"]`, host);
        if (out){
          if (inp.type === 'range'){ const c = STYLE_CONTROLS.find(x => x.key === key); out.textContent = v + (c ? (c.unit || '') : ''); }
          else if (inp.type === 'color') out.textContent = v;
        }
        refreshDefaultsStatus();
        drawCanvas(S.previewTime);
      });
    });
    $$('[data-style][data-val]', host).forEach(b => b.addEventListener('click', () => {
      const key = b.dataset.key;
      const v = key === 'weight' ? Number(b.dataset.val) : b.dataset.val;
      S.settings[kind][key] = v;
      b.closest('.st-ctl').querySelectorAll('[data-key="' + key + '"]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.val === String(v))));
      /* v48 — 자막 위치를 바꾸면 기본 y 도 그 영역으로 옮기고, 그 뒤로는 슬라이더로 미세 조정 */
      if (key === 'zone'){
        S.settings[kind].yPct = v === 'top' ? CAPTION_TOP_DEFAULT_Y_PCT : 64;
        const yi = $(`[data-style="${kind}"][data-key="yPct"]`, root);
        if (yi) yi.value = String(S.settings[kind].yPct);
        const yo = $(`[data-out="${kind}-yPct"]`, root);
        if (yo) yo.textContent = S.settings[kind].yPct + '%';
      }
      refreshDefaultsStatus();
      drawCanvas(S.previewTime);
    }));
    $$('[data-font-open]', host).forEach(b => b.addEventListener('click', () => {
      const list = $(`[data-fontlist="${kind}"]`, root);
      const open = list && list.hidden;
      if (list) list.hidden = !open;
      b.setAttribute('aria-expanded', String(!!open));
      if (open) loadSampleFonts();
    }));
    $$('[data-font-pick]', host).forEach(b => b.addEventListener('click', async () => {
      const id = b.dataset.fontPick;
      S.settings[kind].font = id;
      S.settings[kind].weight = nearestWeight(id, S.settings[kind].weight);
      const list = $(`[data-fontlist="${kind}"]`, root);
      if (list) list.hidden = true;
      await ensureFont(id, S.title + S.script + ' 가나다라마바사');
      redrawStyles(kind);
      drawCanvas(S.previewTime);
      refreshDefaultsStatus();
    }));
  }

  function redrawSettingsInputs(){
    const st = S.settings;
    $$('[data-cut]', root).forEach(c => { c.checked = !!st.cuts[c.dataset.cut]; });
    const sel = $('[data-output="preset"]', root);
    if (sel) sel.value = st.output.preset;
    const chars = $('[data-transcript="maxChars"]', root);
    if (chars) chars.value = String(st.transcript.maxChars);
    const noteEl = $('[data-note]', root);
    if (noteEl) noteEl.value = st.note;
    redrawStyles('title');
    redrawStyles('caption');
    redrawStyles('subCaption');
    drawCanvas(S.previewTime);
  }

  /* ── 시작 ── */
  wire();
  wireAuto();
  refreshSource();
  refreshReady();
  refreshJobs();
  refreshDefaultsStatus();
  refreshExport();
  refreshTranscribeStatus();
  refreshSounds();
  refreshPlacements();
  refreshPip();
  refreshSpeeds();
  refreshPresets();
  refreshProjects();
  refreshLoud();
  refreshCutGains();
  refreshShortformLine();
  refreshCutList();
  refreshFillerList();
  refreshWave();
  refreshSafezoneUI();
  loadWatermarkAsset();
  scaleStage();
  drawCanvas(0);
  requestAnimationFrame(scaleStage);

  /* 폰트는 CDN 이라 도착하는 대로 다시 그린다(도착 전에는 시스템 폰트) */
  (async () => {
    await loadSampleFonts();
    /* v48 — 사용자 폰트는 IndexedDB 에서 읽어 FontFace 로 다시 등록 */
    try { S.customFonts = await restoreCustomFonts(window.localStorage); } catch (e){ /* */ }
    await Promise.all([ensureFont(S.settings.title.font), ensureFont(S.settings.caption.font), ensureFont(S.settings.subCaption.font)]);
    drawCanvas(S.previewTime);
  })();

  /* 검증용(개발·QA) — 화면 상태를 그대로 읽을 수 있게 둔다. 사용자 데이터는 이 브라우저 밖으로 나가지 않는다. */
  window.__pickleStudio = {
    version: 'v48',
    state: S,
    captions: () => S.captions.map(c => ({ text: c.text, text2: c.text2 || '', start: c.start, end: c.end, lines: captionLines(c) })),
    settings: () => S.settings,
    program: () => S.program.map(p => ({ ...p })),
    rebuild: () => rebuildEdit(),
    draw: () => drawCanvas(S.previewTime),
    /* 검증용 — 원클릭 자동편집을 화면 버튼과 같은 경로로 실행 */
    autoEdit: () => runAutoEdit(),
    autoDraft: () => (S.autoDraft ? S.autoDraft.slice() : []),
    motion: () => (S.motion ? JSON.parse(JSON.stringify(S.motion)) : null),
    voiceFit: () => (S.voiceFit ? JSON.parse(JSON.stringify(S.voiceFit)) : null),
    /* v48 검증용 */
    shortform: () => (S.shortformStats ? JSON.parse(JSON.stringify(S.shortformStats)) : null),
    cutLoud: () => (S.cutLoud ? JSON.parse(JSON.stringify(S.cutLoud)) : null),
    cutGains: () => S.cutGains.map(g => ({ ...g })),
    gen: () => (S.gen ? JSON.parse(JSON.stringify(S.gen)) : null),
    genRun: () => runGen(),
    captionRows: () => S.captions.map(c => ({ text: c.text, text2: c.text2 || '', start: c.start, end: c.end, lines: captionLines(c) })),
    customFonts: () => listCustomFonts(window.localStorage)
  };

  return {
    destroy(){
      try { delete window.__pickleStudio; } catch (e){ /* */ }
      stopPlay();
      try { ro.disconnect(); } catch (e){ /* */ }
      window.removeEventListener('pointermove', onDragMove);
      window.removeEventListener('pointerup', onDragUp);
      window.removeEventListener('resize', scaleStage);
      if (S.mic){ try { S.mic.stop(); } catch (e){ /* */ } }
      stopPreviewSounds();
      if (S.previewing){ try { S.previewing.pause(); } catch (e){ /* */ } }
      for (const u of [...urls, ...S.pipUrls]){ try { URL.revokeObjectURL(u); } catch (e){ /* */ } }
      $$('video', hidden).forEach(v => { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e){ /* */ } });
      document.body.classList.remove('studio-active');
      ctx.setDirty(null);
    }
  };
}
