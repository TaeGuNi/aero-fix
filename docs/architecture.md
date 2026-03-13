# AeroFix — 시스템 아키텍처

## 계층 구조

```
app/                          ← Presentation Layer (Next.js App Router)
├── (dashboard)/              ← 대시보드 페이지 + 컴포넌트
├── _shared/                  ← 공유 UI/Layout 컴포넌트
├── api/                      ← API Route Handlers
├── i18n/                     ← 다국어 (EN, KO, DE, FR)
└── globals.css               ← 디자인 시스템 토큰

src/
├── domain/                   ← ⓵ 순수 타입 + Zod 스키마 (I/O 금지)
├── analyzer/                 ← ⓶ 비즈니스 로직 (파크드 판정, 스코어링)
├── batch/                    ← ⓷ 외부 데이터 어댑터 (FAA, OpenSky)
├── cli/                      ← ⓸ CLI 도구 (collect, analyze, scheduler)
└── storage/                  ← ⓹ Infrastructure (SQLite, repository)
```

### 의존성 방향 (단방향 강제)

```
Presentation → Service/Batch → Domain → Storage
     ✗ 역방향 import 금지
```

| 계층 | 허용 | 금지 |
|------|------|------|
| `domain/` | Zod 스키마, 타입, 열거형 | I/O, DB, fetch, fs |
| `storage/` | DB 연결, SQL, 파일 | 비즈니스 로직, 점수 산출 |
| `analyzer/` · `batch/` | 비즈니스 로직, 어댑터 호출 | 직접 DB 스키마 정의 |
| `app/` | 렌더링, API → service 호출 | SQL, 점수 계산, 파싱 |

---

## 도메인 모델

### Aircraft (`domain/aircraft.ts`)

| 필드 | 타입 | 설명 |
|------|------|------|
| `nNumber` | string | FAA 등록번호 (PK) |
| `aircraftType` | string | 기종 (B737-7XX 등) |
| `engineType` | string | 엔진 모델 (CFM56-7B 등) |
| `yearMfr` | number | 제조연도 |
| `ownerName` | string | 소유자명 |
| `ownerCategory` | enum | AIRLINE / LESSOR / TRUSTEE / FINANCE / MRO / PRIVATE / UNKNOWN |
| `status` | enum | ACTIVE / REDUCING / PARKED / STORED / RETIRED |
| `icao24` | string? | Mode-S 트랜스폰더 코드 |

### HotLead (`domain/lead.ts`)

| 필드 | 타입 | 설명 |
|------|------|------|
| `nNumber` | string | 대상 기체 |
| `isHotLead` | boolean | Hot Lead 여부 |
| `reasons` | string[] | 판정 근거 목록 |
| `sdrDefectCount` | number | 엔진 SDR 결함 건수 |
| `flightTrend` | enum | INCREASING / STABLE / DECLINING / STOPPED |
| `nearBoneyard` | string? | 인접 폐기장명 |

### WeeklySnapshot (`domain/snapshot.ts`)

| 필드 | 타입 | 설명 |
|------|------|------|
| `nNumber` | string | 대상 기체 |
| `snapshotDate` | string | 수집일 (ISO) |
| `flightCount` | number | 주간 비행 횟수 |
| `lastLat` / `lastLon` | number? | 최종 ADS-B 좌표 |

---

## API 엔드포인트

| 경로 | 메서드 | 설명 |
|------|--------|------|
| `/api/aircraft` | GET | 항공기 목록 (필터: engine, status, minAge, hotOnly) |
| `/api/stats` | GET | 대시보드 통계 (총 항공기, CFM56-7B, 파크드, Hot Lead) |
| `/api/demand` | GET | 엔진별 수요 신호 (SDR/AD 기반) |
| `/api/snapshots` | GET | 주간 스냅샷 시계열 |
| `/api/report` | GET | 주간 분석 리포트 |

---

## 프론트엔드 컴포넌트

### 공유 디자인 시스템 (`_shared/`)

| 그룹 | 컴포넌트 |
|------|---------|
| **UI** | Button, Badge, Input, Select, Alert, AnimatedCounter, Skeleton, StatusDot |
| **Layout** | Card, EmptyState |

### 대시보드 (`(dashboard)/`)

| 컴포넌트 | 역할 |
|---------|------|
| `page.tsx` | 통합 대시보드 (Stats + Filter + Table + Map) |
| `aircraft-table.tsx` | 항공기 데이터 테이블 (Hot Lead 행 강조) |
| `aircraft-map.tsx` | Leaflet 기반 위치 지도 |
| `filter-bar.tsx` | 상태/소유자/기령/파크드 필터 |
| `locale-switcher.tsx` | 4개 언어 전환 |

### 디자인 토큰 (`globals.css`)

| 토큰 | 값 | 용도 |
|------|---|------|
| `--color-bg-base` | `#060a13` | 최하위 배경 |
| `--color-bg-glass` | `rgba(15,23,42,0.65)` | Glassmorphism 카드 |
| `--color-accent` | `#38bdf8` | 기본 강조색 |
| `--color-hot` | `#f97316` | Hot Lead 강조 |
| `--blur-glass` | `20px` | 카드 blur 강도 |
| `--transition-spring` | `0.5s cubic-bezier(0.34,1.56,0.64,1)` | 바운스 효과 |

---

## 기술 스택

| 레이어 | 기술 | 비고 |
|--------|------|------|
| 프레임워크 | Next.js 16 (App Router, Turbopack) | |
| 언어 | TypeScript 5.9 (strict) | `any` 전면 금지 |
| DB | SQLite (better-sqlite3, WAL mode) | 로컬 우선 |
| 검증 | Zod v4 | Zero-Trust I/O |
| UI | React 19 | Server/Client 분리 |
| 지도 | Leaflet 1.9 | CARTO 다크 타일 |
| 린터 | Biome | ESLint 대체 |
| 테스트 | Vitest | |
| CLI | tsx | TypeScript 직접 실행 |
