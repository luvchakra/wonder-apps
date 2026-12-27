/**
 * Where the largest models are kept: static files on free hosting that can't send a bill, apart from this
 * site so that they don't use up its monthly allowance. Only a tool's worker may reach it (next.config.ts);
 * nothing of the visitor's is ever sent there. Put changed files under a new folder name, because browsers
 * keep each one for a year.
 */
export const FILES_HOST = "https://wonderapps-files.pages.dev";
