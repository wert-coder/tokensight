/**
 * Tokensight — TUI part.
 *
 * Adds:
 *   /tokens        local report dialog (zero model tokens)
 *   palette entry  "Tokensight: Show usage report"
 *   footer status  compact current-session token total
 *
 * Reads the JSON files written by the server part. If the ledger files are
 * missing it falls back to the live session data the TUI already has.
 */

import { Plugin } from "@opencode/plugin/tui"
import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { readFile, readdir } from "node:fs/promises"
import { homedir } from "node:os"
import { basename, join } from "node:path"
import { createMemo, createSignal } from "solid-js"
import fallbackPricing from "./pricing.json"

type Tokens = {
  input: number
  output: number
  reasoning: number
  cacheRead: number
  cacheWrite: number
}

type Usage = { tokens: Tokens; cost: number; count: number }

type DayUsage = Usage & {
  models?: Record<string, Usage>
  hours?: number[]
}

type Row = {
  id: string
  title: string
  directory: string
  updated: number
  lastSeen?: number
  tokens: Tokens
  cost: number
  value?: number
  steps: number
  deleted?: boolean
  currentModel?: string
  models?: Record<string, Usage>
  baseline?: Tokens
  baselineCost?: number
  baselineInTotals?: boolean
  movedTo?: string
  forkedFrom?: string
}

type Price = {
  input: number
  output: number
  reasoning?: number
  cacheRead: number
  cacheWrite: number
  label?: string
  provider?: string
}

type Pricing = {
  source?: string
  refreshedAt?: string
  note?: string
  prices: Record<string, Price>
}

type Ledger = {
  version: number
  location: { directory: string; key: string }
  updatedAt: number
  sessions: Record<string, any>
  days: Record<string, DayUsage>
  models: Record<string, Usage>
  totals: Usage & { sessions: number; deletedSessions: number; steps: number }
}

type Report = {
  updatedAt: number
  sessions: Map<string, Row>
  days: Record<string, DayUsage>
  models: Record<string, Usage>
  current?: Row
  currentTitle: string
  totals: Usage
  value: number
  blended: number
  pricedTokens: number
  pricingSource: string
  modelValues: Record<string, number>
  today: Usage
  week: Usage
  sessionCount: number
  deletedCount: number
  steps: number
}

let panelReport: Report | null = null

const zeroTokens = (): Tokens => ({ input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 })
const zeroUsage = (): Usage => ({ tokens: zeroTokens(), cost: 0, count: 0 })
const zeroDay = (): DayUsage => ({ ...zeroUsage(), models: {}, hours: Array(24).fill(0) })
const n = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0)

function ensureDay(target: Record<string, DayUsage>, key: string): DayUsage {
  const current = (target[key] ??= zeroDay())
  if (!current.models || typeof current.models !== "object") current.models = {}
  if (!Array.isArray(current.hours) || current.hours.length !== 24) current.hours = Array(24).fill(0)
  return current
}

function tokensFrom(value: any): Tokens {
  return {
    input: n(value?.input),
    output: n(value?.output),
    reasoning: n(value?.reasoning),
    cacheRead: n(value?.cache?.read ?? value?.cacheRead),
    cacheWrite: n(value?.cache?.write ?? value?.cacheWrite),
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

function usageAdd(target: Usage, tokens: Tokens, cost: number, count = 0): Usage {
  target.tokens = tokenAdd(target.tokens, tokens)
  target.cost += cost
  target.count += count
  return target
}

function dayKey(ts: number): string {
  const date = new Date(ts)
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

function dayLabel(key: string): string {
  const today = dayKey(Date.now())
  if (key === today) return "Today"
  const yesterday = dayKey(Date.now() - 86_400_000)
  if (key === yesterday) return "Yesterday"
  const date = new Date(`${key}T12:00:00`)
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

function dataRoot(): string {
  const xdg = process.env.XDG_DATA_HOME
  const base = xdg && xdg.length > 0 ? xdg : join(homedir(), ".local", "share")
  return join(base, "opencode", "token-ledger")
}

function compact(value: number): string {
  const abs = Math.abs(value)
  if (abs >= 1_000_000_000) return `${trim(value / 1_000_000_000)}B`
  if (abs >= 1_000_000) return `${trim(value / 1_000_000)}M`
  if (abs >= 1_000) return `${trim(value / 1_000)}k`
  return String(Math.round(value))
}

function trim(value: number): string {
  return value
    .toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2)
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "")
}

function money(value: number): string {
  if (value === 0) return "$0.00"
  if (value < 0.01) return `$${value.toFixed(4)}`
  return `$${value.toFixed(2)}`
}

function valueCompact(value: number): string {
  return value > 0 ? `≈${money(value)}` : "—"
}

async function loadPricing(): Promise<Pricing> {
  try {
    const parsed = JSON.parse(await readFile(join(dataRoot(), "pricing.json"), "utf8")) as Pricing
    if (parsed?.prices && typeof parsed.prices === "object" && Object.keys(parsed.prices).length > 0) return parsed
  } catch {}
  return fallbackPricing as Pricing
}

function priceKey(key: string): string {
  let value = String(key || "").toLowerCase()
  const variant = value.indexOf("#")
  if (variant >= 0) value = value.slice(0, variant)
  if (value.includes("/")) value = value.slice(value.lastIndexOf("/") + 1)
  return value
}

function priceFor(key: string, pricing: Pricing): Price | undefined {
  let id = priceKey(key)
  const seen = new Set<string>()
  while (id && !seen.has(id)) {
    seen.add(id)
    if (pricing.prices[id]) return pricing.prices[id]
    if (id.endsWith("-free")) {
      id = id.slice(0, -5)
      continue
    }
    break
  }
  return undefined
}

function valueOf(tokens: Tokens, price: Price): number {
  return (
    (tokens.input * (price.input ?? 0) +
      tokens.output * (price.output ?? 0) +
      tokens.reasoning * (price.reasoning ?? price.output ?? 0) +
      tokens.cacheRead * (price.cacheRead ?? 0) +
      tokens.cacheWrite * (price.cacheWrite ?? 0)) /
    1_000_000
  )
}

function modelsTokens(models?: Record<string, Usage>): number {
  let total = 0
  for (const usage of Object.values(models ?? {})) total += tokenTotal(tokensFrom(usage?.tokens))
  return total
}

function combineModels(a?: Record<string, Usage>, b?: Record<string, Usage>): Record<string, Usage> {
  const result: Record<string, Usage> = {}
  for (const source of [a, b]) {
    for (const [key, usage] of Object.entries(source ?? {})) {
      usageAdd((result[key] ??= zeroUsage()), tokensFrom(usage?.tokens), n(usage?.cost), n(usage?.count))
    }
  }
  return result
}

function modelValue(key: string, usage: Usage, pricing: Pricing, blended: number): number {
  const price = priceFor(key, pricing)
  if (price) return valueOf(tokensFrom(usage.tokens), price)
  if (usage.cost > 0) return usage.cost
  return blended * tokenTotal(tokensFrom(usage.tokens))
}

function sessionValue(row: Row, pricing: Pricing, blended: number): number {
  const total = tokenTotal(row.tokens)
  if (total <= 0) return 0
  let value = 0
  let covered = 0
  for (const [key, usage] of Object.entries(row.models ?? {})) {
    const usageTokens = tokensFrom(usage?.tokens)
    const usageTotal = tokenTotal(usageTokens)
    if (usageTotal <= 0) continue
    covered += usageTotal
    value += modelValue(key, usage, pricing, blended)
  }
  if (covered > 0) {
    if (total > covered) value += blended * (total - covered)
    return value
  }
  return modelValue(row.currentModel ?? "_unknown", { tokens: row.tokens, cost: row.cost }, pricing, blended)
}

function pricedTotals(models: Record<string, Usage>, pricing: Pricing) {
  let pricedTokens = 0
  let pricedValue = 0
  for (const [key, usage] of Object.entries(models)) {
    const tokens = tokensFrom(usage?.tokens)
    const total = tokenTotal(tokens)
    const price = priceFor(key, pricing)
    if (!price || total <= 0) continue
    pricedTokens += total
    pricedValue += valueOf(tokens, price)
  }
  return { pricedTokens, pricedValue, blended: pricedTokens > 0 ? pricedValue / pricedTokens : 0 }
}

function resize(text: string, width: number): string {
  if (text.length <= width) return text.padEnd(width)
  if (width <= 1) return text.slice(0, width)
  return `${text.slice(0, width - 1)}…`
}

function modelKey(model: any): string {
  if (!model?.providerID || !model?.id) return "_unknown"
  return `${model.providerID}/${model.id}${model.variant ? `#${model.variant}` : ""}`
}

function emptyLedger(): Ledger {
  return {
    version: 1,
    location: { directory: "", key: "" },
    updatedAt: 0,
    sessions: {},
    days: {},
    models: {},
    totals: { ...zeroUsage(), sessions: 0, deletedSessions: 0, steps: 0 },
  }
}

async function readLedgers(): Promise<Ledger[]> {
  let files: string[] = []
  try {
    files = (await readdir(dataRoot())).filter((name) => name.endsWith(".json"))
  } catch {
    return []
  }
  const ledgers: Ledger[] = []
  for (const file of files) {
    try {
      const value = JSON.parse(await readFile(join(dataRoot(), file), "utf8")) as Ledger
      if (value?.version === 1 && value.sessions) ledgers.push(value)
    } catch {}
  }
  return ledgers
}

function mergeSessions(ledgers: Ledger[]): Map<string, Row> {
  const rows = new Map<string, Row>()
  for (const ledger of ledgers) {
    for (const [id, raw] of Object.entries(ledger.sessions ?? {})) {
      if (!raw?.id) continue
      const next: Row = {
        id,
        title: String(raw.title ?? ""),
        directory: String(raw.directory ?? ""),
        updated: n(raw.updated),
        lastSeen: n(raw.lastSeen) || n(raw.updated),
        tokens: tokensFrom(raw.tokens),
        cost: n(raw.cost),
        steps: n(raw.steps),
        deleted: raw.deleted === true,
        currentModel: raw.currentModel ? String(raw.currentModel) : undefined,
        models: raw.models && typeof raw.models === "object" ? (raw.models as Record<string, Usage>) : undefined,
        baseline: tokensFrom(raw.baseline),
        baselineCost: n(raw.baselineCost),
        baselineInTotals: raw.baselineInTotals === true,
        movedTo: raw.movedTo ? String(raw.movedTo) : undefined,
        forkedFrom: raw.forkedFrom ? String(raw.forkedFrom) : undefined,
      }
      const current = rows.get(id)
      if (!current) {
        rows.set(id, next)
        continue
      }
      // Same session can appear in two folder files after a move. Prefer the
      // destination copy; the source copy is frozen and only kept as history.
      const currentMoved = Boolean(current.movedTo)
      const nextMoved = Boolean(next.movedTo)
      const splitMove = currentMoved !== nextMoved
      const base = currentMoved && !nextMoved ? next : current
      const merged: Row = {
        ...base,
        title: next.title || current.title,
        directory: base.directory || current.directory || next.directory,
        updated: Math.max(current.updated, next.updated),
        lastSeen: Math.max(n(current.lastSeen), n(next.lastSeen)),
        tokens: {
          input: Math.max(current.tokens.input, next.tokens.input),
          output: Math.max(current.tokens.output, next.tokens.output),
          reasoning: Math.max(current.tokens.reasoning, next.tokens.reasoning),
          cacheRead: Math.max(current.tokens.cacheRead, next.tokens.cacheRead),
          cacheWrite: Math.max(current.tokens.cacheWrite, next.tokens.cacheWrite),
        },
        cost: Math.max(current.cost, next.cost),
        steps: splitMove ? current.steps + next.steps : Math.max(current.steps, next.steps),
        deleted: current.deleted && next.deleted,
        currentModel: next.currentModel || current.currentModel,
        models: splitMove
          ? combineModels(current.models, next.models)
          : modelsTokens(next.models) >= modelsTokens(current.models)
            ? next.models
            : current.models,
        baseline: {
          input: Math.max(current.baseline?.input ?? 0, next.baseline?.input ?? 0),
          output: Math.max(current.baseline?.output ?? 0, next.baseline?.output ?? 0),
          reasoning: Math.max(current.baseline?.reasoning ?? 0, next.baseline?.reasoning ?? 0),
          cacheRead: Math.max(current.baseline?.cacheRead ?? 0, next.baseline?.cacheRead ?? 0),
          cacheWrite: Math.max(current.baseline?.cacheWrite ?? 0, next.baseline?.cacheWrite ?? 0),
        },
        baselineCost: Math.max(current.baselineCost ?? 0, next.baselineCost ?? 0),
        baselineInTotals: current.baselineInTotals === true || next.baselineInTotals === true,
        movedTo: currentMoved && nextMoved ? current.movedTo : undefined,
        forkedFrom: next.forkedFrom || current.forkedFrom,
      }
      rows.set(id, merged)
    }
  }
  return rows
}

function mergeUsage(ledgers: Ledger[]): Record<string, Usage> {
  const result: Record<string, Usage> = {}
  for (const ledger of ledgers) {
    for (const [key, value] of Object.entries(ledger.models ?? {})) {
      const entry = (result[key] ??= zeroUsage())
      usageAdd(entry, tokensFrom(value?.tokens), n(value?.cost), n(value?.count))
    }
  }
  return result
}

function mergeDays(ledgers: Ledger[]): Record<string, DayUsage> {
  const result: Record<string, DayUsage> = {}
  for (const ledger of ledgers) {
    for (const [key, value] of Object.entries(ledger.days ?? {})) {
      const day = ensureDay(result, key)
      usageAdd(day, tokensFrom(value?.tokens), n(value?.cost), n(value?.count))
      for (const [model, usage] of Object.entries(value?.models ?? {})) {
        usageAdd((day.models![model] ??= zeroUsage()), tokensFrom(usage?.tokens), n(usage?.cost), n(usage?.count))
      }
      for (let hour = 0; hour < 24; hour++) day.hours![hour] += n(value?.hours?.[hour])
    }
  }
  return result
}

function sumDays(days: Record<string, Usage>, keys: string[]): Usage {
  const result = zeroUsage()
  for (const key of keys) {
    const value = days[key]
    if (!value) continue
    result.tokens = tokenAdd(result.tokens, tokensFrom(value.tokens))
    result.cost += n(value.cost)
    result.count += n(value.count)
  }
  return result
}

function lastKeys(count: number): string[] {
  const keys: string[] = []
  const noon = new Date()
  noon.setHours(12, 0, 0, 0)
  for (let index = 0; index < count; index++) {
    const date = new Date(noon)
    date.setDate(noon.getDate() - index)
    keys.push(dayKey(date.getTime()))
  }
  return keys
}

type Period = "all" | "30d" | "7d"

type PeriodStats = {
  period: Period
  label: string
  tokens: Tokens
  cost: number
  count: number
  sessions: number
  activeDays: number
  days: number
  peak?: { hour: number; count: number }
  favorite?: { name: string; tokens: number }
  modelTokens: number
  hasHourDetail: boolean
  hasModelDetail: boolean
}

function periodKeys(period: Period, days: Record<string, DayUsage>): string[] {
  if (period === "all") return Object.keys(days).sort()
  return lastKeys(period === "30d" ? 30 : 7).reverse()
}

function hourLabel(hour: number): string {
  if (hour === 0) return "12 AM"
  if (hour === 12) return "12 PM"
  return `${hour > 12 ? hour - 12 : hour} ${hour < 12 ? "AM" : "PM"}`
}

function peakHour(hours: number[]): { hour: number; count: number } | undefined {
  let best = -1
  let count = 0
  for (let hour = 0; hour < 24; hour++) {
    const value = n(hours[hour])
    if (value > count) {
      best = hour
      count = value
    }
  }
  return best >= 0 ? { hour: best, count } : undefined
}

function groupModels(models: Record<string, Usage>): Array<{ name: string; tokens: number; internal: boolean }> {
  const groups = new Map<string, { name: string; tokens: number; internal: boolean }>()
  for (const [key, usage] of Object.entries(models)) {
    const total = tokenTotal(tokensFrom(usage?.tokens))
    if (total <= 0) continue
    const name = shortModel(key)
    const group = groups.get(name) ?? { name, tokens: 0, internal: key.startsWith("_") }
    group.tokens += total
    group.internal = group.internal || key.startsWith("_")
    groups.set(name, group)
  }
  return [...groups.values()].sort((a, b) => b.tokens - a.tokens)
}

function periodStats(report: Report, period: Period): PeriodStats {
  const keys = periodKeys(period, report.days)
  let tokens = zeroTokens()
  let cost = 0
  let count = 0
  let activeDays = 0
  let sessions = 0
  let models: Record<string, Usage> = {}
  const hours = Array(24).fill(0)

  if (period === "all") {
    tokens = report.totals.tokens
    cost = report.totals.cost
    count = report.steps
    sessions = report.sessionCount
    models = report.models
    for (const value of Object.values(report.days)) {
      for (let hour = 0; hour < 24; hour++) hours[hour] += n(value.hours?.[hour])
      if (tokenTotal(tokensFrom(value.tokens)) > 0) activeDays += 1
    }
  } else {
    for (const key of keys) {
      const value = report.days[key]
      if (!value) continue
      tokens = tokenAdd(tokens, tokensFrom(value.tokens))
      cost += n(value.cost)
      count += n(value.count)
      if (tokenTotal(tokensFrom(value.tokens)) > 0) activeDays += 1
      for (const [model, usage] of Object.entries(value.models ?? {})) {
        usageAdd((models[model] ??= zeroUsage()), tokensFrom(usage?.tokens), n(usage?.cost), n(usage?.count))
      }
      for (let hour = 0; hour < 24; hour++) hours[hour] += n(value.hours?.[hour])
    }
    const start = keys.length ? new Date(`${keys[0]}T00:00:00`).getTime() : Date.now()
    // `lastSeen` records when Tokensight first observed a session, which can be
    // long after its real activity. `updated` comes from OpenCode itself.
    sessions = [...report.sessions.values()].filter((row) => (n(row.updated) || n(row.lastSeen)) >= start).length
  }

  const grouped = groupModels(models)
  const peak = peakHour(hours)
  const favorite = grouped.find((item) => !item.internal)
  const modelTokens = grouped.reduce((sum, item) => sum + item.tokens, 0)
  return {
    period,
    label: period === "all" ? "All time" : period === "30d" ? "Last 30 days" : "Last 7 days",
    tokens,
    cost,
    count,
    sessions,
    activeDays,
    days: keys.length,
    peak,
    favorite:
      favorite && modelTokens > 0
        ? { name: favorite.name, tokens: favorite.tokens }
        : undefined,
    modelTokens,
    hasHourDetail: Boolean(peak),
    hasModelDetail: grouped.length > 0,
  }
}

function integer(value: number): string {
  return Math.round(n(value)).toLocaleString("en-US")
}

async function collect(context: any): Promise<Report> {
  const ledgers = await readLedgers()
  const sessions = mergeSessions(ledgers)
  const days = mergeDays(ledgers)
  const models = mergeUsage(ledgers)
  const live = context.data.session.list?.() ?? []

  const route = context.ui.router.current()
  const currentID = route?.type === "session" ? route.sessionID : undefined

  let current: Row | undefined
  let currentTitle = ""

  for (const info of live) {
    if (!info?.id) continue
    const existing = sessions.get(info.id)
    const liveTokens = tokensFrom(info.tokens)
    const liveCost = n(info.cost)
    // OpenCode fork totals already exclude copied parent history. Older rows
    // may still carry a nonzero inherited baseline; ignore it for forks. For
    // moved sessions the baseline only separates days and models, so keep the
    // full live cumulative total.
    const fork = Boolean(existing?.forkedFrom)
    const baseline = fork ? zeroTokens() : existing?.baseline ?? zeroTokens()
    const baselineInTotals = existing?.baselineInTotals === true
    const effectiveTokens = baselineInTotals ? liveTokens : tokenDelta(liveTokens, baseline)
    const effectiveCost = baselineInTotals
      ? liveCost
      : Math.max(0, liveCost - (existing?.baselineCost ?? 0))
    const next: Row = {
      id: info.id,
      title: String(info.title ?? existing?.title ?? ""),
      directory: String(info.location?.directory ?? existing?.directory ?? ""),
      updated: n(info.time?.updated) || existing?.updated || Date.now(),
      lastSeen: n(info.time?.updated) || existing?.lastSeen || Date.now(),
      tokens: effectiveTokens,
      cost: effectiveCost,
      steps: existing?.steps ?? 0,
      deleted: false,
      currentModel: info.model ? modelKey(info.model) : existing?.currentModel,
      baseline,
      baselineCost: existing?.baselineCost ?? 0,
      baselineInTotals,
    }
    if (!existing) {
      sessions.set(info.id, next)
    } else {
      const beforeTokens = existing.tokens
      const beforeCost = existing.cost
      sessions.set(info.id, {
        ...existing,
        title: next.title || existing.title,
        directory: next.directory || existing.directory,
        updated: Math.max(existing.updated, next.updated),
        lastSeen: Math.max(n(existing.lastSeen), n(next.lastSeen)),
        tokens: {
          input: Math.max(beforeTokens.input, effectiveTokens.input),
          output: Math.max(beforeTokens.output, effectiveTokens.output),
          reasoning: Math.max(beforeTokens.reasoning, effectiveTokens.reasoning),
          cacheRead: Math.max(beforeTokens.cacheRead, effectiveTokens.cacheRead),
          cacheWrite: Math.max(beforeTokens.cacheWrite, effectiveTokens.cacheWrite),
        },
        cost: Math.max(beforeCost, effectiveCost),
        currentModel: next.currentModel || existing.currentModel,
        baseline: tokenMax(baseline, next.baseline ?? zeroTokens()),
        baselineCost: Math.max(existing.baselineCost ?? 0, next.baselineCost ?? 0),
        baselineInTotals: existing.baselineInTotals === true || baselineInTotals,
      })
    }

    // Unflushed usage: add the difference to today's bucket and the model
    // bucket so the report stays useful between five-second flushes.
    const before = existing ? existing.tokens : zeroTokens()
    const delta = tokenDelta(effectiveTokens, before)
    const deltaCost = Math.max(0, effectiveCost - (existing ? existing.cost : 0))
    if (tokenTotal(delta) > 0 || deltaCost > 0) {
      const key = dayKey(Date.now())
      const entry = ensureDay(days, key)
      usageAdd(entry, delta, deltaCost)
      const model = next.currentModel ?? "_unknown"
      usageAdd((entry.models![model] ??= zeroUsage()), delta, deltaCost)
      const modelEntry = (models[model] ??= zeroUsage())
      usageAdd(modelEntry, delta, deltaCost)
    }

    if (info.id === currentID) {
      current = sessions.get(info.id)
      currentTitle = current?.title ?? ""
    }
  }

  if (currentID && !current) {
    const existing = sessions.get(currentID)
    if (existing) {
      current = existing
      currentTitle = existing.title
    }
  }

  const pricing = await loadPricing()
  const modelPricing = pricedTotals(models, pricing)
  const blended = modelPricing.blended
  const modelValues: Record<string, number> = {}
  for (const [key, usage] of Object.entries(models)) modelValues[key] = modelValue(key, usage, pricing, blended)

  const totals = zeroUsage()
  let sessionCount = 0
  let deletedCount = 0
  let steps = 0
  let value = 0
  for (const row of sessions.values()) {
    if (row.deleted) deletedCount += 1
    sessionCount += 1
    steps += row.steps
    totals.tokens = tokenAdd(totals.tokens, row.tokens)
    totals.cost += row.cost
    row.value = sessionValue(row, pricing, blended)
    value += row.value
  }

  const today = sumDays(days, [dayKey(Date.now())])
  const week = sumDays(days, lastKeys(7))
  const updatedAt = Math.max(0, ...ledgers.map((ledger) => n(ledger.updatedAt)))

  return {
    updatedAt,
    sessions,
    days,
    models,
    current,
    currentTitle,
    totals,
    value,
    blended,
    pricedTokens: modelPricing.pricedTokens,
    pricingSource: pricing.source ?? "bundled",
    modelValues,
    today,
    week,
    sessionCount,
    deletedCount,
    steps,
  }
}

function shortModel(key: string): string {
  if (key === "_unknown") return "unknown model"
  if (key === "_unattributed") return "unattributed history"
  if (key.startsWith("_auxiliary/")) return cleanText(`aux · ${key.slice("_auxiliary/".length)}`)
  const body = key.startsWith("opencode/") ? key.slice("opencode/".length) : key
  // Variants are effort levels of the same model. Group them in the report;
  // JSON and CSV keep the full key.
  const variant = body.indexOf("#")
  return cleanText(variant > 0 ? body.slice(0, variant) : body)
}

function cleanText(value: unknown): string {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
}

function folderName(directory: string): string {
  if (!directory) return "—"
  const clean = directory.length > 1 ? directory.replace(/\/+$/, "") : directory
  if (clean === homedir()) return "~"
  return cleanText(basename(clean) || clean)
}

function ago(ts: number): string {
  if (!ts) return "—"
  const diff = Math.max(0, Date.now() - ts)
  if (diff < 60_000) return "now"
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}d`
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

function share(part: number, total: number): string {
  if (!total || part <= 0) return "0%"
  const pct = (part / total) * 100
  if (pct < 1) return "<1%"
  if (pct >= 10) return `${Math.round(pct)}%`
  return `${pct.toFixed(1)}%`
}

function Rule(props: { color: any }) {
  return <box width="100%" height={1} border={["bottom"]} borderColor={props.color} />
}

type Palette = {
  paper: any
  card: any
  ink: any
  body: any
  muted: any
  faint: any
  line: any
  accent: any
  accentSoft: any
  olive: any
  slate: any
  warn: any
  hero: any
  heroText: any
  heroMuted: any
  heroAccent: any
  heat: any[]
}

const CLAUDE: Palette = {
  paper: "#F0EEE6",
  card: "#FAF9F5",
  ink: "#1F1E1D",
  body: "#3D3A35",
  muted: "#7C7669",
  faint: "#A8A093",
  line: "#D9D3C5",
  accent: "#D97757",
  accentSoft: "#E9B7A5",
  olive: "#78855F",
  slate: "#607D86",
  warn: "#B3543B",
  hero: "#1F1E1D",
  heroText: "#F5F1E8",
  heroMuted: "#B8AFA0",
  heroAccent: "#E58A6B",
  heat: ["#E9E3D7", "#C9DCF7", "#93B7EC", "#5B85CD", "#2F5DA8"],
}

/** Follow the active OpenCode theme. Older hosts fall back to the paper palette. */
function paletteFor(context: any): Palette {
  const theme = context?.theme
  if (!theme?.text?.base || !theme?.background?.raised?.base || !theme?.hue?.accent?.[400]) return CLAUDE
  const dark = context?.themeMode !== "light"
  const accent = theme.hue.accent[dark ? 400 : 600]
  return {
    paper: theme.background.base,
    card: theme.background.raised.base,
    ink: theme.text.base,
    body: theme.text.base,
    muted: theme.text.muted,
    faint: theme.text.faint,
    line: theme.border?.base ?? theme.background.base,
    accent,
    accentSoft: theme.hue.accent[dark ? 600 : 300],
    olive: theme.text.feedback?.success?.base ?? theme.text.base,
    slate: theme.text.feedback?.info?.base ?? theme.text.base,
    warn: theme.text.feedback?.error?.base ?? theme.text.base,
    hero: theme.background.raised.high ?? theme.background.raised.base,
    heroText: theme.text.base,
    heroMuted: theme.text.muted,
    heroAccent: accent,
    heat: dark
      ? [
          theme.hue.neutral[800],
          theme.hue.interactive[900],
          theme.hue.interactive[700],
          theme.hue.interactive[500],
          theme.hue.interactive[300],
        ]
      : [
          theme.hue.neutral[200],
          theme.hue.interactive[200],
          theme.hue.interactive[300],
          theme.hue.interactive[500],
          theme.hue.interactive[700],
        ],
  }
}

const BIG_GLYPHS: Record<string, string[]> = {
  "0": ["██████", "██  ██", "██  ██", "██  ██", "██████"],
  "1": ["  ██  ", " ███  ", "  ██  ", "  ██  ", "██████"],
  "2": ["██████", "    ██", "██████", "██    ", "██████"],
  "3": ["██████", "    ██", "██████", "    ██", "██████"],
  "4": ["██  ██", "██  ██", "██████", "    ██", "    ██"],
  "5": ["██████", "██    ", "██████", "    ██", "██████"],
  "6": ["██████", "██    ", "██████", "██  ██", "██████"],
  "7": ["██████", "    ██", "   ██ ", "  ██  ", "  ██  "],
  "8": ["██████", "██  ██", "██████", "██  ██", "██████"],
  "9": ["██████", "██  ██", "██████", "    ██", "██████"],
  ".": ["  ", "  ", "  ", "  ", "██"],
  B: ["█████ ", "██  ██", "█████ ", "██  ██", "█████ "],
  M: ["██   ██", "███████", "██ █ ██", "██   ██", "██   ██"],
  K: ["██  ██", "██ ██ ", "████  ", "██ ██ ", "██  ██"],
  T: ["██████", "  ██  ", "  ██  ", "  ██  ", "  ██  "],
  " ": ["      ", "      ", "      ", "      ", "      "],
}

function BigNumber(props: { value: string; color: any }) {
  const chars = [...props.value.toUpperCase()]
  const gap = "  "
  // One text node per row: separate text children get measured without their
  // trailing blanks, which shifts every following glyph on that row.
  return (
    <box flexDirection="column" flexShrink={0}>
      {Array.from({ length: 5 }, (_, row) => (
        <text key={row} fg={props.color}>
          {chars
            .map((char) => (BIG_GLYPHS[char] ?? BIG_GLYPHS[" "])[row])
            .join(gap)}
        </text>
      ))}
    </box>
  )
}

function SectionTitle(props: { title: string; hint?: string; base: any; faint: any }) {
  return (
    <box flexDirection="row" width="100%">
      <text fg={props.base}>
        <b>{props.title}</b>
      </text>
      {props.hint ? (
        <text fg={props.faint} wrapMode="none" truncate={true}>
          {`  ${props.hint}`}
        </text>
      ) : null}
    </box>
  )
}

function Bar(props: { fraction: number; width: number; fill: any; empty: any }) {
  const width = Math.max(1, props.width)
  const filled = props.fraction <= 0 ? 0 : Math.min(width, Math.max(1, Math.round(props.fraction * width)))
  return (
    <>
      <text fg={props.fill}>{"█".repeat(filled)}</text>
      <text fg={props.empty}>{"░".repeat(width - filled)}</text>
    </>
  )
}

function StatCard(props: {
  label: string
  value: string
  unit: string
  note: string
  accent: any
  raised: any
  base: any
  muted: any
  faint: any
}) {
  return (
    <box flexDirection="column" flexGrow={1} flexBasis={0} minWidth={0} flexShrink={0}>
      <box height={1} backgroundColor={props.accent} />
      <box flexDirection="column" paddingX={2} paddingY={1} backgroundColor={props.raised}>
        <text fg={props.muted} wrapMode="none" truncate={true}>
          <b>{props.label}</b>
        </text>
        <text fg={props.base} wrapMode="none" truncate={true}>
          <b>{props.value}</b>
          <span fg={props.muted}>{` ${props.unit}`}</span>
        </text>
        <text fg={props.faint} wrapMode="none" truncate={true}>
          {props.note}
        </text>
      </box>
    </box>
  )
}

function MetricCard(props: {
  label: string
  value: string
  note: string
  showNote: boolean
  accent: any
  raised: any
  base: any
  muted: any
  faint: any
}) {
  return (
    <box
      flexDirection="column"
      flexGrow={1}
      flexBasis={0}
      minWidth={0}
      backgroundColor={props.raised}
      border={["left"]}
      borderColor={props.accent}
      paddingX={2}
    >
      <text fg={props.muted} wrapMode="none" truncate={true}>
        <b>{props.label}</b>
      </text>
      <text fg={props.base} wrapMode="none" truncate={true}>
        <b>{props.value}</b>
      </text>
      {props.showNote ? (
        <text fg={props.faint} wrapMode="none" truncate={true}>
          {props.note}
        </text>
      ) : null}
    </box>
  )
}

function Tab(props: {
  label: string
  active: boolean
  onPress: () => void
  accent: any
  raised: any
  faint: any
}) {
  return (
    <box onMouseUp={props.onPress} paddingX={1} backgroundColor={props.active ? props.raised : undefined}>
      <text fg={props.active ? props.accent : props.faint}>
        <b>{props.label}</b>
      </text>
    </box>
  )
}

function Heatmap(props: {
  days: Record<string, DayUsage>
  weeks: number
  colors: any[]
  accent: any
  faint: any
  line: any
}) {
  const end = new Date()
  end.setHours(12, 0, 0, 0)
  const start = new Date(end)
  start.setDate(end.getDate() - props.weeks * 7 + 1)
  while (start.getDay() !== 1) start.setDate(start.getDate() - 1)

  const columns: Array<Array<{ level: number }>> = []
  const values: number[] = []
  const firstKey = dayKey(start.getTime())
  const lastKey = dayKey(end.getTime())
  for (const [key, value] of Object.entries(props.days)) {
    if (key < firstKey || key > lastKey) continue
    const total = tokenTotal(tokensFrom(value?.tokens))
    if (total > 0) values.push(total)
  }
  values.sort((a, b) => a - b)
  const quantile = (fraction: number) => values[Math.min(values.length - 1, Math.floor(values.length * fraction))] ?? 0
  const cuts = [quantile(0.25), quantile(0.5), quantile(0.75)]

  for (const cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 7)) {
    const column: Array<{ level: number }> = []
    for (let offset = 0; offset < 7; offset++) {
      const date = new Date(cursor)
      date.setDate(cursor.getDate() + offset)
      const value = props.days[dayKey(date.getTime())]
      const total = value ? tokenTotal(tokensFrom(value.tokens)) : 0
      column.push({
        level: total <= 0 ? 0 : total > cuts[2] ? 4 : total > cuts[1] ? 3 : total > cuts[0] ? 2 : 1,
      })
    }
    columns.push(column)
  }

  return (
    <box flexDirection="column" width="100%" marginTop={1}>
      <box flexDirection="row" width="100%">
        <text fg={props.accent}>
          <b>ACTIVITY</b>
        </text>
        <text fg={props.faint}>{`  last ${props.weeks} weeks`}</text>
        <box flexGrow={1} />
        <text fg={props.faint}>Less </text>
        {[1, 2, 3, 4].map((level) => (
          <text key={level} fg={props.colors[level]}>
            █
          </text>
        ))}
        <text fg={props.faint}> More</text>
      </box>
      <box flexDirection="row" marginTop={0}>
        <box flexDirection="column" width={4}>
          {["Mon", "", "Wed", "", "Fri", "", ""].map((label, row) => (
            <text key={row} fg={props.faint}>
              {label.padEnd(4)}
            </text>
          ))}
        </box>
        <box flexDirection="column">
          {Array.from({ length: 7 }, (_, row) => (
            <text key={row}>
              {columns.map((column, index) => (
                <span key={index} fg={column[row].level ? props.colors[column[row].level] : props.line}>
                  {column[row].level ? "█ " : "  "}
                </span>
              ))}
            </text>
          ))}
        </box>
      </box>
    </box>
  )
}

/** The dashboard command ships next to the plugin; fall back to the usual install paths. */
function dashboardCli(): string {
  const config = process.env.XDG_CONFIG_HOME || join(homedir(), ".config")
  const local = (import.meta as any).dir
  const candidates = [
    local ? join(local, "bin", "tokensight") : "",
    join(config, "opencode", "plugins", "tokensight", "bin", "tokensight"),
    join(homedir(), ".local", "bin", "tokensight"),
  ]
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return candidate
  }
  return "tokensight"
}

function notify(context: any, message: string, variant: "info" | "success" | "error") {
  try {
    context.ui.toast?.show({ title: "Tokensight", message, variant })
  } catch {}
}

function openDashboard(context: any) {
  notify(context, "Building the dashboard…", "info")
  try {
    execFile(dashboardCli(), ["dashboard", "--open"], { timeout: 30_000 }, (error, _stdout, stderr) => {
      if (error) {
        notify(context, String(stderr || error.message || "").trim() || "Could not open the HTML dashboard.", "error")
        return
      }
      notify(context, "Dashboard opened in your browser.", "success")
    })
  } catch (error) {
    notify(context, `Could not open the HTML dashboard.\n\n${String(error)}`, "error")
  }
}

function ReportView(props: { context: any; report: Report; panel?: any }) {
  const terminalWidth = props.context.renderer?.width ?? 160
  const terminalHeight = props.context.renderer?.height ?? 50
  const panel = props.panel
  const [tab, setTab] = createSignal<"overview" | "models">("overview")
  const [period, setPeriod] = createSignal<Period>("all")
  let panelScroll: any
  const page = Math.max(1, Math.floor(terminalHeight / 5))
  props.context.keymap.layer(() => ({
    mode: "global",
    priority: 11,
    commands: [
      ...(panel
        ? [
            {
              id: "tokensight.panel.close",
              title: "Close Tokensight report",
              bind: "escape",
              enabled: () => true,
              run: () => panel.close(),
            },
            {
              id: "tokensight.panel.down",
              title: "Scroll Tokensight report down",
              bind: "down",
              enabled: () => true,
              run: () => panelScroll?.scrollBy(page),
            },
            {
              id: "tokensight.panel.up",
              title: "Scroll Tokensight report up",
              bind: "up",
              enabled: () => true,
              run: () => panelScroll?.scrollBy(-page),
            },
            {
              id: "tokensight.panel.page.down",
              title: "Page Tokensight report down",
              bind: "pagedown",
              enabled: () => true,
              run: () => panelScroll?.scrollBy(1, "viewport"),
            },
            {
              id: "tokensight.panel.page.up",
              title: "Page Tokensight report up",
              bind: "pageup",
              enabled: () => true,
              run: () => panelScroll?.scrollBy(-1, "viewport"),
            },
            {
              id: "tokensight.panel.first",
              title: "Go to the start of the Tokensight report",
              bind: "home",
              enabled: () => true,
              run: () => panelScroll?.scrollTo(0),
            },
            {
              id: "tokensight.panel.last",
              title: "Go to the end of the Tokensight report",
              bind: "end",
              enabled: () => true,
              run: () => panelScroll?.scrollTo(Infinity),
            },
          ]
        : []),
      {
        id: "tokensight.tab",
        title: "Tokensight: switch tab",
        bind: "tab",
        enabled: () => true,
        run: () => setTab(tab() === "overview" ? "models" : "overview"),
      },
      {
        id: "tokensight.period.all",
        title: "Tokensight: show all time",
        bind: "1",
        enabled: () => tab() === "overview",
        run: () => setPeriod("all"),
      },
      {
        id: "tokensight.period.30",
        title: "Tokensight: show 30 days",
        bind: "2",
        enabled: () => tab() === "overview",
        run: () => setPeriod("30d"),
      },
      {
        id: "tokensight.period.7",
        title: "Tokensight: show 7 days",
        bind: "3",
        enabled: () => tab() === "overview",
        run: () => setPeriod("7d"),
      },
      {
        id: "tokensight.dashboard",
        title: "Tokensight: open the HTML dashboard",
        bind: "w",
        enabled: () => true,
        run: () => openDashboard(props.context),
      },
    ],
  }))
  if (panel) panel.focus?.()

  const colors = paletteFor(props.context)
  const base = colors.ink
  const muted = colors.muted
  const faint = colors.faint
  const accent = colors.accent
  const info = colors.olive
  const good = colors.olive
  const warn = colors.warn
  const rule = colors.line
  const raised = colors.card
  const paper = colors.paper

  const report = props.report
  const updated = report.updatedAt
    ? new Date(report.updatedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : "not flushed yet"

  const totalTokens = tokenTotal(report.totals.tokens)
  const currentTokens = report.current ? tokenTotal(report.current.tokens) : 0
  const currentValue = report.current?.value ?? 0
  const showCost = report.totals.cost > 0
  const showValue = report.value > 0
  const showValueColumn = !showCost && showValue
  const pricedShare = totalTokens > 0 ? report.pricedTokens / totalTokens : 0
  const valuePerBillion = totalTokens > 0 ? report.value / (totalTokens / 1_000_000_000) : 0

  const modelGroups = new Map<string, { key: string; label: string; total: number; valueUsd: number }>()
  for (const [key, usage] of Object.entries(report.models)) {
    const total = tokenTotal(tokensFrom(usage.tokens))
    if (total <= 0) continue
    const label = shortModel(key)
    const group = modelGroups.get(label) ?? { key, label, total: 0, valueUsd: 0 }
    group.total += total
    group.valueUsd += report.modelValues[key] ?? 0
    modelGroups.set(label, group)
  }
  const topModels = [...modelGroups.values()].sort((a, b) => b.total - a.total).slice(0, 7)
  const modelCount = modelGroups.size
  const modelTokenTotal = [...modelGroups.values()].reduce((sum, item) => sum + item.total, 0)

  const allSessions = [...report.sessions.values()]
    .map((row) => ({ row, total: tokenTotal(row.tokens) }))
    .sort((a, b) => b.total - a.total)

  const weekDays = lastKeys(7)
  const activeDays = weekDays.filter((key) => tokenTotal(tokensFrom(report.days[key]?.tokens)) > 0).length
  const weekTotal = tokenTotal(report.week.tokens)

  let dayRows = weekDays.map((key) => ({
    key,
    total: tokenTotal(tokensFrom(report.days[key]?.tokens)),
  }))
  let dayHint = ""
  if (dayRows.every((item) => item.total === 0)) {
    const keys = Object.keys(report.days)
      .filter((key) => tokenTotal(tokensFrom(report.days[key]?.tokens)) > 0)
      .sort()
      .slice(-7)
      .reverse()
    if (keys.length > 0) {
      dayRows = keys.map((key) => ({ key, total: tokenTotal(tokensFrom(report.days[key].tokens)) }))
      dayHint = "latest recorded"
    }
  }
  const shownDayTotal = dayRows.reduce((sum, item) => sum + item.total, 0)
  const dayPeak = Math.max(1, ...dayRows.map((item) => item.total))

  const currentModel = report.current?.currentModel ? shortModel(report.current.currentModel) : ""
  const currentFolder = report.current ? folderName(report.current.directory) : ""
  const currentBits = report.current
    ? [
        `in ${compact(report.current.tokens.input)}`,
        `out ${compact(report.current.tokens.output)}`,
        report.current.tokens.reasoning > 0 ? `reason ${compact(report.current.tokens.reasoning)}` : "",
        `cache ${compact(report.current.tokens.cacheRead + report.current.tokens.cacheWrite)}`,
      ]
        .filter(Boolean)
        .join(" · ")
    : ""

  // A full-screen panel can use the whole terminal. The dialog is capped by
  // OpenCode at 116 columns; 112 leaves room for its two-column side padding.
  const availableWidth = panel ? terminalWidth : Math.floor(terminalWidth * 0.8)
  const contentWidth = Math.max(44, Math.min(panel ? 140 : 112, availableWidth - 4))
  const condensed = contentWidth < 88
  const tight = contentWidth < 72
  const showCostColumn = showCost
  const folderCount = new Set(
    allSessions.filter((item) => !item.row.deleted).map((item) => folderName(item.row.directory)),
  ).size
  const showFolderColumn = contentWidth >= 72 && folderCount > 1
  const showUpdatedColumn = contentWidth >= 56
  const tableFixed =
    5 + 9 + (showFolderColumn ? 13 : 0) + (showUpdatedColumn ? 8 : 0) + (showCostColumn || showValueColumn ? 9 : 0)
  const titleWidth = Math.max(12, contentWidth - tableFixed)
  const dialogHeight = Math.max(10, terminalHeight - 4)
  const compactHeight = terminalHeight < 30
  const heatWeeks = Math.max(8, Math.min(26, Math.floor((contentWidth - 8) / 2)))

  const tabsRow = (
    <box flexDirection="row" width="100%" alignItems="center" marginTop={1}>
      <Tab
        label="Overview"
        active={tab() === "overview"}
        onPress={() => setTab("overview")}
        accent={accent}
        raised={raised}
        faint={faint}
      />
      <Tab
        label="Models"
        active={tab() === "models"}
        onPress={() => setTab("models")}
        accent={accent}
        raised={raised}
        faint={faint}
      />
      <box flexGrow={1} />
      {tab() === "overview" ? (
        <>
          <Tab
            label="All"
            active={period() === "all"}
            onPress={() => setPeriod("all")}
            accent={accent}
            raised={raised}
            faint={faint}
          />
          <Tab
            label="30d"
            active={period() === "30d"}
            onPress={() => setPeriod("30d")}
            accent={accent}
            raised={raised}
            faint={faint}
          />
          <Tab
            label="7d"
            active={period() === "7d"}
            onPress={() => setPeriod("7d")}
            accent={accent}
            raised={raised}
            faint={faint}
          />
        </>
      ) : (
        <text fg={faint}>all time</text>
      )}
    </box>
  )

  const overviewStats = createMemo(() => periodStats(report, period()))
  const peakValue = () => {
    const peak = overviewStats().peak
    return peak ? hourLabel(peak.hour) : "—"
  }
  const peakNote = () => {
    const peak = overviewStats().peak
    return peak ? `${integer(peak.count)} messages` : "needs tokensight sync"
  }
  const favoriteValue = () => overviewStats().favorite?.name ?? "—"
  const favoriteNote = () => {
    const stats = overviewStats()
    if (stats.favorite) return `${share(stats.favorite.tokens, stats.modelTokens)} of model tokens`
    return stats.hasModelDetail ? "unattributed only" : "needs tokensight sync"
  }
  const overview = () => {
    return (
      <box flexDirection="column" width="100%">
        <box flexDirection="row" width="100%" gap={1} marginTop={1}>
          <MetricCard
            label="SESSIONS"
            value={integer(overviewStats().sessions)}
            note={overviewStats().period === "all" ? "recorded locally" : "active in this period"}
            showNote={!compactHeight}
            accent={accent}
            raised={raised}
            base={base}
            muted={muted}
            faint={faint}
          />
          <MetricCard
            label="MESSAGES"
            value={integer(overviewStats().count)}
            note="assistant messages"
            showNote={!compactHeight}
            accent={accent}
            raised={raised}
            base={base}
            muted={muted}
            faint={faint}
          />
        </box>
        <box flexDirection="row" width="100%" gap={1} marginTop={1}>
          <MetricCard
            label="TOTAL TOKENS"
            value={compact(tokenTotal(overviewStats().tokens))}
            note={`${share(overviewStats().tokens.cacheRead, tokenTotal(overviewStats().tokens))} cache read`}
            showNote={!compactHeight}
            accent={accent}
            raised={raised}
            base={base}
            muted={muted}
            faint={faint}
          />
          <MetricCard
            label="ACTIVE DAYS"
            value={integer(overviewStats().activeDays)}
            note={overviewStats().period === "all" ? "days with usage" : `${overviewStats().days} calendar days`}
            showNote={!compactHeight}
            accent={accent}
            raised={raised}
            base={base}
            muted={muted}
            faint={faint}
          />
        </box>
        <box flexDirection="row" width="100%" gap={1} marginTop={1}>
          <MetricCard
            label="PEAK HOUR"
            value={peakValue()}
            note={peakNote()}
            showNote={!compactHeight}
            accent={accent}
            raised={raised}
            base={base}
            muted={muted}
            faint={faint}
          />
          <MetricCard
            label="FAVORITE MODEL"
            value={favoriteValue()}
            note={favoriteNote()}
            showNote={!compactHeight}
            accent={accent}
            raised={raised}
            base={base}
            muted={muted}
            faint={faint}
          />
        </box>
        <Heatmap
          days={report.days}
          weeks={heatWeeks}
          colors={colors.heat}
          accent={accent}
          faint={faint}
          line={rule}
        />
      </box>
    )
  }

  const sessionRows = allSessions.map((item, index) => (
    <box key={item.row.id} flexDirection="row" width="100%">
      <text fg={faint}>{String(index + 1).padStart(3) + "  "}</text>
      <text fg={item.row.deleted ? faint : base} wrapMode="none" truncate={true}>
        {resize(
          item.row.deleted ? `removed · ${cleanText(item.row.title || item.row.id)}` : cleanText(item.row.title || item.row.id),
          titleWidth,
        )}
      </text>
      {showFolderColumn ? (
        <text fg={muted} wrapMode="none" truncate={true}>
          {" " + resize(folderName(item.row.directory), 12)}
        </text>
      ) : null}
      <text fg={index < 3 ? good : base}>{" " + compact(item.total).padStart(8)}</text>
      {showUpdatedColumn ? <text fg={faint}>{" " + ago(item.row.updated).padStart(7)}</text> : null}
      {showCostColumn ? <text fg={muted}>{" " + money(item.row.cost).padStart(8)}</text> : null}
      {showValueColumn ? (
        <text fg={item.row.value && item.row.value > 0 ? good : faint}>
          {" " + valueCompact(item.row.value ?? 0).padStart(8)}
        </text>
      ) : null}
    </box>
  ))

  const todayNote = `${compact(report.today.count)} steps`
  const weekNote = `${activeDays} active days`
  const cacheShare = share(report.totals.tokens.cacheRead, totalTokens)
  const tokenParts = condensed
    ? [
        `in ${compact(report.totals.tokens.input)}`,
        `out ${compact(report.totals.tokens.output)}`,
        `cache ${compact(report.totals.tokens.cacheRead)} (${cacheShare})`,
        `reason ${compact(report.totals.tokens.reasoning)}`,
      ]
    : [
        `input ${compact(report.totals.tokens.input)}`,
        `output ${compact(report.totals.tokens.output)}`,
        `cache read ${compact(report.totals.tokens.cacheRead)} (${cacheShare})`,
        `reasoning ${compact(report.totals.tokens.reasoning)}`,
      ]
  if (report.totals.tokens.cacheWrite > 0) tokenParts.push(`write ${compact(report.totals.tokens.cacheWrite)}`)
  const tokenText = tokenParts.join(" · ")
  const tokenLines =
    tokenText.length + 7 > contentWidth
      ? [tokenParts.slice(0, 2).join(" · "), tokenParts.slice(2).join(" · ")]
      : [tokenText]
  const activityBarWidth = condensed ? 12 : 20
  const columnWidth = Math.floor((contentWidth - 2) / 2)
  const modelTokensWidth = tight ? 6 : 7
  const modelValueWidth = showValue ? 9 : 8
  const modelNameWidth = Math.max(10, columnWidth - modelTokensWidth - modelValueWidth - 2)
  const showActivityShare = columnWidth >= 30
  const activityHint = dayHint ? (tight ? "latest" : dayHint) : ""
  const modelHint = modelCount > topModels.length ? `top ${topModels.length} of ${modelCount}` : ""
  if (report.sessionCount === 0) {
    return (
      <box flexDirection="column" padding={2} width="100%" alignItems="center" gap={1} backgroundColor={paper}>
        <text fg={accent}>
          <b>✻ TOKENSIGHT</b>
        </text>
        <text fg={base}>No usage recorded yet.</text>
        <text fg={muted}>Send a message, then open /tokens again.</text>
      </box>
    )
  }
  const content = (
    <box flexDirection="column" width="100%" alignItems="center" flexShrink={0} backgroundColor={paper}>
      <box
        flexDirection="column"
        width={contentWidth + 4}
        padding={1}
        paddingX={2}
        flexShrink={0}
        backgroundColor={paper}
      >
        <box flexDirection="row" width="100%" justifyContent="space-between">
          <text fg={accent}>
            <b>✻ TOKENSIGHT</b>
          </text>
          <text fg={faint}>{`updated ${updated} · ↑/↓ scroll`}</text>
        </box>
        <Rule color={rule} />
        {tabsRow}
        {tab() === "overview" ? (
          overview()
        ) : (
          <>

        <box
          flexDirection="column"
          width="100%"
          backgroundColor={colors.hero}
          paddingX={2}
          paddingY={1}
          marginTop={1}
          flexShrink={0}
        >
          <box flexDirection="row" width="100%" justifyContent="space-between">
            <text fg={colors.heroMuted} wrapMode="none" truncate={true}>
              <b>{tight ? "ALL TIME" : "ALL TIME · TOKENS PROCESSED"}</b>
            </text>
            <text fg={colors.heroMuted}>
              {showValue ? `≈ ${money(report.value)} list value` : `${money(report.totals.cost)} spent`}
            </text>
          </box>
          <BigNumber value={compact(totalTokens)} color={colors.heroText} />
          <text fg={colors.heroMuted} wrapMode="none" truncate={true}>
            {`${report.sessionCount} sessions · ${compact(report.steps)} steps · ${folderCount} ${
              folderCount === 1 ? "folder" : "folders"
            } · ${share(report.totals.tokens.cacheRead, totalTokens)} cache`}
          </text>
        </box>

        <box flexDirection="row" width="100%" gap={1} marginTop={1}>
          <StatCard
            label="TODAY"
            value={compact(tokenTotal(report.today.tokens))}
            unit="tokens"
            note={todayNote}
            accent={accent}
            raised={raised}
            base={base}
            muted={muted}
            faint={faint}
          />
          <StatCard
            label="LAST 7 DAYS"
            value={compact(weekTotal)}
            unit="tokens"
            note={weekNote}
            accent={info}
            raised={raised}
            base={base}
            muted={muted}
            faint={faint}
          />
        </box>

        {report.current && currentTokens > 0 ? (
          <box
            flexDirection="column"
            backgroundColor={raised}
            border={["left"]}
            borderColor={accent}
            paddingX={2}
            paddingY={1}
            marginTop={1}
            flexShrink={0}
          >
            <box flexDirection="row" width="100%" justifyContent="space-between">
              <text fg={base} wrapMode="none" truncate={true}>
                <b>CURRENT</b>
                <span fg={muted}>
                  {contentWidth >= 64
                    ? `  ${resize(cleanText(report.currentTitle || report.current.title || report.current.id), Math.max(10, contentWidth - 34))}`
                    : ""}
                </span>
              </text>
              <text fg={base}>
                <b>{compact(currentTokens)}</b>
                <span fg={muted}> tokens{currentValue > 0 ? ` · ≈ ${money(currentValue)}` : ""}</span>
              </text>
            </box>
            <text fg={faint} wrapMode="none" truncate={true}>
              {[currentFolder, currentModel, currentBits].filter(Boolean).join(" · ")}
            </text>
          </box>
        ) : null}

        <box flexDirection="column" width="100%" marginTop={1}>
          {tokenLines.map((line, index) => (
            <box key={index} flexDirection="row" width="100%">
              <text fg={accent}>
                <b>{index === 0 ? "TOKENS " : "       "}</b>
              </text>
              <text fg={base}>{line}</text>
            </box>
          ))}
        </box>
        {showValue ? (
          <box flexDirection="row" width="100%" marginTop={1}>
            <text fg={accent}>
              <b>VALUE </b>
            </text>
            <text fg={good}>
              <b>{`≈ ${money(report.value)}`}</b>
            </text>
            <text fg={muted}>
              {contentWidth >= 88
                ? ` at published list prices · ${money(report.totals.cost)} spent · ≈ ${money(valuePerBillion)}/B effective${
                    pricedShare >= 0.995 ? "" : ` · ${share(report.pricedTokens, totalTokens)} priced`
                  }`
                : contentWidth >= 64
                  ? ` at list prices · ${money(report.totals.cost)} spent`
                  : ` list · ${money(report.totals.cost)} spent`}
            </text>
          </box>
        ) : (
          <box flexDirection="row" width="100%" marginTop={1}>
            <text fg={accent}>
              <b>SPENT </b>
            </text>
            <text fg={base}>{money(report.totals.cost)}</text>
          </box>
        )}

        <Rule color={rule} />

        <box flexDirection="row" width="100%" gap={2} marginTop={1}>
          <box flexDirection="column" flexGrow={1} flexBasis={0} minWidth={0}>
            <SectionTitle title="ACTIVITY" hint={activityHint} base={accent} faint={faint} />
            {dayRows.map((item) => (
              <box key={item.key} flexDirection="row" width="100%">
                <text fg={muted} wrapMode="none" truncate={true}>
                  {resize(tight && dayLabel(item.key) === "Yesterday" ? "Yest." : dayLabel(item.key), tight ? 6 : 10)}
                </text>
                <Bar fraction={item.total / dayPeak} width={activityBarWidth} fill={info} empty={rule} />
                <text fg={item.total > 0 ? base : faint}>
                  {compact(item.total).padStart(tight ? 6 : 8)}
                </text>
                {showActivityShare ? (
                  <text fg={faint}>{`  ${item.total > 0 ? share(item.total, shownDayTotal) : "—"}`}</text>
                ) : null}
              </box>
            ))}
          </box>

          <box flexDirection="column" flexGrow={1} flexBasis={0} minWidth={0}>
            <SectionTitle title="MODELS" hint={modelHint} base={accent} faint={faint} />
            {topModels.map((item) => (
              <box key={item.label} flexDirection="row" width="100%">
                <text
                  fg={item.key === "_unattributed" || item.key === "_unknown" ? warn : base}
                  wrapMode="none"
                  truncate={true}
                >
                  {`${resize(item.label, modelNameWidth)} `}
                </text>
                <text fg={base}>{compact(item.total).padStart(modelTokensWidth)}</text>
                {showValue ? (
                  <text fg={item.valueUsd > 0 ? good : faint}>{` ${valueCompact(item.valueUsd).padStart(8)}`}</text>
                ) : (
                  <text fg={faint}>{`  ${share(item.total, modelTokenTotal)}`}</text>
                )}
              </box>
            ))}
            {topModels.length === 0 ? <text fg={faint}>no model detail yet</text> : null}
          </box>
        </box>

        <Rule color={rule} />

        <box flexDirection="row" width="100%" justifyContent="space-between">
          <text fg={accent}>
            <b>{`✻ SESSIONS · ${allSessions.length}`}</b>
          </text>
          <text fg={faint}>{tight ? "" : "sorted by tokens"}</text>
        </box>
        <box flexDirection="row" width="100%">
          <text fg={faint} wrapMode="none" truncate={true}>
            {`${resize("#", 5)}${resize("SESSION", titleWidth)}` +
              (showFolderColumn ? ` ${resize("FOLDER", 12)}` : "") +
              ` ${"TOKENS".padStart(8)}` +
              (showUpdatedColumn ? ` ${"UPDATED".padStart(7)}` : "") +
              (showCostColumn ? ` ${"COST".padStart(8)}` : "") +
              (showValueColumn ? ` ${"≈VALUE".padStart(8)}` : "")}
          </text>
        </box>
        {sessionRows}
          </>
        )}

        <Rule color={rule} />
        <box flexDirection="row" width="100%" justifyContent="space-between">
          <text fg={faint}>
            {tight
              ? tab() === "overview"
                ? "1/2/3 · Tab · w web · Esc"
                : "Tab · w web · Esc"
              : tab() === "overview"
                ? "1/2/3 · Tab switch · w web · Esc closes · ↑/↓ scroll"
                : "Tab switch · w web · Esc closes · ↑/↓ scroll"}
          </text>
          <text fg={faint}>{tight ? "" : tab() === "overview" ? "aggregates only" : "list prices from models.dev"}</text>
        </box>
      </box>
    </box>
  )

  if (panel) {
    return (
      <box flexGrow={1} minHeight={0} width="100%" backgroundColor={paper}>
        <scrollbox
          ref={(node: any) => (panelScroll = node)}
          flexGrow={1}
          minHeight={0}
          focused={true}
          flexDirection="column"
          verticalScrollbarOptions={{
            trackOptions: { foregroundColor: colors.accent, backgroundColor: colors.line },
          }}
        >
          {content}
        </scrollbox>
      </box>
    )
  }
  return (
    <box height={dialogHeight} width="100%" backgroundColor={paper}>
      <scrollbox
        height={dialogHeight}
        focused={true}
        flexDirection="column"
        width="100%"
        verticalScrollbarOptions={{
          trackOptions: { foregroundColor: colors.accent, backgroundColor: colors.line },
        }}
      >
        {content}
      </scrollbox>
    </box>
  )
}

async function showReport(context: any) {
  try {
    const report = await collect(context)
    panelReport = report
    let opened = false
    if (typeof context.ui.panel?.open === "function") {
      try {
        opened = context.ui.panel.open("tokensight.report", { presentation: "fullscreen" })
      } catch {}
    }
    if (opened) return
    context.ui.dialog.show(() => <ReportView context={context} report={report} />)
    context.ui.dialog.set({ size: "xlarge", centered: true })
  } catch (error) {
    context.ui.dialog.alert({
      title: "Tokensight",
      message: `Could not build the report.\n\n${String(error)}`,
    })
  }
}

function FooterStatus(props: { context: any; sessionID?: string; showDetails: boolean }) {
  const theme = props.context.theme
  const session = props.sessionID ? props.context.data.session.get(props.sessionID) : undefined
  if (!session) return <text> </text>
  const total = tokenTotal(tokensFrom(session.tokens))
  if (total <= 0) return <text> </text>
  return (
    <text fg={theme.text.faint}>
      {`${compact(total)} tok${props.showDetails ? ` · ${money(n(session.cost))}` : ""}`}
    </text>
  )
}

export default Plugin.define({
  id: "tokensight.tui",
  setup(context) {
    context.keymap.layer(() => ({
      mode: "global",
      priority: 10,
      commands: [
        {
          id: "tokensight.show",
          title: "Tokensight: Show usage report",
          description: "Open the local Tokensight report. Does not call a model.",
          group: "Tokensight",
          palette: true,
          slash: { name: "tokens", aliases: ["tokenusage"] },
          enabled: () => true,
          run: async () => {
            await showReport(context)
          },
        },
      ],
    }))

    context.ui.slot({
      append: "session.panel",
      render: (panel: any) => {
        if (panel.name !== "tokensight.report" || !panelReport) return null
        return <ReportView context={context} report={panelReport} panel={panel} />
      },
    })

    context.ui.slot({
      append: "prompt.footer.status",
      render: (input: { sessionID?: string; showDetails: boolean }) => (
        <FooterStatus context={context} sessionID={input.sessionID} showDetails={input.showDetails} />
      ),
    })
  },
})
