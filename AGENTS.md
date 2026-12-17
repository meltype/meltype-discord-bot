# AGENTS.md

## 方針

- Make code as stupid as possible
- Single Responsibility Principle

## 実行環境

bluebell (NixOS) が dotfiles の flake から `nixosModules.default` (`nix/module.nix`) を読み込んで動かす。

### ホスト

```
/var/lib/meltype-discord-bot/versions/   root が書き、コンテナに /versions として読み取り専用でマウントする
├── bot     -> bot@<SHA>      bot 本体 (このリポジトリの main の packages.default)
├── main    -> main@<SHA>     Meltype の main の meltype-devtools
├── release -> v<版>@<SHA>    Meltype の最新のリリースの meltype-devtools。パッケージを含まないリリースのあいだは無い
└── <ラベル>@<SHA> -> /nix/store/...   nix build の out-link (GC root)
```

| systemd の unit | 担当 |
|---|---|
| `meltype-discord-bot-update-versions.service` (timer で 10 分おき、root) | `update-versions.sh`。`versions/` を書く唯一のもの。`bot` が変わったら下のコンテナの unit を再起動する |
| `podman-meltype-discord-bot.service` | コンテナ。`DISCORD_TOKEN` は dotfiles の agenix の secret (`environmentFile`) から渡す |

### コンテナ

- イメージは中身がほぼ空 (`dockerTools.streamLayeredImage`)。実行するもの (bun・bot・DevTools・Mozc・llama-server・モデル) はすべて、ホストの `/nix/store` を読み取り専用でマウントしたものから使う。
- ルートは読み取り専用で、書けるのは tmpfs の `/tmp` (`HOME`。mozc_server が `~/.mozc` に書く) だけ。
- プロセス: `/versions/bot/bin/meltype-discord-bot` (bun `src/main.ts`) が、コマンドごとに `/versions/{main,release}/bin/meltype-devtools` を起動し、DevTools が mozc_server と llama-server を起動する。

### 変更の反映

| 変えたもの | 反映 |
|---|---|
| `src/`・`package.json`・`bun.lock`・`nix/package.nix` | main に push すれば、`update-versions.sh` が 10 分以内にビルドしてコンテナを再起動する |
| `nix/module.nix`・`update-versions.sh`・`flake.nix` の `update-versions`・`nixosModules` | dotfiles の `nixos/flake.lock` の `meltype-discord-bot` を更新して、NixOS をデプロイする |
| Meltype の main | Meltype の `nix.yml` が Cachix の meltype に置いた後、`update-versions.sh` が取る |
