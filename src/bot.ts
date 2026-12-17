// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors
//
// Discord との入出力。コマンドを受けて Runner で打ち、結果を返す。

import {
  type ChatInputCommandInteraction,
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
} from "discord.js";
import { ChannelLimiter } from "./channel-limit.ts";
import { commands, keysOf, lastKeyOf, reproRequestOf } from "./commands.ts";
import { formatCa, formatExplain, formatJht, formatRepro } from "./format.ts";
import { RateLimiter } from "./rate-limit.ts";
import type { Runner } from "./runner.ts";
import { errorMessage, PrintableError } from "./utils.ts";

// Discord のメッセージの上限。超える結果は出さない (ファイルで送るとスパムに使える)
const MaxMessage = 2000;

const rateLimiter = new RateLimiter();
const channelLimiter = new ChannelLimiter();

async function respond(
  runner: Runner,
  interaction: ChatInputCommandInteraction,
): Promise<string> {
  switch (interaction.commandName) {
    case "repro": {
      const request = reproRequestOf(interaction, lastKeyOf(interaction));
      const { runs, releaseMissing } = await runner.repro(request);
      return formatRepro(request, runs, releaseMissing);
    }
    case "ca": {
      const request = reproRequestOf(interaction, "space");
      const { runs, releaseMissing } = await runner.repro(request);
      return formatCa(request, runs, releaseMissing);
    }
    case "explain": {
      const keys = keysOf(interaction);
      const { version, result } = await runner.explain(keys);
      return formatExplain(keys, version, result);
    }
    case "jht": {
      const { version, result } = await runner.jht(
        interaction.options.getString("text", true),
      );
      return formatJht(version, result);
    }
    default:
      throw new Error(`知らないコマンドです: ${interaction.commandName}`);
  }
}

/** Discord にログインし、コマンドを受け付ける。 */
export async function startBot(token: string, runner: Runner) {
  const client = new Client({
    intents: [GatewayIntentBits.Guilds],
    // 打った文・学習させた語に @everyone などが含まれても、通知を出さない
    allowedMentions: { parse: [] },
  });

  client.once(Events.ClientReady, async (c) => {
    await c.application.commands.set(
      commands.map((command) => command.toJSON()),
    );
    console.log(`${c.user.tag} でログインし、コマンドを登録しました`);
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand()) return;
    const isChannelAllowed = channelLimiter.ask(interaction);
    if (!isChannelAllowed.allowed) {
      return await interaction.reply({
        content: isChannelAllowed.message,
        flags: MessageFlags.Ephemeral,
      });
    }

    if (!rateLimiter.take()) {
      return await interaction.reply({
        content: "⚠️ 混んでいます。少し待ってから試してください。",
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();
    let content: string;
    try {
      content = await respond(runner, interaction);
      if (content.length > MaxMessage)
        throw new PrintableError("結果が長すぎて表示できません。");
    } catch (error) {
      if (!(error instanceof PrintableError)) console.error(error);
      content = errorMessage(error);
    }
    await interaction.editReply({ content });
  });

  await client.login(token);
}
