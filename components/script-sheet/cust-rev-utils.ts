import {
  normalizeMultilinesInQuotes,
  type CustomerRevisionItem,
  type ReplacementTextItem,
  type ScriptLine,
} from "../script-wizard-modal"
import { normalizeCharKey } from "./utils"

export function getNormalizedEpKey(ep: string): string {
  const trimmed = (ep || "").trim()
  if (!trimmed) return "Unknown"
  return /^\d+$/.test(trimmed) ? trimmed.padStart(3, "0") : trimmed
}

export function getNumericEpSortValue(ep: string): number {
  const digits = (ep || "").replace(/\D/g, "")
  if (!digits) return Number.MAX_SAFE_INTEGER
  const num = parseInt(digits, 10)
  return Number.isNaN(num) ? Number.MAX_SAFE_INTEGER : num
}

/**
 * Parse a timecode string (MM:SS, HH:MM:SS, or HH:MM:SS:FF) into seconds.
 * Returns null if the string cannot be parsed as a valid timecode.
 */
export function parseTimecodeToSeconds(timeStr?: string): number | null {
  if (!timeStr) return null
  const clean = timeStr.trim().replace(",", ".")
  if (!clean || clean === "-") return null

  const parts = clean.split(":").map((p) => parseFloat(p.trim()))
  if (parts.some((p) => Number.isNaN(p))) return null

  if (parts.length === 4) {
    // HH:MM:SS:FF (assume 30fps for frame sub-second tie-breaking)
    return parts[0] * 3600 + parts[1] * 60 + parts[2] + parts[3] / 30
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2]
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1]
  }
  if (parts.length === 1) {
    return parts[0]
  }
  return null
}

function stripMarkdownEmphasis(val: string): string {
  return val
    .trim()
    .replace(/^\*{1,2}(.+?)\*{1,2}$/, "$1")
    .replace(/^`(.+?)`$/, "$1")
    .trim()
}

function isTimecodeLike(val: string): boolean {
  const trimmed = val.trim()
  return /^\d{1,2}:\d{2}(:\d{2})?([:.,]\d{1,3})?$/.test(trimmed)
}

function isHeaderRow(cols: string[]): boolean {
  const joined = cols.map((c) => c.toLowerCase()).join("|")
  return (
    (joined.includes("timecode") || joined.includes("issue")) &&
    (joined.includes("character") || joined.includes("actor") || joined.includes("status"))
  )
}

function isReplacementHeaderRow(cols: string[]): boolean {
  const joined = cols.map((c) => c.toLowerCase()).join("|")
  return (
    joined.includes("original") ||
    joined.includes("replacement") ||
    (joined.includes("timecode") && (joined.includes("ep") || joined.includes("no")))
  )
}

function isMarkdownSeparatorRow(line: string): boolean {
  const stripped = line.trim().replace(/^\|/, "").replace(/\|$/, "")
  if (!stripped) return false
  const cells = stripped.split("|").map((c) => c.trim())
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c))
}

function splitMarkdownRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "")
  return trimmed.split("|").map((c) => stripMarkdownEmphasis(c))
}

interface HeaderIndices {
  no?: number
  ep?: number
  timecode?: number
  batchTime?: number
  issue?: number
  character?: number
  actor?: number
  line?: number
  status?: number
}

function extractHeaderIndices(cols: string[]): HeaderIndices | null {
  if (!isHeaderRow(cols)) return null
  const map: HeaderIndices = {}
  cols.forEach((raw, idx) => {
    const c = raw.toLowerCase().trim()
    if (c === "no" || c === "#") map.no = idx
    else if (c === "ep" || c === "eps" || c === "episode") map.ep = idx
    else if (c.includes("batch")) map.batchTime = idx
    else if (c.includes("timecode") || c === "time") map.timecode = idx
    else if (c.includes("issue")) map.issue = idx
    else if (c.includes("character") || c === "char") map.character = idx
    else if (c.includes("actor") || c === "va" || c === "artist") map.actor = idx
    else if (c === "line" || c.includes("script")) map.line = idx
    else if (c.includes("status")) map.status = idx
  })
  return map
}

function buildItemFromCols(
  cols: string[],
  idx: number,
  batchPrefix: string,
  headerMap: HeaderIndices | null
): CustomerRevisionItem | null {
  if (cols.length < 4) return null
  if (isHeaderRow(cols)) return null

  let no = ""
  let ep = ""
  let timecode = ""
  let batchTime = ""
  let issue = ""
  let character = ""
  let actor = ""
  let line = ""
  let status = "Pending"

  if (headerMap && headerMap.timecode !== undefined && headerMap.character !== undefined) {
    no = headerMap.no !== undefined ? cols[headerMap.no] || "" : String(idx + 1)
    ep = headerMap.ep !== undefined ? cols[headerMap.ep] || "" : ""
    timecode = cols[headerMap.timecode] || ""
    batchTime = headerMap.batchTime !== undefined ? cols[headerMap.batchTime] || "" : ""
    issue = headerMap.issue !== undefined ? cols[headerMap.issue] || "" : ""
    character = cols[headerMap.character] || ""
    actor = headerMap.actor !== undefined ? cols[headerMap.actor] || "" : ""
    line = headerMap.line !== undefined ? cols[headerMap.line] || "" : ""
    status = headerMap.status !== undefined ? cols[headerMap.status] || "Pending" : "Pending"
  } else if (cols.length >= 9 && (isTimecodeLike(cols[3]) || cols[3] === "-")) {
    // 9-column format with Batch column after Timecode:
    // No | Ep | Timecode | Batch | Issue | Character | Actor | Line | Status
    no = cols[0]
    ep = cols[1]
    timecode = cols[2]
    batchTime = cols[3]
    issue = cols[4]
    character = cols[5]
    actor = cols[6]
    line = cols.length > 9 ? cols.slice(7, cols.length - 1).join(" ").trim() : cols[7]
    status = cols[cols.length - 1] || "Pending"
  } else if (cols.length >= 8) {
    no = cols[0]
    ep = cols[1]
    timecode = cols[2]
    issue = cols[3]
    character = cols[4]
    actor = cols[5]
    line = cols.length > 8 ? cols.slice(6, cols.length - 1).join(" ").trim() : cols[6]
    status = cols[cols.length - 1] || "Pending"
  } else if (cols.length === 7) {
    // Support pasting without `No` column (Ep | Timecode | Issue | Character | Actor | Line | Status)
    if (isTimecodeLike(cols[1])) {
      no = String(idx + 1)
      ep = cols[0]
      timecode = cols[1]
      issue = cols[2]
      character = cols[3]
      actor = cols[4]
      line = cols[5]
      status = cols[6] || "Pending"
    } else {
      // Missing Status column (No | Ep | Timecode | Issue | Character | Actor | Line)
      no = cols[0]
      ep = cols[1]
      timecode = cols[2]
      issue = cols[3]
      character = cols[4]
      actor = cols[5]
      line = cols[6]
      status = "Pending"
    }
  } else if (cols.length === 6) {
    no = String(idx + 1)
    ep = cols[0]
    timecode = cols[1]
    issue = cols[2]
    character = cols[3]
    actor = cols[4]
    line = cols[5]
  } else {
    return null
  }

  // Skip completely empty rows
  if (!ep && !timecode && !issue && !character && !line) return null

  const normalizedStatus = stripMarkdownEmphasis(status) || "Pending"
  const cleanBatchTime = stripMarkdownEmphasis(batchTime)

  return {
    id: `${batchPrefix}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    no: stripMarkdownEmphasis(no) || String(idx + 1),
    ep: stripMarkdownEmphasis(ep),
    timecode: stripMarkdownEmphasis(timecode),
    batchTime: cleanBatchTime && cleanBatchTime !== "-" ? cleanBatchTime : undefined,
    issue: stripMarkdownEmphasis(issue),
    character: stripMarkdownEmphasis(character),
    actor: stripMarkdownEmphasis(actor),
    line: stripMarkdownEmphasis(line).replace(/\s+/g, " ").trim(),
    status: normalizedStatus,
    verified: false,
    finished: false,
  }
}

/**
 * Parse a Customer Revision table pasted from Claude (supports TSV copy-paste
 * from rendered tables as well as Markdown pipe tables).
 */
export function parseClaudeRevisionTable(rawText: string): CustomerRevisionItem[] {
  if (!rawText || !rawText.trim()) return []

  const rawLines = rawText.replace(/\r\n/g, "\n").split("\n")
  const nonEmptyLines = rawLines.filter((l) => l.trim().length > 0)
  if (nonEmptyLines.length === 0) return []

  const batchPrefix = `custrev-${Date.now()}`

  // Detect Markdown pipe table
  const pipeLines = nonEmptyLines.filter((l) => l.includes("|") && splitMarkdownRow(l).length >= 5)
  const isMarkdownTable = pipeLines.length >= 2 && pipeLines.length >= nonEmptyLines.length * 0.6

  const items: CustomerRevisionItem[] = []
  let headerMap: HeaderIndices | null = null

  if (isMarkdownTable) {
    nonEmptyLines.forEach((rawLine) => {
      if (!rawLine.includes("|") || isMarkdownSeparatorRow(rawLine)) return
      const cols = splitMarkdownRow(rawLine)
      const detectedHeader = extractHeaderIndices(cols)
      if (detectedHeader) {
        headerMap = detectedHeader
        return
      }
      const parsed = buildItemFromCols(cols, items.length, batchPrefix, headerMap)
      if (parsed) items.push(parsed)
    })
    return items
  }

  // TSV format (with quoted multiline cell support)
  const mergedRows = normalizeMultilinesInQuotes(rawText)
  mergedRows.forEach((rowStr) => {
    if (!rowStr.trim()) return
    const cols = rowStr.split("\t").map((c) => stripMarkdownEmphasis(c))
    const detectedHeader = extractHeaderIndices(cols)
    if (detectedHeader) {
      headerMap = detectedHeader
      return
    }
    const parsed = buildItemFromCols(cols, items.length, batchPrefix, headerMap)
    if (parsed) items.push(parsed)
  })

  return items
}

interface ReplacementHeaderIndices {
  no?: number
  ep?: number
  timecode?: number
  batchTime?: number
  originalText?: number
  replacementText?: number
}

function extractReplacementHeaderIndices(cols: string[]): ReplacementHeaderIndices | null {
  if (!isReplacementHeaderRow(cols)) return null
  const map: ReplacementHeaderIndices = {}
  cols.forEach((raw, idx) => {
    const c = raw.toLowerCase().trim()
    if (c === "no" || c === "#") map.no = idx
    else if (c === "ep" || c === "eps" || c === "episode") map.ep = idx
    else if (c.includes("batch")) map.batchTime = idx
    else if (c.includes("timecode") || c === "time") map.timecode = idx
    else if (c.includes("original")) map.originalText = idx
    else if (c.includes("replacement") || c.includes("translated")) map.replacementText = idx
  })
  return map
}

function buildReplacementItemFromCols(
  cols: string[],
  idx: number,
  batchPrefix: string,
  headerMap: ReplacementHeaderIndices | null
): ReplacementTextItem | null {
  if (cols.length < 4) return null
  if (isReplacementHeaderRow(cols)) return null

  let no = ""
  let ep = ""
  let timecode = ""
  let batchTime = ""
  let originalText = ""
  let replacementText = ""

  if (
    headerMap &&
    headerMap.timecode !== undefined &&
    headerMap.originalText !== undefined &&
    headerMap.replacementText !== undefined
  ) {
    no = headerMap.no !== undefined ? cols[headerMap.no] || "" : String(idx + 1)
    ep = headerMap.ep !== undefined ? cols[headerMap.ep] || "" : ""
    timecode = cols[headerMap.timecode] || ""
    batchTime = headerMap.batchTime !== undefined ? cols[headerMap.batchTime] || "" : ""
    originalText = cols[headerMap.originalText] || ""
    replacementText = cols[headerMap.replacementText] || ""
  } else if (cols.length >= 6 && (isTimecodeLike(cols[3]) || cols[3] === "-")) {
    // 6-column format with Batch: No | Ep | Timecode | Batch | Original Text | Replacement Text
    no = cols[0]
    ep = cols[1]
    timecode = cols[2]
    batchTime = cols[3]
    originalText = cols[4]
    replacementText = cols.slice(5).join(" ").trim()
  } else if (cols.length >= 5) {
    // Standard 5-column format: No | Ep | Timecode | Original Text | Replacement Text
    no = cols[0]
    ep = cols[1]
    timecode = cols[2]
    originalText = cols[3]
    replacementText = cols.slice(4).join(" ").trim()
  } else if (cols.length === 4 && isTimecodeLike(cols[1])) {
    // 4-column format without `No`: Ep | Timecode | Original Text | Replacement Text
    no = String(idx + 1)
    ep = cols[0]
    timecode = cols[1]
    originalText = cols[2]
    replacementText = cols[3]
  } else {
    return null
  }

  if (!ep && !timecode && !originalText && !replacementText) return null

  const cleanBatchTime = stripMarkdownEmphasis(batchTime)

  return {
    id: `${batchPrefix}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    no: stripMarkdownEmphasis(no) || String(idx + 1),
    ep: stripMarkdownEmphasis(ep),
    timecode: stripMarkdownEmphasis(timecode),
    batchTime: cleanBatchTime && cleanBatchTime !== "-" ? cleanBatchTime : undefined,
    originalText: stripMarkdownEmphasis(originalText).replace(/\s+/g, " ").trim(),
    replacementText: stripMarkdownEmphasis(replacementText).replace(/\s+/g, " ").trim(),
    done: false,
  }
}

/**
 * Parse a Replacement Text table (TSV or Markdown pipe format) with columns:
 * No | Ep | Timecode | (optional Batch) | Original Text | Replacement Text
 */
export function parseReplacementTextTable(rawText: string): ReplacementTextItem[] {
  if (!rawText || !rawText.trim()) return []

  const rawLines = rawText.replace(/\r\n/g, "\n").split("\n")
  const nonEmptyLines = rawLines.filter((l) => l.trim().length > 0)
  if (nonEmptyLines.length === 0) return []

  const batchPrefix = `reptext-${Date.now()}`

  const pipeLines = nonEmptyLines.filter((l) => l.includes("|") && splitMarkdownRow(l).length >= 4)
  const isMarkdownTable = pipeLines.length >= 2 && pipeLines.length >= nonEmptyLines.length * 0.6

  const items: ReplacementTextItem[] = []
  let headerMap: ReplacementHeaderIndices | null = null

  if (isMarkdownTable) {
    nonEmptyLines.forEach((rawLine) => {
      if (!rawLine.includes("|") || isMarkdownSeparatorRow(rawLine)) return
      const cols = splitMarkdownRow(rawLine)
      const detectedHeader = extractReplacementHeaderIndices(cols)
      if (detectedHeader) {
        headerMap = detectedHeader
        return
      }
      const parsed = buildReplacementItemFromCols(cols, items.length, batchPrefix, headerMap)
      if (parsed) items.push(parsed)
    })
    return items
  }

  const mergedRows = normalizeMultilinesInQuotes(rawText)
  mergedRows.forEach((rowStr) => {
    if (!rowStr.trim()) return
    const cols = rowStr.split("\t").map((c) => stripMarkdownEmphasis(c))
    const detectedHeader = extractReplacementHeaderIndices(cols)
    if (detectedHeader) {
      headerMap = detectedHeader
      return
    }
    const parsed = buildReplacementItemFromCols(cols, items.length, batchPrefix, headerMap)
    if (parsed) items.push(parsed)
  })

  return items
}

export interface ClosestLineMatch {
  line: ScriptLine
  matchedEpisode: boolean
  exactMatch: boolean
  timeDiffSeconds: number | null
}

/**
 * Find the matching or closest ScriptLine by episode, timecode, optional character name,
 * and optional line text.
 */
export function findClosestScriptLine(
  item: { ep: string; timecode: string; character?: string; line?: string },
  lines: ScriptLine[]
): ClosestLineMatch | null {
  if (!lines || lines.length === 0) return null

  const targetEpDigits = item.ep.replace(/\D/g, "")
  const targetEpNum = targetEpDigits ? parseInt(targetEpDigits, 10) : NaN

  const episodeLines = !Number.isNaN(targetEpNum)
    ? lines.filter((l) => {
        const lineEpDigits = (l.eps || "").replace(/\D/g, "")
        return lineEpDigits !== "" && parseInt(lineEpDigits, 10) === targetEpNum
      })
    : []

  const matchedEpisode = episodeLines.length > 0
  const candidates = matchedEpisode ? episodeLines : lines

  const targetSec = parseTimecodeToSeconds(item.timecode)
  const targetCharNorm = normalizeCharKey(item.character || "")
  const targetLineNorm = (item.line || "").toLowerCase().replace(/\s+/g, " ").trim()

  type ScoredCandidate = {
    line: ScriptLine
    index: number
    timeDiff: number
    startDiff: number
    charMatch: boolean
    textMatch: boolean
  }

  const scored: ScoredCandidate[] = candidates.map((line, index) => {
    const startSec = parseTimecodeToSeconds(line.startTime)
    const endSec = parseTimecodeToSeconds(line.endTime)

    let timeDiff = Number.MAX_SAFE_INTEGER
    if (targetSec !== null) {
      if (startSec !== null && endSec !== null && endSec >= startSec) {
        if (targetSec >= startSec && targetSec <= endSec) {
          timeDiff = 0
        } else {
          timeDiff = Math.min(Math.abs(targetSec - startSec), Math.abs(targetSec - endSec))
        }
      } else if (startSec !== null) {
        timeDiff = Math.abs(targetSec - startSec)
      } else if (endSec !== null) {
        timeDiff = Math.abs(targetSec - endSec)
      }
    }

    const startDiff =
      targetSec !== null && startSec !== null
        ? Math.abs(targetSec - startSec)
        : Number.MAX_SAFE_INTEGER

    const lineCharNorm = normalizeCharKey(line.character || "")
    const charMatch = Boolean(targetCharNorm && lineCharNorm && lineCharNorm === targetCharNorm)

    const lineTextNorm = (line.lineText || "").toLowerCase().replace(/\s+/g, " ").trim()
    const textMatch = Boolean(
      targetLineNorm &&
        lineTextNorm &&
        (lineTextNorm.includes(targetLineNorm) || targetLineNorm.includes(lineTextNorm))
    )

    return { line, index, timeDiff, startDiff, charMatch, textMatch }
  })

  // Find smallest overall time difference first
  const minTimeDiff = scored.reduce((min, c) => Math.min(min, c.timeDiff), Number.MAX_SAFE_INTEGER)

  // If a matching character has a line within 2 seconds of the closest timestamp, prefer it
  const sameCharNearBest = scored.filter(
    (c) => c.charMatch && c.timeDiff !== Number.MAX_SAFE_INTEGER && c.timeDiff - minTimeDiff <= 2
  )

  const pool = sameCharNearBest.length > 0 ? sameCharNearBest : scored

  pool.sort((a, b) => {
    if (a.timeDiff !== b.timeDiff) return a.timeDiff - b.timeDiff
    if (a.charMatch !== b.charMatch) return a.charMatch ? -1 : 1
    // Tie-break overlapping ranges (e.g., 01:19-01:21 vs 01:21-01:22 at 01:21) by closest startTime
    if (a.startDiff !== b.startDiff) return a.startDiff - b.startDiff
    if (a.textMatch !== b.textMatch) return a.textMatch ? -1 : 1
    return a.index - b.index
  })

  const best = pool[0]
  if (!best) return null

  const hasValidDiff = best.timeDiff !== Number.MAX_SAFE_INTEGER
  return {
    line: best.line,
    matchedEpisode,
    exactMatch: matchedEpisode && hasValidDiff && best.timeDiff === 0,
    timeDiffSeconds: hasValidDiff ? best.timeDiff : null,
  }
}

export interface ResolvedBatchTime {
  batchTime: string
  source: "claude" | "exact" | "nearest" | "none"
  matchedLine: ScriptLine | null
  timeDiffSeconds?: number | null
}

/**
 * Resolve the Batch timecode for a Customer Revision or Replacement Text item:
 * 1. Use explicit batchTime pasted if provided.
 * 2. Otherwise look up the exact or nearest line in Script Lines for the same episode.
 * 3. Fall back to "-" when unavailable.
 */
export function resolveBatchTimeForCustRevItem(
  item: {
    ep: string
    timecode: string
    batchTime?: string
    character?: string
    line?: string
  },
  lines: ScriptLine[]
): ResolvedBatchTime {
  const pastedBatch = (item.batchTime || "").trim()
  if (pastedBatch && pastedBatch !== "-") {
    return { batchTime: pastedBatch, source: "claude", matchedLine: null }
  }

  const matched = findClosestScriptLine(item, lines)
  if (!matched || !matched.matchedEpisode) {
    return { batchTime: "-", source: "none", matchedLine: null }
  }

  const rawBatch = (matched.line.batchTime || "").trim()
  if (!rawBatch || rawBatch === "-") {
    return { batchTime: "-", source: "none", matchedLine: matched.line }
  }

  return {
    batchTime: rawBatch,
    source: matched.exactMatch ? "exact" : "nearest",
    matchedLine: matched.line,
    timeDiffSeconds: matched.timeDiffSeconds,
  }
}
