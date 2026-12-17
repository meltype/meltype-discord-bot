import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import * as v from "valibot";

export function env(name: string) {
  const value = process.env[name];
  if (value == null || value === "")
    throw new Error(`${name} を設定してください`);
  return value satisfies string;
}
export const DEFAULT_ERROR_MESSAGE = "⚠️ 実行できませんでした。";

export const execFileAsync = promisify(execFile);

/**
 * @returns block
 * @throws
 */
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

export const Result = <T extends v.GenericSchema>(schema: T) =>
  v.union([
    v.object({ type: v.literal("ok"), value: schema }),
    v.object({
      type: v.literal("error"),
      error: v.object({ message: v.string() }),
    }),
  ]);
export type Result<T, E = Error> =
  | {
      type: "ok";
      value: T;
    }
  | { type: "error"; error: E };

/**  このメッセージはユーザーに直接表示されるため、private な情報を入れてはいけない。 */
export class PrintableError extends Error {}
/**   テスト用のエラー、 テスト中にのみ使う (console.error に出ない)。 */
export class TestError extends Error {}

export class PackageNotReady extends PrintableError {
  constructor(public version: string) {
    super();
    this.message = `バージョン: ${version} がまだ用意できていません。`;
  }
}
