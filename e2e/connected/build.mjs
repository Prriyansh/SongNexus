// Builds the site as it is once everything is switched on (settings.mjs), for connected.config.mjs.
import { spawnSync } from "node:child_process";
import { SETTINGS } from "./settings.mjs";

const { status } = spawnSync("npm run build", { shell: true, stdio: "inherit", cwd: new URL("../..", import.meta.url), env: { ...process.env, ...SETTINGS } });
process.exit(status ?? 1);
