#!/bin/sh
# Run against the deployed gateway or a local nginx using BASE_URL.
set -eu
base=${BASE_URL:-https://goblincwl.site}
for alias in /index /index.html; do
  for query in '' '?a=1&b=a%2Fb'; do
    actual=$(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' "$base$alias$query")
    expected="301 $base/$query"
    if [ "$actual" != "$expected" ]; then
      echo "$alias$query: expected $expected, got $actual" >&2
      exit 1
    fi
  done
done
for path in / '/?a=1' /friends/ /index.xml; do
  status=$(curl -sS -o /dev/null -w '%{http_code}' "$base$path")
  if [ "$status" != 200 ]; then
    echo "$path: expected 200, got $status" >&2
    exit 1
  fi
done
