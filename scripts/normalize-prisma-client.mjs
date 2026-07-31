#!/usr/bin/env node

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const generatedConfig = path.join(root, "app/generated/prisma/internal/class.ts");
const contents = await readFile(generatedConfig, "utf8");
const normalized = contents.replaceAll(root, "/workspace");

if (normalized !== contents) {
  await writeFile(generatedConfig, normalized);
}