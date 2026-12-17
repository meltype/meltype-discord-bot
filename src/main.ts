// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Meltype Contributors
//
// Meltype の Discord bot。スラッシュコマンドを受けて、ビルド済みの meltype-devtools (MELTYPE_VERSIONS の版) で打ち、結果を返す。

import { startBot } from "./bot.ts";
import { Runner } from "./runner.ts";
import * as utils from "./utils.ts";

// MELTYPE_VERSIONS は update-versions.sh が版を置くディレクトリ
await startBot(
  utils.env("DISCORD_TOKEN"),
  new Runner(utils.env("MELTYPE_VERSIONS")),
);
