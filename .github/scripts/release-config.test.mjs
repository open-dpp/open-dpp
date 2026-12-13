// Run with: node --test ".github/scripts/*.test.mjs"
//
// Runs `changeset version` with the repo's own Changesets CLI, config and
// changelog module against a copy of the workspace manifests. The Release
// workflow runs only on main, so without this a Changesets upgrade that changes
// how the packages are versioned shows up only after it is merged.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CLI = join(ROOT, "node_modules", "@changesets", "cli", "bin.js");
const FIXED_SCOPE = "@open-dpp/";
const BUMPED = "@open-dpp/api-client";
const SUMMARY = "Sample change written by the release config test.";

let repo;
let workspaces;
let versionsBefore;

function listWorkspaces() {
  const listed = JSON.parse(
    execFileSync("pnpm", ["ls", "--recursive", "--depth", "-1", "--json"], {
      cwd: ROOT,
      encoding: "utf8",
    }),
  );
  return listed
    .filter(({ path }) => path !== ROOT)
    .map(({ name, path }) => ({ name, dir: relative(ROOT, path) }));
}

function git(...args) {
  execFileSync("git", args, { cwd: repo, encoding: "utf8" });
}

function readManifest(dir) {
  return JSON.parse(readFileSync(join(repo, dir, "package.json"), "utf8"));
}

function readChangelog(dir) {
  return readFileSync(join(repo, dir, "CHANGELOG.md"), "utf8");
}

function copyIntoRepo(path, options) {
  cpSync(join(ROOT, path), join(repo, path), options);
}

function fixedGroup() {
  return workspaces.filter(({ name }) => name.startsWith(FIXED_SCOPE));
}

describe("release config", () => {
  before(() => {
    repo = mkdtempSync(join(tmpdir(), "release-config-"));
    workspaces = listWorkspaces();

    copyIntoRepo("package.json");
    copyIntoRepo("pnpm-workspace.yaml");
    // Config and changelog module only: pending changesets on the branch
    // would change the release this test checks.
    copyIntoRepo(".changeset", { recursive: true, filter: (src) => !src.endsWith(".md") });
    workspaces.forEach(({ dir }) => {
      mkdirSync(join(repo, dir), { recursive: true });
      copyIntoRepo(join(dir, "package.json"));
    });
    // Lets the changelog module resolve `@changesets/changelog-github`.
    symlinkSync(join(ROOT, "node_modules"), join(repo, "node_modules"), "dir");

    git("init", "--quiet", "--initial-branch=main");
    git("config", "user.name", "Test");
    git("config", "user.email", "test@example.com");
    git("config", "commit.gpgsign", "false");
    git("add", "--all");
    git("commit", "--quiet", "--message", "base");

    versionsBefore = new Map(workspaces.map(({ name, dir }) => [name, readManifest(dir).version]));

    // Left uncommitted: without a commit, the changelog module has no commit
    // or pull request to look up on GitHub, so the test needs no token.
    writeFileSync(
      join(repo, ".changeset", "release-config-test.md"),
      ["---", `"${BUMPED}": patch`, "---", "", SUMMARY, ""].join("\n"),
    );
    execFileSync(process.execPath, [CLI, "version"], { cwd: repo, encoding: "utf8" });
  });

  after(() => {
    rmSync(repo, { recursive: true, force: true });
  });

  test("the fixed group has the published and the private packages in it", () => {
    const members = fixedGroup();
    assert.ok(members.some(({ dir }) => readManifest(dir).private === true));
    assert.ok(members.some(({ dir }) => readManifest(dir).private !== true));
  });

  test("moves every @open-dpp workspace to the same new version, private ones included", () => {
    const bumped = fixedGroup().find(({ name }) => name === BUMPED);
    const newVersion = readManifest(bumped.dir).version;
    assert.notEqual(newVersion, versionsBefore.get(BUMPED));

    const versions = Object.fromEntries(
      fixedGroup().map(({ name, dir }) => [name, readManifest(dir).version]),
    );
    const expected = Object.fromEntries(fixedGroup().map(({ name }) => [name, newVersion]));
    assert.deepEqual(versions, expected);
  });

  test("leaves workspaces outside the fixed group alone", () => {
    const others = workspaces.filter(({ name }) => !name.startsWith(FIXED_SCOPE));
    assert.ok(others.length > 0);
    others.forEach(({ name, dir }) => {
      assert.equal(readManifest(dir).version, versionsBefore.get(name), name);
    });
  });

  test("writes the changeset summary to the bumped package's changelog", () => {
    const bumped = fixedGroup().find(({ name }) => name === BUMPED);
    const changelog = readChangelog(bumped.dir);
    assert.match(changelog, new RegExp(`^## ${readManifest(bumped.dir).version}$`, "m"));
    assert.ok(changelog.includes(SUMMARY), changelog);
  });

  test("writes no 'Updated dependencies' lines", () => {
    fixedGroup().forEach(({ name, dir }) => {
      const changelog = readChangelog(dir);
      assert.match(changelog, new RegExp(`^## ${readManifest(dir).version}$`, "m"), name);
      assert.doesNotMatch(changelog, /Updated dependencies/, name);
    });
  });
});
