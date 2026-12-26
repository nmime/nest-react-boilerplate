#!/bin/sh
# Checks the edge of a running stack: deploy/docker/smoke.sh http://127.0.0.1:8080
set -eu
base=$1
failed=0

# expect <path> <status> [<pattern that must match a response header>...]
expect() {
  path=$1
  status=$2
  shift 2
  headers=$(curl --silent --show-error --max-time 10 --output /dev/null --dump-header - "$base$path" | tr -d '\r')
  for pattern in "^HTTP/1.1 $status" "$@"; do
    if ! echo "$headers" | grep -Eiq "$pattern"; then
      printf 'FAIL %s: nothing matches %s\n%s\n\n' "$path" "$pattern" "$headers"
      failed=1
    fi
  done
}

page='^content-type: text/html'
fresh='^cache-control: no-cache$'
nosniff='^x-content-type-options: nosniff$'
telegram="frame-ancestors 'self' https://web.telegram.org"

expect /live 200
expect / 200 "$page" "$fresh" "$nosniff" "$telegram"
expect /some/client/route 200 "$page" "$fresh" "$nosniff" "$telegram"
expect /admin 301 '^location: /admin/$'
expect /admin/users 200 "$page" "$fresh" "$nosniff" "frame-ancestors 'none'" '^x-frame-options: DENY$'
expect /assets/missing.js 404 "$nosniff"
expect /admin/assets/missing.js 404 "$nosniff"
expect /api/missing 404 '^content-type: application/problem\+json'

for page_path in / /admin/; do
  asset=$(curl --silent --fail "$base$page_path" | grep -oE '/(admin/)?assets/[^"]+\.js' | head -n 1)
  expect "$asset" 200 'cache-control: public, max-age=31536000, immutable' "$nosniff"
done

exit $failed
