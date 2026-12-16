# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Meltype Contributors
#
# main と最新のリリース (pre-release を除く) の meltype-devtools を Cachix の meltype から取り、bot の版のディレクトリ ($1) に置く。
#   $1/<ラベル>@<SHA>  nix build の out-link (GC root)。ラベルは main かリリースのタグ
#   $1/main・$1/release  それぞれの <ラベル>@<SHA> への相対 symlink。bot はこれを読む (src/devtools.ts の readVersion)
# --max-jobs 0 で、Cachix に無ければビルドせずに失敗する (bluebell の RAM では Mozc の Bazel のビルドが OOM になる)。
# Cachix に置くのは main への push の nix.yml なので、push の直後は失敗し、次の実行で置ける。失敗した版は前の版のまま残す。

dir=$1
api=https://api.github.com/repos/meltype/Meltype
flake=github:meltype/Meltype

sha_of() {
  curl -fsSL -H 'Accept: application/vnd.github.sha' "$api/commits/$1"
}

# place <名前> <ラベル> <SHA>
place() {
  local link="$2@$3"
  if [ "$(readlink "$dir/$1" || true)" = "$link" ]; then return 0; fi
  nix build --max-jobs 0 --out-link "$dir/$link" "$flake/$3#meltype-devtools"
  ln -sfn "$link" "$dir/$1.new"
  mv -T "$dir/$1.new" "$dir/$1"
  echo "$1: $link"
}

main_sha=$(sha_of main)
place main main "$main_sha"

tag=$(curl -fsSL "$api/releases/latest" | jq -er .tag_name)
release_sha=$(sha_of "$tag")
# meltype-devtools のパッケージを含まないリリース (パッケージを足す前のリリース。flake.nix も無いことがある) は打てない。
# 前のリリースの版を残さず、bot に「未対応」と出させる。200・404 以外 (API の失敗) は、どちらとも決めずに失敗にする
status=$(curl -sS -o /dev/null -w '%{http_code}' "$api/contents/nix/meltype-devtools/package.nix?ref=$release_sha")
case $status in
200) place release "$tag" "$release_sha" ;;
404)
  echo "release: $tag は meltype-devtools を含まないので置きません"
  rm -f "$dir/release"
  ;;
*)
  echo "release: $tag に meltype-devtools があるか確かめられませんでした (HTTP $status)" >&2
  exit 1
  ;;
esac

# main・release から指していない out-link を消す (GC root から外す)
keep=$(readlink "$dir/main" || true; readlink "$dir/release" || true)
for path in "$dir"/*@*; do
  if [ -e "$path" ] || [ -L "$path" ]; then
    if ! grep -qxF "$(basename "$path")" <<<"$keep"; then rm -f "${path:?}"; fi
  fi
done
