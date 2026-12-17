import { Jht, Repro, type ReproRequest } from "../src/runner.ts";
import { GenericSchema, parse } from "valibot";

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
export const request = (overrides: Partial<ReproRequest>): ReproRequest => ({
  keys: "kyouhagoogle",
  last: "enter",
  learn: [],
  context: "",
  ...overrides,
});
