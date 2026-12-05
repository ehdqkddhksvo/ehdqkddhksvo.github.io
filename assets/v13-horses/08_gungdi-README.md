# 🐴 08_gungdi (궁디) — 벅스킨 말 에셋 세트 (v13h)

비서실 8번째 멤버 **궁디(`08_gungdi`)** 의 실사풍 말 에셋 일체입니다.
최예은(대표님) 측이 모색 **1안(벅스킨, Buckskin)** 으로 확정(2026-12-05)했고, 기존 `v13` 7마리·`v13g` 마구간과 같은 규격·톤으로 제작했습니다.

## 1. 외형 기준

- **벅스킨**: 따뜻한 황금빛 모래색(sandy-gold / warm tan) 몸통 + **칠흑 갈기·꼬리**, **무릎·발목 아래 검은 다리(black points)**, 짙은 주둥이, 등줄기(dorsal stripe) 음영, **흰 무늬 없음**
- 순수 말 마체: 기수·사람·안장·고삐·번호천·의상 없음
- 기존 7마리와의 구분: 페페(팔로미노)는 크림색 갈기, 궁디는 **검은 갈기·검은 다리** — 8마리 중 유일한 검은 포인트의 황금빛 말

## 2. 구성

| 폴더 | 내용 | 규격 |
|---|---|---|
| `sheets/` | 질주 스프라이트 **8장** (1마리 × 8방향) | 6144×1024 (셀 1024×1024 · 6프레임) RGBA |
| `idle/` | 마구간 정지(휴식) 전신 1장 | 1024×1024 RGBA |
| `portraits/` | 얼굴 클로즈업 3/4 · 정면 | 512×512 |
| `sprites-meta.json` | 앵커·스케일(px/m)·프레임·바운스 (v13과 동일 스키마) | — |
| `stalls/08_gungdi.png` | 마구간 8번째 칸 패치(투명 PNG) | 160×225 |
| `stall-meta.json` | 마구간 8마방 메타(v13g 7마방 + `stall_08`) | — |

파일명: `sheets/08_gungdi_{angle}.png`, `idle/08_gungdi_idle.png`, `portraits/08_gungdi_face.png`, `portraits/08_gungdi_face_front.png`

방향 8종: `front`, `front_3q`, `side`, `back_3q`, `back`, `front_3q_L`, `side_L`, `back_3q_L`
(`_L` 은 같은 시트의 셀 단위 수평 반전본)

## 3. 프레임

6프레임 = 갤럽 1스트라이드, 권장 **13fps**(11~15):
`reach → strike → push → fold → suspension → unfold`
1~3 접지(발굽이 지면선), 4~6 공중(`sprites-meta.json` 의 `lift_m`).

## 4. 그리는 법 (Canvas 2D)

```js
const CELL = 1024;
const h = meta.horses.find(x => x.id === '08_gungdi');
const A = h.angles[angle];
const s = screenPxPerMeter / A.cell_px_per_meter;
const w = CELL * s;
const frame = Math.floor((clock * 13 * timeScale + phase * 6)) % 6;
ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
ctx.drawImage(img, frame * CELL, 0, CELL, CELL,
              x - w * A.anchor_uv[0], y - w * A.anchor_uv[1], w, w);
```

- 앵커 UV 전 각도 공통 **(0.5, 0.9150)** — 발굽 접지점. 그림자는 런타임 합성(시트에 굽지 않음).
- `cell_px_per_meter` 는 말·각도마다 다릅니다(몸통 중심 1.21 m 기준). 그리는 말+각도의 값을 그대로 쓰세요.
- 마구간 대기 말은 `idle/08_gungdi_idle.png` 1장만 그립니다(애니메이션 없음).
- **WebP로 재인코딩하지 마세요.** 알파 경계 압축 노이즈가 어두운 모래 위에서 테두리로 보입니다(PNG 유지).

## 5. 수치 (sprites-meta.json)

| 각도 | cell_px_per_meter |
|---|---|
| front | 411.9 |
| front_3q / front_3q_L | 313.0 |
| side / side_L | 263.9 |
| back_3q / back_3q_L | 337.7 |
| back | 381.7 |
| idle | 402.5 |

## 6. 마구간 8번째 칸

- 베이스는 **`v13g` `interior-stable.png`/`.webp` 그대로**(교체 없음).
- 8번째 칸 = 우측 줄 안쪽에서 3번째, **페페와 코코볼 사이의 빈 마방**. 패치 `stalls/08_gungdi.png` 를 `stall-meta.json` 의 `place.uvPct` 대로 얹으면 됩니다.
  - `place.uvPct` = x **77.554%**, y **27.923%**, w **11.160%**, h **25.000%** (베이스 px: 1230, 277, 177, 248)
- 패치는 **말 머리·목 실루엣만** 담고 있어 반벽 문·황동 U자 바·기둥은 베이스 것이 그대로 앞을 가립니다. 축소·이동·필터 금지.
- 그리기 순서(오른쪽 줄): **닷 → 페페 → 코코볼 → 궁디**. 가장 가까운 코코볼을 먼저, 궁디를 마지막에 얹으면 목이 자연스럽게 겹칩니다.
- 클릭/상세 카드용 좌표는 `place.uvPct` 박스(= 머리+목 영역) 그대로 사용.

## 7. 검수

- `qc/08_gungdi_contact_sheet.png` — 8방향 × 6프레임 대조표(어두운 모래)
- `qc/1to1_08_gungdi_{angle}.png` — 1:1 실제 픽셀 + 지면선(937px)
- `qc/zoom4x_08_gungdi.png` — 경계 4배 확대(할로·픽셀 깨짐)
- `qc/preview_08_gungdi_{front_3q,side}.gif` — 13fps 동작 프리뷰
- `qc/stable_all_8_on.png` — 기존 7마리 + 궁디 8마리 전원 ON 합성

검수 결과: 8방향 모두 경계 흰/초록 할로 없음, 프레임 간 몸통 높이 정규화(배럴 중심 고정 + `lift_m` 바운스)로 크기 튐 없음, 접지 프레임 발굽이 지면선(937px)에 닿음.
