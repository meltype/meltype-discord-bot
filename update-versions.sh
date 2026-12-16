# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Meltype Contributors
#
# bot 本体 (この repo の main) と、main と最新のリリース (pre-release を除く) の meltype-devtools を、版のディレクトリ ($1) に置く。
# bot 本体が変わったら、bot のコンテナの unit ($2) を再起動する。
#   $1/<ラベル>@<SHA>  nix build の out-link (GC root)。ラベルは bot・main・リリースのタグ
#   $1/bot・$1/main・$1/release  それぞれの <ラベル>@<SHA> への相対 symlink。コンテナは bot を実行し、bot は main・release を読む (src/devtools.ts の readVersion)
# meltype-devtools は --max-jobs 0 で、Cachix の meltype に無ければビルドせずに失敗する (bluebell の RAM では Mozc の Bazel のビルドが OOM になる)。
# Cachix に置くのは main への push の nix.yml なので、push の直後は失敗し、次の実行で置ける。失敗した版は前の版のまま残す。

dir=$1
unit=$2
api=https://api.github.com/repos/meltype/Meltype
flake=github:meltype/Meltype

# sha_of <owner/repo> <ref>
sha_of() {
  curl -fsSL -H 'Accept: application/vnd.github.sha' "https://api.github.com/repos/$1/commits/$2"
}

# place <名前> <ラベル> <SHA> <installable> [nix build の引数…]
place() {
  local name=$1 link="$2@$3" installable=$4
  shift 4
  if [ "$(readlink "$dir/$name" || true)" = "$link" ]; then return 0; fi
  nix build "$@" --out-link "$dir/$link" "$installable"
  ln -sfn "$link" "$dir/$name.new"
  mv -T "$dir/$name.new" "$dir/$name"
  echo "$name: $link"
}

bot_before=$(readlink "$dir/bot" || true)
bot_sha=$(sha_of meltype/meltype-discord-bot main)
place bot bot "$bot_sha" "github:meltype/meltype-discord-bot/$bot_sha#default"
if [ "$(readlink "$dir/bot")" != "$bot_before" ]; then systemctl restart "$unit"; fi

main_sha=$(sha_of meltype/Meltype main)
place main main "$main_sha" "$flake/$main_sha#meltype-devtools" --max-jobs 0

tag=$(curl -fsSL "$api/releases/latest" | jq -er .tag_name)
release_sha=$(sha_of meltype/Meltype "$tag")
# meltype-devtools のパッケージを含まないリリース (パッケージを足す前のリリース。flake.nix も無いことがある) は打てない。
# 前のリリースの版を残さず、bot に「未対応」と出させる。200・404 以外 (API の失敗) は、どちらとも決めずに失敗にする
status=$(curl -sS -o /dev/null -w '%{http_code}' "$api/contents/nix/meltype-devtools/package.nix?ref=$release_sha")
case $status in
200) place release "$tag" "$release_sha" "$flake/$release_sha#meltype-devtools" --max-jobs 0 ;;
404)
  echo "release: $tag は meltype-devtools を含まないので置きません"
  rm -f "$dir/release"
  ;;
*)
  echo "release: $tag に meltype-devtools があるか確かめられませんでした (HTTP $status)" >&2
  exit 1
  ;;
esac

# bot・main・release から指していない out-link を消す (GC root から外す)
keep=$(readlink "$dir/bot" || true; readlink "$dir/main" || true; readlink "$dir/release" || true)
for path in "$dir"/*@*; do
  if [ -e "$path" ] || [ -L "$path" ]; then
    if ! grep -qxF "$(basename "$path")" <<<"$keep"; then rm -f "${path:?}"; fi
  fi
done
