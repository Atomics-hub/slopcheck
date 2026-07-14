"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const {
  ageInDays,
  domainCandidates,
  domainRegistrationMessage,
  earliestPypiRelease,
  rdapBaseUrl,
  registrationDate
} = require("../slopcheck.js");

test("finds the authoritative RDAP base for a domain TLD", () => {
  const bootstrap = {
    services: [
      [["org"], ["https://rdap.example/rdap/"]],
      [["com"], ["https://rdap.example/com/v1/"]]
    ]
  };
  assert.equal(rdapBaseUrl(bootstrap, "docs.example.com"), "https://rdap.example/com/v1/");
});

test("checks a hostname and each parent registration candidate", () => {
  assert.deepEqual(domainCandidates("deep.docs.python.org"), [
    "deep.docs.python.org",
    "docs.python.org",
    "python.org"
  ]);
});

test("extracts RDAP registration date and computes age", () => {
  const data = {
    events: [
      { eventAction: "last changed", eventDate: "2026-07-10T00:00:00Z" },
      { eventAction: "registration", eventDate: "2026-07-01T00:00:00Z" }
    ]
  };
  assert.equal(registrationDate(data), "2026-07-01T00:00:00Z");
  assert.equal(ageInDays("2026-07-01T00:00:00Z", Date.parse("2026-07-14T00:00:00Z")), 13);
});

test("new registration warning does not claim maliciousness or safety", () => {
  const message = domainRegistrationMessage("example.test", "2026-07-01T00:00:00Z", true);
  assert.match(message, /Under 30 days old/);
  assert.match(message, /not proof of abuse/);
  assert.doesNotMatch(message, /\bsafe\b/i);
});

test("old registration is still explicitly not a safety verdict", () => {
  const message = domainRegistrationMessage("example.test", "2000-01-01T00:00:00Z", false);
  assert.match(message, /do not establish safety/);
});

test("finds the earliest PyPI upload date", () => {
  const data = {
    releases: {
      "2.0.0": [{ upload_time_iso_8601: "2025-05-01T00:00:00Z" }],
      "1.0.0": [{ upload_time_iso_8601: "2024-01-01T00:00:00Z" }]
    }
  };
  assert.equal(earliestPypiRelease(data), "2024-01-01T00:00:00.000Z");
});

test("browser UI never presents registry existence as REAL or safe", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.doesNotMatch(html, />REAL</);
  assert.doesNotMatch(html, /Green means/i);
  assert.match(html, /REGISTERED — NOT VETTED/);
  assert.match(html, /Existence and age are risk signals, never a safety verdict/);
});
