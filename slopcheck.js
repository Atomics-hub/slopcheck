#!/usr/bin/env node
"use strict";

const fs = require("node:fs/promises");
const https = require("node:https");

const EXAMPLE_TEXT = `AI answer:

Install the stack:
  npm install react express lodash super-auth-toolkit
  yarn add fast-json-secure
  pip install requests ml-trust-guard

package.json:
{
  "dependencies": {
    "react": "^19.0.0",
    "express": "^5.1.0",
    "lodash": "^4.17.21",
    "fast-json-secure": "^1.4.0"
  }
}

requirements.txt:
requests==2.32.3
ml-trust-guard==0.9.0

Code:
import React from "react";
const express = require("express");
const auth = require("super-auth-toolkit");
from requests import Session

Docs:
https://react.dev/learn
https://docs.python.org/3/
https://postal-marketplace-secure.com/login`;

const NODE_BUILTINS = new Set([
  "assert", "async_hooks", "buffer", "child_process", "cluster", "console", "constants", "crypto",
  "dgram", "diagnostics_channel", "dns", "domain", "events", "fs", "http", "http2", "https",
  "inspector", "module", "net", "os", "path", "perf_hooks", "process", "punycode", "querystring",
  "readline", "repl", "stream", "string_decoder", "sys", "timers", "tls", "tty", "url", "util",
  "v8", "vm", "worker_threads", "zlib"
]);

const PY_STDLIB = new Set([
  "abc", "argparse", "array", "asyncio", "base64", "binascii", "bisect", "calendar", "collections",
  "concurrent", "contextlib", "copy", "csv", "ctypes", "dataclasses", "datetime", "decimal", "email",
  "enum", "errno", "functools", "glob", "gzip", "hashlib", "heapq", "hmac", "html", "http", "importlib",
  "inspect", "io", "ipaddress", "itertools", "json", "logging", "math", "multiprocessing", "operator",
  "os", "pathlib", "pickle", "platform", "queue", "random", "re", "secrets", "shlex", "shutil", "signal",
  "socket", "sqlite3", "ssl", "statistics", "string", "subprocess", "sys", "tempfile", "threading",
  "time", "traceback", "typing", "unittest", "urllib", "uuid", "venv", "warnings", "xml", "zipfile"
]);

const CODE_EXTENSIONS = new Set([
  "c", "cc", "conf", "cpp", "css", "env", "go", "h", "html", "ini", "java", "js", "json", "jsx",
  "lock", "log", "md", "mjs", "py", "rb", "rs", "sh", "toml", "ts", "tsx", "txt", "xml", "yaml", "yml"
]);

const JSON_METADATA_KEYS = new Set([
  "author", "bin", "browser", "bugs", "description", "devDependencies", "dependencies", "engines",
  "exports", "files", "homepage", "keywords", "license", "main", "module", "name", "optionalDependencies",
  "peerDependencies", "private", "repository", "scripts", "type", "types", "version"
]);

const FLAGS_WITH_VALUE = new Set([
  "-r", "--requirement", "-c", "--constraint", "--index-url", "--extra-index-url", "--find-links",
  "--trusted-host", "--proxy", "--python", "--registry", "--cache", "--prefix", "--target", "--global-style"
]);

const COLORS = process.stdout.isTTY && !process.env.NO_COLOR;
const colorCodes = {
  green: "\x1b[32m",
  red: "\x1b[31m",
  cyan: "\x1b[36m",
  yellow: "\x1b[33m",
  dim: "\x1b[2m",
  reset: "\x1b[0m"
};

if (require.main === module) {
  main().catch((error) => {
    console.error(`slopcheck: ${error.message || error}`);
    process.exitCode = 2;
  });
}

async function main() {
  const arg = process.argv[2];
  if (arg === "-h" || arg === "--help") {
    printUsage();
    return;
  }

  const text = arg === "--example" ? EXAMPLE_TEXT : await readInput(arg);
  const items = extractItems(text);
  if (!items.length) {
    console.log("slopcheck: no packages or domains found");
    return;
  }

  const results = await Promise.all(items.map(checkItem));
  printResults(results);
}

function printUsage() {
  console.log(`Usage:
  node slopcheck.js file.txt
  cat answer.txt | node slopcheck.js
  node slopcheck.js --example`);
}

async function readInput(filePath) {
  if (filePath) return fs.readFile(filePath, "utf8");
  if (process.stdin.isTTY) {
    printUsage();
    process.exit(2);
  }

  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

function extractItems(text) {
  const packages = new Map();
  const domains = new Map();
  const lines = text.split(/\r?\n/);

  extractInstallCommands(text, packages);
  extractJsImports(text, packages);
  extractPythonImports(lines, packages);
  extractPackageJsonLines(lines, packages);
  extractRequirementsLines(lines, packages);
  extractDomains(text, domains);

  return [...packages.values(), ...domains.values()];
}

function extractInstallCommands(text, packages) {
  const npmRe = /(?:^|[;&|]\s*)\s*(?:[$>]\s*)?(?:(?:npm|pnpm)\s+(?:install|i|add)|yarn\s+add|bun\s+add)\s+([^\n;&|]+)/gim;
  const pipRe = /(?:^|[;&|]\s*)\s*(?:[$>]\s*)?(?:(?:python3?|py)\s+-m\s+pip|pip3?|uv\s+pip)\s+install\s+([^\n;&|]+)/gim;
  let match;

  while ((match = npmRe.exec(text))) {
    for (const token of commandTokens(match[1])) {
      addPackage(packages, "npm", normalizeNpmInstall(token), "install command", token);
    }
  }

  while ((match = pipRe.exec(text))) {
    for (const token of commandTokens(match[1])) {
      addPackage(packages, "pypi", normalizePypiSpec(token), "install command", token);
    }
  }
}

function extractJsImports(text, packages) {
  const importRe = /\bimport\s+(?:[^'";\n]*?\s+from\s+)?["']([^"']+)["']/g;
  const dynamicImportRe = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;
  const requireRe = /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;
  let match;

  while ((match = importRe.exec(text))) {
    addPackage(packages, "npm", normalizeNpmImport(match[1]), "import", match[1]);
  }
  while ((match = dynamicImportRe.exec(text))) {
    addPackage(packages, "npm", normalizeNpmImport(match[1]), "import()", match[1]);
  }
  while ((match = requireRe.exec(text))) {
    addPackage(packages, "npm", normalizeNpmImport(match[1]), "require()", match[1]);
  }
}

function extractPythonImports(lines, packages) {
  for (const original of lines) {
    const line = stripInlineComment(original).trim();
    if (!line || line.startsWith(".")) continue;

    let match = line.match(/^import\s+(.+)$/);
    if (match) {
      for (const part of match[1].split(",")) {
        const name = part.trim().split(/\s+as\s+/i)[0].split(".")[0];
        addPackage(packages, "pypi", normalizePythonImport(name), "python import", part.trim());
      }
      continue;
    }

    match = line.match(/^from\s+([A-Za-z_][A-Za-z0-9_.]*)\s+import\b/);
    if (match) {
      addPackage(packages, "pypi", normalizePythonImport(match[1].split(".")[0]), "python from-import", match[1]);
    }
  }
}

function extractPackageJsonLines(lines, packages) {
  const depRe = /^[\s,]*["']([^"']+)["']\s*:\s*["']((?:[\^~<>=]*\d)|latest|next|beta|alpha|workspace:|npm:|file:|\*)[^"']*["']/i;
  for (const line of lines) {
    const match = line.match(depRe);
    if (!match) continue;
    const key = match[1].trim();
    if (JSON_METADATA_KEYS.has(key)) continue;
    addPackage(packages, "npm", normalizeNpmInstall(key), "package.json", line.trim());
  }
}

function extractRequirementsLines(lines, packages) {
  const reqRe = /^\s*([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]+\])?\s*(?:===|==|~=|!=|<=|>=|<|>|=|$)/;
  for (const original of lines) {
    const line = stripInlineComment(original).trim();
    if (!line || line.startsWith("-") || line.includes("{") || line.includes(":")) continue;
    const match = line.match(reqRe);
    if (!match) continue;
    const packagePart = normalizePypiSpec(line);
    if (!packagePart) continue;
    const hasVersionSignal = /(?:===|==|~=|!=|<=|>=|<|>|=)/.test(line) || line === match[1];
    if (hasVersionSignal) addPackage(packages, "pypi", packagePart, "requirements.txt", original.trim());
  }
}

function extractDomains(text, domains) {
  const urlRe = /https?:\/\/[^\s<>"'`)\]}]+/gi;
  let match;
  while ((match = urlRe.exec(text))) {
    const raw = trimTrailingPunctuation(match[0]);
    try {
      const parsed = new URL(raw);
      addDomain(domains, parsed.hostname, "URL", raw);
    } catch (_) {
      // Ignore malformed URLs.
    }
  }

  const domainRe = /(^|[^@\w-])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})(?![\w-])/gi;
  while ((match = domainRe.exec(text))) {
    addDomain(domains, match[2], "bare domain", match[2]);
  }
}

function commandTokens(argString) {
  const rawTokens = argString.match(/"[^"]+"|'[^']+'|`[^`]+`|[^\s]+/g) || [];
  const tokens = [];
  for (let i = 0; i < rawTokens.length; i++) {
    let token = stripQuotes(rawTokens[i]);
    if (!token || token === "\\" || token === "--") continue;
    if (token.startsWith("-")) {
      const flag = token.split("=")[0];
      if (FLAGS_WITH_VALUE.has(flag) && !token.includes("=")) i++;
      continue;
    }
    tokens.push(token);
  }
  return tokens;
}

function addPackage(map, ecosystem, name, source, raw) {
  if (!name) return;
  const normalized = ecosystem === "npm" ? normalizeNpmInstall(name) : normalizePypiSpec(name);
  if (!normalized) return;
  if (ecosystem === "npm" && NODE_BUILTINS.has(normalized.replace(/^node:/, ""))) return;
  if (ecosystem === "pypi" && PY_STDLIB.has(normalized.split(/[._-]/)[0].toLowerCase())) return;

  const key = `package:${ecosystem}:${normalized.toLowerCase()}`;
  if (!map.has(key)) {
    map.set(key, {
      id: key,
      type: "package",
      ecosystem,
      name: normalized,
      source,
      raw
    });
  }
}

function addDomain(map, domain, source, raw) {
  let normalized = String(domain || "").toLowerCase().replace(/\.$/, "");
  if (!normalized || normalized === "localhost" || normalized.includes("..")) return;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(normalized)) return;
  const labels = normalized.split(".");
  if (labels.some((part) => !part || part.startsWith("-") || part.endsWith("-"))) return;
  const tld = labels[labels.length - 1];
  if (labels.length === 2 && CODE_EXTENSIONS.has(tld)) return;

  const key = `domain:${normalized}`;
  if (!map.has(key)) {
    map.set(key, {
      id: key,
      type: "domain",
      name: normalized,
      source,
      raw
    });
  }
}

function normalizeNpmImport(spec) {
  let clean = stripQuotes(spec).trim();
  if (!clean || clean.startsWith(".") || clean.startsWith("/") || clean.startsWith("#")) return null;
  if (clean.startsWith("node:")) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(clean)) return null;

  if (clean.startsWith("@")) {
    const parts = clean.split("/");
    if (parts.length < 2) return null;
    return normalizeNpmInstall(`${parts[0]}/${parts[1]}`);
  }

  return normalizeNpmInstall(clean.split("/")[0]);
}

function normalizeNpmInstall(spec) {
  let clean = stripQuotes(spec).trim();
  clean = trimTrailingPunctuation(clean);
  clean = clean.replace(/^npm:/, "");
  if (!clean || /^[a-z][a-z0-9+.-]*:/i.test(clean)) return null;
  if (/^(github|gitlab|bitbucket):/i.test(clean)) return null;

  if (clean.startsWith("@")) {
    const match = clean.match(/^(@[a-z0-9._~-]+\/[a-z0-9._~-]+)(?:@.*)?$/i);
    return match ? match[1].toLowerCase() : null;
  }

  if (clean.includes("/")) return null;
  const match = clean.match(/^([a-z0-9._~-]+)(?:@.*)?$/i);
  if (!match) return null;
  const name = match[1].toLowerCase();
  return NODE_BUILTINS.has(name) ? null : name;
}

function normalizePythonImport(name) {
  const clean = String(name || "").trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(clean)) return null;
  return PY_STDLIB.has(clean.toLowerCase()) ? null : clean;
}

function normalizePypiSpec(spec) {
  let clean = stripQuotes(spec).trim();
  clean = trimTrailingPunctuation(clean);
  if (!clean || /^[a-z][a-z0-9+.-]*:/i.test(clean)) return null;
  clean = clean.split(/\s+@\s+/)[0];
  clean = clean.split(/===|==|~=|!=|<=|>=|<|>|=/)[0];
  clean = clean.replace(/\[.*?\]/, "").trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(clean)) return null;
  return clean;
}

function stripInlineComment(line) {
  const hash = line.indexOf("#");
  return hash === -1 ? line : line.slice(0, hash);
}

function stripQuotes(value) {
  return String(value || "").trim().replace(/^["'`]+|["'`]+$/g, "");
}

function trimTrailingPunctuation(value) {
  return String(value || "").replace(/[),.;:!?]+$/g, "");
}

async function checkItem(item) {
  try {
    if (item.type === "domain") return await checkDomain(item);
    return item.ecosystem === "npm" ? await checkNpm(item) : await checkPypi(item);
  } catch (error) {
    return {
      ...item,
      status: "unknown",
      why: `request failed: ${error.message || error}`
    };
  }
}

async function checkNpm(item) {
  const res = await request(`https://registry.npmjs.org/${encodeURIComponent(item.name)}`);
  if (res.status === 200) {
    const data = safeJson(res.body);
    const created = data && data.time && data.time.created;
    return {
      ...item,
      status: "published",
      why: created
        ? `Published on npm ${formatAge(created)}. Registry presence and age do not establish safety.`
        : "Published on npm. Registry presence does not establish safety."
    };
  }
  if (res.status === 404) return { ...item, status: "phantom", why: "npm registry returned 404; this package name does not exist there" };
  return { ...item, status: "unknown", why: `npm registry returned HTTP ${res.status}` };
}

async function checkPypi(item) {
  const res = await request(`https://pypi.org/pypi/${encodeURIComponent(item.name)}/json`);
  if (res.status === 200) {
    const data = safeJson(res.body);
    const created = earliestPypiRelease(data);
    return {
      ...item,
      status: "published",
      why: created
        ? `Published on PyPI ${formatAge(created)}. Registry presence and age do not establish safety.`
        : "Published on PyPI. Registry presence does not establish safety."
    };
  }
  if (res.status === 404) return { ...item, status: "phantom", why: "PyPI returned 404; this package name does not exist there" };
  return { ...item, status: "unknown", why: `PyPI returned HTTP ${res.status}` };
}

async function checkDomain(item) {
  const bootstrap = await request("https://data.iana.org/rdap/dns.json");
  if (bootstrap.status !== 200) {
    return { ...item, status: "unknown", why: `IANA RDAP bootstrap returned HTTP ${bootstrap.status}` };
  }

  const baseUrl = rdapBaseUrl(safeJson(bootstrap.body), item.name);
  if (!baseUrl) {
    return { ...item, status: "unknown", why: "No authoritative RDAP service was listed for this domain's TLD" };
  }

  let finalNotFound = false;
  for (const candidate of domainCandidates(item.name)) {
    const res = await request(`${baseUrl.replace(/\/$/, "")}/domain/${encodeURIComponent(candidate)}`);
    if (res.status === 200) {
      const data = safeJson(res.body);
      const registeredAt = registrationDate(data);
      const ageDays = ageInDays(registeredAt);
      const recentlyRegistered = ageDays !== null && ageDays < 30;
      return {
        ...item,
        status: recentlyRegistered ? "new" : "registered",
        registeredDomain: candidate,
        registeredAt,
        ageDays,
        why: domainRegistrationMessage(candidate, registeredAt, recentlyRegistered)
      };
    }
    if (res.status === 400 || res.status === 404) {
      finalNotFound = true;
      continue;
    }
    return { ...item, status: "unknown", why: `RDAP returned HTTP ${res.status} for ${candidate}` };
  }

  return finalNotFound
    ? { ...item, status: "phantom", why: "RDAP found no registered domain for this hostname; verify before visiting" }
    : { ...item, status: "unknown", why: "RDAP could not determine registration" };
}

function safeJson(body) {
  try {
    return JSON.parse(body);
  } catch (_) {
    return null;
  }
}

function earliestPypiRelease(data) {
  if (!data || !data.releases || typeof data.releases !== "object") return null;
  const dates = Object.values(data.releases)
    .flat()
    .map((file) => file && (file.upload_time_iso_8601 || file.upload_time))
    .filter(Boolean)
    .map((value) => new Date(value))
    .filter((date) => Number.isFinite(date.getTime()))
    .sort((a, b) => a - b);
  return dates.length ? dates[0].toISOString() : null;
}

function rdapBaseUrl(bootstrap, domain) {
  if (!bootstrap || !Array.isArray(bootstrap.services)) return null;
  const tld = String(domain || "").toLowerCase().split(".").pop();
  for (const service of bootstrap.services) {
    const tlds = Array.isArray(service[0]) ? service[0].map((value) => String(value).toLowerCase()) : [];
    const urls = Array.isArray(service[1]) ? service[1] : [];
    if (tlds.includes(tld) && urls.length) return urls[0];
  }
  return null;
}

function domainCandidates(domain) {
  const labels = String(domain || "").toLowerCase().split(".").filter(Boolean);
  const candidates = [];
  for (let index = 0; index <= labels.length - 2; index++) {
    candidates.push(labels.slice(index).join("."));
  }
  return candidates;
}

function registrationDate(data) {
  if (!data || !Array.isArray(data.events)) return null;
  const event = data.events.find((entry) => entry && entry.eventAction === "registration" && entry.eventDate);
  return event ? event.eventDate : null;
}

function ageInDays(value, now = Date.now()) {
  if (!value) return null;
  const then = new Date(value).getTime();
  if (!Number.isFinite(then)) return null;
  return Math.max(0, Math.floor((now - then) / 86400000));
}

function formatAge(value) {
  const ageDays = ageInDays(value);
  const date = new Date(value);
  if (ageDays === null || !Number.isFinite(date.getTime())) return "(first-publish date unavailable)";
  return `${date.toISOString().slice(0, 10)} (${humanAge(ageDays)} ago)`;
}

function humanAge(days) {
  if (days < 1) return "less than a day";
  if (days < 60) return `${days} day${days === 1 ? "" : "s"}`;
  if (days < 730) return `${Math.floor(days / 30)} months`;
  return `${Math.floor(days / 365)} years`;
}

function domainRegistrationMessage(candidate, registeredAt, recentlyRegistered) {
  if (!registeredAt) {
    return `RDAP confirms ${candidate} is registered, but its creation date was unavailable. Registration is not a safety verdict.`;
  }
  const dated = formatAge(registeredAt);
  return recentlyRegistered
    ? `RDAP confirms ${candidate} was registered ${dated}. Under 30 days old: review carefully; age alone is not proof of abuse.`
    : `RDAP confirms ${candidate} was registered ${dated}. Registration and age do not establish safety.`;
}

async function request(url) {
  if (typeof fetch === "function") {
    const res = await fetch(url, {
      headers: {
        "user-agent": "slopcheck/0.1"
      }
    });
    return {
      status: res.status,
      body: await res.text()
    };
  }

  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { "user-agent": "slopcheck/0.1" } }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        resolve({
          status: res.statusCode || 0,
          body: Buffer.concat(chunks).toString("utf8")
        });
      });
    });
    req.setTimeout(12000, () => req.destroy(new Error("request timed out")));
    req.on("error", reject);
  });
}

function printResults(results) {
  const exists = results.filter((item) => ["published", "registered", "new"].includes(item.status)).length;
  const phantom = results.filter((item) => item.status === "phantom").length;
  const unknown = results.filter((item) => item.status === "unknown").length;
  const packages = results.filter((item) => item.type === "package").length;
  const domains = results.filter((item) => item.type === "domain").length;

  console.log(`slopcheck: ${results.length} found (${packages} packages, ${domains} domains)`);
  console.log(`${paint("cyan", `${exists} registered/published`)}  ${paint("red", `${phantom} not found`)}  ${paint("yellow", `${unknown} unknown`)}`);
  console.log("");

  for (const item of results) {
    const label = item.status === "published"
      ? paint("cyan", "PUBLISHED - not vetted")
      : item.status === "registered"
        ? paint("cyan", "REGISTERED - not vetted")
        : item.status === "new"
          ? paint("yellow", "NEWLY REGISTERED")
          : item.status === "phantom"
            ? paint("red", "NOT FOUND")
            : paint("yellow", "UNKNOWN");
    const kind = item.type === "package" ? `${item.ecosystem} package` : "domain";
    const name = item.type === "package" ? `${item.name} (${item.ecosystem})` : item.name;
    console.log(`${label.padEnd(COLORS ? label.length : 22)} ${paint(item.status === "phantom" ? "red" : "cyan", name)}`);
    console.log(`  ${item.why}`);
    console.log(`  ${paint("dim", `${kind}; ${item.source}${item.raw ? `; ${item.raw}` : ""}`)}`);
  }
}

function paint(color, text) {
  if (!COLORS) return text;
  return `${colorCodes[color]}${text}${colorCodes.reset}`;
}

module.exports = {
  ageInDays,
  domainCandidates,
  domainRegistrationMessage,
  earliestPypiRelease,
  humanAge,
  rdapBaseUrl,
  registrationDate,
  safeJson
};
