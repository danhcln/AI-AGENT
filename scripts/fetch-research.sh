#!/bin/sh
# Tải lại repo nguồn tham khảo vào research/<tên> đúng commit đã nghiên cứu (docs/01).
# Dùng: sh scripts/fetch-research.sh [ai-ceo-framework|agency-agents|paperclip|my-virtual-office|agent-office|hermes-virtual-office|all]
# Mặc định: ai-ceo-framework và agency-agents (hai repo thật sự được tái sử dụng).
set -eu
cd "$(dirname "$0")/.."
mkdir -p research

fetch() { # name url commit
  dir="research/$1"
  if [ -d "$dir/.git" ] && [ "$(git -C "$dir" rev-parse HEAD 2>/dev/null)" = "$3" ]; then
    echo "$1: đã có ($3)"; return
  fi
  if [ -e "$dir" ]; then
    echo "$1: $dir đã tồn tại nhưng không đúng commit, bỏ qua để không xóa nhầm"; return
  fi
  mkdir -p "$dir"
  git -C "$dir" init -q
  git -C "$dir" remote add origin "$2"
  git -C "$dir" fetch -q --depth 1 origin "$3"
  git -C "$dir" checkout -q FETCH_HEAD
  echo "$1: xong ($3)"
}

want="${1:-default}"
run() { case "$want" in all|"$1") fetch "$@" ;; default) case "$1" in ai-ceo-framework|agency-agents) fetch "$@" ;; esac ;; esac; }
run ai-ceo-framework  https://github.com/JOINCLASS/ai-ceo-framework.git   f8c32d3601e44741ab8a1e5d2c7585c3d2496042
run agency-agents     https://github.com/msitarzewski/agency-agents.git   dca2ec4dfad654e7e0b355786aa79566ecdeb7d1
run paperclip         https://github.com/paperclipai/paperclip.git        d5be71cd47ba12480da84d60c89a0e211f85868f
run my-virtual-office https://github.com/eliautobot/my-virtual-office.git 247e6b8d2efcb058c01211f453fb5285f8cdce66
run agent-office          https://github.com/Munizada/agent-office.git            228080bc0a8786b19e3eceebf416e2ceb02b3a16
run hermes-virtual-office https://github.com/JuniorXcoder/hermes-virtual-office.git 1d23350d7df734b551bea52167d02aeaf23158e2
