# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Meltype Contributors
{
  description = "Meltype の Discord bot";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { self, nixpkgs }:
    let
      inherit (nixpkgs) lib;
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      forAllSystems = f: lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      packages = forAllSystems (pkgs: {
        default = pkgs.callPackage ./nix/package.nix { };
        update-versions = pkgs.writeShellApplication {
          name = "meltype-discord-bot-update-versions";
          runtimeInputs = with pkgs; [
            curl
            jq
            nix
            gnugrep
            coreutils
          ];
          runtimeEnv.system = pkgs.stdenv.hostPlatform.system;
          text = builtins.readFile ./update-versions.sh;
        };
      });

      nixosModules.default = import ./nix/module.nix self;

      formatter = forAllSystems (pkgs: pkgs.nixfmt-tree);
    };
}
