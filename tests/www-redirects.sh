#!/bin/sh
set -eu
for scheme in http https; do
  for path in / '/friends/?card=%23020&from=www'; do
    url="$scheme://www.goblincwl.site$path"
    actual=$(curl --noproxy '*' -sS --max-time 20 -o /dev/null -w '%{http_code} %{redirect_url}' "$url")
    expected="301 https://goblincwl.site$path"
    [ "$actual" = "$expected" ] || { echo "$url: $actual" >&2; exit 1; }
    result=$(curl --noproxy '*' -sSL --max-redirs 1 --max-time 20 -o /dev/null -w '%{http_code} %{num_redirects} %{url_effective}' "$url")
    [ "$result" = "200 1 https://goblincwl.site$path" ] || { echo "$url: $result" >&2; exit 1; }
    echo "$url -> $result"
  done
done
