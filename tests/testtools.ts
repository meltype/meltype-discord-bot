// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors

import { parse } from "valibot";
import { Jht, Repro, type ReproRequest } from "../src/runner.ts";
import ca from "./fixtures/ca.json" with { type: "json" };
import jhtMiss from "./fixtures/jht-miss.json" with { type: "json" };
import repro from "./fixtures/repro.json" with { type: "json" };
import reproBacktick from "./fixtures/repro-backtick.json" with {
  type: "json",
};

const ok = <T>(value: T) => ({ type: "ok" as const, value });

export const fixtures = {
  ca: ok(parse(Repro, ca)),
  jhtMiss: ok(parse(Jht, jhtMiss)),
  repro: ok(parse(Repro, repro)),
  reproBacktick: ok(parse(Repro, reproBacktick)),
};

export const main = { label: "main", sha: "a".repeat(40), bin: "" };
export const release = { label: "v1.9.0", sha: "b".repeat(40), bin: "" };
export const request = (overrides: Partial<ReproRequest>): ReproRequest => ({
  keys: "kyouhagoogle",
  last: "enter",
  learn: [],
  context: "",
  ...overrides,
});
