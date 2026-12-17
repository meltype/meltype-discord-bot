// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors

import path from "node:path";
import * as v from "valibot";
import {
  execFileAsync,
  PackageNotReady,
  type Result,
  tryReadlink,
} from "./utils.ts";

// Repro.cs の --repro の結果のうち、ここで読むもの。zenzai は Mozc + Zenzai で打った結果
// error は Zenzai を起動できなかったとき (Repro.cs)
const ReproOutcome = v.object({
  error: v.nullish(v.string()),
  committed: v.nullish(v.string()),
  composing: v.nullish(v.string()),
  converted: v.nullish(v.string()),
});
export type ReproOutcome = v.InferOutput<typeof ReproOutcome>;
export const Repro = v.object({
  ...ReproOutcome.entries,
  engine: v.nullish(v.string()),
  zenzai: v.nullish(ReproOutcome),
  learned: v.nullish(v.array(v.nullable(v.string()))),
  clauses: v.nullish(v.array(v.string())),
  candidates: v.nullish(v.array(v.string())),
});
export type Repro = v.InferOutput<typeof Repro>;
export type ReproResult = Result<Repro>;

export const JhtRow = v.object({
  keys: v.string(),
  entered: v.string(),
  first: v.string(),
  liveOk: v.optional(v.boolean()),
  firstOk: v.optional(v.boolean()),
  notes: v.optional(v.array(v.string())),
});
// error は漢字の読みを推定できなかったとき。終了コード 0 のまま出る (Jht.cs)
export const Jht = v.object({
  error: v.optional(v.string()),
  expected: v.optional(v.string()),
  reading: v.optional(v.string()),
  engine: v.optional(v.string()),
  results: v.optional(v.array(JhtRow)),
});
type Jht = v.InferOutput<typeof Jht>;
export type JhtResult = Result<Jht>;

export type ExplainResult = Result<string>;

/** main と最新のリリース が同じsha なら 1 度だけ打ち、labels に並べる。 */
export type RunResponse = {
  labels: string[];
  sha: string;
  result: ReproResult;
};

export const ReproLastKey = v.picklist(["enter", "space", "none"]);
export type ReproLastKey = v.InferOutput<typeof ReproLastKey>;
export type ReproRequest = {
  keys: string;
  last: ReproLastKey;
  learn: string[];
  context: string;
};

export type VersionPackage = { label: string; sha: string; bin: string };

const Link = /^(main|v[^@/]+)@([0-9a-f]{40})$/;

/** update-versions.sh が置いた版の meltype-devtools で打つ。 */
export class Runner {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  /** dir/<name> のパッケージのトークン。 用意できていなければ null 。 */
  private async getVersionPackage(
    name: "main" | "release",
  ): Promise<VersionPackage | null> {
    /* expected format: main@<SHA> */
    const target = await tryReadlink(path.join(this.dir, name));
    switch (target.type) {
      case "ok":
        break;
      case "enoent":
        return null;
      case "unknownError":
        throw target.error;
      default:
        target satisfies never;
    }
    const m = Link.exec(target.path);
    if (!m || !m[1] || !m[2])
      throw new Error(
        `${name} の symlink の先の名前が <ラベル>@<SHA> ではありません: ${target.path}`,
      );
    return {
      label: m[1],
      sha: m[2],
      bin: path.join(this.dir, target.path, "bin", "meltype-devtools"),
    };
  }

  /**
   * main と最新のリリースで --repro を打つ。同じ commit なら 1 度だけ打つ。
   * releaseMissing は、最新のリリースの版が無く main だけで打ったとき true
   * (update-versions.sh は、meltype-devtools のパッケージを含まないリリースを置かない)。
   */
  public async repro(
    request: ReproRequest,
  ): Promise<{ runs: RunResponse[]; releaseMissing: boolean }> {
    const main = await this.getVersionPackage("main");
    if (!main) throw new PackageNotReady("main");
    const release = await this.getVersionPackage("release");
    const targets = (() => {
      if (!release) return [{ labels: [main.label], version: main }];
      if (release.sha === main.sha)
        return [
          {
            labels: [main.label, release.label],
            version: main,
          },
        ];
      return [
        { labels: [main.label], version: main },
        { labels: [release.label], version: release },
      ];
    })();
    const args = [
      "--repro",
      request.keys,
      request.last,
      ...request.learn.flatMap((l) => ["--learn", l]),
      ...(request.context ? ["--context", request.context] : []),
    ];
    const runs: RunResponse[] = [];
    for (const { labels, version } of targets) {
      const result = await runToJson(Repro, version, args);
      runs.push({
        labels,
        sha: version.sha,
        result,
      });
    }
    return { runs, releaseMissing: !release };
  }

  public async explain(keys: string) {
    const main = await this.getVersionPackage("main");
    if (!main) throw new PackageNotReady("main");
    return {
      version: main,
      result: await runToStdout(main, ["--explain", keys]),
    };
  }

  public async jht(text: string) {
    const main = await this.getVersionPackage("main");
    if (!main) throw new PackageNotReady("main");
    return {
      version: main,
      result: await runToJson(Jht, main, ["--jht", text]),
    };
  }
}

/** 失敗をログに出し、Result にする。 */
function failure(e: unknown): { type: "error"; error: Error } {
  console.error(e);
  return {
    type: "error",
    error: e instanceof Error ? e : new Error(String(e)),
  };
}

async function runToStdout(
  pkg: VersionPackage,
  args: string[],
): Promise<Result<string>> {
  try {
    const { stdout } = await execFileAsync(pkg.bin, args, {
      timeout: 60_000,
      maxBuffer: 4 * 1024 * 1024,
    });
    return { type: "ok", value: stdout };
  } catch (e) {
    return failure(e);
  }
}

/** JSON は出力の最後の行 (その前の行は DevTools のログ)。 */
async function runToJson<T extends v.GenericSchema>(
  schema: T,
  pkg: VersionPackage,
  args: string[],
): Promise<Result<v.InferOutput<T>>> {
  const result = await runToStdout(pkg, args);
  if (result.type === "error") return result;
  const lastLine = result.value.trim().split("\n").at(-1);
  if (!lastLine)
    return failure(new Error(`${pkg.bin} ${args.join(" ")}: 出力が空です`));
  try {
    return { type: "ok", value: v.parse(schema, JSON.parse(lastLine)) };
  } catch (e) {
    return failure(e);
  }
}
