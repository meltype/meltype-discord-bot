# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Meltype Contributors
#
# bot を podman のコンテナで動かし、bot 本体と版 (meltype-devtools) を systemd の timer (update-versions.sh) で更新する。
# どちらもホストの /nix/store にあるので、コンテナには /nix/store と版のディレクトリを読み取り専用でマウントする。
# bot 本体を変えても NixOS のデプロイは要らない。要るのは、このファイルと update-versions.sh を変えたときだけ。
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
          Cmd = [ "/versions/bot/bin/meltype-discord-bot" ];
          # mozc_server は $HOME/.mozc に書く
          Env = [
            "HOME=/tmp"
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
      extraOptions = [
        "--read-only"
        "--tmpfs=/tmp"
        # 終了した llama-server などを回収する (bun は回収しないので、ゾンビが pids-limit まで溜まる)
        "--init"
        "--memory=4g"
        "--cpus=4"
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
        ExecStart = "${lib.getExe packages.update-versions} ${versionsDir} ${config.virtualisation.oci-containers.backend}-meltype-discord-bot.service";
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
