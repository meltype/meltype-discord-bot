// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors

/**
 * 利用者ごとに、直近 windowMs の間に受け付けたコマンドを limit 件までにする。
 * 返す関数は、受け付けたら null、超えていたら次に受け付けられるまでの ms を返す。
 */
export function rateLimiter(limit: number, windowMs: number) {
  const accepted = new Map<string, number[]>();
  return (user: string, now: number): number | null => {
    const recent = (accepted.get(user) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) {
      accepted.set(user, recent);
      // recent は limit (1 以上) 件あり、古い順に並ぶ
      return recent[0]! + windowMs - now;
    }
    recent.push(now);
    accepted.set(user, recent);
    return null;
  };
}
