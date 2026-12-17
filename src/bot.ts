// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors
//
// Discord との入出力。スラッシュコマンドを受けて Runner で打ち、結果を返す。
// コマンドの意味は Meltype の GitHub の bot (bots/github/meltype-bot.ts) の /repro・/ca・/explain・/jht と同じ。

import {
  type ChatInputCommandInteraction,
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import {
  formatCa,
  formatExplain,
  formatJht,
  formatRepro,
  lessonOf,
  versionName,
} from "./format.ts";
import { RateLimiter } from "./rate-limit.ts";
import { ChannelLimiter } from "./channel-limit.ts";
import { ReproLastKey, type ReproRequest, type Runner } from "./runner.ts";
import * as v from "valibot";
import { DEFAULT_ERROR_MESSAGE, PrintableError } from "./utils.ts";

// 上限は GitHub の bot と同じ
const MaxKeys = 300;
const MaxLessons = 5;
const MaxLessonText = 50;
const MaxContext = 200;
// Discord のメッセージの上限 (2000 文字) を超える結果は、ファイルで送る
const MaxMessage = 2000;

const isKeys = (text: string) => /^[\x20-\x7e]+$/.test(text);

const lessonOptions = Array.from(
  { length: MaxLessons },
  (_, i) => `learn${i + 1}`,
);

const rateLimiter = new RateLimiter();
const channelLimiter = new ChannelLimiter();

function withReproOptions(builder: SlashCommandBuilder) {
  builder.addStringOption((o) =>
    o
      .setName("keys")
      .setDescription("打ったキー (英字)")
      .setRequired(true)
      .setMaxLength(MaxKeys),
  );
  builder.addStringOption((o) =>
    o
      .setName("context")
      .setDescription(
        "入力欄のキャレットの前の文 (変換エンジンに文脈として渡る)",
      )
      .setMaxLength(MaxContext),
  );
  for (const name of lessonOptions)
    builder.addStringOption((o) =>
      o
        .setName(name)
        .setDescription(
          "先に別の入力欄で打って確定し、学習させる手順 (<打ったキー> → <確定した語>)",
        )
        .setMaxLength(MaxKeys + MaxLessonText + 3),
    );
  return builder;
}

const commands = [
  withReproOptions(
    new SlashCommandBuilder()
      .setName("repro")
      .setDescription(
        "main と最新リリースで、Mozc だけと Mozc + Zenzai で打つ",
      ),
  ).addStringOption((o) =>
    o
      .setName("last")
      .setDescription("最後に押すキー (既定: enter)")
      .addChoices(
        { name: "enter", value: "enter" },
        { name: "space", value: "space" },
        { name: "none", value: "none" },
      ),
  ),
  withReproOptions(
    new SlashCommandBuilder()
      .setName("ca")
      .setDescription("Space で変換して、文節の区切りと最初の文節の候補を出す"),
  ),
  new SlashCommandBuilder()
    .setName("explain")
    .setDescription("英数状態の検知での 1 文字ずつの判定理由")
    .addStringOption((o) =>
      o
        .setName("keys")
        .setDescription("打ったキー (英字)")
        .setRequired(true)
        .setMaxLength(MaxKeys),
    ),
  new SlashCommandBuilder()
    .setName("jht")
    .setDescription("考えられるローマ字打ちで変換テスト")
    .addStringOption((o) =>
      o
        .setName("text")
        .setDescription("出てほしい文。漢字を含むなら「文 / 読み」")
        .setRequired(true)
        .setMaxLength(MaxKeys),
    ),
];

function keysOption(interaction: ChatInputCommandInteraction) {
  const keys = interaction.options.getString("keys", true);
  if (!isKeys(keys))
    throw new PrintableError("`keys` には、打ったキーを英字で書いてください。");
  return keys;
}

function reproRequest(
  interaction: ChatInputCommandInteraction,
  last: ReproRequest["last"],
): ReproRequest {
  const keys = keysOption(interaction);
  const learn = lessonOptions
    .map((name) => interaction.options.getString(name))
    .filter((l): l is string => Boolean(l));
  for (const l of learn) {
    const lesson = lessonOf(l);
    if (!isKeys(lesson.keys) || lesson.word.length > MaxLessonText)
      throw new PrintableError(
        `\`learn\` には、打ったキーを英字で書き、確定した語は ${MaxLessonText} 文字までにしてください (例: \`niti → （日）\`)。`,
      );
  }
  return {
    keys,
    last,
    learn,
    context: interaction.options.getString("context") ?? "",
  };
}

async function respond(
  runner: Runner,
  interaction: ChatInputCommandInteraction,
): Promise<string> {
  switch (interaction.commandName) {
    case "repro": {
      const last = v.parse(
        ReproLastKey,
        interaction.options.getString("last") ?? "enter",
      );
      const request = reproRequest(interaction, last);
      const { runs, releaseMissing } = await runner.repro(request);
      return formatRepro(request, runs, releaseMissing);
    }
    case "ca": {
      const request = reproRequest(interaction, "space");
      const { runs, releaseMissing } = await runner.repro(request);
      return formatCa(request, runs, releaseMissing);
    }
    case "explain": {
      const keys = keysOption(interaction);
      const { version, result } = await runner.explain(keys);
      return formatExplain(keys, version, result);
    }
    case "jht": {
      const { version, result } = await runner.jht(
        interaction.options.getString("text", true),
      );
      return formatJht(versionName(version), result);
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
      if (content.length >= MaxMessage)
        throw new PrintableError("結果が長すぎて表示できません");
    } catch (error) {
      const errorSafeToPublish = error instanceof PrintableError;
      if (!errorSafeToPublish) {
        console.error(error);
        content = DEFAULT_ERROR_MESSAGE;
      } else {
        content = `⚠️ ${error.message}`;
      }
    }
    await interaction.editReply({ content: content satisfies string });
  });

  await client.login(token);
}
