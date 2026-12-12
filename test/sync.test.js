#!/usr/bin/env node
"use strict"

const assert = require("node:assert/strict")
const crypto = require("node:crypto")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { execFileSync, spawnSync } = require("node:child_process")
const { DatabaseSync } = require("node:sqlite")

const root = path.resolve(__dirname, "..")
const bin = path.join(root, "bin", "tokensight")
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "tokensight-sync-test-"))
const data = path.join(temp, "data")
const ledgers = path.join(data, "opencode", "token-ledger")
const directory = "/tmp/tokensight-sync-fixture"
const dbFile = path.join(temp, "opencode.db")

const zero = () => ({ input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 })
const tokens = (input) => ({ ...zero(), input })
const usage = (input, count = 1) => ({ tokens: tokens(input), cost: 0, count })
const hash = (value) => crypto.createHash("sha1").update(value).digest("hex").slice(0, 12)

function row(id, input, extra = {}) {
  return {
    id,
    title: `Session ${id}`,
    directory,
    created: Date.now() - 86_400_000,
    updated: Date.now(),
    firstSeen: Date.now() - 86_400_000,
    lastSeen: Date.now(),
    tokens: tokens(input),
    cost: 0,
    accounted: tokens(input),
    accountedCost: 0,
    stepTotal: tokens(input),
    stepCost: 0,
    auxTotal: zero(),
    auxCost: 0,
    snapshot: tokens(input),
    snapshotCost: 0,
    baseline: zero(),
    baselineCost: 0,
    baselineInTotals: false,
    models: {},
    steps: 1,
    deleted: false,
    ...extra,
  }
}

function run(args, env = {}) {
  return execFileSync(process.execPath, [bin, ...args], {
    env: { ...process.env, XDG_DATA_HOME: data, OPENCODE_DB: dbFile, NODE_NO_WARNINGS: "1", ...env },
    encoding: "utf8",
  })
}

try {
  fs.mkdirSync(ledgers, { recursive: true })
  const ledgerFile = path.join(ledgers, `ledger-${hash(directory)}.json`)
  fs.writeFileSync(
    ledgerFile,
    JSON.stringify({
      version: 1,
      location: { directory, key: hash(directory) },
      createdAt: Date.now(),
      updatedAt: Date.now(),
      daysVersion: 3,
      sessions: {
        old: row("old", 100),
        gone: row("gone", 50, { models: { "test/gone": usage(50) } }),
        moved: row("moved", 40, { movedTo: "/tmp/tokensight-moved-away" }),
        back: row("back", 60, { movedTo: "/tmp/tokensight-moved-away" }),
        forked: row("forked", 300, {
          forkedFrom: "parent",
          baseline: tokens(100),
          baselineInTotals: false,
        }),
      },
      days: {},
      models: {},
      totals: { ...usage(0), sessions: 0, deletedSessions: 0, steps: 0 },
      seenEvents: [],
      seenSteps: [],
    }),
  )

  const db = new DatabaseSync(dbFile)
  db.exec(`
    create table session_v2 (
      id text primary key,
      project_id text not null default '',
      parent_id text,
      fork_session_id text,
      fork_boundary text,
      directory text not null,
      title text,
      model text,
      cost real not null default 0,
      tokens_input integer not null default 0,
      tokens_output integer not null default 0,
      tokens_reasoning integer not null default 0,
      tokens_cache_read integer not null default 0,
      tokens_cache_write integer not null default 0,
      time_created integer not null,
      time_updated integer not null
    );
    create table session_message (
      id text primary key,
      session_id text not null,
      type text not null,
      seq integer not null,
      time_created integer not null,
      time_updated integer not null,
      data text not null
    );
  `)

  const now = Date.now()
  const insertSession = db.prepare(
    `insert into session_v2
      (id, project_id, parent_id, fork_session_id, directory, title, model, cost,
       tokens_input, tokens_output, tokens_reasoning, tokens_cache_read, tokens_cache_write,
       time_created, time_updated)
     values (?, '', null, ?, ?, ?, null, 0, ?, 0, 0, 0, 0, ?, ?)`,
  )
  insertSession.run("old", null, directory, "Old", 200, now - 10_000, now)
  insertSession.run("forked", "parent", directory, "Forked", 300, now - 60_000, now)
  insertSession.run("compact", null, directory, "Compaction", 80, now - 10_000, now)
  insertSession.run("newfork", "parent", directory, "New fork", 40, now - 30_000, now)
  insertSession.run("back", null, directory, "Moved back", 60, now - 10_000, now)
  // Keep the move source folder alive in the database so sync has to rebuild
  // that ledger; otherwise it is never touched and the bug cannot appear.
  insertSession.run(
    "stay",
    null,
    "/tmp/tokensight-moved-source",
    "Still here",
    0,
    now - 2_000,
    now - 1_000,
  )

  const insertMessage = db.prepare(
    `insert into session_message (id, session_id, type, seq, time_created, time_updated, data)
     values (?, ?, ?, ?, ?, ?, ?)`,
  )
  const message = (id, session, type, seq, at, model, input) =>
    insertMessage.run(
      id,
      session,
      type,
      seq,
      at,
      at,
      JSON.stringify({
        time: type === "assistant" ? { completed: at } : undefined,
        tokens: tokens(input),
        cost: 0,
        model: { providerID: "test", id: model },
      }),
    )

  message("m1", "old", "assistant", 1, now - 9_000, "old", 200)
  message("m2", "forked", "assistant", 1, now - 70_000, "before", 100)
  message("m3", "forked", "assistant", 2, now - 50_000, "after", 20)
  message("m4", "forked", "compaction", 3, now - 40_000, "compact", 30)
  message("m5", "compact", "assistant", 1, now - 8_000, "small", 20)
  message("m6", "compact", "compaction", 2, now - 7_000, "compact", 30)
  message("m12", "back", "assistant", 1, now - 9_000, "back", 60)

  const target = "/tmp/tokensight-sync-target"
  insertSession.run("legacy", null, target, "Legacy move", 100, now - 20_000, now - 15_000)
  message("m7", "legacy", "assistant", 1, now - 18_000, "legacy", 100)
  insertSession.run("legacy2", null, target, "Legacy 0.4.1 move", 30, now - 12_000, now - 11_000)
  message("m11", "legacy2", "assistant", 1, now - 12_000, "legacy2", 30)
  const forkTarget = "/tmp/tokensight-sync-fork-target"
  insertSession.run("forkmoved", "parent", forkTarget, "Fork moved", 200, now - 20_000, now - 9_000)
  message("m8", "forkmoved", "assistant", 1, now - 9_000, "postmove", 50)
  message("m9", "newfork", "assistant", 1, now - 80_000, "inherited", 100)
  message("m10", "newfork", "assistant", 2, now - 20_000, "own", 40)
  db.close()

  const sourceLedger = path.join(ledgers, `ledger-${hash("/tmp/tokensight-moved-source")}.json`)
  fs.writeFileSync(
    sourceLedger,
    JSON.stringify({
      version: 1,
      location: { directory: "/tmp/tokensight-moved-source", key: hash("/tmp/tokensight-moved-source") },
      updatedAt: now - 20_000,
      days: { [new Date(now - 18_000).toISOString().slice(0, 10)]: usage(100) },
      models: { "test/legacy": usage(100) },
      sessions: {
        legacy: row("legacy", 100, {
          directory: "/tmp/tokensight-moved-source",
          lastSeen: now - 10_000,
        }),
        legacy2: row("legacy2", 30, {
          // An older plugin rewrote the row's directory in place instead of
          // marking it as moved.
          directory: target,
          lastSeen: now - 10_000,
        }),
        forkmoved: row("forkmoved", 100, {
          directory: "/tmp/tokensight-moved-source",
          forkedFrom: "parent",
          baseline: tokens(50),
          baselineInTotals: false,
          lastSeen: now - 10_000,
        }),
      },
    }),
  )

  const syncOutput = run(["sync", "--no-color"])
  assert.match(syncOutput, /kept existing catalog/)
  assert.match(syncOutput, /tokensight prices to refresh/)

  const afterSync = JSON.parse(fs.readFileSync(ledgerFile, "utf8"))
  assert.equal(afterSync.sessions.gone.deleted, true, "database deletions become tombstones")
  assert.equal(afterSync.sessions.moved.deleted, false, "moved sessions are not tombstones")
  assert.equal(afterSync.sessions.moved.movedTo, "/tmp/tokensight-moved-away")
  assert.equal(afterSync.sessions.back.movedTo, undefined, "a session that moved back is live again")
  assert.equal(afterSync.models["test/back"].tokens.input, 60)
  assert.equal(afterSync.sessions.old.tokens.input, 200, "existing rows are rebuilt")
  assert.equal(afterSync.sessions.forked.tokens.input, 300, "fork own usage is preserved")
  assert.equal(afterSync.sessions.compact.tokens.input, 80)
  assert.equal(afterSync.models["test/compact"].tokens.input, 60, "compaction messages are dated")
  assert.equal(afterSync.models["test/before"], undefined, "pre-fork messages are not re-counted")
  assert.equal(afterSync.models["test/after"].tokens.input, 20)
  assert.equal(afterSync.sessions.newfork.tokens.input, 40, "a first-import fork keeps its own usage")
  assert.equal(afterSync.sessions.newfork.baseline.input, 0)
  assert.equal(afterSync.models["test/inherited"], undefined, "copied fork messages are not counted")
  assert.equal(afterSync.models["test/own"].tokens.input, 40)
  assert.equal(afterSync.models["test/gone"].tokens.input, 50, "tombstones keep their model breakdown")
  assert.equal(afterSync.models._unattributed.tokens.input, 280, "only true residual usage is unattributed")
  assert.equal(afterSync.daysVersion, 4)
  for (const [key, day] of Object.entries(afterSync.days)) {
    assert.equal(Array.isArray(day.hours) && day.hours.length, 24, `${key} keeps 24 hourly buckets`)
    assert.equal(typeof day.models, "object", `${key} keeps a model breakdown`)
    assert.equal(
      day.hours.reduce((sum, value) => sum + value, 0),
      day.count,
      `${key} hourly assistant counts match the day count`,
    )
    const modelCounts = Object.values(day.models).reduce((sum, value) => sum + (value.count || 0), 0)
    assert.equal(modelCounts, day.count, `${key} model counts match the day count`)
    const modelTokens = Object.values(day.models).reduce(
      (sum, value) =>
        sum +
        ["input", "output", "reasoning", "cacheRead", "cacheWrite"].reduce(
          (part, token) => part + (value.tokens?.[token] || 0),
          0,
        ),
      0,
    )
    const dayTokens = ["input", "output", "reasoning", "cacheRead", "cacheWrite"].reduce(
      (sum, token) => sum + (day.tokens?.[token] || 0),
      0,
    )
    assert.equal(modelTokens, dayTokens, `${key} model tokens match the day total`)
  }

  const repairedSource = JSON.parse(fs.readFileSync(sourceLedger, "utf8"))
  assert.equal(repairedSource.sessions.legacy.movedTo, target)
  assert.equal(repairedSource.sessions.legacy.directory, target)
  assert.equal(repairedSource.sessions.legacy2.movedTo, target, "rows moved in place are marked")
  assert.equal(repairedSource.sessions.legacy2.deleted, false, "moved rows are not tombstones")
  const sourceDayInput = Object.values(repairedSource.days).reduce((sum, value) => sum + value.tokens.input, 0)
  assert.equal(sourceDayInput, 130, "the source ledger keeps its pre-move days")
  assert.equal(repairedSource.models["test/legacy"].tokens.input, 100, "the source keeps its pre-move models")
  assert.equal(repairedSource.models["test/legacy2"].tokens.input, 30)
  const targetLedger = JSON.parse(fs.readFileSync(path.join(ledgers, `ledger-${hash(target)}.json`), "utf8"))
  assert.equal(targetLedger.sessions.legacy.baselineInTotals, true)
  assert.equal(targetLedger.sessions.legacy2.tokens.input, 30, "in-place moved rows keep their total")
  assert.equal(targetLedger.sessions.legacy2.baseline.input, 30)
  assert.equal(targetLedger.sessions.legacy.baseline.input, 100)
  assert.equal(targetLedger.sessions.legacy.tokens.input, 100)
  assert.equal(Object.keys(targetLedger.days).length, 0, "pre-move messages are not re-dated")

  const repairedForkSource = JSON.parse(fs.readFileSync(sourceLedger, "utf8"))
  assert.equal(repairedForkSource.sessions.forkmoved.movedTo, forkTarget)
  const forkTargetLedger = JSON.parse(fs.readFileSync(path.join(ledgers, `ledger-${hash(forkTarget)}.json`), "utf8"))
  assert.equal(forkTargetLedger.sessions.forkmoved.baseline.input, 150, "the destination excludes inherited and pre-move tokens")
  assert.equal(forkTargetLedger.sessions.forkmoved.baselineInTotals, true)
  assert.equal(forkTargetLedger.sessions.forkmoved.tokens.input, 200, "the destination keeps the full fork total")
  assert.equal(forkTargetLedger.models["test/postmove"].tokens.input, 50)

  const report = JSON.parse(run(["--json"]))
  assert.equal(report.totals.count, report.totals.steps, "JSON count is populated")
  assert.equal(report.totals.deletedSessions, 1)
  assert.equal(report.sessions.find((item) => item.id === "gone").deleted, true)
  assert.equal(report.sessions.find((item) => item.id === "moved").deleted, false)
  assert.equal(report.sessions.find((item) => item.id === "forkmoved").tokens.input, 200, "moved forks are not counted twice")
  assert.equal(report.models["test/legacy"].tokens.input, 100, "pre-move models survive the move")
  assert.equal(Object.keys(report.days).length > 0, true)
  assert.equal(fs.statSync(ledgers).mode & 0o777, 0o700, "ledger folder is private")
  assert.equal(fs.statSync(ledgerFile).mode & 0o777, 0o600, "ledger file is private")

  // Rebuilding is idempotent: the source keeps the same pre-move slice and
  // does not accumulate it again.
  run(["sync", "--no-color"])
  const sourceAgain = JSON.parse(fs.readFileSync(sourceLedger, "utf8"))
  const sourceAgainDays = Object.values(sourceAgain.days).reduce((sum, value) => sum + value.tokens.input, 0)
  assert.equal(sourceAgainDays, 130, "a second sync does not duplicate source days")
  assert.equal(sourceAgain.models["test/legacy"].tokens.input, 100, "a second sync does not duplicate source models")
  const reportAgain = JSON.parse(run(["--json"]))
  assert.deepEqual(reportAgain.totals, report.totals, "a second sync keeps the report totals stable")
  assert.deepEqual(reportAgain.days, report.days, "a second sync keeps the day buckets stable")
  assert.deepEqual(reportAgain.models, report.models, "a second sync keeps the model buckets stable")

  const limited = JSON.parse(run(["--json", "--limit", "2"]))
  assert.equal(limited.sessions.length, 2, "--limit caps JSON sessions")
  assert.equal(limited.totals.sessions, report.totals.sessions, "--limit does not change JSON totals")
  const limitedCsv = run(["--csv", "--limit", "2"]).trim().split("\n")
  assert.equal(limitedCsv.length, 3, "--limit caps CSV rows")

  const future = JSON.parse(run(["--json", "--since", "2030-01-01"]))
  assert.equal(future.sessions.length, 0)
  assert.equal(Object.keys(future.days).length, 0, "--since filters JSON days")

  const bad = spawnSync(process.execPath, [bin, "--since", "12/01/2026"], {
    env: { ...process.env, XDG_DATA_HOME: data },
    encoding: "utf8",
  })
  assert.notEqual(bad.status, 0, "invalid dates exit nonzero")
  const impossible = spawnSync(process.execPath, [bin, "--since", "2030-02-31"], {
    env: { ...process.env, XDG_DATA_HOME: data },
    encoding: "utf8",
  })
  assert.notEqual(impossible.status, 0, "impossible calendar dates exit nonzero")
  const badLimit = spawnSync(process.execPath, [bin, "--limit", "many"], {
    env: { ...process.env, XDG_DATA_HOME: data },
    encoding: "utf8",
  })
  assert.notEqual(badLimit.status, 0, "invalid numbers exit nonzero")
  const unknown = spawnSync(process.execPath, [bin, "--wat"], {
    env: { ...process.env, XDG_DATA_HOME: data },
    encoding: "utf8",
  })
  assert.notEqual(unknown.status, 0, "unknown options exit nonzero")

  // CSV formula injection and terminal control characters.
  const unsafe = path.join(ledgers, "ledger-unsafe.json")
  fs.writeFileSync(
    unsafe,
    JSON.stringify({
      version: 1,
      location: { directory: "/tmp/tokensight-unsafe", key: "unsafe" },
      updatedAt: Date.now(),
      days: {},
      models: {},
      sessions: {
        unsafe: row("unsafe", 1, {
          title: '=HYPERLINK("https://example.test")\u001b[31m',
          directory: "/tmp/tokensight-unsafe",
        }),
      },
    }),
  )
  const csv = run(["--csv"])
  const unsafeLine = csv.split("\n").find((line) => line.includes("HYPERLINK"))
  assert.ok(unsafeLine && unsafeLine.includes("'=HYPERLINK"), "CSV formulas are prefixed")
  assert.equal(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/.test(csv), false, "CSV has no control characters")
  const text = run(["--no-color"])
  assert.equal(text.includes("\u001b[31m"), false, "terminal output has no control characters")

  process.stdout.write("sync and export tests passed\n")
} finally {
  fs.rmSync(temp, { recursive: true, force: true })
}
