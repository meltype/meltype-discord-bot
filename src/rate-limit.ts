// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors

// コマンドは全員で 1 秒に 1 回まで、同時に 1 つまで
export class RateLimiter {
  private last = 0;
  private running = false;

  /** コマンドを受け付けるなら true。終わったら release を呼ぶ。 */
  public take() {
    const now = Date.now();
    if (this.running || now - this.last < 1000) return false;
    this.last = now;
    this.running = true;
    return true;
  }

  public release() {
    this.running = false;
  }
}
