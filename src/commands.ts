// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors
//
// スラッシュコマンドの定義と、オプションを Runner に渡す形にする検証。
// コマンドの意味は Meltype の GitHub の bot (bots/github/meltype-bot.ts) の /repro・/ca・/explain・/jht と同じ。

import {
  type ChatInputCommandInteraction,
  SlashCommandBuilder,
} from "discord.js";
import * as v from "valibot";
import { type Lesson, ReproLastKey, type ReproRequest } from "./runner.ts";
import { PrintableError } from "./utils.ts";

// 上限は GitHub の bot と同じ
const MaxKeys = 300;
const MaxLessons = 5;
const MaxLessonText = 50;
const MaxContext = 200;

const isKeys = (text: string) => /^[\x20-\x7e]+$/.test(text);

const lessonOptions = Array.from(
  { length: MaxLessons },
  (_, i) => `learn${i + 1}`,
);

/** /learn の「<打ったキー> [→ <確定した語>]」。→ の代わりに前後に空白のある -> も使える (Repro.cs の Lesson.Parse と同じ) */
export const lessonOf = (text: string): Lesson => {
  const [keys = "", word = ""] = text.split(/\s*→\s*|\s+->\s+/, 2);
  return { keys: keys.trim(), word: word.trim() };
};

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

export const commands = [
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
        ...ReproLastKey.options.map((key) => ({ name: key, value: key })),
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

export function keysOf(interaction: ChatInputCommandInteraction) {
  const keys = interaction.options.getString("keys", true);
  if (!isKeys(keys))
    throw new PrintableError("`keys` には、打ったキーを英字で書いてください。");
  return keys;
}

export function lastKeyOf(interaction: ChatInputCommandInteraction) {
  return v.parse(
    ReproLastKey,
    interaction.options.getString("last") ?? "enter",
  );
}

export function reproRequestOf(
  interaction: ChatInputCommandInteraction,
  last: ReproLastKey,
): ReproRequest {
  const learn = lessonOptions
    .map((name) => interaction.options.getString(name))
    .filter((l): l is string => Boolean(l))
    .map(lessonOf);
  for (const lesson of learn)
    if (!isKeys(lesson.keys) || lesson.word.length > MaxLessonText)
      throw new PrintableError(
        `\`learn\` には、打ったキーを英字で書き、確定した語は ${MaxLessonText} 文字までにしてください (例: \`niti → （日）\`)。`,
      );
  return {
    keys: keysOf(interaction),
    last,
    learn,
    context: interaction.options.getString("context") ?? "",
  };
}
