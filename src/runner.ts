// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors

import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import * as v from "valibot";

const execFileAsync = promisify(execFile);

// Repro.cs の --repro の結果のうち、ここで読むもの。zenzai は Mozc + Zenzai で打った結果
const ReproOutcome = v.object({
  committed: v.nullish(v.string()),
  composing: v.nullish(v.string()),
  converted: v.nullish(v.string()),
  error: v.nullish(v.string()),
});
export type ReproOutcome = v.InferOutput<typeof ReproOutcome>;
export const ReproResult = v.object({
  ...ReproOutcome.entries,
  engine: v.nullish(v.string()),
  zenzai: v.nullish(ReproOutcome),
  learned: v.nullish(v.array(v.nullable(v.string()))),
  clauses: v.nullish(v.array(v.string())),
  candidates: v.nullish(v.array(v.string())),
});
export type ReproResult = v.InferOutput<typeof ReproResult>;

const JhtRow = v.object({
  keys: v.string(),
  entered: v.string(),
  first: v.string(),
  liveOk: v.optional(v.boolean()),
  firstOk: v.optional(v.boolean()),
  notes: v.optional(v.array(v.string())),
});
export const JhtResult = v.object({
  error: v.optional(v.string()),
  expected: v.optional(v.string()),
  reading: v.optional(v.string()),
  engine: v.optional(v.string()),
  results: v.optional(v.array(JhtRow)),
});
export type JhtResult = v.InferOutput<typeof JhtResult>;

/** 打った版。同じ commit の版 (main と最新のリリース) は 1 度だけ打ち、labels に並べる。 */
export type Run = {
  labels: string[];
  sha: string;
  result: ReproResult | Error;
};

export type ReproRequest = {
  keys: string;
  last: "enter" | "space" | "none";
  learn: string[];
  context: string;
};

/** update-versions.sh が置いた版。dir/<name> は <ラベル>@<SHA> への symlink で、その先が meltype-devtools のパッケージ。 */
export type Version = { label: string; sha: string; bin: string };

/** main の版がまだ無い (update-versions.sh がまだ置いていない)。 */
export class NotReady extends Error {}

const Link = /^(main|v[^@/]+)@([0-9a-f]{40})$/;

/** update-versions.sh が置いた版の meltype-devtools で打つ。 */
export class Runner {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  /** dir/<name> の版。symlink が無ければ null。 */
  private async version(name: "main" | "release"): Promise<Version | null> {
    let target: string;
    try {
      target = await fs.readlink(path.join(this.dir, name));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    const m = Link.exec(target);
    if (!m)
      throw new Error(
        `${name} の symlink の先の名前が <ラベル>@<SHA> ではありません: ${target}`,
      );
    return {
      label: m[1]!,
      sha: m[2]!,
      bin: path.join(this.dir, target, "bin", "meltype-devtools"),
    };
  }

  private async main(): Promise<Version> {
    const main = await this.version("main");
    if (!main) throw new NotReady("main の版をまだ用意できていません。");
    return main;
  }

  /**
   * main と最新のリリースで --repro を打つ。同じ commit なら 1 度だけ打つ。
   * releaseMissing は、最新のリリースの版が無く main だけで打ったとき true
   * (update-versions.sh は、meltype-devtools のパッケージを含まないリリースを置かない)。
   */
  async repro(
    request: ReproRequest,
  ): Promise<{ runs: Run[]; releaseMissing: boolean }> {
    const main = await this.main();
    const release = await this.version("release");
    const targets =
      !release || release.sha === main.sha
        ? [
            {
              labels: release ? [main.label, release.label] : [main.label],
              version: main,
            },
          ]
        : [
            { labels: [main.label], version: main },
            { labels: [release.label], version: release },
          ];
    const args = [
      "--repro",
      request.keys,
      request.last,
      ...request.learn.flatMap((l) => ["--learn", l]),
      ...(request.context ? ["--context", request.context] : []),
    ];
    const runs: Run[] = [];
    for (const { labels, version } of targets)
      runs.push({
        labels,
        sha: version.sha,
        result: await this.json(ReproResult, version, args).catch(
          (error: unknown) =>
            error instanceof Error ? error : new Error(String(error)),
        ),
      });
    return { runs, releaseMissing: !release };
  }

  /** main で --explain を打った出力。 */
  async explain(keys: string) {
    const version = await this.main();
    return { version, text: await this.text(version, ["--explain", keys]) };
  }

  /** main で --jht を打った結果。 */
  async jht(text: string) {
    const version = await this.main();
    return {
      version,
      result: await this.json(JhtResult, version, ["--jht", text]),
    };
  }

  /** meltype-devtools の標準出力。 */
  private async text(version: Version, args: string[]) {
    const { stdout } = await execFileAsync(version.bin, args, {
      timeout: 60_000,
      maxBuffer: 4 * 1024 * 1024,
    });
    return stdout;
  }

  /** meltype-devtools が最後の行に書く JSON。 */
  private async json<T extends v.GenericSchema>(
    schema: T,
    version: Version,
    args: string[],
  ): Promise<v.InferOutput<T>> {
    const lines = (await this.text(version, args)).trim().split("\n");
    // split は 1 つ以上の要素を返す
    return v.parse(schema, JSON.parse(lines.at(-1)!));
  }
}
