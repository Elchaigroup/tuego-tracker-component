// Italian, merged from one file per area of the app. Keys are the English text.
import type { Dictionary } from "../../i18n";
import { UI } from "./ui";
import { APP } from "./app";
import { ADMIN } from "./admin";
import { SHELL } from "./shell";
import { REPORT } from "./report";
import { EXPORT } from "./export";
import { AGENT } from "./agent";

export const IT: Dictionary = { ...SHELL, ...UI, ...APP, ...ADMIN, ...REPORT, ...EXPORT, ...AGENT };
