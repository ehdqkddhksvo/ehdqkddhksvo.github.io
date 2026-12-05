# PICKLE RACE PARK v13 — 7마리 공식 외형 본제작

최예은(대표님) 승인(2026-12-03 「시안확인,진행시켜」) 후 제작한 **7마리 공식 외형** 에셋 일체입니다.
승인 시안 `v13_01_popo` ~ `v13_07_dot` 의 색·무늬·갈기·꼬리·이마 표식을 그대로 이어받았고,
기수·사람·판다·의상·안장·번호천·고삐는 전부 없습니다(순수 말 마체).

## 구성

| 폴더 | 내용 | 규격 |
|---|---|---|
| `sheets/` | 질주 스프라이트 시트 **56장** (7마리 × 8방향) | 6144×1024 (셀 1024×1024 · 6프레임) 투명 PNG |
| `idle/` | 마구간 정지(휴식) 전신 **7종** | 1024×1024 투명 PNG |
| `portraits/` | 운영본부·프로필 얼굴 클로즈업 **7종**(3/4) + **정면 7종** | 512×512 PNG |
| `sprites-meta.json` | 앵커·스케일(px/m)·프레임·바운스 수치 | — |
| `contact-sheet.png` | 7마리 × 3각도 대조표 | — |
| `direction-lookup.png` | 8방향 선택 검수표 | — |

파일명: `sheets/{id}_{angle}.png` (`id` = `01_popo` … `07_dot`), `idle/{id}_idle.png`,
`portraits/{id}_face.png`(3/4 아바타용), `portraits/{id}_face_front.png`(정면 — 마구간에서 말을 클릭했을 때 상세 카드용)

방향 8종: `front`, `front_3q`, `side`, `back_3q`, `back`, `front_3q_L`, `side_L`, `back_3q_L`
(`_L` 은 같은 시트의 셀 단위 수평 반전본 — 안장천이 없어 위상 문제가 없습니다.)

## 프레임

6프레임 = 갤럽 1스트라이드, 권장 **13fps**(11~15), 프레임 순서:

1. reach — 접지 직전 앞발 뻗기
2. strike — 앞발 착지, 몸통 최저
3. push — 앞발 박차기
4. fold — 앞다리 접기, 몸통 상승
5. suspension — 부양 최고점
6. unfold — 다리 펴며 하강

프레임 1~3은 발굽이 지면선(앵커)에 닿고 4~6은 공중입니다(`sprites-meta.json` 의 `lift_m`).

## 그리는 법 (Canvas 2D)

```js
const CELL = 1024;
const h = meta.horses.find(x => x.id === '03_shushu');
const A = h.angles[angle];              // 각도별 앵커·px/m
const s = screenPxPerMeter / A.cell_px_per_meter;
const w = CELL * s;
const frame = Math.floor((clock * 13 * timeScale + phase * 6)) % 6;
ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
ctx.drawImage(img, frame * CELL, 0, CELL, CELL,
              x - w * A.anchor_uv[0], y - w * A.anchor_uv[1], w, w);
```

- 앵커 UV는 전 각도 공통 **(0.5, 0.9150)** — 말의 발굽 접지점입니다. 그림자는 런타임 합성(시트에 굽지 않음).
- `cell_px_per_meter` 는 **말·각도마다 다릅니다**(몸통 중심 1.21 m 기준). 그리는 말+각도의 값을 그대로 쓰세요.
- 마구간 대기 말은 `idle/{id}_idle.png` 1장을 그대로 쓰고 애니메이션을 재생하지 않습니다(대표님 지시: 마구간 말은 가만히).
- **WebP로 재인코딩하지 마세요.** 알파 경계 압축 노이즈가 어두운 모래 위에서 테두리로 보입니다(PNG 유지).

## 경계 품질

- 그린 스크린 키잉 + **경계색 디컨태미네이션**: 반투명 가장자리의 초록/흰 매트를 내부 불투명색으로 대체 → 어두운 모래 위 흰 할로 0.
- 얇은 갈기 끝의 **초록 물듦(올리브) 보정** 적용(코코볼·페페 갈기가 노랑-초록으로 뜨지 않게).
- 프레임 간 광량(LAB 평균·표준편차) 정규화로 깜빡임 제거, 셀 단위 사진 마감(국소 대비·언샵·미세 그레인).

## 검수

`qc/` (전달 zip에는 대조표·방향표만 포함):
- `anim_{id}.png` — 말별 3각도 × 6프레임 애니메이션 대조(어두운 모래 배경)
- `1to1_{id}_{angle}.png` — 1:1 실제 픽셀 합성 + 지면선
- `zoom4x_{id}.png` — 경계 4배 확대(할로·픽셀 깨짐)
- `preview_{id}_{angle}.gif` — 13fps 동작 프리뷰
