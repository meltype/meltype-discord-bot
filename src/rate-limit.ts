// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors

// コマンドは全員で 1 秒に 1 回まで
export class RateLimiter {
  private last = 0;

  /** コマンドを受け付けるなら true。 */
  public take() {
    const now = Date.now();
    if (now - this.last < 1000) return false;
    this.last = now;
    return true;
  }
}
