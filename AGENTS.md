# AGENTS.md — AeroFix Code Constitution

> 이 프로젝트의 스코프가 MVP인 것이지, 코드가 MVP 수준인 것은 아니다.
> 아래 8개 규칙은 **코드 생성 시 단 1줄도 예외 없이** 적용한다.

---

## 1. Zero-Trust I/O — DTO 경계 강제

**모든 외부 데이터는 악성이다.** 시스템 경계(I/O Boundary)를 넘는 데이터는
도착 즉시 Zod 스키마로 검증한 뒤에만 내부 도메인 타입으로 승격시킨다.

### 규칙

- **API 응답**: `fetch()` 후 `as SomeType` 단언 금지. 반드시 `Schema.safeParse()` 후 분기.
- **DB 결과**: `db.prepare().all()` 반환을 `as DomainType[]`으로 직접 캐스팅 금지.
  명시적 매핑 함수(`rowToAircraft()`)를 거쳐야 한다.
- **CLI 인자**: `process.argv`에서 꺼낸 값을 검증 없이 쿼리 파라미터에 주입 금지.
- **파일 파싱**: CSV·JSON·XML 파싱 결과를 그대로 신뢰 금지. 파싱 후 Zod 검증 필수.

### 위반 예시

```typescript
// ❌ 금지 — 외부 데이터를 타입 단언으로 세탁
const data = (await resp.json()) as Aircraft[];

// ✅ 강제 — Zod 검증 후 승격
const raw = await resp.json();
const result = AircraftSchema.safeParse(raw);
if (!result.success) throw new ValidationError(result.error);
return result.data;
```

---

## 2. 극한의 DDD — 계층 분리 헌법

코드는 4개 계층으로 물리적 격리한다. 계층을 관통하는 import는 아래 방향만 허용한다.

```
app/ (Presentation)  →  src/analyzer/ (Application/Service)
                     →  src/batch/    (Application/Collector)
                         ↓
                     src/domain/   (Domain — 순수 타입 + Zod)
                         ↓
                     src/storage/  (Infrastructure — DB, 파일)
```

### 절대 금지

| 위반 | 설명 |
|------|------|
| `app/*.tsx` 안에 SQL 작성 | Presentation → Infrastructure 직통 |
| `domain/*.ts`에 `better-sqlite3` import | Domain이 인프라에 의존 |
| `analyzer/*.ts`에 `fetch()` 직접 호출 | Service가 외부 통신을 직접 수행 |

### 계층별 책임

| 계층 | 허용 | 금지 |
|------|------|------|
| **domain/** | Zod 스키마, 순수 타입, 열거형 | I/O, DB, fetch, fs |
| **storage/** | DB 연결, SQL, 파일 읽기/쓰기 | 비즈니스 로직, 점수 산출 |
| **batch/** · **analyzer/** | 비즈니스 로직, 어댑터 호출 | 직접 DB 스키마 정의 |
| **app/** | 렌더링, 사용자 인터랙션, API 라우트 → service 호출 | SQL, 점수 계산, 파싱 |

---

## 3. 추상화 — 인터페이스 우선 설계

외부 시스템과 통신하는 모든 모듈은 **인터페이스를 먼저 설계**하고, 구현체는 그 뒤에 작성한다.
구현체가 바뀌어도 호출 코드는 한 글자도 바뀌지 않아야 한다.

### 규칙

- 데이터 소스(ADS-B, FAA, SDR)는 반드시 `adapter.ts`의 인터페이스를 구현.
- DB 레이어는 `repository.ts`의 함수 시그니처가 곧 인터페이스. SQLite → PostgreSQL 교체 시
  `repository.ts` 내부만 수정하고 호출부는 0줄 변경.
- 테스트 시 mock 주입이 가능한 구조를 강제.

```typescript
// ✅ 인터페이스 우선
interface AdsBAdapter {
  name: string;
  fetchStates(icao24List: string[]): Promise<AdsBState[]>;
}

// ✅ 구현은 별도
class OpenSkyAdapter implements AdsBAdapter { ... }
class AdsbExchangeAdapter implements AdsBAdapter { ... }

// ✅ 호출부는 인터페이스만 알면 된다
async function collect(adapter: AdsBAdapter) {
  const states = await adapter.fetchStates(targets);
}
```

---

## 4. 간결함 — 코드 밀도 극대화

"동작하는 코드"가 아니라 "빈틈없이 밀도 높은 코드"를 작성한다.

### 규칙

- **함수 길이 30줄 상한.** 초과 시 SRP 위반으로 간주하고 즉시 분할.
- **조건부 early return 강제.** `if-else` 중첩 3단 이상 금지.
- **주석은 "왜(Why)"만.** "무엇(What)"은 코드 자체가 설명해야 한다.
- **매직 넘버 금지.** 상수는 `const PARKED_THRESHOLD_DAYS = 90`으로 선언.
- **Dead code 즉시 삭제.** 주석 처리된 코드 블록, 미사용 import, 미사용 변수는 커밋 금지.

### 위반 예시

```typescript
// ❌ 금지 — 매직 넘버 + 중첩
if (days > 90) {
  if (days > 180) {
    status = "STORED";
  } else {
    status = "PARKED";
  }
}

// ✅ 강제 — 상수 + early return
const STORED_DAYS = 180;
const PARKED_DAYS = 90;

if (days >= STORED_DAYS) return "STORED";
if (days >= PARKED_DAYS) return "PARKED";
return "ACTIVE";
```

---

## 5. O(1) 우선 — Time Complexity 기반 코드 최적화

루프 안의 루프는 아키텍처 범죄다. 데이터를 다루기 전에 항상 시간 복잡도를 먼저 계산하라.

### 규칙

- **N건 데이터에 대해 개별 DB 쿼리 금지.** 배치 조회 → `Map` 캐시 → O(1) lookup.
- **배열 `.find()` 반복 호출 금지.** 선형 탐색이 루프 내에서 반복되면 O(N²).
  반드시 `Map`이나 `Set`으로 인덱싱 후 O(1) 조회.
- **API 1:1 호출 금지.** 1000건 대상을 개별 fetch하면 1000회 네트워크 왕복.
  배치 API 또는 벌크 조회를 설계.

### 위반 예시

```typescript
// ❌ 금지 — O(N) * O(DB) = O(N²)
for (const lead of leads) {
  const sdr = getSdrCountByEngine(lead.engineType); // 매번 DB 쿼리
}

// ✅ 강제 — O(1) lookup
const sdrCache = buildSdrCache(); // 1회 배치 조회
for (const lead of leads) {
  const sdr = sdrCache.get(lead.engineType); // O(1)
}
```

---

## 6. 네이밍 컨벤션 — 쓰레기통 금지

파일명과 변수명만으로 역할이 100% 증명되어야 한다.

### 파일 네이밍

| 영역 | 규칙 | 예시 |
|------|------|------|
| 도메인 모델 | `{domain}.ts` | `aircraft.ts`, `lead.ts` |
| 서비스/분석 | `{동사}-{대상}.ts` | `parked-detector.ts`, `trend-analyzer.ts` |
| 어댑터 | `{소스}.ts` | `opensky.ts`, `faa-registry.ts` |
| CLI | `{동사}.ts` | `collect.ts`, `analyze.ts` |
| API Route | `route.ts` (Next.js 규칙) | `app/api/aircraft/route.ts` |
| 컴포넌트 | `kebab-case.tsx` | `aircraft-map.tsx` |

### 절대 금지 파일명

`utils.ts`, `helpers.ts`, `common.ts`, `misc.ts`, `index.ts`(배럴 파일 제외)

### 변수/함수 네이밍

- **boolean**: `is-`, `has-`, `should-` 접두어 강제. (`isHotLead`, `hasDefects`)
- **배열**: 복수형 강제. (`leads`, `snapshots`, `rows`)
- **Map/Set**: `{key}To{value}` 또는 `{domain}Cache`. (`icao24ToNNumber`, `sdrCache`)
- **함수**: 동사로 시작. (`detectParkedAircraft`, `scoreLeads`, `buildSdrCache`)
- **약어 금지**: `ac` → `aircraft`, `sn` → `snapshot`, `nr` → `nNumber`
  (3글자 이하 축약은 업계 표준만 허용: `db`, `id`, `url`)

---

## 7. Zero-Any 정책 — `any` 전면 금지

`any`는 TypeScript의 타입 시스템을 무력화하는 핵폭탄이다.

### 규칙

- `tsconfig.json`에 `"strict": true`, `"noImplicitAny": true` 필수.
- **`any` 사용 0건.** 예외 없음.
- 타입을 모르면 `unknown`을 쓰고 Type Guard로 좁혀라.
- 외부 라이브러리가 `any`를 반환하면 즉시 래퍼 함수로 감싸서 타입을 봉인.

### 위반 예시

```typescript
// ❌ 금지
function process(data: any) { return data.value; }

// ✅ 강제
function process(data: unknown): string {
  if (!isValidPayload(data)) throw new TypeError("Invalid payload");
  return data.value;
}

// Type Guard
function isValidPayload(x: unknown): x is { value: string } {
  return typeof x === "object" && x !== null && "value" in x;
}
```

### `as` 캐스팅 규칙

- `as Type` 사용 시 반드시 바로 위에 `// SAFETY:` 주석으로 안전한 이유를 증명.
- Zod `.parse()` 통과 후의 캐스팅은 허용.
- 검증 없는 `as` 캐스팅은 `any`와 동급의 범죄.

---

## 8. 인터페이스 확장 프로토콜

새로운 기능을 추가할 때 기존 코드를 수정하지 않고 확장할 수 있어야 한다.
Open-Closed Principle을 파일 시스템 구조로 강제한다.

### 규칙

- **새로운 데이터 소스 추가** → `adapter.ts` 인터페이스를 구현하는 새 파일 생성.
  기존 `opensky.ts`, `faa-registry.ts`는 수정 0줄.
- **새로운 분석 모듈 추가** → `src/analyzer/` 아래 새 파일 추가.
  기존 `parked-detector.ts`, `lead-scorer.ts`는 수정 0줄.
- **새로운 API 엔드포인트 추가** → `app/api/` 아래 새 디렉토리 + `route.ts`.
  기존 route 파일 수정 0줄.
- **새로운 도메인 모델 추가** → `src/domain/` 아래 새 `.ts` 파일.
  기존 스키마 파일 수정 0줄.

### 확장 체크리스트

새 기능 PR을 올리기 전 다음을 검증:

```
[ ] 기존 파일 수정 줄 수가 새 파일 줄 수보다 적은가?
[ ] 기존 테스트가 변경 없이 통과하는가?
[ ] 새 모듈이 인터페이스/타입만으로 기존 시스템과 연결되는가?
[ ] 새 모듈을 삭제해도 기존 시스템이 정상 동작하는가?
```

---

## 위반 시 처리

1. `tsc --noEmit` 통과 실패 → 커밋 금지.
2. `any` 사용 발견 → 즉시 삭제 또는 `unknown` + Type Guard로 교체.
3. 함수 30줄 초과 → 분할 완료 전 머지 금지.
4. Dead import/변수 → Biome가 자동 감지, CI에서 차단.
5. 매직 넘버 → 상수 추출 완료 전 머지 금지.
