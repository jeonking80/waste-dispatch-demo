# 건설폐기물 스마트 배차 데모

배출자, 기사, 관리자 사이의 실시간 상태 연동을 보여 주는 시연용 웹이다. 화면과 데이터는 모두 가상이다.

## 실행

Node.js 22.13 이상이 필요하다.

```
npm install
npm run dev
```

- 서비스 웹: http://localhost:3000
- 관리자: http://localhost:3000/admin
- 시연 보드: http://localhost:3000/demo

`npm run demo`는 설치부터 브라우저 열기까지 한 번에 한다. 터미널을 닫아도 켜져 있고, `npm run demo:stop`으로 끈다.

처음 켜면 샘플 주문 14건이 들어 있다. 시연 보드에서 시나리오 5개를 골라 시작할 수 있고, 진행 순서는 `docs/demo-guide.md`에 있다. 처음 상태로 되돌리려면 시연 보드의 '데이터 초기화'를 누른다.

데이터는 `.data/`에 저장된다. 서버는 한 번에 하나만 켤 수 있다. 두 번째 서버는 `DataDirInUseError`로 거부된다. WSL에서는 `/mnt/c`가 아닌 Linux 쪽 폴더에 저장소를 둔다. `/mnt/c`에서는 파일 잠금이 제대로 동작하는지 확인하지 않았다.

시연 모드를 끄려면 환경 변수 `DEMO_MODE=off`로 실행한다(`false`, `0`, `no`도 같다). 계정 선택, 시연 보드, 데모 API가 모두 막힌다.

## 검증

| 명령 | 내용 |
|---|---|
| `npm run verify` | 타입 검사, 린트, 단위·통합 시험, 비식별 검사 |
| `npm run verify:pg` | 서버형 PostgreSQL 시험. `TEST_DATABASE_URL`이 필요하다 |
| `npm run build && npm run e2e` | 브라우저 시험. 처음 한 번 `npx playwright install chromium`이 필요하다 |
| `npm run docs` | 상태 흐름, 권한표, 시연 순서 문서를 코드에서 다시 만든다. 문서가 코드와 다르면 `npm run verify`가 실패한다 |
| `npm run check:runtime` | 서버 재시작과 강제 종료 시험. 먼저 `npm run build`를 실행한다 |

서버형 PostgreSQL은 Docker로 준비할 수 있다. 시험은 임시 DB를 만들고 끝나면 지운다.

```
docker run --rm -d -p 5432:5432 -e POSTGRES_PASSWORD=wdd postgres:16
TEST_DATABASE_URL=postgres://postgres:wdd@localhost:5432/postgres npm run verify:pg
```

비식별 검사의 금지어는 `.privacy-denylist.txt`에 한 줄에 하나씩 적는다. 이 파일은 저장소에 올라가지 않는다.

## 문서

- `docs/demo-guide.md`: 시연 순서
- `docs/state-flow.md`: 상태 흐름
- `docs/permissions.md`: 권한표
- `docs/00_proposal.md`: 설계안
- `docs/01_milestones.md`: 단계별 계획
- `docs/02_m0_results.md`: M0 기술 검증 결과
- `docs/03_m1_results.md`: M1 결과와 다음 단계가 따라야 할 방식
- `docs/04_m2_results.md`: M2 결과와 중간 점검에서 볼 것
- `docs/05_m3_results.md`: M3 결과와 설계안에 없어서 정한 것
- `docs/06_m4_results.md`: M4 결과
- `docs/07_m5_results.md`: M5 결과와 금액 대조
- `docs/08_m6_results.md`: M6 결과와 완료 기준 확인
- `docs/09_m7_1_results.md`: M7-1 화면 고도화 결과
- `docs/10_m7_2_results.md`: M7-2 기술 동작 트레이스와 촬영 스튜디오 결과
- `docs/11_m8_results.md`: M8 도메인 정합성, 검증 보강, 시나리오 동기화 결과
- `docs/12_m9_results.md`: M9 정상 흐름 자동 정산 확정과 관리자 예외 전담 결과
- `docs/13_m10_results.md`: M10 정산 등록, 지급, 주문 종료의 상태와 용어 정비 결과
- `docs/work-orders/01_local_setup.md`: 사용자 컴퓨터에 설치하는 에이전트용 작업지시서
