# meltype-discord-bot

[Meltype](https://github.com/meltype/Meltype) の Discord サーバーで、誤変換の再現 (`/repro`・`/ca`)・判定理由 (`/explain`)・変換テスト (`/jht`) の結果をその場で返す bot です。コマンドの意味は Meltype の GitHub の bot の同じ名前のコマンドと同じです。

GitHub の bot は Actions で毎回 Meltype をビルドするので、結果まで数分かかります。この bot は、ビルド済みの main と最新のリリースの `meltype-devtools` (Meltype の flake のパッケージ) をサーバーに置いておき、コマンドを受けたらその場で打ちます。

## 構成

- `src/`: bot 本体。Node.js が `.ts` のまま実行します。
- `update-versions.sh`: main と最新のリリースの `meltype-devtools` を Cachix の meltype から取ってきて置きます。サーバーではビルドしません。
- `nix/module.nix`: NixOS module。bot を podman のコンテナで動かし、`update-versions.sh` を 10 分おきに実行します。

メンテナー用のコマンド (`/repro <SHA>`・`/test`・`/pack`) と `/release` は扱いません。Pull Request のコードをサーバーで動かすことになるためです。

## 開発

```bash
npm ci
npm run check   # フォーマット・型検査・テスト
npm run format
```

`package-lock.json` を変えたら、`nix/package.nix` の `npmDepsHash` を作り直します (コマンドはそのファイルの先頭)。

## デプロイ

NixOS の設定で flake の `nixosModules.default` を読み込み、有効にします。

```nix
services.meltype-discord-bot = {
  enable = true;
  environmentFile = "/run/agenix/meltype-discord-bot"; # DISCORD_TOKEN=<bot の token>
};
```

Discord の application では、bot を `applications.commands` と `bot` の scope でサーバーに招待します。必要な権限は、メッセージの送信とファイルの添付だけです。
