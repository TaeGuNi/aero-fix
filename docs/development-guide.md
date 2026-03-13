# AeroFix — 개발 가이드

## 빠른 시작

```bash
# 의존성 설치
pnpm install

# 데이터 수집 + 분석 (1회)
pnpm sync

# 개발 서버
pnpm dev
# → http://localhost:3000
```

## 스크립트

| 명령어 | 설명 |
|--------|------|
| `pnpm dev` | Next.js 개발 서버 (Turbopack) |
| `pnpm build` | 프로덕션 빌드 |
| `pnpm sync` | 전체 데이터 수집 + 분석 (1회) |
| `pnpm collect` | 데이터 수집만 (분석 제외) |
| `pnpm analyze` | 분석만 (수집 제외) |
| `pnpm scheduler` | 배치 스케줄러 데몬 |
| `pnpm lint` | Biome 린트 검사 |
| `pnpm lint:fix` | Biome 자동 수정 |
| `pnpm test` | Vitest 테스트 |

## 프로젝트 구조

```
aero-fix/
├── app/                      # Next.js App Router (Presentation)
│   ├── (dashboard)/          # 대시보드 페이지
│   │   ├── _components/      # 페이지 전용 컴포넌트
│   │   ├── _types/           # 페이지 전용 타입
│   │   └── page.tsx
│   ├── _shared/              # 프로젝트 공유 컴포넌트
│   │   ├── layout/           # Card, EmptyState
│   │   ├── types/            # CardVariant 등
│   │   └── ui/               # Button, Badge, Input, Select, Alert,
│   │                         # AnimatedCounter, Skeleton, StatusDot
│   ├── api/                  # API Routes
│   ├── i18n/                 # 다국어 지원 (EN, KO, DE, FR)
│   ├── globals.css           # 디자인 시스템
│   └── layout.tsx            # RootLayout
├── src/                      # 백엔드 코어
│   ├── domain/               # Zod 스키마 + 순수 타입
│   ├── analyzer/             # 비즈니스 로직 (파크드 판정, 스코어링)
│   ├── batch/                # 외부 데이터 어댑터 (FAA, OpenSky)
│   ├── cli/                  # CLI 도구 (collect, analyze, scheduler)
│   └── storage/              # SQLite DB + Repository
├── data/                     # SQLite DB 파일 + raw 다운로드
├── scripts/                  # launchd plist (macOS 스케줄러)
├── docs/                     # 기술 문서
├── AGENTS.md                 # 코드 헌법 (8대 규칙)
└── README.md                 # 비즈니스 전략 문서
```

## 코드 규칙 (AGENTS.md 요약)

| # | 규칙 | 핵심 |
|---|------|------|
| 1 | Zero-Trust I/O | 모든 외부 데이터 Zod `safeParse()` 필수 |
| 2 | DDD 계층 분리 | `app/` → `analyzer/` → `domain/` → `storage/` 단방향 |
| 3 | 인터페이스 우선 | 어댑터 인터페이스 먼저, 구현체 나중 |
| 4 | 간결함 | 함수 30줄 상한, early return, 매직넘버 금지 |
| 5 | O(1) 우선 | 루프 내 DB 쿼리 금지, Map 캐시 사용 |
| 6 | 네이밍 | `utils.ts` 금지, 동사+대상 파일명 |
| 7 | Zero-Any | `any` 전면 금지, `as` 캐스팅 시 `// SAFETY:` 필수 |
| 8 | 확장 프로토콜 | 기존 파일 수정 없이 새 파일 추가로 확장 |

## 새 기능 추가 가이드

### 새 데이터 소스

1. `src/batch/adapter.ts`의 인터페이스 확인
2. `src/batch/new-source.ts` 생성, 인터페이스 구현
3. `src/cli/collect.ts`에 수집 단계 추가
4. 기존 파일 수정 **최소화**

### 새 분석 모듈

1. `src/analyzer/new-analysis.ts` 생성
2. `src/cli/analyze.ts`에 분석 단계 추가
3. 필요 시 `src/domain/`에 새 Zod 스키마 추가

### 새 API 엔드포인트

1. `app/api/[resource]/route.ts` 생성
2. service 함수 호출만 — SQL 직접 작성 금지
3. 에러 처리 패턴: `try/catch → NextResponse.json({ error }, { status: 500 })`

### 새 UI 컴포넌트

1. `app/_shared/ui/new-component.tsx` 생성
2. CSS는 `globals.css`에 해당 섹션 추가 (BEM 네이밍)
3. `"use client"` 지시문 필수 (React 19)

## 환경 요구사항

- **Node.js**: 20+
- **pnpm**: 9+
- **macOS**: launchd 스케줄러 사용 시
- **DB**: 자동 생성 (`data/aerofix.db`)
