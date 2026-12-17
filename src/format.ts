// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors
//
// meltype-devtools の結果を Discord のメッセージにする。結果の読み方は Meltype の bots/github/meltype-bot.ts の report と揃える。
// Discord の Markdown は表を描画しないので、版ごとの段落にする。

import type {
  ExplainResult,
  JhtResult,
  ReproOutcome,
  ReproRequest,
  RunResponse,
  VersionPackage,
} from "./runner.ts";
import { errorMessage } from "./utils.ts";

// 改行は空白にし、` は似た文字にする (コードスパンが途中で閉じないようにする)。空の文字列は空のコードスパンにならないよう (空) と書く
export const makeItSoThatTextIsNotParsedAsMarkdown = (text: string) => {
  const s = String(text ?? "")
    .replace(/\r?\n|\r/g, " ")
    .replace(/`/g, "ˋ");
  return s.length === 0 ? "(空)" : `\`${s}\``;
};

/** 打った版の名前 (例: main (`9ea8fd1`))。 */
export const versionName = (v: VersionPackage) =>
  `${v.label} (${makeItSoThatTextIsNotParsedAsMarkdown(v.sha.slice(0, 7))})`;

// 複数行の出力を、そのまま見せるコードブロックにする。中のどのバッククォートの並びより長い区切りにする
export const fence = (text: string) => {
  const longest = Math.max(
    0,
    ...(text.match(/`+/g) ?? []).map((run) => run.length),
  );
  const mark = "`".repeat(Math.max(3, longest + 1));
  return `${mark}\n${text}\n${mark}`;
};

/** 版の見出し (例: **main = v1.9.0** (`9ea8fd1`))。 */
function heading(run: RunResponse) {
  return `**${run.labels.join(" = ")}** (${makeItSoThatTextIsNotParsedAsMarkdown(run.sha.slice(0, 7))})`;
}

function typedKeys(r: ReproOutcome) {
  return (r.committed ?? "") + (r.composing ?? "");
}

function outcome(r: ReproOutcome) {
  if (r.error) return `⚠️ ${r.error}`;
  const typed = typedKeys(r);
  return (
    makeItSoThatTextIsNotParsedAsMarkdown(typed) +
    (r.converted && r.converted !== typed
      ? ` / Space: ${makeItSoThatTextIsNotParsedAsMarkdown(r.converted)}`
      : "")
  );
}

/** /learn の「<打ったキー> [→ <確定した語>]」。→ の代わりに前後に空白のある -> も使える (Repro.cs の Lesson.Parse と同じ) */
export const lessonOf = (text: string) => {
  const [keys = "", word = ""] = text.split(/\s*→\s*|\s+->\s+/, 2);
  return { keys: keys.trim(), word: word.trim() };
};

function notes(request: ReproRequest, runs: RunResponse[]) {
  const lines: string[] = [];
  if (request.learn.length > 0) {
    lines.push(
      `先に別の入力欄で打って確定し、学習させました: ${request.learn
        .map(lessonOf)
        .map(
          (l) =>
            makeItSoThatTextIsNotParsedAsMarkdown(l.keys) +
            (l.word
              ? ` → ${makeItSoThatTextIsNotParsedAsMarkdown(l.word)}`
              : ""),
        )
        .join("、")}`,
    );
    for (const run of runs) {
      const versionLabel = run.labels.join(" = ");
      // 失敗した版は、版のブロックにエラーを出す
      if (run.result.type === "error") continue;
      const learned = run.result.value.learned;
      request.learn.map(lessonOf).forEach((l, i) => {
        const committed = learned?.[i];
        if (l.word && committed != null && committed !== l.word)
          lines.push(
            `⚠️ ${versionLabel}: ${makeItSoThatTextIsNotParsedAsMarkdown(l.keys)} の候補に ${makeItSoThatTextIsNotParsedAsMarkdown(l.word)} が無く、${makeItSoThatTextIsNotParsedAsMarkdown(committed)} と確定しました。`,
          );
      });
    }
  }
  if (request.context)
    lines.push(
      `入力欄の ${makeItSoThatTextIsNotParsedAsMarkdown(request.context)} の後ろで打ちました。`,
    );
  return lines;
}

const releaseMissingNote =
  "ℹ️ 最新のリリースは、この bot で打てる版をまだ用意できていないので、main だけで打ちました。";

/** 前置きの行・版ごとのブロック・末尾の注記を、空行で区切って並べる。 */
function layout(head: string[], blocks: string[], releaseMissing: boolean) {
  return [
    head.join("\n"),
    ...blocks,
    ...(releaseMissing ? [releaseMissingNote] : []),
  ].join("\n\n");
}

export function formatRepro(
  request: ReproRequest,
  runs: RunResponse[],
  releaseMissing: boolean,
): string {
  const blocks = runs.map((run) => {
    if (run.result.type === "error")
      return `${heading(run)}\n${errorMessage(run.result.error)}`;
    const r = run.result.value;
    const lines = [heading(run), `Mozc: ${outcome(r)}`];
    if (r.zenzai) lines.push(`Mozc + Zenzai: ${outcome(r.zenzai)}`);
    return lines.join("\n");
  });
  return layout(
    [
      ...notes(request, runs),
      `${makeItSoThatTextIsNotParsedAsMarkdown(request.keys)} を打ってみました (最後のキー: ${request.last})。`,
    ],
    blocks,
    releaseMissing,
  );
}

export function formatCa(
  request: ReproRequest,
  runs: RunResponse[],
  releaseMissing: boolean,
): string {
  const blocks = runs.map((run) => {
    if (run.result.type === "error")
      return `${heading(run)}\n${errorMessage(run.result.error)}`;
    const r = run.result.value;
    // 変換中でも文節に分かれていないときは clauses が無い (Repro.cs)。変換した結果をそのまま出す
    const clauses = (() => {
      if (r.clauses)
        return r.clauses
          .map(makeItSoThatTextIsNotParsedAsMarkdown)
          .join(" ｜ ");
      if (r.converted)
        return makeItSoThatTextIsNotParsedAsMarkdown(r.converted);
      return `変換されず ${makeItSoThatTextIsNotParsedAsMarkdown(typedKeys(r))} と確定しました`;
    })();
    const lines = [heading(run), `文節: ${clauses}`];
    const candidates = (r.candidates ?? [])
      .map((c, i) => `${i + 1}. ${makeItSoThatTextIsNotParsedAsMarkdown(c)}`)
      .join("  ");
    if (candidates) lines.push(`最初の文節の候補: ${candidates}`);
    return lines.join("\n");
  });
  return layout(
    [
      ...notes(request, runs),
      `${makeItSoThatTextIsNotParsedAsMarkdown(request.keys)} を Space で変換しました。`,
    ],
    blocks,
    releaseMissing,
  );
}

const MaxJhtRows = 12;

export function formatExplain(
  keys: string,
  version: VersionPackage,
  res: ExplainResult,
): string {
  if (res.type === "error") return errorMessage(res.error);

  return `${makeItSoThatTextIsNotParsedAsMarkdown(keys)} の判定理由 (英数状態の検知、${versionName(version)}):\n${fence(res.value.trim())}`;
}

export function formatJht(version: VersionPackage, result: JhtResult) {
  if (result.type === "error") return errorMessage(result.error);
  const data = result.value;
  if (data.error)
    return `⚠️ ${data.error}\n\n漢字を含む文は \`文 / 読み\` の形で読みを書いてください (例: \`私はgoogleが好きです / わたしはgoogleがすきです\`)。`;
  const results = data.results ?? [];
  const okLive = results.filter((r) => r.liveOk).length;
  const okFirst = results.filter((r) => r.firstOk).length;
  const rows = results.slice(0, MaxJhtRows).map((r) => {
    const mark = r.liveOk ? "✅" : r.firstOk ? "🔶" : "❌";
    const note = (r.notes ?? []).slice(0, 2).join("; ");
    return `${mark} ${makeItSoThatTextIsNotParsedAsMarkdown(r.keys)} Enter: ${makeItSoThatTextIsNotParsedAsMarkdown(r.entered)} / Space 先頭: ${makeItSoThatTextIsNotParsedAsMarkdown(r.first)}${note ? ` — ${note}` : ""}`;
  });
  const lines: string[] = [];
  if (data.expected) {
    lines.push(
      `${makeItSoThatTextIsNotParsedAsMarkdown(data.expected)} を ${versionName(version)} で、考えられるローマ字打ちで打ちました。`,
    );
  }
  if (data.reading) {
    lines.push(`読み: ${makeItSoThatTextIsNotParsedAsMarkdown(data.reading)}`);
  }
  lines.push(
    `打ち方 ${results.length} 通り (Enter 一致 ${okLive}/${results.length}、Space 先頭 ${okFirst}/${results.length})。`,
    "",
  );
  lines.push(...rows);
  if (results.length > MaxJhtRows) {
    lines.push(`… (残り ${results.length - MaxJhtRows} 通り)`);
  }
  return lines.join("\n");
}
