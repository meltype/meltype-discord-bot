// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors
//
// fixtures/ は meltype-devtools (Meltype の nix build .#meltype-devtools) が出した結果そのもの。Meltype 側で結果の形 (Repro.cs・Jht.cs) を変えたら、作り直してテストを通す:
//   meltype-devtools --repro kyouhagoogle enter > repro.json
//   meltype-devtools --repro 'a`b' enter > repro-backtick.json
//   meltype-devtools --repro watasihanihongo space --learn "nihongo → 二本語" --context 昨日は > ca.json
//   meltype-devtools --jht 躑躅 > jht-miss.json

import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "bun:test";
import * as v from "valibot";
import {
  code,
  fence,
  formatCa,
  formatJht,
  formatRepro,
  lessonOf,
} from "../src/format.ts";
import { JhtResult, type ReproRequest, ReproResult } from "../src/runner.ts";

const fixture = <T extends v.GenericSchema>(schema: T, name: string) =>
  v.parse(
    schema,
    JSON.parse(
      fs.readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8"),
    ),
  );

const main = "a".repeat(40);
const release = "b".repeat(40);
const request = (r: Partial<ReproRequest>): ReproRequest => ({
  keys: "kyouhagoogle",
  last: "enter",
  learn: [],
  context: "",
  ...r,
});

test("repro: Mozc だけと Mozc + Zenzai の結果を版ごとに出す", () => {
  const result = fixture(ReproResult, "repro.json");
  const text = formatRepro(
    request({}),
    [
      { labels: ["main"], sha: main, result },
      { labels: ["v1.9.0"], sha: release, result: new Error("timeout") },
    ],
    false,
  );
  assert.match(
    text,
    /\*\*main\*\* \(`aaaaaaa`\)\nMozc: `今日はgoogle` \/ Space: `今日はgoogle `\nMozc \+ Zenzai: `今日はgoogle`/,
  );
  assert.match(
    text,
    /\*\*v1\.9\.0\*\* \(`bbbbbbb`\)\n⚠️ 実行できませんでした: timeout/,
  );
});

test("repro: 打った文の ` でコードスパンが閉じない", () => {
  const result = fixture(ReproResult, "repro-backtick.json");
  const text = formatRepro(
    request({ keys: "a`b" }),
    [{ labels: ["main"], sha: main, result }],
    false,
  );
  assert.match(text, /`aˋb` を打ってみました/);
  assert.match(text, /Mozc: `あˋb`/);
});

test("ca: 学習させた語が候補に無ければ、確定した語を出す", () => {
  const result = fixture(ReproResult, "ca.json");
  const text = formatCa(
    request({
      keys: "watasihanihongo",
      last: "space",
      learn: ["nihongo → 二本語"],
      context: "昨日は",
    }),
    [{ labels: ["main", "v1.9.0"], sha: main, result }],
    false,
  );
  assert.match(
    text,
    /⚠️ main = v1\.9\.0: `nihongo` の候補に `二本語` が無く、`日本語` と確定しました。/,
  );
  assert.match(text, /入力欄の `昨日は` の後ろで打ちました。/);
  assert.match(text, /文節: `私は` ｜ `日本語`/);
  assert.match(text, /最初の文節の候補: 1\. `私は`  2\. `わたしは`/);
});

test("jht: 打ち方ごとに Enter と Space の先頭の結果を出す", () => {
  const text = formatJht("main", fixture(JhtResult, "jht-miss.json"));
  assert.match(text, /`躑躅` を main で/);
  assert.match(
    text,
    /❌ `tsutsuji` Enter: `ツツジ` \/ Space 先頭: `ツツジ` — 1 番目の文節/,
  );
});

test("jht: エラーは読みの書き方を案内する", () => {
  assert.match(
    formatJht("main", { error: "読めません" }),
    /^⚠️ 読めません\n\n漢字を含む文は/,
  );
});

test("lessonOf: → と前後に空白のある -> で分ける", () => {
  assert.deepEqual(lessonOf("niti → （日）"), { keys: "niti", word: "（日）" });
  assert.deepEqual(lessonOf("a->b -> c"), { keys: "a->b", word: "c" });
  assert.deepEqual(lessonOf("niti"), { keys: "niti", word: "" });
});

test("code・fence: 空の文字列とバッククォートの並び", () => {
  assert.equal(code(""), "(空)");
  assert.equal(fence("a ``` b"), "````\na ``` b\n````");
});
