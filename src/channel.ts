// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors

import type { ChatInputCommandInteraction } from "discord.js";

export const ChannelName = "変換テストチャンネル";

/** コマンドを、この名前のチャンネルでだけ受け付ける。 */
export function allowed(interaction: ChatInputCommandInteraction) {
  const channel = interaction.channel;
  return channel !== null && "name" in channel && channel.name === ChannelName;
}
