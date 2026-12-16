# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Meltype Contributors
#
# bot を podman のコンテナで動かし、版 (meltype-devtools) を systemd の timer で更新する。
# 版はホストの /nix/store にあるので、コンテナには /nix/store と版のディレクトリを読み取り専用でマウントする。
self:
{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.services.meltype-discord-bot;
  packages = self.packages.${pkgs.stdenv.hostPlatform.system};
  versionsDir = "/var/lib/meltype-discord-bot/versions";
in
{
  options.services.meltype-discord-bot = {
    enable = lib.mkEnableOption "Meltype の Discord bot";
    environmentFile = lib.mkOption {
      type = lib.types.path;
      description = "DISCORD_TOKEN=<bot の token> を書いたファイル";
    };
  };

  config = lib.mkIf cfg.enable {
    # update-versions.sh が meltype-devtools を Cachix の meltype から取る
    nix.settings = {
      extra-substituters = [ "https://meltype.cachix.org" ];
      extra-trusted-public-keys = [
        "meltype.cachix.org-1:6ebYVEN5YbzCI65/He8QbjiSzZPI7tkwni3E3kky9ao="
      ];
    };

    virtualisation.oci-containers.containers.meltype-discord-bot = {
      image = "meltype-discord-bot:latest";
      imageStream = pkgs.dockerTools.streamLayeredImage {
        name = "meltype-discord-bot";
        tag = "latest";
        config = {
          Cmd = [ (lib.getExe packages.default) ];
          # mozc_server は $HOME/.mozc に書く。nixpkgs の Node.js は OpenSSL の既定の CA 証明書を読むので、SSL_CERT_FILE で渡す
          Env = [
            "HOME=/tmp"
            "SSL_CERT_FILE=${pkgs.cacert}/etc/ssl/certs/ca-bundle.crt"
            "MELTYPE_VERSIONS=/versions"
          ];
        };
      };
      volumes = [
        "/nix/store:/nix/store:ro"
        "${versionsDir}:/versions:ro"
      ];
      environmentFiles = [ cfg.environmentFile ];
      user = "65534:65534";
      # DevTools は 1 件ずつ実行する (src/devtools.ts) ので、Mozc と llama-server が 1 組動く分のメモリで足りる
      extraOptions = [
        "--read-only"
        "--tmpfs=/tmp"
        "--memory=4g"
        "--pids-limit=512"
        "--cap-drop=all"
        "--security-opt=no-new-privileges"
      ];
    };

    systemd.tmpfiles.rules = [ "d ${versionsDir} 0755 root root -" ];

    systemd.services.meltype-discord-bot-update-versions = {
      description = "Meltype の Discord bot の版の更新";
      wants = [ "network-online.target" ];
      after = [ "network-online.target" ];
      serviceConfig = {
        Type = "oneshot";
        ExecStart = "${lib.getExe packages.update-versions} ${versionsDir}";
      };
    };
    systemd.timers.meltype-discord-bot-update-versions = {
      wantedBy = [ "timers.target" ];
      timerConfig = {
        OnBootSec = "1min";
        OnUnitActiveSec = "10min";
      };
    };
  };
}
