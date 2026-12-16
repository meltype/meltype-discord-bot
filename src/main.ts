// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors
//
// Meltype の Discord bot。スラッシュコマンドを受けて、ビルド済みの meltype-devtools (MELTYPE_VERSIONS の版) で打ち、結果を返す。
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
import { readVersion, runJson, runText, type Version } from "./devtools.ts";
import { rateLimiter } from "./rate-limit.ts";
import {
  fence,
  formatCa,
  formatJht,
  formatRepro,
  code,
  JhtResult,
  lessonOf,
  type ReproRequest,
  ReproResult,
  type Run,
} from "./format.ts";

function env(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} を設定してください`);
  return value;
}
const token = env("DISCORD_TOKEN");
// update-versions.sh が版を置くディレクトリ
const versionsDir = env("MELTYPE_VERSIONS");

// 上限は GitHub の bot と同じ
const MaxKeys = 300;
const MaxLessons = 5;
const MaxLessonText = 50;
const MaxContext = 200;
// Discord のメッセージの上限 (2000 文字) を超える結果は、ファイルで送る
const MaxMessage = 2000;
// DevTools は 1 件ずつ実行する (devtools.ts) ので、1 人が連打すると、ほかの人の結果が待たされる
const MaxCommandsPerMinute = 5;
const takeCommand = rateLimiter(MaxCommandsPerMinute, 60_000);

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

async function mainVersion() {
  const main = await readVersion(versionsDir, "main");
  if (!main) throw new UsageError("main の版をまだ用意できていません。");
  return main;
}

/** main と最新のリリース。同じ commit なら 1 つにまとめる。 */
async function targets() {
  const main = await mainVersion();
  const release = await readVersion(versionsDir, "release");
  if (!release || release.sha === main.sha)
    return [
      {
        labels: release ? [main.label, release.label] : [main.label],
        version: main,
      },
    ];
  return [
    { labels: [main.label], version: main },
    { labels: [release.label], version: release },
  ];
}

// update-versions.sh は、meltype-devtools のパッケージを含まないリリースを置かない
const releaseNote = async () =>
  (await readVersion(versionsDir, "release"))
    ? ""
    : "\n\nℹ️ 最新のリリースは、この bot で打てる版をまだ用意できていないので、main だけで打ちました。";

function reproRequest(
  interaction: ChatInputCommandInteraction,
  last: ReproRequest["last"],
): ReproRequest {
  const keys = interaction.options.getString("keys", true);
  if (!isKeys(keys))
    throw new UsageError("`keys` には、打ったキーを英字で書いてください。");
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

const reproArgs = (r: ReproRequest) => [
  "--repro",
  r.keys,
  r.last,
  ...r.learn.flatMap((l) => ["--learn", l]),
  ...(r.context ? ["--context", r.context] : []),
];

async function runAll(request: ReproRequest): Promise<Run[]> {
  const runs: Run[] = [];
  for (const { labels, version } of await targets())
    runs.push({
      labels,
      sha: version.sha,
      result: await runJson(ReproResult, version, reproArgs(request)).catch(
        (error: unknown) =>
          error instanceof Error ? error : new Error(String(error)),
      ),
    });
  return runs;
}

async function respond(
  interaction: ChatInputCommandInteraction,
): Promise<string> {
  switch (interaction.commandName) {
    case "repro": {
      const last = (interaction.options.getString("last") ??
        "enter") as ReproRequest["last"];
      const request = reproRequest(interaction, last);
      return (
        formatRepro(request, await runAll(request)) + (await releaseNote())
      );
    }
    case "ca": {
      const request = reproRequest(interaction, "space");
      return formatCa(request, await runAll(request)) + (await releaseNote());
    }
    case "explain": {
      const keys = interaction.options.getString("keys", true);
      if (!isKeys(keys))
        throw new UsageError("`keys` には、打ったキーを英字で書いてください。");
      const main = await mainVersion();
      const text = await runText(main, ["--explain", keys]);
      return `${code(keys)} の判定理由 (英数状態の検知、${versionName(main)}):\n${fence(text.trim())}`;
    }
    case "jht": {
      const main = await mainVersion();
      const text = interaction.options.getString("text", true);
      return formatJht(
        versionName(main),
        await runJson(JhtResult, main, ["--jht", text]),
      );
    }
    default:
      throw new Error(`知らないコマンドです: ${interaction.commandName}`);
  }
}

const versionName = (v: Version) => `${v.label} (${code(v.sha.slice(0, 7))})`;

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
  // 打った文・学習させた語に @everyone などが含まれても、通知を出さない
  allowedMentions: { parse: [] },
});

client.once(Events.ClientReady, async (c) => {
  await c.application.commands.set(commands.map((command) => command.toJSON()));
  console.log(`${c.user.tag} でログインし、コマンドを登録しました`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const wait = takeCommand(interaction.user.id, Date.now());
  if (wait !== null) {
    await interaction.reply({
      content: `⚠️ コマンドは 1 分に ${MaxCommandsPerMinute} 回までです。${Math.ceil(wait / 1000)} 秒後に試してください。`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  await interaction.deferReply();
  let content: string;
  try {
    content = await respond(interaction);
  } catch (error) {
    if (!(error instanceof UsageError)) console.error(error);
    content =
      error instanceof UsageError
        ? `⚠️ ${error.message}`
        : "⚠️ 実行できませんでした。";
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
