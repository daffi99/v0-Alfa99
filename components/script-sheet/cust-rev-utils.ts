import {
  normalizeMultilinesInQuotes,
  type CustomerRevisionItem,
  type ScriptLine,
} from "../script-wizard-modal"
import { normalizeCharKey } from "./utils"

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

function buildItemFromCols(cols: string[], idx: number, batchPrefix: string): CustomerRevisionItem | null {
  if (cols.length < 4) return null
  if (isHeaderRow(cols)) return null

  let no = ""
  let ep = ""
  let timecode = ""
  let issue = ""
  let character = ""
  let actor = ""
  let line = ""
  let status = "Pending"

  if (cols.length >= 8) {
    no = cols[0]
    ep = cols[1]
    timecode = cols[2]
    issue = cols[3]
    character = cols[4]
    actor = cols[5]
    // If extra tabs existed inside Line, join middle columns and keep last as Status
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

  return {
    id: `${batchPrefix}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    no: stripMarkdownEmphasis(no) || String(idx + 1),
    ep: stripMarkdownEmphasis(ep),
    timecode: stripMarkdownEmphasis(timecode),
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

  if (isMarkdownTable) {
    nonEmptyLines.forEach((rawLine) => {
      if (!rawLine.includes("|") || isMarkdownSeparatorRow(rawLine)) return
      const cols = splitMarkdownRow(rawLine)
      const parsed = buildItemFromCols(cols, items.length, batchPrefix)
      if (parsed) items.push(parsed)
    })
    return items
  }

  // TSV format (with quoted multiline cell support)
  const mergedRows = normalizeMultilinesInQuotes(rawText)
  mergedRows.forEach((rowStr) => {
    if (!rowStr.trim()) return
    const cols = rowStr.split("\t").map((c) => stripMarkdownEmphasis(c))
    const parsed = buildItemFromCols(cols, items.length, batchPrefix)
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
 * Find the matching or closest ScriptLine for a CustomerRevisionItem by episode,
 * timecode, character name, and line text.
 */
export function findClosestScriptLine(
  item: Pick<CustomerRevisionItem, "ep" | "timecode" | "character" | "line">,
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
  const targetCharNorm = normalizeCharKey(item.character)
  const targetLineNorm = (item.line || "").toLowerCase().replace(/\s+/g, " ").trim()

  type ScoredCandidate = {
    line: ScriptLine
    index: number
    timeDiff: number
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

    const lineCharNorm = normalizeCharKey(line.character || "")
    const charMatch = Boolean(targetCharNorm && lineCharNorm && lineCharNorm === targetCharNorm)

    const lineTextNorm = (line.lineText || "").toLowerCase().replace(/\s+/g, " ").trim()
    const textMatch = Boolean(
      targetLineNorm &&
        lineTextNorm &&
        (lineTextNorm.includes(targetLineNorm) || targetLineNorm.includes(lineTextNorm))
    )

    return { line, index, timeDiff, charMatch, textMatch }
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
