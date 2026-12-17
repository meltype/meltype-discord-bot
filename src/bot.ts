// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors
//
// Discord との入出力。スラッシュコマンドを受けて Runner で打ち、結果を返す。
// コマンドの意味は Meltype の GitHub の bot (bots/github/meltype-bot.ts) の /repro・/ca・/explain・/jht と同じ。

import {
  AttachmentBuilder,
  type ChatInputCommandInteraction,
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import { allowed, ChannelName } from "./channel.ts";
import {
  code,
  fence,
  formatCa,
  formatJht,
  formatRepro,
  lessonOf,
  type ReproRequest,
  versionName,
} from "./format.ts";
import { take } from "./rate-limit.ts";
import { NotReady, type Runner } from "./runner.ts";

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

/** 入力の誤りは、実行せずにそのまま利用者に返す。 */
class UsageError extends Error {}

function keysOption(interaction: ChatInputCommandInteraction) {
  const keys = interaction.options.getString("keys", true);
  if (!isKeys(keys))
    throw new UsageError("`keys` には、打ったキーを英字で書いてください。");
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
      throw new UsageError(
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

const ReleaseMissingNote =
  "\n\nℹ️ 最新のリリースは、この bot で打てる版をまだ用意できていないので、main だけで打ちました。";

async function respond(
  runner: Runner,
  interaction: ChatInputCommandInteraction,
): Promise<string> {
  switch (interaction.commandName) {
    case "repro": {
      const last = (interaction.options.getString("last") ??
        "enter") as ReproRequest["last"];
      const request = reproRequest(interaction, last);
      const { runs, releaseMissing } = await runner.repro(request);
      return (
        formatRepro(request, runs) + (releaseMissing ? ReleaseMissingNote : "")
      );
    }
    case "ca": {
      const request = reproRequest(interaction, "space");
      const { runs, releaseMissing } = await runner.repro(request);
      return (
        formatCa(request, runs) + (releaseMissing ? ReleaseMissingNote : "")
      );
    }
    case "explain": {
      const keys = keysOption(interaction);
      const { version, text } = await runner.explain(keys);
      return `${code(keys)} の判定理由 (英数状態の検知、${versionName(version)}):\n${fence(text.trim())}`;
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
    if (!allowed(interaction)) {
      await interaction.reply({
        content: `⚠️ このコマンドは #${ChannelName} で使ってください。`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    if (!take()) {
      await interaction.reply({
        content: "⚠️ 混んでいます。少し待ってから試してください。",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    await interaction.deferReply();
    let content: string;
    try {
      content = await respond(runner, interaction);
    } catch (error) {
      const shown = error instanceof UsageError || error instanceof NotReady;
      if (!shown) console.error(error);
      content = shown ? `⚠️ ${error.message}` : "⚠️ 実行できませんでした。";
    }
    await interaction.editReply(
      content.length <= MaxMessage
        ? { content }
        : {
            content: "結果が長いので、ファイルにしました。",
            files: [
              new AttachmentBuilder(Buffer.from(content), {
                name: `${interaction.commandName}.md`,
              }),
            ],
          },
    );
  });

  await client.login(token);
}
