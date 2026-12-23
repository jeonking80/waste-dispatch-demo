#!/usr/bin/env bash
# 사용자 컴퓨터에서 데모를 설치하고 켠다.  사용법: scripts/local-demo.sh [start|stop|status]
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .data
PID_FILE=.data/demo.pid URL_FILE=.data/demo.url LOG=.data/demo.log

# 저장된 번호가 이 폴더에서 켠 프로세스일 때만 실행 중으로 본다.
running() {
  [ -f "$PID_FILE" ] && [ "$(readlink "/proc/$(cat "$PID_FILE")/cwd" 2>/dev/null)" = "$(pwd -P)" ]
}
answers() { [ "$(curl -s -o /dev/null -m 20 -w '%{http_code}' "$1")" = 200 ]; }

open_browser() {
  if command -v wslview >/dev/null; then wslview "$1"
  elif command -v powershell.exe >/dev/null; then powershell.exe -NoProfile -Command "Start-Process '$1'"
  elif [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && command -v xdg-open >/dev/null; then xdg-open "$1"
  else return 1; fi >/dev/null 2>&1
}

start() {
  if running; then echo "이미 켜져 있습니다: $(cat "$URL_FILE")"; open_browser "$(cat "$URL_FILE")" || true; return; fi
  node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' 2>/dev/null ||
    { echo "Node.js 22.13 이상이 필요합니다. 현재: $(node -v 2>/dev/null || echo 없음)"; exit 1; }
  npm ci --no-fund --no-audit

  local port
  port=$(node -e '
    const net = require("node:net");
    const tryPort = (p) => { const s = net.createServer();
      s.once("error", () => tryPort(p + 1)); s.listen(p, () => s.close(() => console.log(p))); };
    tryPort(3000);')
  local url="http://localhost:$port/demo"
  setsid nohup node node_modules/next/dist/bin/next dev -p "$port" >"$LOG" 2>&1 </dev/null &
  echo $! >"$PID_FILE"
  echo "$url" >"$URL_FILE"

  for _ in $(seq 1 60); do
    if answers "$url"; then
      for path in / /admin /pane/1/login /api/demo/stats; do
        answers "http://localhost:$port$path" || { echo "응답하지 않는 주소: $path"; tail -20 "$LOG"; exit 1; }
      done
      echo "켜졌습니다: $url"
      open_browser "$url" || echo "브라우저를 자동으로 열지 못했습니다."
      return
    fi
    running || break
    sleep 1
  done
  echo "켜지지 않았습니다. 기록:"; tail -30 "$LOG"; exit 1
}

stop() {
  if running; then kill -- "-$(cat "$PID_FILE")"; echo "껐습니다."; else echo "켜져 있지 않습니다."; fi
  rm -f "$PID_FILE" "$URL_FILE"
}

case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  status) if running; then echo "켜져 있습니다: $(cat "$URL_FILE")"; else echo "켜져 있지 않습니다."; fi ;;
  *) echo "사용법: $0 [start|stop|status]"; exit 2 ;;
esac
