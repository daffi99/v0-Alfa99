"use client"

import React, { useState, useMemo } from "react"
import {
  Plus,
  Search,
  X,
  ChevronDown,
  ChevronRight,
  Check,
  Copy,
  Trash2,
  ClipboardPaste,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Pencil,
} from "lucide-react"
import type {
  ReplacementTextItem,
  ReplacementTextRound,
  ScriptLine,
} from "../script-wizard-modal"
import { formatDisplayTiming, formatToFullTimecode } from "./utils"
import {
  getNormalizedEpKey,
  getNumericEpSortValue,
  resolveBatchTimeForCustRevItem,
} from "./cust-rev-utils"
import { PasteReplacementTextModal } from "./modals/paste-replacement-text-modal"
import { AnimatedCheckbox } from "../ui/animated-checkbox"

type ReplacementFilter = "all" | "pending" | "done"

const FILTER_LABELS: Record<ReplacementFilter, string> = {
  all: "All Items",
  pending: "Not Done",
  done: "Done",
}

interface ReplacementTextTabProps {
  rounds: ReplacementTextRound[]
  scriptLines: ScriptLine[]
  getTimelineBatchTime?: (line: ScriptLine) => string | null
  onUpdateRounds: (updatedRounds: ReplacementTextRound[]) => void
  onJumpToTimecode: (item: ReplacementTextItem) => void
}

export function ReplacementTextTab({
  rounds,
  scriptLines,
  getTimelineBatchTime,
  onUpdateRounds,
  onJumpToTimecode,
}: ReplacementTextTabProps) {
  const [searchQuery, setSearchQuery] = useState("")
  const [doneFilter, setDoneFilter] = useState<ReplacementFilter>("all")
  const [hideDone, setHideDone] = useState(false)
  const [isFilterDropdownOpen, setIsFilterDropdownOpen] = useState(false)

  const [collapsedRounds, setCollapsedRounds] = useState<Record<string, boolean>>({})
  const [confirmDeleteRoundId, setConfirmDeleteRoundId] = useState<string | null>(null)
  const [editingRoundId, setEditingRoundId] = useState<string | null>(null)
  const [editingRoundName, setEditingRoundName] = useState("")
  const [copiedBatchItemId, setCopiedBatchItemId] = useState<string | null>(null)
  const [copiedTextItemId, setCopiedTextItemId] = useState<string | null>(null)

  const [pasteModal, setPasteModal] = useState<{
    isOpen: boolean
    mode: "create" | "append"
    targetRoundId?: string
    defaultRoundName: string
  }>({
    isOpen: false,
    mode: "create",
    defaultRoundName: "Replacement Text 1",
  })

  const stats = useMemo(() => {
    let total = 0
    let done = 0
    rounds.forEach((r) => {
      r.items.forEach((item) => {
        total++
        if (item.done) done++
      })
    })
    return { total, done }
  }, [rounds])

  const matchesFilters = (item: ReplacementTextItem): boolean => {
    if (hideDone && item.done) return false
    if (doneFilter === "pending" && item.done) return false
    if (doneFilter === "done" && !item.done) return false

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      const haystack = `${item.no} ${item.ep} ${item.timecode} ${item.batchTime || ""} ${item.originalText} ${item.replacementText}`.toLowerCase()
      if (!haystack.includes(q)) return false
    }

    return true
  }

  const getNextRoundDefaultName = () => `Replacement Text ${rounds.length + 1}`

  const handleOpenCreateModal = () => {
    setPasteModal({
      isOpen: true,
      mode: "create",
      defaultRoundName: getNextRoundDefaultName(),
    })
  }

  const handleOpenAppendModal = (round: ReplacementTextRound) => {
    setPasteModal({
      isOpen: true,
      mode: "append",
      targetRoundId: round.id,
      defaultRoundName: round.name,
    })
  }

  const handleApplyPaste = (roundName: string, items: ReplacementTextItem[]) => {
    if (pasteModal.mode === "create") {
      const newRound: ReplacementTextRound = {
        id: `rep-round-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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

  const handleToggleDone = (roundId: string, itemId: string) => {
    const updated = rounds.map((round) => {
      if (round.id !== roundId) return round
      return {
        ...round,
        items: round.items.map((item) =>
          item.id === itemId ? { ...item, done: !item.done } : item
        ),
      }
    })
    onUpdateRounds(updated)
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

  const handleCopyReplacementText = (itemId: string, text: string) => {
    if (!text) return
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text)
      setCopiedTextItemId(itemId)
      setTimeout(() => setCopiedTextItemId((prev) => (prev === itemId ? null : prev)), 1500)
    }
  }

  const handleDeleteRound = (roundId: string) => {
    onUpdateRounds(rounds.filter((r) => r.id !== roundId))
    setConfirmDeleteRoundId(null)
  }

  const handleStartRenameRound = (round: ReplacementTextRound) => {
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

  const hasActiveFilter = searchQuery.trim() !== "" || doneFilter !== "all" || hideDone

  return (
    <div className="flex-1 flex flex-col overflow-hidden space-y-3">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/30 p-2.5 rounded-lg border text-xs">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search original or replacement text..."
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

          {/* Done Status Filter Dropdown */}
          <div className={`relative inline-block text-left ${isFilterDropdownOpen ? "z-40" : ""}`}>
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => setIsFilterDropdownOpen((prev) => !prev)}
                className={`h-8 px-3 text-xs font-semibold bg-background hover:bg-muted/80 text-foreground border border-input ${
                  doneFilter !== "all"
                    ? "rounded-l-md border-r-0 bg-primary/5 text-primary border-primary/40"
                    : "rounded-md"
                } shadow-2xs flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap`}
              >
                <span>{FILTER_LABELS[doneFilter]}</span>
                <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
              </button>
              {doneFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setDoneFilter("all")}
                  className="h-8 px-2 bg-background hover:bg-red-500/15 text-muted-foreground hover:text-red-600 border border-input border-l-0 rounded-r-md transition-colors cursor-pointer border-primary/40"
                  title="Clear filter"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {isFilterDropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setIsFilterDropdownOpen(false)}
                />
                <div className="absolute left-0 top-full mt-1 z-50 w-44 bg-card border border-border rounded-lg shadow-xl p-1 space-y-0.5 text-left">
                  {(Object.keys(FILTER_LABELS) as ReplacementFilter[]).map((key) => {
                    const isSelected = doneFilter === key
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setDoneFilter(key)
                          setIsFilterDropdownOpen(false)
                        }}
                        className={`w-full flex items-center justify-between px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                          isSelected
                            ? "bg-primary/10 text-primary font-bold"
                            : "text-foreground hover:bg-muted"
                        }`}
                      >
                        <span>{FILTER_LABELS[key]}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-primary" />}
                      </button>
                    )
                  })}
                </div>
              </>
            )}
          </div>

          {/* Hide Done Toggle */}
          {stats.done > 0 && (
            <button
              type="button"
              onClick={() => setHideDone((prev) => !prev)}
              className={`h-8 px-3 text-xs font-semibold border rounded-md transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                hideDone
                  ? "bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700"
                  : "bg-background hover:bg-muted/80 text-foreground border-input"
              }`}
              title={hideDone ? "Show done items" : "Hide done items"}
            >
              {hideDone ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span>{hideDone ? `Show Done (${stats.done})` : "Hide Done"}</span>
            </button>
          )}
        </div>

        {/* Summary Counters & Add Round CTA */}
        <div className="flex items-center gap-2 flex-wrap">
          {stats.total > 0 && (
            <span className="text-[11px] font-semibold px-2 py-1 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800">
              Done: {stats.done}/{stats.total}
            </span>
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
                No Replacement Text Items Yet
              </p>
              <p className="text-xs text-muted-foreground">
                Click <b>Add Replacement Text 1</b> to paste your replacement text table (
                <span className="font-mono">No | Ep | Timecode | Original Text | Replacement Text</span>
                ) and track <b>Done</b> progress per line.
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="h-8 px-4 text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-md transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Replacement Text 1
            </button>
          </div>
        ) : (
          rounds.map((round) => {
            const isCollapsed = Boolean(collapsedRounds[round.id])
            const filteredItems = round.items.filter(matchesFilters)

            // Group cleanly by episode ascending while preserving original row order within each episode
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

            const doneInRound = round.items.filter((i) => i.done).length
            const allDone = round.items.length > 0 && doneInRound === round.items.length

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

                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold flex items-center gap-1 ${
                        allDone
                          ? "bg-emerald-600 text-white border-emerald-700"
                          : "bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800"
                      }`}
                    >
                      {allDone && <CheckCircle2 className="w-3 h-3" />}
                      Done {doneInRound}/{round.items.length}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleOpenAppendModal(round)}
                      className="h-7 px-2.5 text-[11px] font-medium bg-background hover:bg-muted border border-input rounded-md flex items-center gap-1 cursor-pointer"
                      title="Append more rows into this list"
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
                        title="Delete this round"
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
                          <th className="p-2 min-w-[220px] border-r">Original Text</th>
                          <th className="p-2 min-w-[240px] border-r">Replacement Text</th>
                          <th
                            className="p-2 w-20 text-center"
                            title="Mark replacement text as Done"
                          >
                            Done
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

                          const resolvedBatch = resolveBatchTimeForCustRevItem(
                            {
                              ep: item.ep,
                              timecode: item.timecode,
                              batchTime: item.batchTime,
                              line: item.originalText,
                            },
                            scriptLines
                          )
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
                              ? "Batch timecode from paste — click to copy"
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
                                  <td colSpan={7} className="px-3 py-1.5">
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
                                className={`transition-colors ${
                                  item.done
                                    ? "bg-emerald-100/90 dark:bg-emerald-950/60 hover:bg-emerald-200/80 dark:hover:bg-emerald-900/70"
                                    : "bg-background hover:bg-muted/40"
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
                                <td className="p-2 border-r text-xs text-muted-foreground leading-relaxed">
                                  {item.originalText || "-"}
                                </td>
                                <td className="p-2 border-r text-xs font-semibold text-foreground leading-relaxed">
                                  <div className="flex items-center justify-between gap-2 group">
                                    <span>{item.replacementText || "-"}</span>
                                    {item.replacementText && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleCopyReplacementText(item.id, item.replacementText)
                                        }
                                        className="p-1 text-muted-foreground hover:text-foreground hover:bg-muted/80 rounded transition-colors flex-shrink-0 cursor-pointer"
                                        title="Copy replacement text"
                                      >
                                        {copiedTextItemId === item.id ? (
                                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                                        ) : (
                                          <Copy className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100" />
                                        )}
                                      </button>
                                    )}
                                  </div>
                                </td>
                                <td className="p-2 text-center">
                                  <AnimatedCheckbox
                                    checked={Boolean(item.done)}
                                    onChange={() => handleToggleDone(round.id, item.id)}
                                    color="emerald"
                                    title="Done: replacement text applied"
                                    ariaLabel={`Mark row ${item.no} done`}
                                  />
                                </td>
                              </tr>
                            </React.Fragment>
                          )
                        })}
                        {groupedItems.length === 0 && (
                          <tr>
                            <td
                              colSpan={7}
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

      {/* Paste Modal */}
      <PasteReplacementTextModal
        isOpen={pasteModal.isOpen}
        mode={pasteModal.mode}
        defaultRoundName={pasteModal.defaultRoundName}
        onClose={() => setPasteModal((prev) => ({ ...prev, isOpen: false }))}
        onApply={handleApplyPaste}
      />
    </div>
  )
}
