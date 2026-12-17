// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors

import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import { promisify } from "node:util";

export function env(name: string) {
  const value = process.env[name];
  if (value == null || value === "")
    throw new Error(`${name} を設定してください`);
  return value satisfies string;
}

export const execFileAsync = promisify(execFile);

export async function tryReadlink(
  path: string,
): Promise<
  | { type: "ok"; path: string }
  | { type: "enoent" }
  | { type: "unknownError"; error: unknown }
> {
  try {
    return {
      type: "ok",
      path: await fs.readlink(path),
    };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT")
      return { type: "enoent" };
    return { type: "unknownError", error: e };
  }
}

export type Result<T, E = Error> =
  | {
      type: "ok";
      value: T;
    }
  | { type: "error"; error: E };

/** このメッセージはユーザーに直接表示されるため、private な情報を入れてはいけない。 */
export class PrintableError extends Error {}

export class PackageNotReady extends PrintableError {
  constructor(public version: string) {
    super();
    this.message = `バージョン: ${version} がまだ用意できていません。`;
  }
}

/** ユーザーに見せるエラーの文。PrintableError 以外は中身を見せない (ログはエラーを受けた側が出す)。 */
export function errorMessage(e: unknown) {
  return e instanceof PrintableError
    ? `⚠️ ${e.message}`
    : "⚠️ 実行できませんでした。";
}
