/**
 * Tokensight — server part.
 *
 * Records token usage for every session, permanently, without making any
 * model calls. One writer is elected per project folder so that a plugin
 * instance loaded for several projects cannot record the same event twice.
 *
 * Data is persisted in two places:
 *   1. OpenCode's plugin storage (durable, scoped to this plugin).
 *   2. ~/.local/share/opencode/token-ledger/<folder>.json (readable/exportable).
 *
 * The TUI part (`tui.tsx`) and the `tokensight` CLI read these files.
 */

import { Plugin } from "@opencode/plugin"
import { createHash, randomBytes } from "node:crypto"
import { chmod, mkdir, open, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join } from "node:path"

type Tokens = {
  input: number
  output: number
  reasoning: number
  cacheRead: number
  cacheWrite: number
}

type Usage = {
  tokens: Tokens
  cost: number
  count: number
}

/**
 * A day keeps the same totals as before plus the detail the dashboard needs:
 * per-model usage and assistant-message counts per local hour. Older ledgers
 * omit both fields; readers treat them as empty and `sync` backfills them.
 */
type DayUsage = Usage & {
  models?: Record<string, Usage>
  hours?: number[]
}

type SessionRow = {
  id: string
  title: string
  directory: string
  projectID?: string
  parentID?: string
  created: number
  updated: number
  firstSeen: number
  lastSeen: number
  tokens: Tokens
  cost: number
  accounted: Tokens
  accountedCost: number
  stepTotal: Tokens
  stepCost: number
  auxTotal: Tokens
  auxCost: number
  snapshot: Tokens
  snapshotCost: number
  baseline: Tokens
  baselineCost: number
  currentModel?: string
  models: Record<string, Usage>
  steps: number
  deleted?: boolean
  forkedFrom?: string
  movedTo?: string
  /** When true, `tokens`/`cost` include the full session total, while
   * `baseline` only keeps days and models from being counted twice after a
   * folder move. Fork totals start at zero, so they use `baselineAt` alone. */
  baselineInTotals?: boolean
  /** First timestamp that belongs to this ledger after a fork or a move. */
  baselineAt?: number
}

type Ledger = {
  version: 1
  location: { directory: string; projectID?: string; key: string }
  createdAt: number
  updatedAt: number
  backfilledAt?: number
  daysVersion?: number
  sessions: Record<string, SessionRow>
  days: Record<string, DayUsage>
  models: Record<string, Usage>
  totals: Usage & { sessions: number; deletedSessions: number; steps: number }
  seenEvents: string[]
  seenSteps: string[]
  syncedAt?: number
}

type RecentRecord = {
  at: number
  tokens: Tokens
  cost: number
  bucket: string
}

const VERSION = 1 as const
const FLUSH_DELAY = 5_000
const LOCK_HEARTBEAT = 30_000
const LOCK_STALE = 120_000
const MAX_SEEN = 3_000
const MAX_RECENT_AGE = 10 * 60_000
const MAX_RECENT = 40

const TOKEN_FIELDS = ["input", "output", "reasoning", "cacheRead", "cacheWrite"] as const

const zeroTokens = (): Tokens => ({ input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 })
const zeroUsage = (): Usage => ({ tokens: zeroTokens(), cost: 0, count: 0 })
const n = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0)

function tokensFrom(value: any): Tokens {
  return {
    input: n(value?.input),
    output: n(value?.output),
    reasoning: n(value?.reasoning),
    cacheRead: n(value?.cache?.read),
    cacheWrite: n(value?.cache?.write),
  }
}

function tokenAdd(a: Tokens, b: Tokens): Tokens {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    reasoning: a.reasoning + b.reasoning,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
  }
}

function tokenMax(a: Tokens, b: Tokens): Tokens {
  return {
    input: Math.max(a.input, b.input),
    output: Math.max(a.output, b.output),
    reasoning: Math.max(a.reasoning, b.reasoning),
    cacheRead: Math.max(a.cacheRead, b.cacheRead),
    cacheWrite: Math.max(a.cacheWrite, b.cacheWrite),
  }
}

function tokenDelta(a: Tokens, b: Tokens): Tokens {
  return {
    input: Math.max(0, a.input - b.input),
    output: Math.max(0, a.output - b.output),
    reasoning: Math.max(0, a.reasoning - b.reasoning),
    cacheRead: Math.max(0, a.cacheRead - b.cacheRead),
    cacheWrite: Math.max(0, a.cacheWrite - b.cacheWrite),
  }
}

function tokenTotal(t: Tokens): number {
  return t.input + t.output + t.reasoning + t.cacheRead + t.cacheWrite
}

function tokenAny(t: Tokens): boolean {
  return TOKEN_FIELDS.some((key) => t[key] > 0)
}

function addUsage(target: Record<string, Usage>, key: string, tokens: Tokens, cost: number, count: number) {
  const current = (target[key] ??= zeroUsage())
  current.tokens = tokenAdd(current.tokens, tokens)
  current.cost += cost
  current.count += count
}

function zeroDay(): DayUsage {
  return { ...zeroUsage(), models: {}, hours: Array(24).fill(0) }
}

function ensureDay(target: Record<string, DayUsage>, key: string): DayUsage {
  const current = (target[key] ??= zeroDay())
  if (!current.models || typeof current.models !== "object") current.models = {}
  if (!Array.isArray(current.hours) || current.hours.length !== 24) current.hours = Array(24).fill(0)
  return current
}

/** Add aggregate usage to a day, including the model bucket that produced it. */
function addDayUsage(
  target: Record<string, DayUsage>,
  ts: number,
  tokens: Tokens,
  cost: number,
  count: number,
  bucket?: string,
): DayUsage {
  const day = ensureDay(target, dayKey(ts))
  day.tokens = tokenAdd(day.tokens, tokens)
  day.cost += cost
  day.count += count
  if (bucket) addUsage(day.models!, bucket, tokens, cost, count)
  return day
}

/** Count one assistant message in its local hour. */
function addDayStep(target: Record<string, DayUsage>, ts: number, bucket: string): DayUsage {
  const day = addDayUsage(target, ts, zeroTokens(), 0, 1, bucket)
  const hour = new Date(ts).getHours()
  day.hours![hour] = n(day.hours![hour]) + 1
  return day
}

function dayKey(ts: number): string {
  const date = new Date(ts)
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

function modelKey(model: any): string {
  if (!model?.providerID || !model?.id) return "_unknown"
  return `${model.providerID}/${model.id}${model.variant ? `#${model.variant}` : ""}`
}

function dataRoot(): string {
  const xdg = process.env.XDG_DATA_HOME
  const base = xdg && xdg.length > 0 ? xdg : join(homedir(), ".local", "share")
  return join(base, "opencode", "token-ledger")
}

function locationHash(directory: string): string {
  return createHash("sha1").update(directory).digest("hex").slice(0, 12)
}

function normalizePath(value: string): string {
  return value.length > 1 ? value.replace(/\/+$/, "") : value
}

function emptyLedger(directory: string, projectID?: string): Ledger {
  const now = Date.now()
  return {
    version: VERSION,
    location: { directory, projectID, key: locationHash(directory) },
    createdAt: now,
    updatedAt: now,
    backfilledAt: undefined,
    daysVersion: 4,
    sessions: {},
    days: {},
    models: {},
    totals: { ...zeroUsage(), sessions: 0, deletedSessions: 0, steps: 0 },
    seenEvents: [],
    seenSteps: [],
  }
}

function summarize(ledger: Ledger) {
  const totals: Ledger["totals"] = { ...zeroUsage(), sessions: 0, deletedSessions: 0, steps: 0 }
  for (const row of Object.values(ledger.sessions)) {
    totals.tokens = tokenAdd(totals.tokens, row.tokens)
    totals.cost += row.cost
    totals.count += row.steps
    totals.sessions += 1
    totals.steps += row.steps
    if (row.deleted) totals.deletedSessions += 1
  }
  ledger.totals = totals
}

function createRow(info: any, directory: string, now: number): SessionRow {
  const forked = info?.fork ? true : false
  return {
    id: String(info?.id ?? info?.sessionID ?? ""),
    title: String(info?.title ?? ""),
    directory,
    projectID: info?.projectID,
    parentID: info?.parentID,
    created: n(info?.time?.created) || now,
    updated: n(info?.time?.updated) || now,
    firstSeen: now,
    lastSeen: now,
    tokens: zeroTokens(),
    cost: 0,
    accounted: zeroTokens(),
    accountedCost: 0,
    stepTotal: zeroTokens(),
    stepCost: 0,
    auxTotal: zeroTokens(),
    auxCost: 0,
    snapshot: zeroTokens(),
    snapshotCost: 0,
    // OpenCode fork totals start at zero and exclude the copied parent
    // history, so there is no inherited amount to subtract. The boundary
    // still matters for filtering those copied messages out of daily history.
    baseline: zeroTokens(),
    baselineCost: 0,
    currentModel: info?.model ? modelKey(info.model) : undefined,
    models: {},
    steps: 0,
    deleted: false,
    forkedFrom: info?.fork?.sessionID,
    baselineInTotals: false,
    baselineAt: forked ? n(info?.time?.created) || now : undefined,
  }
}

function recentPrune(row: SessionRow, recent: Map<string, RecentRecord[]>, now: number) {
  const list = recent.get(row.id)
  if (!list) return
  const kept = list.filter((item) => now - item.at < MAX_RECENT_AGE).slice(-MAX_RECENT)
  if (kept.length) recent.set(row.id, kept)
  else recent.delete(row.id)
}

function addRecent(row: SessionRow, recent: Map<string, RecentRecord[]>, record: RecentRecord) {
  const list = recent.get(row.id) ?? []
  list.push(record)
  recent.set(row.id, list.slice(-MAX_RECENT))
}

function addUsageRecord(
  ledger: Ledger,
  row: SessionRow,
  tokens: Tokens,
  cost: number,
  ts: number,
  bucket: string,
  count: number,
  withDay = true,
) {
  if (!tokenAny(tokens) && cost <= 0) return
  // Backfilled history has no trustworthy timestamp: the session total covers
  // an unknown span of days. Keep it in the model/session totals but do not
  // invent a daily bucket for it.
  if (withDay) addDayUsage(ledger.days, ts, tokens, cost, count, bucket)
  addUsage(ledger.models, bucket, tokens, cost, count)
  addUsage(row.models, bucket, tokens, cost, count)
}

/**
 * Apply a cumulative session snapshot (from session.usage.updated or a
 * session listing). Any increase over what we already accounted for becomes
 * usage. Recent step/aux records get first claim on the increase so the
 * per-model view stays accurate; the remainder is explicitly unattributed.
 */
function applySnapshot(
  ledger: Ledger,
  row: SessionRow,
  recent: Map<string, RecentRecord[]>,
  rawTokens: any,
  rawCost: unknown,
  ts: number,
  withDay = true,
) {
  const cumulative = tokensFrom(rawTokens)
  // `baseline` is the part of the cumulative snapshot that another ledger
  // already owns. Moved sessions keep the full cumulative total here because
  // the source row is frozen, but only the part after the move belongs in this
  // ledger's days and models.
  const effective = tokenDelta(cumulative, row.baseline)
  const effectiveCost = Math.max(0, n(rawCost) - row.baselineCost)

  row.snapshot = tokenMax(row.snapshot, effective)
  row.snapshotCost = Math.max(row.snapshotCost, effectiveCost)

  const high = tokenMax(row.snapshot, tokenAdd(row.stepTotal, row.auxTotal))
  const highCost = Math.max(row.snapshotCost, row.stepCost + row.auxCost)

  let delta = tokenDelta(high, row.accounted)
  let deltaCost = Math.max(0, highCost - row.accountedCost)

  if (tokenAny(delta) || deltaCost > 0) {
    const list = recent.get(row.id)
    while (list && list.length > 0 && (tokenAny(delta) || deltaCost > 0)) {
      const record = list[0]
      const takeTokens = tokenDelta(record.tokens, tokenDelta(record.tokens, delta))
      const takeCost = Math.min(record.cost, deltaCost)
      if (tokenAny(takeTokens) || takeCost > 0) {
        addUsageRecord(ledger, row, takeTokens, takeCost, record.at, record.bucket, 0, withDay)
        delta = tokenDelta(delta, takeTokens)
        deltaCost -= takeCost
        record.tokens = tokenDelta(record.tokens, takeTokens)
        record.cost -= takeCost
      }
      if (!tokenAny(record.tokens) && record.cost <= 0) list.shift()
      else break
    }
    if (list && list.length === 0) recent.delete(row.id)

    if (tokenAny(delta) || deltaCost > 0) {
      addUsageRecord(ledger, row, delta, deltaCost, ts, "_unattributed", 0, withDay)
    }

    row.accounted = tokenAdd(row.accounted, tokenDelta(high, row.accounted))
    row.accountedCost = highCost
  }

  const highTotal = row.baselineInTotals ? tokenAdd(row.baseline, high) : high
  const highTotalCost = row.baselineInTotals ? row.baselineCost + highCost : highCost
  row.tokens = tokenMax(row.tokens, highTotal)
  row.cost = Math.max(row.cost, highTotalCost)
}

/**
 * Re-apply changes that happened in memory while `tokensight sync` rebuilt the
 * ledger from OpenCode's database. Sync is authoritative for everything it saw,
 * but events that landed after its snapshot only exist in memory. Only rows
 * touched after the snapshot started are considered, and only the part where
 * memory is ahead of the synced ledger is added back.
 */
function reconcileAfterSync(previous: Ledger, external: Ledger) {
  const since = n(external.syncedAt)
  const now = Date.now()
  for (const [id, row] of Object.entries(previous.sessions)) {
    // Strictly older: a row touched at the exact start millisecond may still
    // have landed after the database snapshot was read.
    if (n(row.lastSeen) < since) continue
    const target = external.sessions[id]
    if (!target) {
      // Created or first seen while the sync was running: it was not in the
      // snapshot at all, so keep the whole row and restore its breakdown.
      external.sessions[id] = row
      const tokens = tokensFrom(row.tokens)
      const cost = n(row.cost)
      if (!tokenAny(tokens) && cost <= 0) continue
      const at = n(row.lastSeen) || now
      const steps = n(row.steps)
      const day = addDayUsage(external.days, at, tokens, cost, steps)
      day.hours![new Date(at).getHours()] += steps
      const models: Record<string, Usage> =
        row.models && Object.keys(row.models).length > 0
          ? row.models
          : { _unattributed: { tokens, cost, count: 0 } }
      for (const [key, usage] of Object.entries(models)) {
        addUsage(day.models!, key, tokensFrom(usage?.tokens), n(usage?.cost), n(usage?.count))
        addUsage(external.models, key, tokensFrom(usage?.tokens), n(usage?.cost), n(usage?.count))
      }
      continue
    }

    const tokenGap = tokenDelta(tokensFrom(row.tokens), tokensFrom(target.tokens))
    const costGap = Math.max(0, n(row.cost) - n(target.cost))
    if (tokenAny(tokenGap) || costGap > 0) {
      const at = n(row.lastSeen) || now
      const day = addDayUsage(external.days, at, tokenGap, costGap, 0)
      const hasModels = Boolean(row.models && Object.keys(row.models).length > 0)
      const models: Record<string, Usage> = hasModels
        ? (row.models as Record<string, Usage>)
        : { _unattributed: { tokens: tokenGap, cost: costGap, count: 0 } }
      for (const [key, usage] of Object.entries(models)) {
        const known = target.models?.[key]
        const partTokens = hasModels ? tokenDelta(tokensFrom(usage?.tokens), tokensFrom(known?.tokens)) : tokenGap
        const partCost = hasModels ? Math.max(0, n(usage?.cost) - n(known?.cost)) : costGap
        if (!tokenAny(partTokens) && partCost <= 0) continue
        addUsage(day.models!, key, partTokens, partCost, 0)
        addUsage(external.models, key, partTokens, partCost, 0)
        if (!target.models) target.models = {}
        addUsage(target.models, key, partTokens, partCost, 0)
      }
      target.tokens = tokenAdd(tokensFrom(target.tokens), tokenGap)
      target.cost = n(target.cost) + costGap
    }
    target.steps = Math.max(n(target.steps), n(row.steps))
    target.lastSeen = Math.max(n(target.lastSeen), n(row.lastSeen))
    target.updated = Math.max(n(target.updated), n(row.updated))
    if (!target.forkedFrom && row.forkedFrom) target.forkedFrom = row.forkedFrom
  }

  // Steps counted live must not shrink when a sync rebuilds the day buckets
  // from messages. Keep the higher count per day, and restore any hourly
  // buckets that moved ahead of the database snapshot.
  for (const [key, usage] of Object.entries(previous.days ?? {})) {
    const day = ensureDay(external.days, key)
    const gap = n(usage?.count) - n(day.count)
    if (gap > 0) day.count += gap
    for (let hour = 0; hour < 24; hour++) {
      const hourGap = n(usage?.hours?.[hour]) - n(day.hours![hour])
      if (hourGap > 0) day.hours![hour] += hourGap
    }
  }

  // Events handled during the sync were marked in memory only.
  external.seenEvents = [...new Set([...(external.seenEvents ?? []), ...(previous.seenEvents ?? [])])].slice(-MAX_SEEN)
  external.seenSteps = [...new Set([...(external.seenSteps ?? []), ...(previous.seenSteps ?? [])])].slice(-MAX_SEEN)
  summarize(external)
}

function addStep(
  ledger: Ledger,
  row: SessionRow,
  recent: Map<string, RecentRecord[]>,
  tokens: Tokens,
  cost: number,
  ts: number,
  bucket: string,
) {
  row.steps += 1
  row.stepTotal = tokenAdd(row.stepTotal, tokens)
  row.stepCost += cost
  addRecent(row, recent, { at: ts, tokens, cost, bucket })
  // Count the step on its own day right away. Its tokens may be attributed by
  // the next cumulative snapshot, but the step itself has already happened.
  addDayStep(ledger.days, ts, bucket)
  addUsage(ledger.models, bucket, zeroTokens(), 0, 1)
  addUsage(row.models, bucket, zeroTokens(), 0, 1)

  const high = tokenMax(row.snapshot, tokenAdd(row.stepTotal, row.auxTotal))
  const highCost = Math.max(row.snapshotCost, row.stepCost + row.auxCost)
  const highTotal = row.baselineInTotals ? tokenAdd(row.baseline, high) : high
  const highTotalCost = row.baselineInTotals ? row.baselineCost + highCost : highCost
  row.tokens = tokenMax(row.tokens, highTotal)
  row.cost = Math.max(row.cost, highTotalCost)
}

function addAux(
  row: SessionRow,
  recent: Map<string, RecentRecord[]>,
  tokens: Tokens,
  cost: number,
  ts: number,
  source: string,
) {
  row.auxTotal = tokenAdd(row.auxTotal, tokens)
  row.auxCost += cost
  addRecent(row, recent, { at: ts, tokens, cost, bucket: `_auxiliary/${source || "unknown"}` })
}

function upsertFromInfo(
  ledger: Ledger,
  recent: Map<string, RecentRecord[]>,
  info: any,
  directory: string,
  now: number,
  historical = false,
) {
  const id = String(info?.id ?? info?.sessionID ?? "")
  if (!id) return
  let row = ledger.sessions[id]
  if (!row) {
    row = createRow(info, directory, now)
    ledger.sessions[id] = row
  } else {
    if (info?.title) row.title = String(info.title)
    if (info?.parentID) row.parentID = info.parentID
    if (info?.projectID) row.projectID = info.projectID
    if (info?.model) row.currentModel = modelKey(info.model)
    row.updated = Math.max(row.updated, n(info?.time?.updated) || now)
    row.lastSeen = Math.max(row.lastSeen, now)
  }
  applySnapshot(ledger, row, recent, info?.tokens, info?.cost, n(info?.time?.updated) || now, !historical)
}

export default Plugin.define({
  id: "tokensight.server",
  async setup(ctx) {
    const directory = normalizePath(ctx.location?.directory ?? process.cwd())
    const projectID = ctx.location?.project?.id
    const hash = locationHash(directory)
    const instanceID = `${process.pid}-${Math.random().toString(36).slice(2)}`
    const globalKey = `__tokensight_${hash}`

    const dir = dataRoot()
    const filePath = join(dir, `ledger-${hash}.json`)
    const lockPath = join(dir, `ledger-${hash}.lock`)
    const storageKey = `ledger/v1/${hash}`

    let ledger: Ledger | null = null
    let recent = new Map<string, RecentRecord[]>()
    let leader = false
    let localLeader = false
    let stopped = false
    let dirty = false
    let revision = 0
    let flushChain: Promise<void> | undefined
    let backfillComplete = false
    let flushTimer: ReturnType<typeof setTimeout> | undefined
    let heartbeatTimer: ReturnType<typeof setInterval> | undefined
    let takeoverTimer: ReturnType<typeof setInterval> | undefined
    let backfillTimer: ReturnType<typeof setTimeout> | undefined

    const log = (...args: unknown[]) => console.log("[tokensight]", ...args)

    async function ensureDir() {
      await mkdir(dir, { recursive: true, mode: 0o700 })
      await chmod(dir, 0o700).catch(() => {})
    }

    async function readLedgerFile(): Promise<Ledger | null> {
      let text: string
      try {
        text = await readFile(filePath, "utf8")
      } catch {
        return null
      }
      try {
        const parsed = JSON.parse(text) as Ledger
        if (parsed?.version !== VERSION || !parsed.sessions) throw new Error("unsupported ledger")
        return parsed
      } catch {
        // Never silently replace a damaged ledger with an empty one. Keep the
        // original next to it so the user (or a later fix) can recover it.
        const backup = `${filePath}.corrupt-${Date.now()}`
        await rename(filePath, backup).catch(() => {})
        log("moved unreadable ledger to", backup)
        return null
      }
    }

    async function readLedgerStorage(): Promise<Ledger | null> {
      try {
        const value = (await ctx.storage.get(storageKey)) as Ledger | undefined
        if (!value || value.version !== VERSION || !value.sessions) return null
        return value
      } catch {
        return null
      }
    }

    async function writeLedgerFile(value: Ledger) {
      await ensureDir()
      const json = JSON.stringify(value, null, 2)
      const tmp = `${filePath}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`
      try {
        await writeFile(tmp, json, { mode: 0o600 })
        await rename(tmp, filePath)
      } catch (error) {
        await unlink(tmp).catch(() => {})
        throw error
      }
    }

    function touch() {
      dirty = true
      revision += 1
      if (flushTimer) return
      flushTimer = setTimeout(() => {
        flushTimer = undefined
        void flush()
      }, FLUSH_DELAY)
    }

    function flush(): Promise<void> | undefined {
      if (!leader || !ledger || !dirty || stopped) return
      if (flushChain) return flushChain
      flushChain = doFlush().finally(() => {
        flushChain = undefined
      })
      return flushChain
    }

    async function doFlush() {
      if (!leader || !ledger || !dirty || stopped) return
      if (!backfillComplete && Object.keys(ledger.sessions).length === 0) return
      if (!(await ownsLock())) {
        demote("writer lock lost; this instance is no longer recording")
        return
      }

      const startedAtRevision = revision
      // A CLI import may have rebuilt days/models on disk while this process
      // was running. Adopt that newer snapshot instead of overwriting it; the
      // next usage snapshot re-attributes anything that happened since.
      const external = await readLedgerFile()
      if (external?.syncedAt && external.syncedAt > (ledger.syncedAt ?? 0)) {
        reconcileAfterSync(ledger, external)
        ledger = external
        recent.clear()
      }
      const value = ledger
      value.updatedAt = Date.now()
      for (const row of Object.values(value.sessions)) recentPrune(row, recent, value.updatedAt)
      summarize(value)

      // Narrow the window where a sync could land between our read and write.
      const latest = await readLedgerFile()
      if (latest?.syncedAt && latest.syncedAt > (value.syncedAt ?? 0)) {
        reconcileAfterSync(value, latest)
        ledger = latest
        recent.clear()
        dirty = true
        if (!flushTimer && !stopped) {
          flushTimer = setTimeout(() => {
            flushTimer = undefined
            void flush()
          }, FLUSH_DELAY)
        }
        return
      }

      // Last check before replacing the file: another process may have taken
      // the lock while this flush was reading and merging.
      if (!(await ownsLock())) {
        demote("writer lock was taken over during a flush")
        return
      }

      let written = true
      try {
        await ctx.storage.set(storageKey, value)
      } catch (error) {
        written = false
        log("storage write failed", error)
      }
      try {
        await writeLedgerFile(value)
      } catch (error) {
        written = false
        log("file write failed", error)
      }
      // Events handled while we were writing made the ledger dirty again.
      if (written && revision === startedAtRevision) dirty = false
      if (dirty && !stopped && !flushTimer) {
        flushTimer = setTimeout(() => {
          flushTimer = undefined
          void flush()
        }, FLUSH_DELAY)
      }
    }

    async function flushNow() {
      if (!leader || !ledger) return
      touch()
      await flush()
    }

    async function listSessions(): Promise<any[]> {
      const all: any[] = []
      let cursor: any = undefined
      for (let page = 0; page < 200; page++) {
        const result: any = await ctx.session.list({ directory, limit: 100, cursor })
        const data = Array.isArray(result) ? result : result?.data
        if (Array.isArray(data)) all.push(...data)
        cursor = result?.cursor?.next
        if (!cursor) break
      }
      return all
    }

    async function siblingRows(): Promise<Map<string, any>> {
      const result = new Map<string, any>()
      let names: string[]
      try {
        names = await readdir(dir)
      } catch {
        return result
      }
      for (const name of names) {
        if (!/^ledger-[0-9a-f]+\.json$/.test(name)) continue
        const file = join(dir, name)
        if (file === filePath) continue
        let value: any
        try {
          value = JSON.parse(await readFile(file, "utf8"))
        } catch {
          continue
        }
        if (value?.version !== VERSION || !value.sessions) continue
        // A row from the same folder under another file name is not a move.
        if (normalizePath(String(value.location?.directory ?? "")) === directory) continue
        for (const [id, row] of Object.entries<any>(value.sessions)) {
          if (!row?.id) continue
          if (!tokenAny(row.tokens) && n(row.cost) <= 0) continue
          const previous = result.get(id)
          if (!previous || n(row.lastSeen) > n(previous.lastSeen)) result.set(id, row)
        }
      }
      return result
    }

    async function backfill() {
      if (!ledger) return
      try {
        const infos = await listSessions()
        const now = Date.now()
        const siblings = await siblingRows()
        for (const info of infos) {
          const id = String(info?.id ?? info?.sessionID ?? "")
          const prior = id && !ledger.sessions[id] ? siblings.get(id) : undefined
          if (!prior) {
            upsertFromInfo(ledger, recent, info, directory, now, true)
            continue
          }
          // This session moved here while no writer was active for this
          // folder. The sibling ledger owns everything up to the move; only
          // later usage belongs in this ledger's days and models.
          const row = createRow(info, directory, now)
          const forked = Boolean(row.forkedFrom || prior.forkedFrom)
          if (prior.baselineInTotals) {
            row.baseline = tokensFrom(prior.tokens)
            row.baselineCost = n(prior.cost)
          } else if (forked) {
            // Older fork rows stored the amount already seen at first import
            // as a baseline. Their true pre-move total is both parts.
            row.baseline = tokenAdd(tokensFrom(prior.baseline), tokensFrom(prior.tokens))
            row.baselineCost = n(prior.baselineCost) + n(prior.cost)
          } else {
            row.baseline = tokensFrom(prior.tokens)
            row.baselineCost = n(prior.cost)
          }
          row.baselineInTotals = true
          row.baselineAt = n(prior.lastSeen) || undefined
          ledger.sessions[id] = row
          applySnapshot(ledger, row, recent, info?.tokens, info?.cost, n(info?.time?.updated) || now, false)
        }
        ledger.backfilledAt = Date.now()
        summarize(ledger)
        backfillComplete = true
        touch()
      } catch (error) {
        log("backfill failed; keeping the ledger read-only until it succeeds", error)
        if (!backfillTimer && !stopped) {
          backfillTimer = setTimeout(() => {
            backfillTimer = undefined
            void backfill()
          }, 60_000)
        }
      }
    }

    function releaseGlobalLeader() {
      const g = globalThis as any
      if (g[globalKey] === instanceID) delete g[globalKey]
    }

    function demote(reason: string) {
      if (!leader) return
      leader = false
      ledger = null
      recent.clear()
      dirty = false
      if (heartbeatTimer) clearInterval(heartbeatTimer)
      heartbeatTimer = undefined
      releaseGlobalLeader()
      log(reason)
      if (!stopped) {
        setTimeout(() => {
          if (!stopped && !leader) void becomeLeader()
        }, 5_000)
      }
    }

    async function lockOwner(): Promise<string | undefined> {
      try {
        const info = JSON.parse(await readFile(lockPath, "utf8"))
        return typeof info?.id === "string" ? info.id : undefined
      } catch {
        return undefined
      }
    }

    async function ownsLock(): Promise<boolean> {
      for (let attempt = 0; attempt < 3; attempt++) {
        const owner = await lockOwner()
        if (owner === instanceID) return true
        if (owner !== undefined) return false
        // The lock may be between `open` and its first write. Give the new
        // owner a moment before deciding that it disappeared.
        await new Promise((resolve) => setTimeout(resolve, 25))
      }
      return false
    }

    async function acquireLock(): Promise<boolean> {
      await ensureDir()
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const handle = await open(lockPath, "wx", 0o600)
          await handle.writeFile(JSON.stringify({ pid: process.pid, at: Date.now(), id: instanceID }))
          await handle.close()
          return true
        } catch (error) {
          if ((error as any)?.code !== "EEXIST") return false
        }
        // Another process may own the lock. Take over only if it is stale.
        try {
          const info = JSON.parse(await readFile(lockPath, "utf8"))
          if (Date.now() - n(info?.at) > LOCK_STALE) {
            await unlink(lockPath).catch(() => {})
            continue
          }
          return false
        } catch {
          // A lock file that was just created may not have its content yet.
          const info = await stat(lockPath).catch(() => undefined)
          if (!info || Date.now() - info.mtimeMs > 5_000) {
            await unlink(lockPath).catch(() => {})
            continue
          }
          await new Promise((resolve) => setTimeout(resolve, 50))
        }
      }
      return false
    }

    async function heartbeat() {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const text = await readFile(lockPath, "utf8")
          const info = JSON.parse(text)
          if (info?.id !== instanceID) {
            demote("writer lock was taken over; stopping this writer")
            return
          }
          await writeFile(
            lockPath,
            JSON.stringify({ pid: process.pid, at: Date.now(), id: instanceID }),
            { mode: 0o600 },
          )
          return
        } catch {
          // Do not recreate a lock that another writer may have taken over.
          await new Promise((resolve) => setTimeout(resolve, 25))
        }
      }
      demote("writer lock disappeared; stopping this writer")
    }

    async function releaseLock() {
      try {
        const text = await readFile(lockPath, "utf8")
        const info = JSON.parse(text)
        if (info?.id === instanceID) await unlink(lockPath)
      } catch {}
    }

    async function becomeLeader() {
      if (leader || stopped) return
      const acquired = await acquireLock()
      if (!acquired || stopped) return

      const file = await readLedgerFile()
      const stored = await readLedgerStorage()
      let loaded: Ledger | null = null
      if (file && stored) loaded = (file.updatedAt ?? 0) >= (stored.updatedAt ?? 0) ? file : stored
      else loaded = file ?? stored
      if (!loaded) loaded = emptyLedger(directory, projectID)

      if (loaded.location?.directory !== directory) {
        // A stale or copied file for another folder: keep the data but relabel
        // the location so the report can still group it.
        loaded.location = { ...loaded.location, directory, key: hash, projectID }
      }
      loaded.version = VERSION
      // v2: stop backfilled history from fabricating daily buckets. Old
      // ledgers attributed whole session lifetimes to their last-active day,
      // which made "today" meaningless. Clear the affected buckets once.
      if ((loaded.daysVersion ?? 0) < 2) {
        loaded.days = {}
        loaded.daysVersion = 2
      }
      ledger = loaded
      leader = true
      // A loaded ledger with rows is safe to flush even if the API backfill
      // fails. An empty ledger waits for a successful backfill so a transient
      // API error cannot turn a populated ledger into an empty one.
      backfillComplete = Object.keys(loaded.sessions).length > 0
      log("writer active", directory)

      heartbeatTimer = setInterval(() => void heartbeat(), LOCK_HEARTBEAT)
      await backfill()
      // Catch anything that happened during the backfill.
      if (backfillComplete) touch()
    }

    // Only one plugin instance in this process may act as the local leader.
    // Multiple instances are normal: OpenCode loads a global plugin once per
    // known project, and every instance receives every event.
    const g = globalThis as any
    if (g[globalKey] === undefined) {
      g[globalKey] = instanceID
      localLeader = true
    }

    if (localLeader) await becomeLeader()

    // A follower retries occasionally in case the leader goes away. It stays
    // subscribed to events so it can take over without a restart.
    if (!leader) {
      takeoverTimer = setInterval(() => {
        if (stopped || leader) return
        const current = (globalThis as any)[globalKey]
        if (current === undefined || current === instanceID) {
          ;(globalThis as any)[globalKey] = instanceID
          localLeader = true
          void becomeLeader()
        }
      }, 20_000)
    }

    function knownDirectory(sessionID: string): string | undefined {
      return ledger?.sessions[sessionID]?.directory
    }

    function isMine(sessionID: string, event: any): boolean {
      const eventDir = event?.location?.directory ?? event?.data?.location?.directory
      if (eventDir) return normalizePath(String(eventDir)) === directory
      const known = knownDirectory(sessionID)
      if (known) return normalizePath(known) === directory
      return true // resolve below
    }

    async function resolveRow(sessionID: string, event: any): Promise<SessionRow | undefined> {
      if (!ledger) return undefined
      const existing = ledger.sessions[sessionID]
      if (existing) return existing

      // We may see a usage event before any session.created/step event for a
      // session that predates the plugin. Resolve it once through the local
      // API so it lands in the right folder ledger.
      try {
        const result: any = await ctx.session.get({ sessionID })
        const info = result?.data ?? result
        if (!info) return undefined
        const infoDir = normalizePath(String(info?.location?.directory ?? directory))
        if (infoDir !== directory) return undefined
        // A session that predates the plugin has no trustworthy timestamp for
        // its lifetime. Keep it in totals/models, not in today's bucket.
        upsertFromInfo(ledger, recent, info, directory, Date.now(), true)
        return ledger.sessions[sessionID]
      } catch {
        return undefined
      }
    }

    function seenEvent(ledgerValue: Ledger, key: string): boolean {
      return ledgerValue.seenEvents.includes(key)
    }

    function markEvent(ledgerValue: Ledger, key: string) {
      ledgerValue.seenEvents.push(key)
      if (ledgerValue.seenEvents.length > MAX_SEEN) ledgerValue.seenEvents.splice(0, ledgerValue.seenEvents.length - MAX_SEEN)
    }

    function seenStep(ledgerValue: Ledger, key: string): boolean {
      return ledgerValue.seenSteps.includes(key)
    }

    function markStep(ledgerValue: Ledger, key: string) {
      ledgerValue.seenSteps.push(key)
      if (ledgerValue.seenSteps.length > MAX_SEEN) ledgerValue.seenSteps.splice(0, ledgerValue.seenSteps.length - MAX_SEEN)
    }

    function eventKey(kind: string, event: any, sessionID: string): string {
      return `${kind}:${event.id ?? `${sessionID}:${event.created ?? ""}`}`
    }

    const modelByMessage = new Map<string, string>()

    async function handle(event: any) {
      if (!leader || !ledger) return
      const data = event?.data ?? {}
      const sessionID: string | undefined = data.sessionID ?? data.id
      if (!sessionID) return
      // A move is addressed to the destination folder, but the source ledger
      // must see it too so its copy of the session stops recording. Handle
      // moves before the folder ownership check.
      if (event.type !== "session.moved" && !isMine(sessionID, event)) return

      const now = Date.now()
      let row = ledger.sessions[sessionID]

      switch (event.type) {
        case "session.created": {
          const key = eventKey("created", event, sessionID)
          if (seenEvent(ledger, key)) return
          const eventDir = String(data?.location?.directory ?? event?.location?.directory ?? directory)
          if (normalizePath(eventDir) !== directory) return
          row = ledger.sessions[sessionID]
          if (!row) {
            row = createRow(
              {
                id: sessionID,
                title: data.title,
                projectID: data.projectID,
                parentID: data.parentID,
                model: data.model,
                time: { created: event.created, updated: event.created },
              },
              directory,
              now,
            )
            ledger.sessions[sessionID] = row
          }
          if (data.title) row.title = String(data.title)
          row.lastSeen = now
          markEvent(ledger, key)
          touch()
          return
        }

        case "session.forked": {
          const key = eventKey("forked", event, sessionID)
          if (seenEvent(ledger, key)) return
          row = await resolveRow(sessionID, event)
          if (!row || seenEvent(ledger, key)) return
          markEvent(ledger, key)
          row.forkedFrom = data.parentID
          row.baseline = zeroTokens()
          row.baselineCost = 0
          row.baselineInTotals = false
          row.snapshot = zeroTokens()
          row.snapshotCost = 0
          row.accounted = zeroTokens()
          row.accountedCost = 0
          row.stepTotal = zeroTokens()
          row.stepCost = 0
          row.auxTotal = zeroTokens()
          row.auxCost = 0
          row.tokens = zeroTokens()
          row.cost = 0
          row.baselineAt = n(event.created) || now
          recent.delete(sessionID)
          touch()
          return
        }

        case "session.renamed": {
          const key = eventKey("renamed", event, sessionID)
          if (seenEvent(ledger, key)) return
          row = await resolveRow(sessionID, event)
          if (!row || seenEvent(ledger, key)) return
          markEvent(ledger, key)
          row.title = String(data.title ?? row.title)
          row.lastSeen = now
          touch()
          return
        }

        case "session.model.selected": {
          const key = eventKey("model", event, sessionID)
          if (seenEvent(ledger, key)) return
          row = await resolveRow(sessionID, event)
          if (!row || seenEvent(ledger, key)) return
          markEvent(ledger, key)
          row.currentModel = modelKey(data.model)
          touch()
          return
        }

        case "session.step.started": {
          const key = eventKey("started", event, sessionID)
          if (seenEvent(ledger, key)) return
          row = await resolveRow(sessionID, event)
          if (!row || seenEvent(ledger, key)) return
          markEvent(ledger, key)
          const message = data.assistantMessageID
          if (message && data.model) {
            modelByMessage.set(message, modelKey(data.model))
            if (modelByMessage.size > 5_000) {
              const oldest = modelByMessage.keys().next().value
              if (oldest) modelByMessage.delete(oldest)
            }
          }
          row.currentModel = data.model ? modelKey(data.model) : row.currentModel
          row.lastSeen = now
          return
        }

        case "session.step.ended": {
          const key = `ended:${data.assistantMessageID ?? event.id ?? `${sessionID}:${event.created ?? ""}`}`
          if (seenStep(ledger, key)) return
          row = await resolveRow(sessionID, event)
          if (!row || seenStep(ledger, key)) return
          markStep(ledger, key)
          const tokens = tokensFrom(data.tokens)
          const cost = n(data.cost)
          const model = (data.assistantMessageID && modelByMessage.get(data.assistantMessageID)) || row.currentModel || "_unknown"
          addStep(ledger, row, recent, tokens, cost, n(event.created) || now, model)
          if (data.assistantMessageID) modelByMessage.delete(data.assistantMessageID)
          row.lastSeen = now
          touch()
          return
        }

        case "session.usage.recorded": {
          const key = eventKey("recorded", event, sessionID)
          if (seenEvent(ledger, key)) return
          row = await resolveRow(sessionID, event)
          if (!row || seenEvent(ledger, key)) return
          markEvent(ledger, key)
          addAux(row, recent, tokensFrom(data.tokens), n(data.cost), n(event.created) || now, data.source)
          row.lastSeen = now
          touch()
          return
        }

        case "session.usage.updated": {
          // Cumulative snapshots are idempotent; no event-id dedupe needed.
          row = await resolveRow(sessionID, event)
          if (!row) return
          applySnapshot(ledger, row, recent, data.tokens, data.cost, now)
          row.lastSeen = now
          touch()
          return
        }

        case "session.moved": {
          const newDirRaw = data?.location?.directory ?? event?.location?.directory
          if (!newDirRaw) return
          const newDir = normalizePath(String(newDirRaw))

          if (newDir !== directory) {
            // This ledger owns the pre-move history. Freeze its copy and point
            // it at the destination so later usage snapshots are ignored.
            const row = ledger.sessions[sessionID]
            if (!row) return
            row.movedTo = newDir
            row.directory = newDir
            row.lastSeen = now
            touch()
            return
          }

          const key = eventKey("moved", event, sessionID)
          if (seenEvent(ledger, key)) return
          let info: any
          try {
            const result: any = await ctx.session.get({ sessionID })
            info = result?.data ?? result
          } catch {}
          if (seenEvent(ledger, key)) return
          let row = ledger.sessions[sessionID]
          const fresh = !row
          if (!row) {
            if (!info) return
            const infoDir = normalizePath(String(info?.location?.directory ?? directory))
            if (infoDir !== directory) return
            row = createRow(info, directory, now)
            ledger.sessions[sessionID] = row
          }
          // This ledger is the destination now. Drop a stale marker from an
          // earlier move so the row is treated as live again.
          row.movedTo = undefined
          markEvent(ledger, key)

          // The cumulative total now includes usage from the old folder. Keep
          // it for all-time, but make everything at or below it the baseline so
          // only post-move usage lands in this folder's days/models.
          const cumulative = tokensFrom(info?.tokens)
          row.baseline = tokenMax(row.baseline, cumulative)
          row.baselineCost = Math.max(row.baselineCost, n(info?.cost))
          row.baselineInTotals = true
          row.baselineAt = n(event.created) || now
          if (fresh) {
            row.snapshot = zeroTokens()
            row.snapshotCost = 0
            row.accounted = zeroTokens()
            row.accountedCost = 0
            row.stepTotal = zeroTokens()
            row.stepCost = 0
            row.auxTotal = zeroTokens()
            row.auxCost = 0
            row.tokens = zeroTokens()
            row.cost = 0
          }
          if (info) {
            row.title = String(info.title ?? row.title)
            row.directory = directory
            applySnapshot(ledger, row, recent, info.tokens, info.cost, n(event.created) || now)
          }
          row.lastSeen = now
          touch()
          return
        }

        case "session.deleted": {
          const key = eventKey("deleted", event, sessionID)
          if (seenEvent(ledger, key)) return
          row = await resolveRow(sessionID, event)
          if (!row || seenEvent(ledger, key)) return
          markEvent(ledger, key)
          row.deleted = true
          row.lastSeen = now
          touch()
          void flushNow()
          return
        }

        case "session.idle":
        case "session.execution.succeeded":
        case "session.execution.failed":
        case "session.execution.interrupted": {
          touch()
          if (event.type === "session.idle") void flushNow()
          return
        }

        default:
          return
      }
    }

    const controller = new AbortController()
    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({ signal: controller.signal })) {
          try {
            await handle(event)
          } catch (error) {
            log("event handling failed", (event as any)?.type, error)
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) log("event stream failed", error)
      }
    })()

    // Ensure the folder exists even if this instance is a follower; the TUI
    // and CLI can then show an empty ledger instead of failing.
    await ensureDir().catch(() => {})

    return async () => {
      stopped = true
      controller.abort()
      if (flushTimer) clearTimeout(flushTimer)
      if (heartbeatTimer) clearInterval(heartbeatTimer)
      if (takeoverTimer) clearInterval(takeoverTimer)
      if (backfillTimer) clearTimeout(backfillTimer)
      if (flushChain) await flushChain.catch(() => {})
      if (leader && ledger && (await ownsLock())) {
        let external: Ledger | null = null
        try {
          external = JSON.parse(await readFile(filePath, "utf8")) as Ledger
        } catch {}
        const newer = external?.syncedAt && external.syncedAt > (ledger.syncedAt ?? 0)
        if (newer && external) {
          reconcileAfterSync(ledger, external)
          ledger = external
        }
        try {
          ledger.updatedAt = Date.now()
          summarize(ledger)
          await writeLedgerFile(ledger)
        } catch {}
        void ctx.storage.set(storageKey, ledger).catch(() => {})
        await releaseLock()
      }
      releaseGlobalLeader()
    }
  },
})

export { reconcileAfterSync }
