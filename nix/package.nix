# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Meltype Contributors
#
# Bun が src/*.ts をそのまま実行する (ビルドしない)。node_modules は bun install の結果を fixed-output derivation にする。
# node_modules は typescript (valibot の optional な peer dependency) の OS・CPU ごとのバイナリを含むので、outputHash は x86_64-linux のもの。
# bun.lock を変えたら outputHash を作り直す:
#   nix build .#default 2>&1 | grep got:
{
  lib,
  stdenvNoCC,
  bun,
  coreutils,
  makeWrapper,
}:
let
  version = "0.1.0";
  src = lib.fileset.toSource {
    root = ../.;
    fileset = lib.fileset.unions [
      ../package.json
      ../bun.lock
      ../src
    ];
  };
  node_modules = stdenvNoCC.mkDerivation {
    pname = "meltype-discord-bot-node-modules";
    inherit version src;
    nativeBuildInputs = [ bun ];
    dontConfigure = true;
    buildPhase = ''
      export HOME=$TMPDIR
      bun install --frozen-lockfile --production --no-progress
    '';
    installPhase = "cp -r node_modules $out";
    dontFixup = true;
    impureEnvVars = lib.fetchers.proxyImpureEnvVars;
    outputHashMode = "recursive";
    outputHashAlgo = "sha256";
    outputHash = "sha256-7ln+f1BhcEaRNYxYX/aLmPvifY03516DP02vucqan2I=";
  };
in
stdenvNoCC.mkDerivation {
  pname = "meltype-discord-bot";
  inherit version src;

  nativeBuildInputs = [ makeWrapper ];
  dontConfigure = true;
  dontBuild = true;
  installPhase = ''
    runHook preInstall
    mkdir -p $out/lib/meltype-discord-bot $out/bin
    cp -r package.json src $out/lib/meltype-discord-bot/
    ln -s ${node_modules} $out/lib/meltype-discord-bot/node_modules
    makeWrapper ${lib.getExe bun} $out/bin/meltype-discord-bot \
      --add-flags $out/lib/meltype-discord-bot/src/main.ts \
      --prefix PATH : ${lib.makeBinPath [ coreutils ]}
    runHook postInstall
  '';

  meta = {
    description = "Meltype の Discord bot";
    license = lib.licenses.gpl3Plus;
    mainProgram = "meltype-discord-bot";
  };
}
