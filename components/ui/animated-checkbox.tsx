"use client"

import React, { useId } from "react"

export type AnimatedCheckboxColor = "sky" | "emerald"

const COLOR_VAR_MAP: Record<AnimatedCheckboxColor, string> = {
  sky: "#0284c7",
  emerald: "#059669",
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
 * Animated two-stroke checkmark checkbox styled after checkbox-wrapper-19,
 * with configurable accent color and full keyboard accessibility.
 */
export function AnimatedCheckbox({
  checked,
  onChange,
  color = "emerald",
  size = 18,
  title,
  ariaLabel,
  id,
}: AnimatedCheckboxProps) {
  const generatedId = useId()
  const inputId = id || `cb-${generatedId}`

  return (
    <span
      className="checkbox-wrapper-19"
      style={
        {
          "--checkbox-height": `${size}px`,
          "--cb-accent": COLOR_VAR_MAP[color],
        } as React.CSSProperties
      }
      title={title}
    >
      <input
        type="checkbox"
        id={inputId}
        checked={checked}
        onChange={onChange}
        aria-label={ariaLabel}
      />
      <label htmlFor={inputId} className="check-box" />
    </span>
  )
}
