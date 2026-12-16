# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Meltype Contributors
#
# Node.js が src/*.ts をそのまま実行する (ビルドしない)。npmDepsHash は package-lock.json を変えたら作り直す:
#   nix build .#default 2>&1 | grep got:
{
  lib,
  buildNpmPackage,
  nodejs_24,
  makeWrapper,
}:
buildNpmPackage {
  pname = "meltype-discord-bot";
  version = "0.1.0";

  src = lib.fileset.toSource {
    root = ../.;
    fileset = lib.fileset.unions [
      ../package.json
      ../package-lock.json
      ../src
    ];
  };

  nodejs = nodejs_24;
  npmDepsHash = "sha256-Wv8bkbnzpIBMwKIWRRQTAkOLtE3fhHa9wPWY30rQ4is=";
  dontNpmBuild = true;
  # 開発用の依存 (biome) を入れない。typescript は valibot の optional な peer dependency なので、--omit=peer でも残る
  npmFlags = [ "--omit=dev" ];

  nativeBuildInputs = [ makeWrapper ];
  installPhase = ''
    runHook preInstall
    mkdir -p $out/lib/meltype-discord-bot $out/bin
    cp -r package.json node_modules src $out/lib/meltype-discord-bot/
    makeWrapper ${lib.getExe nodejs_24} $out/bin/meltype-discord-bot \
      --add-flags $out/lib/meltype-discord-bot/src/main.ts
    runHook postInstall
  '';

  meta = {
    description = "Meltype の Discord bot";
    license = lib.licenses.gpl3Plus;
    mainProgram = "meltype-discord-bot";
  };
}
