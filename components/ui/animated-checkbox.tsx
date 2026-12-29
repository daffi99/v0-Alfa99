"use client"

import React, { useId } from "react"

export type AnimatedCheckboxColor = "sky" | "emerald"

const COLOR_THEME_MAP: Record<
  AnimatedCheckboxColor,
  { accent: string; active: string; focusRing: string; focusRingOuter: string }
> = {
  sky: {
    accent: "#0284c7",
    active: "#0369a1",
    focusRing: "rgba(2, 132, 199, 0.45)",
    focusRingOuter: "rgba(2, 132, 199, 0.25)",
  },
  emerald: {
    accent: "#059669",
    active: "#047857",
    focusRing: "rgba(5, 150, 105, 0.45)",
    focusRingOuter: "rgba(5, 150, 105, 0.25)",
  },
}

interface AnimatedCheckboxProps {
  checked: boolean
  onChange: () => void
  color?: AnimatedCheckboxColor
  size?: number
  title?: string
  ariaLabel?: string
  id?: string
}

/**
 * Tactile animated checkbox styled after checkbox-wrapper-1,
 * with configurable accent color and keyboard accessibility.
 */
export function AnimatedCheckbox({
  checked,
  onChange,
  color = "emerald",
  size = 15,
  title,
  ariaLabel,
  id,
}: AnimatedCheckboxProps) {
  const generatedId = useId()
  const inputId = id || `cb-${generatedId}`
  const theme = COLOR_THEME_MAP[color]

  return (
    <span
      className="checkbox-wrapper-1 relative"
      style={
        {
          fontSize: `${size}px`,
          "--cb-accent": theme.accent,
          "--cb-accent-active": theme.active,
          "--cb-focus-ring": theme.focusRing,
          "--cb-focus-ring-outer": theme.focusRingOuter,
        } as React.CSSProperties
      }
      title={title}
    >
      <input
        type="checkbox"
        id={inputId}
        className="substituted"
        checked={checked}
        onChange={onChange}
        aria-label={ariaLabel}
      />
      <label htmlFor={inputId} />
    </span>
  )
}
