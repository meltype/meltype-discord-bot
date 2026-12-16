// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors

// コマンドは全員で 1 秒に 1 回まで
let last = 0;

/** コマンドを受け付けるなら true。 */
export function take() {
  const now = Date.now();
  if (now - last < 1000) return false;
  last = now;
  return true;
}
