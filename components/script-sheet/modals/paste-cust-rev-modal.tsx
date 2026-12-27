"use client"

import React, { useState, useMemo, useEffect } from "react"
import { ClipboardPaste, X, AlertCircle, CheckCircle2 } from "lucide-react"
import type { CustomerRevisionItem } from "../../script-wizard-modal"
import { parseClaudeRevisionTable } from "../cust-rev-utils"

interface PasteCustRevModalProps {
  isOpen: boolean
  mode: "create" | "append"
  defaultRoundName: string
  onClose: () => void
  onApply: (roundName: string, items: CustomerRevisionItem[]) => void
}

export function PasteCustRevModal({
  isOpen,
  mode,
  defaultRoundName,
  onClose,
  onApply,
}: PasteCustRevModalProps) {
  const [roundName, setRoundName] = useState(defaultRoundName)
  const [pasteText, setPasteText] = useState("")

  useEffect(() => {
    if (isOpen) {
      setRoundName(defaultRoundName)
      setPasteText("")
    }
  }, [isOpen, defaultRoundName])

  const parsedItems = useMemo(() => parseClaudeRevisionTable(pasteText), [pasteText])
  const hasAnyBatch = useMemo(() => parsedItems.some((i) => Boolean(i.batchTime)), [parsedItems])

  const pendingCount = useMemo(
    () => parsedItems.filter((i) => i.status.toLowerCase() !== "done").length,
    [parsedItems]
  )
  const doneCount = useMemo(
    () => parsedItems.filter((i) => i.status.toLowerCase() === "done").length,
    [parsedItems]
  )

  if (!isOpen) return null

  const handleSave = () => {
    if (parsedItems.length === 0) return
    const finalName = roundName.trim() || defaultRoundName
    onApply(finalName, parsedItems)
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-background border border-border rounded-xl shadow-2xl max-w-3xl w-full p-5 space-y-4 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b pb-2.5">
          <div className="flex items-center gap-2">
            <ClipboardPaste className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-bold text-foreground">
              {mode === "create"
                ? `Add ${defaultRoundName}`
                : `Paste More Lines into ${defaultRoundName}`}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 flex-1 overflow-y-auto pr-1">
          {mode === "create" && (
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground block">
                Revision Round Name
              </label>
              <input
                type="text"
                value={roundName}
                onChange={(e) => setRoundName(e.target.value)}
                placeholder="Customer Revision 1"
                className="w-full h-8 px-3 text-xs rounded-md border border-input bg-background focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          )}

          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">
              Copy the table from Claude (columns:{" "}
              <span className="font-mono text-foreground font-semibold">
                No | Ep | Timecode | Issue | Character | Actor | Line | Status
              </span>
              ) and paste below. Supports both TSV and Markdown pipe tables.
            </p>
            <textarea
              autoFocus
              placeholder={`No\tEp\tTimecode\tIssue\tCharacter\tActor\tLine\tStatus\n1\t12\t00:56\tMissing reaction sound\tSebastian\tLorenzo (1.03)\tAhh...\tPending`}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              className="w-full font-mono text-xs h-44 p-3 rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          {pasteText.trim().length > 0 && (
            <div
              className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs ${
                parsedItems.length > 0
                  ? "bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200"
                  : "bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200"
              }`}
            >
              <div className="flex items-center gap-2 font-medium">
                {parsedItems.length > 0 ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                    <span>
                      Detected <b>{parsedItems.length}</b> revision{" "}
                      {parsedItems.length === 1 ? "item" : "items"} ({pendingCount} Pending,{" "}
                      {doneCount} Done)
                    </span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                    <span>
                      Could not detect valid rows. Make sure columns are tab-separated or Markdown{" "}
                      <code>|</code> formatted.
                    </span>
                  </>
                )}
              </div>
            </div>
          )}

          {parsedItems.length > 0 && (
            <div className="border rounded-lg overflow-hidden">
              <div className="max-h-44 overflow-auto">
                <table className="w-full text-[11px] text-left border-collapse">
                  <thead className="sticky top-0 bg-muted text-muted-foreground font-semibold border-b">
                    <tr>
                      <th className="p-1.5 w-10 text-center">No</th>
                      <th className="p-1.5 w-12 text-center">Ep</th>
                      <th className="p-1.5 w-16 text-center">Time</th>
                      {hasAnyBatch && <th className="p-1.5 w-16 text-center">Batch</th>}
                      <th className="p-1.5">Issue</th>
                      <th className="p-1.5">Character</th>
                      <th className="p-1.5">Actor</th>
                      <th className="p-1.5">Line</th>
                      <th className="p-1.5 w-16 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {parsedItems.slice(0, 15).map((item) => (
                      <tr key={item.id} className="hover:bg-muted/30">
                        <td className="p-1.5 text-center font-mono">{item.no}</td>
                        <td className="p-1.5 text-center font-mono">{item.ep}</td>
                        <td className="p-1.5 text-center font-mono">{item.timecode}</td>
                        {hasAnyBatch && (
                          <td className="p-1.5 text-center font-mono">{item.batchTime || "-"}</td>
                        )}
                        <td className="p-1.5">{item.issue}</td>
                        <td className="p-1.5 font-semibold">{item.character}</td>
                        <td className="p-1.5 text-muted-foreground">{item.actor}</td>
                        <td className="p-1.5 max-w-[180px] truncate" title={item.line}>
                          {item.line}
                        </td>
                        <td className="p-1.5 text-center font-semibold">{item.status}</td>
                      </tr>
                    ))}
                    {parsedItems.length > 15 && (
                      <tr>
                        <td
                          colSpan={hasAnyBatch ? 9 : 8}
                          className="p-1.5 text-center text-muted-foreground bg-muted/20"
                        >
                          ...and {parsedItems.length - 15} more rows
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted rounded-md cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={parsedItems.length === 0}
            className="px-4 py-1.5 text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-50"
          >
            {mode === "create"
              ? `Save ${roundName.trim() || defaultRoundName} (${parsedItems.length})`
              : `Append ${parsedItems.length} Rows`}
          </button>
        </div>
      </div>
    </div>
  )
}
