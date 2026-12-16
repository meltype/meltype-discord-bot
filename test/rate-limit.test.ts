// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors

import assert from "node:assert/strict";
import { test } from "node:test";
import { rateLimiter } from "../src/rate-limit.ts";

test("rateLimiter: 利用者ごとに、期間内の件数を数える", () => {
  const take = rateLimiter(2, 1000);
  assert.equal(take("a", 0), null);
  assert.equal(take("a", 100), null);
  assert.equal(take("a", 200), 800);
  assert.equal(take("b", 200), null);
  assert.equal(take("a", 1000), null);
  assert.equal(take("a", 1050), 50);
});
