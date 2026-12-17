// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors

import type { ChatInputCommandInteraction } from "discord.js";

const ChannelName = "変換テストチャンネル";

export class ChannelLimiter {
  public ask(
    interaction: ChatInputCommandInteraction,
  ): { allowed: true } | { allowed: false; message: string } {
    const channel = interaction.channel;
    const ok =
      channel !== null && "name" in channel && channel.name === ChannelName;
    if (ok) return { allowed: true };
    return {
      allowed: false,
      message: `⚠️ このコマンドは #${ChannelName} で使ってください。`,
    };
  }
}
