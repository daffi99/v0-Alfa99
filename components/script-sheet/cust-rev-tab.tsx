"use client"

import React, { useState, useMemo } from "react"
import {
  Plus,
  Search,
  X,
  ChevronDown,
  ChevronRight,
  Check,
  Trash2,
  ClipboardPaste,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Pencil,
} from "lucide-react"
import type {
  CustomerRevisionItem,
  CustomerRevisionRound,
  ScriptLine,
} from "../script-wizard-modal"
import {
  formatDisplayTiming,
  formatToFullTimecode,
  normalizeCharKey,
} from "./utils"
import { resolveBatchTimeForCustRevItem } from "./cust-rev-utils"
import { PasteCustRevModal } from "./modals/paste-cust-rev-modal"

type CustRevStatusFilter =
  | "all"
  | "unfinished"
  | "finished"
  | "needs_verify"
  | "verified"
  | "claude_pending"
  | "claude_done"

const STATUS_FILTER_LABELS: Record<CustRevStatusFilter, string> = {
  all: "All Statuses",
  unfinished: "Unfinished",
  finished: "Finished",
  needs_verify: "Needs Verify",
  verified: "Verified",
  claude_pending: "Status: Pending",
  claude_done: "Status: Done",
}

const CUST_REV_STATUS_OPTIONS = ["Pending", "Done"] as const

interface CustRevTabProps {
  rounds: CustomerRevisionRound[]
  scriptLines: ScriptLine[]
  characterColors: Record<string, React.CSSProperties>
  getTimelineBatchTime?: (line: ScriptLine) => string | null
  onUpdateRounds: (updatedRounds: CustomerRevisionRound[]) => void
  onJumpToTimecode: (item: CustomerRevisionItem) => void
}

function getNormalizedEpKey(ep: string): string {
  const trimmed = (ep || "").trim()
  if (!trimmed) return "Unknown"
  return /^\d+$/.test(trimmed) ? trimmed.padStart(3, "0") : trimmed
}

function getNumericEpSortValue(ep: string): number {
  const digits = (ep || "").replace(/\D/g, "")
  if (!digits) return Number.MAX_SAFE_INTEGER
  const num = parseInt(digits, 10)
  return Number.isNaN(num) ? Number.MAX_SAFE_INTEGER : num
}

export function CustRevTab({
  rounds,
  scriptLines,
  characterColors,
  getTimelineBatchTime,
  onUpdateRounds,
  onJumpToTimecode,
}: CustRevTabProps) {
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedCharFilter, setSelectedCharFilter] = useState("all")
  const [statusFilter, setStatusFilter] = useState<CustRevStatusFilter>("all")
  const [hideFinished, setHideFinished] = useState(false)

  const [isCharDropdownOpen, setIsCharDropdownOpen] = useState(false)
  const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false)

  const [collapsedRounds, setCollapsedRounds] = useState<Record<string, boolean>>({})
  const [confirmDeleteRoundId, setConfirmDeleteRoundId] = useState<string | null>(null)
  const [editingRoundId, setEditingRoundId] = useState<string | null>(null)
  const [editingRoundName, setEditingRoundName] = useState("")
  const [copiedBatchItemId, setCopiedBatchItemId] = useState<string | null>(null)

  const [openItemStatusMenu, setOpenItemStatusMenu] = useState<{
    roundId: string
    itemId: string
    top: number
    left: number
    currentStatus: string
  } | null>(null)

  const [pasteModal, setPasteModal] = useState<{
    isOpen: boolean
    mode: "create" | "append"
    targetRoundId?: string
    defaultRoundName: string
  }>({
    isOpen: false,
    mode: "create",
    defaultRoundName: "Customer Revision 1",
  })

  // Build normalized character color lookup matching Script Lines + deterministic fallback for extra characters
  const resolveCharacterStyle = useMemo(() => {
    const normalizedMap = new Map<string, React.CSSProperties>()
    Object.entries(characterColors).forEach(([charName, style]) => {
      const norm = normalizeCharKey(charName)
      if (norm && !normalizedMap.has(norm)) {
        normalizedMap.set(norm, style)
      }
    })

    // Deterministic colors for characters appearing only in Customer Revisions
    const extraChars: string[] = []
    rounds.forEach((round) => {
      round.items.forEach((item) => {
        const norm = normalizeCharKey(item.character)
        if (norm && !normalizedMap.has(norm) && !extraChars.includes(norm)) {
          extraChars.push(norm)
        }
      })
    })

    const baseCount = Object.keys(characterColors).length
    const GOLDEN_ANGLE = 137.508
    extraChars.forEach((normKey, idx) => {
      const hue = Math.round(((baseCount + idx) * GOLDEN_ANGLE) % 360)
      normalizedMap.set(normKey, {
        backgroundColor: `hsla(${hue}, 80%, 45%, 0.20)`,
      })
    })

    return (characterName: string): React.CSSProperties | undefined => {
      const trimmed = (characterName || "").trim()
      if (!trimmed) return undefined
      if (characterColors[trimmed]) return characterColors[trimmed]
      return normalizedMap.get(normalizeCharKey(trimmed))
    }
  }, [characterColors, rounds])

  // Aggregate counts across all rounds
  const stats = useMemo(() => {
    let total = 0
    let verified = 0
    let finished = 0
    let claudePending = 0

    rounds.forEach((r) => {
      r.items.forEach((item) => {
        total++
        if (item.verified) verified++
        if (item.finished) finished++
        if (item.status.toLowerCase() !== "done") claudePending++
      })
    })

    return { total, verified, finished, claudePending }
  }, [rounds])

  // Distinct character names for quick filter dropdown (sorted A-Z)
  const availableCharacters = useMemo(() => {
    const set = new Set<string>()
    rounds.forEach((r) => {
      r.items.forEach((item) => {
        const trimmed = item.character.trim()
        if (trimmed) set.add(trimmed)
      })
    })
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
  }, [rounds])

  const matchesFilters = (item: CustomerRevisionItem): boolean => {
    if (hideFinished && item.finished) return false

    if (selectedCharFilter !== "all") {
      if (normalizeCharKey(item.character) !== normalizeCharKey(selectedCharFilter)) {
        return false
      }
    }

    switch (statusFilter) {
      case "unfinished":
        if (item.finished) return false
        break
      case "finished":
        if (!item.finished) return false
        break
      case "needs_verify":
        if (item.verified) return false
        break
      case "verified":
        if (!item.verified) return false
        break
      case "claude_pending":
        if (item.status.toLowerCase() === "done") return false
        break
      case "claude_done":
        if (item.status.toLowerCase() !== "done") return false
        break
      default:
        break
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      const haystack = `${item.no} ${item.ep} ${item.timecode} ${item.batchTime || ""} ${item.issue} ${item.character} ${item.actor} ${item.line} ${item.status}`.toLowerCase()
      if (!haystack.includes(q)) return false
    }

    return true
  }

  const getNextRoundDefaultName = () => {
    const nextNumber = rounds.length + 1
    return `Customer Revision ${nextNumber}`
  }

  const handleOpenCreateModal = () => {
    setPasteModal({
      isOpen: true,
      mode: "create",
      defaultRoundName: getNextRoundDefaultName(),
    })
  }

  const handleOpenAppendModal = (round: CustomerRevisionRound) => {
    setPasteModal({
      isOpen: true,
      mode: "append",
      targetRoundId: round.id,
      defaultRoundName: round.name,
    })
  }

  const handleApplyPaste = (roundName: string, items: CustomerRevisionItem[]) => {
    if (pasteModal.mode === "create") {
      const newRound: CustomerRevisionRound = {
        id: `round-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: roundName,
        createdAt: new Date().toISOString(),
        items,
      }
      onUpdateRounds([...rounds, newRound])
    } else if (pasteModal.targetRoundId) {
      const updated = rounds.map((round) => {
        if (round.id !== pasteModal.targetRoundId) return round
        return {
          ...round,
          items: [...round.items, ...items],
        }
      })
      onUpdateRounds(updated)
    }

    setPasteModal((prev) => ({ ...prev, isOpen: false }))
  }

  const handleToggleItemCheck = (
    roundId: string,
    itemId: string,
    field: "verified" | "finished"
  ) => {
    const updated = rounds.map((round) => {
      if (round.id !== roundId) return round
      return {
        ...round,
        items: round.items.map((item) =>
          item.id === itemId ? { ...item, [field]: !item[field] } : item
        ),
      }
    })
    onUpdateRounds(updated)
  }

  const handleUpdateItemStatus = (roundId: string, itemId: string, nextStatus: string) => {
    const updated = rounds.map((round) => {
      if (round.id !== roundId) return round
      return {
        ...round,
        items: round.items.map((item) =>
          item.id === itemId ? { ...item, status: nextStatus } : item
        ),
      }
    })
    onUpdateRounds(updated)
    setOpenItemStatusMenu(null)
  }

  const handleCopyBatchTime = (itemId: string, rawBatchTime: string) => {
    if (!rawBatchTime || rawBatchTime === "-") return
    const tc = formatToFullTimecode(rawBatchTime)
    if (tc && typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(tc)
      setCopiedBatchItemId(itemId)
      setTimeout(() => setCopiedBatchItemId((prev) => (prev === itemId ? null : prev)), 1500)
    }
  }

  const handleDeleteRound = (roundId: string) => {
    onUpdateRounds(rounds.filter((r) => r.id !== roundId))
    setConfirmDeleteRoundId(null)
  }

  const handleStartRenameRound = (round: CustomerRevisionRound) => {
    setEditingRoundId(round.id)
    setEditingRoundName(round.name)
  }

  const handleSaveRenameRound = (roundId: string) => {
    const trimmed = editingRoundName.trim()
    if (trimmed) {
      onUpdateRounds(
        rounds.map((r) => (r.id === roundId ? { ...r, name: trimmed } : r))
      )
    }
    setEditingRoundId(null)
    setEditingRoundName("")
  }

  const toggleCollapseRound = (roundId: string) => {
    setCollapsedRounds((prev) => ({ ...prev, [roundId]: !prev[roundId] }))
  }

  const hasActiveFilter =
    searchQuery.trim() !== "" ||
    selectedCharFilter !== "all" ||
    statusFilter !== "all" ||
    hideFinished

  return (
    <div className="flex-1 flex flex-col overflow-hidden space-y-3">
      {/* Top Toolbar: Summary + Quick Filters + Add Revision Button */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/30 p-2.5 rounded-lg border text-xs">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search issue, character, actor, line..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-8 text-xs pl-8 pr-7 bg-background border border-input rounded-md focus:outline-none focus:ring-1 focus:ring-primary"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-2 p-0.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-full transition-colors cursor-pointer"
                title="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Character Filter Dropdown */}
          <div className={`relative inline-block text-left ${isCharDropdownOpen ? "z-40" : ""}`}>
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => {
                  setIsCharDropdownOpen((prev) => !prev)
                  setIsStatusDropdownOpen(false)
                }}
                className={`h-8 px-3 text-xs font-semibold bg-background hover:bg-muted/80 text-foreground border border-input ${
                  selectedCharFilter !== "all"
                    ? "rounded-l-md border-r-0 bg-primary/5 text-primary border-primary/40"
                    : "rounded-md"
                } shadow-2xs flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap`}
              >
                <span>
                  {selectedCharFilter === "all" ? "All Characters" : selectedCharFilter}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
              </button>
              {selectedCharFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setSelectedCharFilter("all")}
                  className="h-8 px-2 bg-background hover:bg-red-500/15 text-muted-foreground hover:text-red-600 border border-input border-l-0 rounded-r-md transition-colors cursor-pointer border-primary/40"
                  title="Clear character filter"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {isCharDropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setIsCharDropdownOpen(false)}
                />
                <div className="absolute left-0 top-full mt-1 z-50 w-56 max-h-64 overflow-y-auto bg-card border border-border rounded-lg shadow-xl p-1 space-y-0.5 text-left">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCharFilter("all")
                      setIsCharDropdownOpen(false)
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      selectedCharFilter === "all"
                        ? "bg-primary/10 text-primary font-bold"
                        : "text-foreground hover:bg-muted"
                    }`}
                  >
                    <span>All Characters</span>
                    {selectedCharFilter === "all" && <Check className="w-3.5 h-3.5 text-primary" />}
                  </button>
                  {availableCharacters.map((char) => {
                    const isSelected = selectedCharFilter === char
                    return (
                      <button
                        key={char}
                        type="button"
                        onClick={() => {
                          setSelectedCharFilter(char)
                          setIsCharDropdownOpen(false)
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                          isSelected
                            ? "bg-primary/10 text-primary font-bold"
                            : "text-foreground hover:bg-muted"
                        }`}
                      >
                        <span className="truncate font-semibold flex-1 text-left">{char}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-primary flex-shrink-0" />}
                      </button>
                    )
                  })}
                </div>
              </>
            )}
          </div>

          {/* Status / Check Filter Dropdown */}
          <div className={`relative inline-block text-left ${isStatusDropdownOpen ? "z-40" : ""}`}>
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => {
                  setIsStatusDropdownOpen((prev) => !prev)
                  setIsCharDropdownOpen(false)
                }}
                className={`h-8 px-3 text-xs font-semibold bg-background hover:bg-muted/80 text-foreground border border-input ${
                  statusFilter !== "all"
                    ? "rounded-l-md border-r-0 bg-primary/5 text-primary border-primary/40"
                    : "rounded-md"
                } shadow-2xs flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap`}
              >
                <span>{STATUS_FILTER_LABELS[statusFilter]}</span>
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
              </button>
              {statusFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setStatusFilter("all")}
                  className="h-8 px-2 bg-background hover:bg-red-500/15 text-muted-foreground hover:text-red-600 border border-input border-l-0 rounded-r-md transition-colors cursor-pointer border-primary/40"
                  title="Clear status filter"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {isStatusDropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setIsStatusDropdownOpen(false)}
                />
                <div className="absolute left-0 top-full mt-1 z-50 w-52 bg-card border border-border rounded-lg shadow-xl p-1 space-y-0.5 text-left">
                  {(Object.keys(STATUS_FILTER_LABELS) as CustRevStatusFilter[]).map((key) => {
                    const isSelected = statusFilter === key
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setStatusFilter(key)
                          setIsStatusDropdownOpen(false)
                        }}
                        className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                          isSelected
                            ? "bg-primary/10 text-primary font-bold"
                            : "text-foreground hover:bg-muted"
                        }`}
                      >
                        <span>{STATUS_FILTER_LABELS[key]}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-primary" />}
                      </button>
                    )
                  })}
                </div>
              </>
            )}
          </div>

          {/* Hide Finished Toggle */}
          {stats.finished > 0 && (
            <button
              type="button"
              onClick={() => setHideFinished((prev) => !prev)}
              className={`h-8 px-3 text-xs font-semibold border rounded-md transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                hideFinished
                  ? "bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700"
                  : "bg-background hover:bg-muted/80 text-foreground border-input"
              }`}
              title={hideFinished ? "Show finished items" : "Hide finished items"}
            >
              {hideFinished ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{hideFinished ? `Show Finished (${stats.finished})` : "Hide Finished"}</span>
            </button>
          )}
        </div>

        {/* Summary Counters & Add Round CTA */}
        <div className="flex items-center gap-2 flex-wrap">
          {stats.total > 0 && (
            <div className="flex items-center gap-1.5 text-[11px] font-semibold">
              <span className="px-2 py-1 rounded bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-200 border border-sky-200 dark:border-sky-800">
                Verified: {stats.verified}/{stats.total}
              </span>
              <span className="px-2 py-1 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800">
                Finished: {stats.finished}/{stats.total}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="h-8 px-3 text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-md transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs active:scale-95 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add {getNextRoundDefaultName()}</span>
          </button>
        </div>
      </div>

      {/* Rounds List */}
      <div className="flex-1 overflow-auto space-y-4 pr-0.5">
        {rounds.length === 0 ? (
          <div className="h-full min-h-[260px] border border-dashed rounded-lg bg-card flex flex-col items-center justify-center p-8 text-center space-y-3">
            <ClipboardPaste className="w-10 h-10 text-muted-foreground/60" />
            <div className="space-y-1 max-w-md">
              <p className="text-sm font-semibold text-foreground">
                No Customer Revisions Yet
              </p>
              <p className="text-xs text-muted-foreground">
                Click <b>Add Customer Revision 1</b> to paste the revision table from Claude and track{" "}
                <b>Verify</b> and <b>Finished</b> status per line.
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="h-8 px-4 text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-md transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Customer Revision 1
            </button>
          </div>
        ) : (
          rounds.map((round) => {
            const isCollapsed = Boolean(collapsedRounds[round.id])
            const filteredItems = round.items.filter(matchesFilters)

            // Group rows cleanly by episode (ascending), preserving item order within each episode
            const groupedItems = filteredItems
              .map((item, originalIndex) => ({ item, originalIndex }))
              .sort((a, b) => {
                const epDiff =
                  getNumericEpSortValue(a.item.ep) - getNumericEpSortValue(b.item.ep)
                if (epDiff !== 0) return epDiff
                return a.originalIndex - b.originalIndex
              })
              .map((entry) => entry.item)

            const epCountMap = new Map<string, number>()
            groupedItems.forEach((item) => {
              const key = getNormalizedEpKey(item.ep)
              epCountMap.set(key, (epCountMap.get(key) || 0) + 1)
            })

            const verifiedInRound = round.items.filter((i) => i.verified).length
            const finishedInRound = round.items.filter((i) => i.finished).length
            const allFinished = round.items.length > 0 && finishedInRound === round.items.length

            return (
              <div
                key={round.id}
                className="border rounded-lg bg-card overflow-hidden shadow-2xs"
              >
                {/* Round Header */}
                <div className="px-3 py-2 bg-muted/40 border-b flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleCollapseRound(round.id)}
                      className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                      title={isCollapsed ? "Expand" : "Collapse"}
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>

                    {editingRoundId === round.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editingRoundName}
                          onChange={(e) => setEditingRoundName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleSaveRenameRound(round.id)
                            if (e.key === "Escape") setEditingRoundId(null)
                          }}
                          autoFocus
                          className="h-7 px-2 text-xs font-semibold rounded border border-input bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveRenameRound(round.id)}
                          className="h-7 px-2 text-[11px] bg-primary text-primary-foreground rounded font-semibold cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleCollapseRound(round.id)}
                          className="text-xs font-bold text-foreground hover:text-primary cursor-pointer"
                        >
                          {round.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartRenameRound(round)}
                          className="p-1 text-muted-foreground hover:text-foreground hover:bg-muted rounded cursor-pointer"
                          title="Rename round"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      </div>
                    )}

                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-background border font-semibold text-muted-foreground">
                      {hasActiveFilter
                        ? `${groupedItems.length}/${round.items.length} shown`
                        : `${round.items.length} items`}
                    </span>

                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-sky-100/80 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 border border-sky-200 dark:border-sky-800 font-semibold">
                      Verify {verifiedInRound}/{round.items.length}
                    </span>

                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold flex items-center gap-1 ${
                        allFinished
                          ? "bg-emerald-600 text-white border-emerald-700"
                          : "bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800"
                      }`}
                    >
                      {allFinished && <CheckCircle2 className="w-3 h-3" />}
                      Finished {finishedInRound}/{round.items.length}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleOpenAppendModal(round)}
                      className="h-7 px-2.5 text-[11px] font-medium bg-background hover:bg-muted border border-input rounded-md flex items-center gap-1 cursor-pointer"
                      title="Append more lines from Claude into this revision"
                    >
                      <Plus className="w-3 h-3" />
                      Paste More
                    </button>

                    {confirmDeleteRoundId === round.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteRound(round.id)}
                          className="h-7 px-2 text-[11px] font-semibold bg-red-600 hover:bg-red-700 text-white rounded-md cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRoundId(null)}
                          className="h-7 px-2 text-[11px] bg-background hover:bg-muted border rounded-md cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRoundId(round.id)}
                        className="h-7 px-2 text-[11px] text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 border border-transparent hover:border-red-200 rounded-md flex items-center gap-1 cursor-pointer"
                        title="Delete this revision round"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Round Table */}
                {!isCollapsed && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-muted/60 font-semibold text-muted-foreground border-b">
                        <tr>
                          <th className="p-2 w-12 text-center border-r">No</th>
                          <th className="p-2 w-14 text-center border-r">Ep</th>
                          <th className="p-2 w-24 text-center border-r">Timecode</th>
                          <th
                            className="p-2 w-24 text-center border-r"
                            title="Batch timecode auto-matched from Script Lines (or '-' if unavailable)"
                          >
                            Batch
                          </th>
                          <th className="p-2 min-w-[170px] border-r">Issue</th>
                          <th className="p-2 min-w-[120px] border-r">Character</th>
                          <th className="p-2 min-w-[120px] border-r">Actor</th>
                          <th className="p-2 min-w-[220px] border-r">Line</th>
                          <th className="p-2 w-24 text-center border-r">Status</th>
                          <th
                            className="p-2 w-20 text-center border-r"
                            title="Verify: status Done & VO audio file exists"
                          >
                            Verify
                          </th>
                          <th
                            className="p-2 w-20 text-center"
                            title="Finished: revision work is completed"
                          >
                            Finished
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {groupedItems.map((item, idx) => {
                          const currentEps = getNormalizedEpKey(item.ep)
                          const prevEps =
                            idx > 0 ? getNormalizedEpKey(groupedItems[idx - 1].ep) : null
                          const showDivider = idx === 0 || currentEps !== prevEps
                          const countInEp = epCountMap.get(currentEps) || 0

                          const charStyle = !item.finished
                            ? resolveCharacterStyle(item.character)
                            : undefined
                          const isClaudeDone = item.status.toLowerCase() === "done"

                          const resolvedBatch = resolveBatchTimeForCustRevItem(item, scriptLines)
                          const displayBatch =
                            resolvedBatch.batchTime !== "-"
                              ? formatDisplayTiming(resolvedBatch.batchTime)
                              : "-"
                          const timelineBatch =
                            resolvedBatch.matchedLine && getTimelineBatchTime
                              ? getTimelineBatchTime(resolvedBatch.matchedLine)
                              : null
                          const copyTargetBatch = timelineBatch || resolvedBatch.batchTime
                          const batchTooltip =
                            resolvedBatch.source === "claude"
                              ? "Batch timecode from Claude paste — click to copy"
                              : resolvedBatch.source === "exact" && resolvedBatch.matchedLine
                              ? `Matched Script Lines (EP ${currentEps} @ ${formatDisplayTiming(
                                  resolvedBatch.matchedLine.startTime
                                )}) — click to copy`
                              : resolvedBatch.source === "nearest" && resolvedBatch.matchedLine
                              ? `Matched nearest line in EP ${currentEps} (${formatDisplayTiming(
                                  resolvedBatch.matchedLine.startTime
                                )}) — click to copy`
                              : "No batch timecode found in Script Lines"

                          return (
                            <React.Fragment key={item.id}>
                              {showDivider && (
                                <tr className="bg-indigo-50/80 dark:bg-indigo-950/50 border-y-2 border-indigo-200 dark:border-indigo-800">
                                  <td colSpan={11} className="px-3 py-1.5">
                                    <div className="flex items-center gap-2">
                                      <span className="px-2 py-0.5 rounded bg-indigo-600 text-white font-mono font-bold text-xs shadow-xs">
                                        EPISODE {currentEps}
                                      </span>
                                      <span className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">
                                        {countInEp} {countInEp === 1 ? "item" : "items"} in this episode
                                      </span>
                                    </div>
                                  </td>
                                </tr>
                              )}
                              <tr
                                style={charStyle}
                                className={`transition-colors ${
                                  item.finished
                                    ? "bg-emerald-100/90 dark:bg-emerald-950/60 hover:bg-emerald-200/80 dark:hover:bg-emerald-900/70"
                                    : "hover:brightness-95 dark:hover:brightness-125"
                                }`}
                              >
                                <td className="p-2 text-center border-r font-mono text-[11px] font-semibold">
                                  {item.no || "-"}
                                </td>
                                <td className="p-2 text-center border-r font-mono text-[11px] font-bold">
                                  {currentEps === "Unknown" ? "-" : currentEps}
                                </td>
                                <td className="p-1.5 text-center border-r font-mono text-[11px]">
                                  {item.timecode && item.timecode !== "-" ? (
                                    <button
                                      type="button"
                                      onClick={() => onJumpToTimecode(item)}
                                      className="px-2 py-0.5 rounded bg-background/80 hover:bg-primary hover:text-primary-foreground border border-border/70 font-mono font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors shadow-2xs active:scale-95"
                                      title="Click to jump to this timecode (or nearest) in Script Lines"
                                    >
                                      <span>{item.timecode}</span>
                                      <ArrowUpRight className="w-3 h-3 opacity-70" />
                                    </button>
                                  ) : (
                                    "-"
                                  )}
                                </td>
                                <td className="p-1.5 text-center border-r font-mono text-[11px]">
                                  {displayBatch !== "-" ? (
                                    <div className="inline-flex flex-col items-center">
                                      <button
                                        type="button"
                                        onClick={() => handleCopyBatchTime(item.id, copyTargetBatch)}
                                        className="px-2 py-0.5 rounded bg-background/80 hover:bg-muted border border-border/70 font-mono font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer transition-colors shadow-2xs active:scale-95"
                                        title={batchTooltip}
                                      >
                                        <span>{displayBatch}</span>
                                        {copiedBatchItemId === item.id && (
                                          <Check className="w-3 h-3 text-emerald-600 flex-shrink-0" />
                                        )}
                                      </button>
                                      {timelineBatch && (
                                        <span
                                          className="text-[9px] text-purple-700 dark:text-purple-400 font-mono font-medium leading-tight mt-0.5"
                                          title={`Timeline offset: ${timelineBatch}`}
                                        >
                                          {timelineBatch}
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-muted-foreground/60" title={batchTooltip}>
                                      -
                                    </span>
                                  )}
                                </td>
                                <td className="p-2 border-r text-xs font-medium text-foreground">
                                  {item.issue || "-"}
                                </td>
                                <td className="p-2 border-r text-xs font-bold text-foreground whitespace-nowrap">
                                  {item.character || "-"}
                                </td>
                                <td className="p-2 border-r text-xs text-foreground/90 whitespace-nowrap">
                                  {item.actor || "-"}
                                </td>
                                <td className="p-2 border-r text-xs text-foreground leading-relaxed">
                                  {item.line || "-"}
                                </td>
                                <td className="p-2 text-center border-r">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      const rect = e.currentTarget.getBoundingClientRect()
                                      setOpenItemStatusMenu((prev) =>
                                        prev &&
                                        prev.roundId === round.id &&
                                        prev.itemId === item.id
                                          ? null
                                          : {
                                              roundId: round.id,
                                              itemId: item.id,
                                              top: rect.bottom + 4,
                                              left: Math.min(rect.left, window.innerWidth - 140),
                                              currentStatus: item.status || "Pending",
                                            }
                                      )
                                    }}
                                    className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-bold border cursor-pointer transition-all active:scale-95 ${
                                      isClaudeDone
                                        ? "bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200/80 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700"
                                        : "bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200/80 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700"
                                    }`}
                                    title="Click to change status"
                                  >
                                    <span>{item.status || "Pending"}</span>
                                    <ChevronDown className="w-2.5 h-2.5 opacity-75" />
                                  </button>
                                </td>
                                <td className="p-2 text-center border-r">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(item.verified)}
                                    onChange={() =>
                                      handleToggleItemCheck(round.id, item.id, "verified")
                                    }
                                    className="w-4 h-4 rounded cursor-pointer accent-sky-600"
                                    title="Verify: status is Done & VO file exists"
                                    aria-label={`Verify line ${item.no} (${item.character})`}
                                  />
                                </td>
                                <td className="p-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(item.finished)}
                                    onChange={() =>
                                      handleToggleItemCheck(round.id, item.id, "finished")
                                    }
                                    className="w-4 h-4 rounded cursor-pointer accent-emerald-600"
                                    title="Finished: customer revision completed"
                                    aria-label={`Finish line ${item.no} (${item.character})`}
                                  />
                                </td>
                              </tr>
                            </React.Fragment>
                          )
                        })}
                        {groupedItems.length === 0 && (
                          <tr>
                            <td
                              colSpan={11}
                              className="p-6 text-center text-xs text-muted-foreground bg-background"
                            >
                              No items in {round.name} match the current filter.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      {/* Fixed Status Popover Menu (never clipped by table overflow) */}
      {openItemStatusMenu && (
        <>
          <div
            className="fixed inset-0 z-50"
            onClick={() => setOpenItemStatusMenu(null)}
          />
          <div
            style={{ top: `${openItemStatusMenu.top}px`, left: `${openItemStatusMenu.left}px` }}
            className="fixed z-50 w-32 bg-card border border-border rounded-lg shadow-xl p-1 space-y-0.5 animate-in fade-in zoom-in-95 duration-100"
          >
            {CUST_REV_STATUS_OPTIONS.map((statusOpt) => {
              const isSelected =
                openItemStatusMenu.currentStatus.toLowerCase() === statusOpt.toLowerCase()
              const isDoneOpt = statusOpt === "Done"
              return (
                <button
                  key={statusOpt}
                  type="button"
                  onClick={() =>
                    handleUpdateItemStatus(
                      openItemStatusMenu.roundId,
                      openItemStatusMenu.itemId,
                      statusOpt
                    )
                  }
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    isSelected ? "bg-primary/10 text-primary" : "hover:bg-muted text-foreground"
                  }`}
                >
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                      isDoneOpt
                        ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700"
                        : "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-700"
                    }`}
                  >
                    {statusOpt}
                  </span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-primary" />}
                </button>
              )
            })}
          </div>
        </>
      )}

      {/* Paste Customer Revision Modal */}
      <PasteCustRevModal
        isOpen={pasteModal.isOpen}
        mode={pasteModal.mode}
        defaultRoundName={pasteModal.defaultRoundName}
        onClose={() => setPasteModal((prev) => ({ ...prev, isOpen: false }))}
        onApply={handleApplyPaste}
      />
    </div>
  )
}
