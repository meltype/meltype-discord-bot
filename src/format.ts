// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors
//
// meltype-devtools の結果を Discord のメッセージにする。結果の読み方は Meltype の bots/github/meltype-bot.ts の report と揃える。
// Discord の Markdown は表を描画しないので、版ごとの段落にする。

import type {
  JhtResult,
  ReproOutcome,
  ReproRequest,
  Run,
  Version,
} from "./runner.ts";

// 改行は空白にし、` は似た文字にする (コードスパンが途中で閉じないようにする)。空の文字列は空のコードスパンにならないよう (空) と書く
export const code = (text: unknown) => {
  const s = String(text ?? "")
    .replace(/\r?\n|\r/g, " ")
    .replace(/`/g, "ˋ");
  return s.length === 0 ? "(空)" : `\`${s}\``;
};

/** 打った版の名前 (例: main (`9ea8fd1`))。 */
export const versionName = (v: Version) =>
  `${v.label} (${code(v.sha.slice(0, 7))})`;

// 複数行の出力を、そのまま見せるコードブロックにする。中のどのバッククォートの並びより長い区切りにする
export const fence = (text: string) => {
  const longest = Math.max(
    0,
    ...(text.match(/`+/g) ?? []).map((run) => run.length),
  );
  const mark = "`".repeat(Math.max(3, longest + 1));
  return `${mark}\n${text}\n${mark}`;
};

// Mozc を起動できなかった版は、判定だけで打っている (Repro.cs の engine が Mozc でない)
const versionLine = (run: Run) =>
  `**${run.labels.join(" = ")}** (${code(run.sha.slice(0, 7))})` +
  (!(run.result instanceof Error) && !/Mozc/i.test(run.result.engine ?? "")
    ? "\nℹ️ Mozc が使えなかったため、漢字変換は検証していません。"
    : "");

const typedOf = (r: ReproOutcome) => (r.committed ?? "") + (r.composing ?? "");

const outcome = (r: ReproOutcome | null | undefined) => {
  if (!r) return "—";
  if (r.error) return `⚠️ ${r.error}`;
  const typed = typedOf(r);
  return (
    code(typed) +
    (r.converted && r.converted !== typed
      ? ` / Space: ${code(r.converted)}`
      : "")
  );
};

/** /learn の「<打ったキー> [→ <確定した語>]」。→ の代わりに前後に空白のある -> も使える (Repro.cs の Lesson.Parse と同じ) */
export const lessonOf = (text: string) => {
  const [keys = "", word = ""] = text.split(/\s*→\s*|\s+->\s+/, 2);
  return { keys: keys.trim(), word: word.trim() };
};

function notes(request: ReproRequest, runs: Run[]) {
  const lines = [];
  if (request.learn.length > 0) {
    lines.push(
      `先に別の入力欄で打って確定し、学習させました: ${request.learn
        .map(lessonOf)
        .map((l) => code(l.keys) + (l.word ? ` → ${code(l.word)}` : ""))
        .join("、")}`,
    );
    for (const run of runs) {
      if (run.result instanceof Error) continue;
      const learned = run.result.learned;
      request.learn.map(lessonOf).forEach((l, i) => {
        const committed = learned?.[i];
        if (l.word && committed != null && committed !== l.word)
          lines.push(
            `⚠️ ${run.labels.join(" = ")}: ${code(l.keys)} の候補に ${code(l.word)} が無く、${code(committed)} と確定しました。`,
          );
      });
    }
  }
  if (request.context)
    lines.push(`入力欄の ${code(request.context)} の後ろで打ちました。`);
  return lines;
}

// update-versions.sh は、meltype-devtools のパッケージを含まないリリースを置かない
const releaseMissingNote = (releaseMissing: boolean) =>
  releaseMissing
    ? [
        "",
        "ℹ️ 最新のリリースは、この bot で打てる版をまだ用意できていないので、main だけで打ちました。",
      ]
    : [];

export function formatRepro(
  request: ReproRequest,
  runs: Run[],
  releaseMissing: boolean,
) {
  const blocks = runs.map((run) =>
    run.result instanceof Error
      ? `${versionLine(run)}\n⚠️ 実行できませんでした: ${run.result.message}`
      : [
          versionLine(run),
          `Mozc: ${outcome(run.result)}`,
          `Mozc + Zenzai: ${outcome(run.result.zenzai)}`,
        ].join("\n"),
  );
  return [
    ...notes(request, runs),
    `${code(request.keys)} を打ってみました (最後のキー: ${request.last})。`,
    "",
    blocks.join("\n\n"),
    ...releaseMissingNote(releaseMissing),
  ].join("\n");
}

export function formatCa(
  request: ReproRequest,
  runs: Run[],
  releaseMissing: boolean,
) {
  const blocks = runs.map((run) => {
    const r = run.result;
    if (r instanceof Error)
      return `${versionLine(run)}\n⚠️ 実行できませんでした: ${r.message}`;
    // 変換中でも文節に分かれていないときは clauses が無い (Repro.cs)。変換した結果をそのまま出す
    const clauses = r.clauses
      ? r.clauses.map(code).join(" ｜ ")
      : r.candidates
        ? code(r.converted)
        : `変換されず ${code(typedOf(r))} と確定しました`;
    const candidates = (r.candidates ?? [])
      .map((c, i) => `${i + 1}. ${code(c)}`)
      .join("  ");
    return [
      versionLine(run),
      `文節: ${clauses}`,
      ...(candidates ? [`最初の文節の候補: ${candidates}`] : []),
    ].join("\n");
  });
  return [
    ...notes(request, runs),
    `${code(request.keys)} を Space で変換しました。`,
    "",
    blocks.join("\n\n"),
    ...releaseMissingNote(releaseMissing),
  ].join("\n");
}

const MaxJhtRows = 12;

export const formatExplain = (keys: string, version: Version, text: string) =>
  `${code(keys)} の判定理由 (英数状態の検知、${versionName(version)}):\n${fence(text.trim())}`;

export function formatJht(version: string, data: JhtResult) {
  if (data.error)
    return `⚠️ ${data.error}\n\n漢字を含む文は \`文 / 読み\` の形で読みを書いてください (例: \`私はgoogleが好きです / わたしはgoogleがすきです\`)。`;
  const results = data.results ?? [];
  const okLive = results.filter((r) => r.liveOk).length;
  const okFirst = results.filter((r) => r.firstOk).length;
  const rows = results.slice(0, MaxJhtRows).map((r) => {
    const mark = r.liveOk ? "✅" : r.firstOk ? "🔶" : "❌";
    const note = (r.notes ?? []).slice(0, 2).join("; ");
    return `${mark} ${code(r.keys)} Enter: ${code(r.entered)} / Space 先頭: ${code(r.first)}${note ? ` — ${note}` : ""}`;
  });
  return [
    `${code(data.expected)} を ${version} で、考えられるローマ字打ちで打ちました。`,
    ...(data.reading ? [`読み: ${code(data.reading)}`] : []),
    `打ち方 ${results.length} 通り (Enter 一致 ${okLive}/${results.length}、Space 先頭 ${okFirst}/${results.length})。`,
    "",
    ...rows,
    ...(results.length > MaxJhtRows
      ? [`… (残り ${results.length - MaxJhtRows} 通り)`]
      : []),
  ].join("\n");
}
