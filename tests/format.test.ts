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
} from "../src/format.ts";
import { lessonOf } from "../src/commands.ts";
import * as tools from "./testtools.ts";

test("repro: Mozc だけと Mozc + Zenzai の結果を版ごとに出す", () => {
  const result = tools.fixtures.repro;
  const text = formatRepro(
    tools.request({}),
    [
      { labels: ["main"], version: tools.main, result },
      {
        labels: ["v1.9.0"],
        version: tools.release,
        result: { type: "error", error: new Error("timeout") },
      },
    ],
    false,
  );
  expect(text).toContain(
    "Mozc: `今日はgoogle` / Space: `今日はgoogle `\nMozc + Zenzai: `今日はgoogle`",
  );
  expect(text).toContain("**v1.9.0** (`bbbbbbb`)\n⚠️ 実行できませんでした。");
  expect(text).not.toContain("timeout");
});

test("repro: Zenzai を起動できなかったら、そのエラーを出す", () => {
  const { value } = tools.fixtures.repro;
  const text = formatRepro(
    tools.request({}),
    [
      {
        labels: ["main"],
        version: tools.main,
        result: {
          type: "ok",
          value: { ...value, zenzai: { error: "no llama-server" } },
        },
      },
    ],
    false,
  );
  expect(text).toContain("Mozc + Zenzai: ⚠️ no llama-server");
});

test("repro: 打った文の ` でコードスパンが閉じない", () => {
  const result = tools.fixtures.reproBacktick;
  const text = formatRepro(
    tools.request({ keys: "a`b" }),
    [{ labels: ["main"], version: tools.main, result }],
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
      learn: [{ keys: "nihongo", word: "二本語" }],
      context: "昨日は",
    }),
    [{ labels: ["main", "v1.9.0"], version: tools.main, result }],
    false,
  );
  expect(text).toContain(
    "⚠️ main = v1.9.0: `nihongo` の候補に `二本語` が無く、`日本語` と確定しました。",
  );
  expect(text).toContain("入力欄の `昨日は` の後ろで打ちました。");
  expect(text).toContain("文節: `私は` ｜ `日本語`");
  expect(text).toContain("最初の文節の候補: 1\. `私は`  2\. `わたしは`");
});

test("ca: 文節に分かれていなければ変換した結果を、変換されなければ打った文を出す", () => {
  const { value } = tools.fixtures.ca;
  const run = (r: typeof value) =>
    formatCa(
      tools.request({ last: "space" }),
      [
        {
          labels: ["main"],
          version: tools.main,
          result: { type: "ok", value: r },
        },
      ],
      false,
    );
  expect(run({ ...value, clauses: null, candidates: null })).toContain(
    "文節: `私は日本語`",
  );
  const unconverted = run({
    committed: "",
    composing: "hello",
    converted: null,
    clauses: null,
    candidates: null,
  });
  expect(unconverted).toContain("文節: 変換されず `hello` と確定しました");
  expect(unconverted).not.toContain("候補");
});

test("jht: 打ち方ごとに Enter と Space の先頭の結果を出す", () => {
  const text = formatJht(tools.main, tools.fixtures.jhtMiss);
  expect(text).toContain("`躑躅` を main (`aaaaaaa`) で");
  expect(text).toContain(
    "❌ `tsutsuji` Enter: `ツツジ` / Space 先頭: `ツツジ` — 1 番目の文節",
  );
});

test("jht: 読めなかったら、読みの書き方を案内する", () => {
  const text = formatJht(tools.main, {
    type: "ok",
    value: { error: "読めません" },
  });
  expect(text).toContain("⚠️ 読めません");
  expect(text).toContain("`文 / 読み`");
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
