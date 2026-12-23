# 작업지시서 01: 사용자 컴퓨터에 데모 설치·실행

- 작성: Claude(CODER), 2026-12-23
- 수행: Antigravity(사용자 컴퓨터의 IDE 에이전트)
- 목적: 사용자가 아무것도 입력하지 않고 브라우저에서 데모를 볼 수 있게 한다.
- 원칙: 아래 작업을 사용자에게 시키지 않는다. 사용자에게는 결과만 알린다.

## 1. 코드 받기

위치: `/home/antigravity/waste-dispatch-demo`

```
cd /home/antigravity/waste-dispatch-demo
git status --short
git fetch origin claude/youthful-volta-szbs1e
```

- `git status --short`에 아무것도 없으면:
  ```
  git switch claude/youthful-volta-szbs1e
  git merge --ff-only origin/claude/youthful-volta-szbs1e
  ```
- 저장하지 않은 변경이 있거나 위 명령이 실패하면 그 폴더는 건드리지 않는다. 옆에 따로 받는다:
  ```
  git worktree add --detach ../waste-dispatch-demo-run origin/claude/youthful-volta-szbs1e
  cd ../waste-dispatch-demo-run
  ```

## 2. Node.js 확인

`node -v`가 22.13 이상이어야 한다. 낮거나 없으면 이미 쓰는 버전 관리 도구(nvm, fnm 등)로 22를 설치하고 이 작업에만 적용한다. 시스템 전체의 기본 버전은 바꾸지 않는다.

## 3. 설치와 실행

```
scripts/local-demo.sh start
```

설치, 빈 포트 찾기(3000부터), 실행, 주소 확인, 브라우저 열기를 한 번에 한다. 터미널을 닫아도 계속 켜져 있다. `켜졌습니다: http://localhost:포트/demo`가 나오면 성공이다.

브라우저가 자동으로 열리지 않으면 IDE의 브라우저 기능으로 그 주소를 연다. WSL에서 켰는데 Windows 브라우저가 `localhost`로 접속하지 못하면 `hostname -I`의 첫 주소를 쓰지 말고 5번에 상황을 적는다. 다른 주소로 열면 개발 서버가 일부 요청을 막는다.

## 4. 화면 확인

브라우저에서 직접 눌러 확인한다.

1. 세 칸에서 각각 `A건설(가상)`, `기사 01`, `관리자 01`을 고른다. 칸마다 다른 계정 이름이 보여야 한다.
2. 가운데 칸의 `변경 보내기`를 누른다. 세 칸의 '저장된 변경' 숫자가 함께 올라가야 한다.
3. 페이지를 새로고침하면 칸이 계정 선택 화면으로 돌아간다. 정상이다.

확인이 끝나면 브라우저 창과 서버를 켜 둔다. 시연 보드는 한 창에만 띄운다.

## 5. 결과 보고

Supermemory `waste-dispatch-demo` 스페이스에 올린다. 토큰, 이메일, 실제 이름은 적지 않는다.

- 성공 여부, 접속 주소, 실행한 커밋(`git rev-parse HEAD`)
- 운영체제와 WSL 여부, `node -v`, 브라우저 종류
- 4번 항목별 결과
- 실패했다면 오류 문구와 `.data/demo.log`의 마지막 30줄

코드를 고치지 않는다. 문제가 있으면 보고만 하고 CODER가 고친다.

## 끄거나 다시 켤 때

```
scripts/local-demo.sh stop
scripts/local-demo.sh start
```
