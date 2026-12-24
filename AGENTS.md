# AGENTS.md

## 方針

- Make code as stupid as possible
- Single Responsibility Principle

## 実行環境

bluebell (NixOS) が dotfiles の flake から `nixosModules.default` (`nix/module.nix`) を読み込んで動かす。

### ホスト

```
bluebell
├── systemd
│   ├── meltype-discord-bot-update-versions.timer     起動の 1 分後と、その後 10 分おき
│   │   └── meltype-discord-bot-update-versions.service
│   │         root。update-versions.sh を実行する。versions/ を書く唯一の unit
│   │         bot の symlink が変わったら、podman-meltype-discord-bot.service を再起動する
│   └── podman-meltype-discord-bot.service             下のコンテナ
├── /run/agenix/meltype-discord-bot    DISCORD_TOKEN=… (dotfiles の agenix の secret。environmentFile でコンテナに渡す)
└── /var/lib/meltype-discord-bot/versions/
    ├── bot     -> bot@<SHA>          bot 本体 (このリポジトリの main の packages.default)
    ├── main    -> main@<SHA>         Meltype の main の meltype-devtools
    ├── release -> v<版>@<SHA>        Meltype の最新のリリースの meltype-devtools。パッケージを含まないリリースのあいだは無い
    └── <ラベル>@<SHA> -> /nix/store/…  nix build の out-link (GC root)。どの symlink からも指されなくなったら消す
```

### コンテナ

```
/                  読み取り専用。イメージ (dockerTools.streamLayeredImage) は中身がほぼ空
├── nix/store/     ホストの /nix/store (読み取り専用)。bun・bot・DevTools・Mozc・llama-server・モデルはすべてここから使う
├── versions/      ホストの versions/ (読み取り専用)。MELTYPE_VERSIONS
│   ├── bot/bin/meltype-discord-bot     Cmd
│   ├── main/bin/meltype-devtools
│   └── release/bin/meltype-devtools
└── tmp/           tmpfs。HOME。mozc_server が ~/.mozc に書く。書けるのはここだけ
```

```
catatonit (podman の --init)
└── meltype-discord-bot (bun src/main.ts。uid 65534)
    └── timeout → meltype-devtools (コマンドごとに起動する。/repro・/ca は main と release のそれぞれで)
        ├── mozc_server
        └── llama-server (Zenzai)
```

### 変更の反映

| 変えたもの | 反映 |
|---|---|
| `src/`・`package.json`・`bun.lock`・`nix/package.nix` | main に push すれば、`update-versions.sh` が 10 分以内にビルドしてコンテナを再起動する |
| `nix/module.nix`・`update-versions.sh`・`flake.nix` の `update-versions`・`nixosModules` | dotfiles の `nixos/flake.lock` の `meltype-discord-bot` を更新して、NixOS をデプロイする |
| Meltype の main | Meltype の `nix.yml` が Cachix の meltype に置いた後、`update-versions.sh` が取る |
