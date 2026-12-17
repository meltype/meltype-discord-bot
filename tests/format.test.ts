// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors
//
// fixtures/ は meltype-devtools (Meltype の nix build .#meltype-devtools) が出した結果そのもの。Meltype 側で結果の形 (Repro.cs・Jht.cs) を変えたら、作り直してテストを通す:
//   meltype-devtools --repro kyouhagoogle enter > repro.json
//   meltype-devtools --repro 'a`b' enter > repro-backtick.json
//   meltype-devtools --repro watasihanihongo space --learn "nihongo → 二本語" --context 昨日は > ca.json
//   meltype-devtools --jht 躑躅 > jht-miss.json

import { test, expect } from "bun:test";
import {
  makeItSoThatTextIsNotParsedAsMarkdown,
  fence,
  formatCa,
  formatJht,
  formatRepro,
  lessonOf,
} from "../src/format.ts";
import * as tools from "./testtools.ts";
import { PrintableError, TestError } from "../src/utils.ts";

test("repro: Mozc だけと Mozc + Zenzai の結果を版ごとに出す", () => {
  const result = tools.fixtures.repro;
  const text = formatRepro(
    tools.request({}),
    [
      { labels: ["main"], sha: tools.mainSHA, result },
      {
        labels: ["v1.9.0"],
        sha: tools.releaseSHA,
        result: { type: "error", error: new TestError("timeout") },
      },
    ],
    false,
  );
  expect(text).toContain(
    "Mozc: `今日はgoogle` / Space: `今日はgoogle `\nMozc + Zenzai: `今日はgoogle`",
  );
  expect(text).toContain("⚠️");
});

test("repro: 打った文の ` でコードスパンが閉じない", () => {
  const result = tools.fixtures.reproBacktick;
  const text = formatRepro(
    tools.request({ keys: "a`b" }),
    [{ labels: ["main"], sha: tools.mainSHA, result }],
    false,
  );
  expect(text).toMatch(/`aˋb` を打ってみました/);
  expect(text).toMatch(/Mozc: `あˋb`/);
});

test("ca: 学習させた語が候補に無ければ、確定した語を出す", () => {
  const result = tools.fixtures.ca;
  const text = formatCa(
    tools.request({
      keys: "watasihanihongo",
      last: "space",
      learn: ["nihongo → 二本語"],
      context: "昨日は",
    }),
    [{ labels: ["main", "v1.9.0"], sha: tools.mainSHA, result }],
    false,
  );
  expect(text).toContain(
    "⚠️ main = v1.9.0: `nihongo` の候補に `二本語` が無く、`日本語` と確定しました。",
  );
  expect(text).toContain("入力欄の `昨日は` の後ろで打ちました。");
  expect(text).toContain("文節: `私は` ｜ `日本語`");
  expect(text).toContain("最初の文節の候補: 1\. `私は`  2\. `わたしは`");
});

test("jht: 打ち方ごとに Enter と Space の先頭の結果を出す", () => {
  const text = formatJht("main", tools.fixtures.jhtMiss);
  expect(text).toContain("`躑躅` を main で");
  expect(text).toContain(
    "❌ `tsutsuji` Enter: `ツツジ` / Space 先頭: `ツツジ` — 1 番目の文節",
  );
});

test("jht: エラーは読みの書き方を案内する", () => {
  expect(
    formatJht("main", { type: "error", error: new TestError("読めません") }),
  ).not.toContain("読めません");
  expect(
    formatJht("main", {
      type: "error",
      error: new PrintableError("読めません"),
    }),
  ).toContain("読めません");
});

test("lessonOf: → と前後に空白のある -> で分ける", () => {
  expect(lessonOf("niti → （日）")).toEqual({ keys: "niti", word: "（日）" });
  expect(lessonOf("a->b -> c")).toEqual({ keys: "a->b", word: "c" });
  expect(lessonOf("niti")).toEqual({ keys: "niti", word: "" });
});

test("code・fence: 空の文字列とバッククォートの並び", () => {
  expect(makeItSoThatTextIsNotParsedAsMarkdown("")).toEqual("(空)");
  expect(fence("a ``` b")).toEqual("````\na ``` b\n````");
});
