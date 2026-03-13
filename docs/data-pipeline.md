# AeroFix — 데이터 파이프라인 & 수집 전략

## 전략 결정: Batch Local Download

실시간 연동 대비 **가용성·비용·법적 리스크·장애 격리** 모든 면에서 배치가 우월.

| 항목 | 실시간 | 배치 |
|------|--------|------|
| 가용성 | 외부 API 종속 | 로컬 DB, API 다운 시에도 서비스 유지 |
| 비용 | rate limit 초과 → 유료 | 무료 범위 내 완전 운영 |
| 법적 | 과도한 호출 → TOS 위반 | 공개 CSV 재배포 = 합법 |
| 장애 격리 | 외부 장애 = 내 서비스 중단 | 마지막 성공 데이터로 계속 |

> OpenSky는 2024.9월 약 3주간 완전 다운 전례. 실시간 의존 시 서비스 자체가 죽는다.

---

## 데이터 소스 (4개, 전부 무료)

| # | 소스 | 제공 정보 | 갱신 주기 | 수집 방법 |
|---|------|----------|----------|----------|
| ❶ | FAA Registry | 기체·엔진·소유자 전체 DB | 월 1회 | ZIP 벌크 다운로드 |
| ❷ | OpenSky ADS-B | 위치, 비행횟수, 파크드 탐지 | 10초 (API) | 주 1회 배치 쿼리 |
| ❸ | FAA SDR | 엔진별 결함 빈도 → 수요 신호 | 분기 | CSV 다운로드 |
| ❹ | FAA AD | 강제 정비 지시 → 수요 긴급도 | 비정기 | DRS API 또는 CSV |

## 파이프라인 흐름

```
[배치 수집]                           [분석]
FAA Registry → SQLite aircraft        detectParkedAircraft()
OpenSky     → SQLite weekly_snapshot  analyzeAllTrends()
FAA SDR     → SQLite sdr_defect       scoreLeads()
FAA AD      → 메모리                   → SQLite hot_lead

[주기]
├── FAA Registry: 7일
├── OpenSky:      7일
├── SDR:          30일
└── AD:           30일
```

## 실행 방법

```bash
# 1회 전체 수집 + 분석
pnpm sync

# 개별 소스 수집
pnpm collect -- --faa        # FAA Registry만
pnpm collect -- --opensky    # OpenSky만
pnpm collect -- --sdr        # SDR만

# 분석만 (수집 없이)
pnpm analyze

# 데몬 (주 1회 자동)
pnpm scheduler

# 커스텀 간격
pnpm scheduler -- --interval 3600  # 1시간마다
```

## macOS 자동 실행 (launchd)

```bash
# 설치
cp scripts/com.aerofix.sync.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/com.aerofix.sync.plist

# 제거
launchctl unload ~/Library/LaunchAgents/com.aerofix.sync.plist

# 로그
tail -f /tmp/aerofix-sync.log
```

스케줄: **매주 일요일 03:00 AM** 자동 실행.

## Fallback 설계

```
if (수집 실패) {
  → 마지막 성공 데이터로 서비스 지속
  → 관리자 알림 (Slack/Email — 미구현, Phase 1)
  → 다음 주기에 자동 재시도
}
```

---

## 수집 실적 (2026-03-13 기준)

| 소스 | 건수 | 비고 |
|------|------|------|
| FAA Registry | **242,901건** | 전체 미국 등록 항공기 |
| CFM56-7B 필터 | **1,221대** | 타깃 엔진 |
| OpenSky 스냅샷 | **1,221건** | 무인증 제한 (state 0) |
| 파이프라인 시간 | **65.1초** | |

## SQLite 스키마

```sql
-- 핵심 테이블
aircraft        (n_number PK, engine_type, status, owner_name, ...)
weekly_snapshot  (n_number + snapshot_date PK, flight_count, last_lat, ...)
sdr_defect      (id PK, engine_type, report_date, description)
hot_lead        (n_number PK, is_hot_lead, reasons JSON)
```

## 어댑터 인터페이스

```typescript
interface AdsBAdapter {
  name: string;
  fetchStates(icao24List: string[]): Promise<AdsBState[]>;
}

// 구현체
class OpenSkyAdapter implements AdsBAdapter { ... }
// 확장: class AdsbExchangeAdapter implements AdsBAdapter { ... }
```

새 데이터 소스 추가 시 `AdsBAdapter` 구현체만 추가. 기존 코드 수정 **0줄**.
