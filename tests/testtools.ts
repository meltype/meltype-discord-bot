// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors

import { Jht, Repro, type ReproRequest } from "../src/runner.ts";
import { type GenericSchema, parse } from "valibot";

function ok<T>(value: T) {
  return {
    type: "ok" as const,
    value: value,
  };
}

async function fixture<T extends GenericSchema>(schema: T, filepath: string) {
  return parse(schema, await import(filepath));
}
export const fixtures = {
  ca: ok(await fixture(Repro, "./fixtures/ca.json")),
  jhtMiss: ok(await fixture(Jht, "./fixtures/jht-miss.json")),
  repro: ok(await fixture(Repro, "./fixtures/repro.json")),
  reproBacktick: ok(await fixture(Repro, "./fixtures/repro-backtick.json")),
};

export const mainSHA = "a".repeat(40);
export const releaseSHA = "b".repeat(40);
export const main = { label: "main", sha: mainSHA, bin: "" };
export const request = (overrides: Partial<ReproRequest>): ReproRequest => ({
  keys: "kyouhagoogle",
  last: "enter",
  learn: [],
  context: "",
  ...overrides,
});
