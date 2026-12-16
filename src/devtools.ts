// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors

import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import * as v from "valibot";

const execFileAsync = promisify(execFile);

/** update-versions.sh が置いた版。dir/<name> は <ラベル>@<SHA> への symlink で、その先が meltype-devtools のパッケージ。 */
export type Version = { label: string; sha: string; bin: string };

const Link = /^(main|v[^@/]+)@([0-9a-f]{40})$/;

/** dir/<name> の版。symlink が無ければ null (update-versions.sh がまだ置いていない)。 */
export async function readVersion(
  dir: string,
  name: "main" | "release",
): Promise<Version | null> {
  let target: string;
  try {
    target = await fs.readlink(path.join(dir, name));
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
    bin: path.join(dir, target, "bin", "meltype-devtools"),
  };
}

// DevTools は Mozc・llama-server を起動して数百 MB 使う。同時に動かすと bluebell の RAM が足りなくなるので、1 つずつ実行する
let tail: Promise<unknown> = Promise.resolve();
function serialized<T>(f: () => Promise<T>): Promise<T> {
  const p = tail.then(f);
  tail = p.catch(() => {});
  return p;
}

/** meltype-devtools の標準出力。 */
export const runText = (version: Version, args: string[]) =>
  serialized(async () => {
    const { stdout } = await execFileAsync(version.bin, args, {
      timeout: 60_000,
      maxBuffer: 4 * 1024 * 1024,
    });
    return stdout;
  });

/** meltype-devtools が最後の行に書く JSON。 */
export async function runJson<T extends v.GenericSchema>(
  schema: T,
  version: Version,
  args: string[],
): Promise<v.InferOutput<T>> {
  const lines = (await runText(version, args)).trim().split("\n");
  // split は 1 つ以上の要素を返す
  return v.parse(schema, JSON.parse(lines.at(-1)!));
}
