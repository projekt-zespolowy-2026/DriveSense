import { useId, useLayoutEffect, useRef } from "react"

import { useTheme } from "@/theme/theme-context"
import { prefersReducedMotion } from "@/theme/theme"

const MORPH_DURATION_MS = 720
const RAY_COUNT = 8
const RAY_INNER_RADIUS = 24.5
const RAY_LENGTH = 7.2
const RAY_DELAY_STEP = 0.045
const RAY_STAGGER_SPAN = RAY_DELAY_STEP * (RAY_COUNT - 1)

const SUN_GRADIENT = ["#FFE9A3", "#F6C447"] as const
const MOON_GRADIENT = ["#BCC9E2", "#7587AF"] as const
const SUN_RAY_COLOR = "#F1BD43"
const MOON_RAY_COLOR = "#91A0BF"

const DISC_RADIUS_LIGHT = 18.8
const DISC_RADIUS_DARK = 19.8
const CUT_RADIUS_LIGHT = 16.8
const CUT_RADIUS_DARK = 17.2
const CUT_START = [34, -24] as const
const CUT_END = [10.5, -4] as const

interface MorphElements {
  svg: SVGSVGElement | null
  raysGroup: SVGGElement | null
  rayLines: Array<SVGLineElement | null>
  disc: SVGCircleElement | null
  cut: SVGCircleElement | null
  stopStart: SVGStopElement | null
  stopEnd: SVGStopElement | null
}

function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value))
}

function lerp(from: number, to: number, progress: number): number {
  return from + (to - from) * progress
}

function smooth(progress: number): number {
  const value = clamp(progress)
  return value * value * value * (value * (value * 6 - 15) + 10)
}

interface RgbColor {
  r: number
  g: number
  b: number
}

function parseHexColor(hex: string): RgbColor {
  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  }
}

function mixColor(
  from: RgbColor,
  to: RgbColor,
  progress: number,
): string {
  const amount = clamp(progress)
  const r = Math.round(lerp(from.r, to.r, amount))
  const g = Math.round(lerp(from.g, to.g, amount))
  const b = Math.round(lerp(from.b, to.b, amount))
  return `rgb(${r}, ${g}, ${b})`
}

const SUN_START_RGB = parseHexColor(SUN_GRADIENT[0])
const SUN_END_RGB = parseHexColor(SUN_GRADIENT[1])
const MOON_START_RGB = parseHexColor(MOON_GRADIENT[0])
const MOON_END_RGB = parseHexColor(MOON_GRADIENT[1])
const SUN_RAY_RGB = parseHexColor(SUN_RAY_COLOR)
const MOON_RAY_RGB = parseHexColor(MOON_RAY_COLOR)

function rayCoordinates(index: number, spinRadians: number, length: number) {
  const angle = (index * 45 * Math.PI) / 180 + spinRadians
  const innerRadius = RAY_INNER_RADIUS
  const outerRadius = innerRadius + RAY_LENGTH * length

  return {
    x1: 48 + Math.sin(angle) * innerRadius,
    y1: 48 - Math.cos(angle) * innerRadius,
    x2: 48 + Math.sin(angle) * outerRadius,
    y2: 48 - Math.cos(angle) * outerRadius,
  }
}

const INITIAL_RAYS = Array.from({ length: RAY_COUNT }, (_, index) =>
  rayCoordinates(index, 0, 1),
)

function applyMorph(elements: MorphElements, progress: number): void {
  const p = clamp(progress)
  const colorProgress = smooth(clamp((p - 0.06) / 0.94))
  const cutProgress = smooth(clamp((p - 0.16) / 0.84))
  const spinRadians = ((40 * p) * Math.PI) / 180
  const rayColor = mixColor(SUN_RAY_RGB, MOON_RAY_RGB, colorProgress)

  elements.stopStart?.setAttribute(
    "stop-color",
    mixColor(SUN_START_RGB, MOON_START_RGB, colorProgress),
  )
  elements.stopEnd?.setAttribute(
    "stop-color",
    mixColor(SUN_END_RGB, MOON_END_RGB, colorProgress),
  )

  elements.disc?.setAttribute(
    "r",
    lerp(DISC_RADIUS_LIGHT, DISC_RADIUS_DARK, colorProgress).toFixed(2),
  )

  elements.rayLines.forEach((line, index) => {
    if (!line) {
      return
    }

    const delay = index * RAY_DELAY_STEP
    const q = smooth(clamp((p - delay) / (1 - RAY_STAGGER_SPAN)))
    const length = 1 - q
    const opacity = 1 - q
    const coordinates = rayCoordinates(index, spinRadians, length)

    line.setAttribute("x1", coordinates.x1.toFixed(2))
    line.setAttribute("y1", coordinates.y1.toFixed(2))
    line.setAttribute("x2", coordinates.x2.toFixed(2))
    line.setAttribute("y2", coordinates.y2.toFixed(2))
    line.setAttribute("stroke", rayColor)
    line.setAttribute("stroke-opacity", Math.max(0, opacity).toFixed(3))
  })

  if (elements.raysGroup) {
    elements.raysGroup.style.display = p >= 0.999 ? "none" : ""
  }

  const cutX = 48 + lerp(CUT_START[0], CUT_END[0], cutProgress)
  const cutY = 48 + lerp(CUT_START[1], CUT_END[1], cutProgress)
  elements.cut?.setAttribute("cx", cutX.toFixed(2))
  elements.cut?.setAttribute("cy", cutY.toFixed(2))
  elements.cut?.setAttribute(
    "r",
    lerp(CUT_RADIUS_LIGHT, CUT_RADIUS_DARK, cutProgress).toFixed(2),
  )

  if (elements.svg) {
    const scale = 1 + 0.03 * Math.sin(Math.PI * p)
    elements.svg.style.transform = `scale(${scale.toFixed(3)})`
  }
}

function scheduleFrame(callback: FrameRequestCallback): number {
  if (typeof window.requestAnimationFrame === "function") {
    return window.requestAnimationFrame(callback)
  }
  return window.setTimeout(() => callback(window.performance.now()), 16)
}

function cancelFrame(handle: number): void {
  if (typeof window.cancelAnimationFrame === "function") {
    window.cancelAnimationFrame(handle)
  } else {
    window.clearTimeout(handle)
  }
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme()
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "")
  const maskId = `theme-toggle-cut-${instanceId}`
  const gradientId = `theme-toggle-disc-${instanceId}`

  const svgRef = useRef<SVGSVGElement | null>(null)
  const raysGroupRef = useRef<SVGGElement | null>(null)
  const rayRefs = useRef<Array<SVGLineElement | null>>([])
  const discRef = useRef<SVGCircleElement | null>(null)
  const cutRef = useRef<SVGCircleElement | null>(null)
  const stopStartRef = useRef<SVGStopElement | null>(null)
  const stopEndRef = useRef<SVGStopElement | null>(null)

  const hasMountedRef = useRef(false)
  const progressRef = useRef(theme === "dark" ? 1 : 0)
  const frameRef = useRef<number | null>(null)

  useLayoutEffect(() => {
    const target = theme === "dark" ? 1 : 0
    const elements: MorphElements = {
      svg: svgRef.current,
      raysGroup: raysGroupRef.current,
      rayLines: rayRefs.current,
      disc: discRef.current,
      cut: cutRef.current,
      stopStart: stopStartRef.current,
      stopEnd: stopEndRef.current,
    }

    if (!hasMountedRef.current) {
      hasMountedRef.current = true
      progressRef.current = target
      applyMorph(elements, target)
      return
    }

    if (prefersReducedMotion()) {
      progressRef.current = target
      applyMorph(elements, target)
      return
    }

    const startProgress = progressRef.current
    if (startProgress === target) {
      applyMorph(elements, target)
      return
    }

    const duration = Math.max(
      180,
      MORPH_DURATION_MS * Math.abs(target - startProgress),
    )
    const startTime = window.performance.now()

    const tick = (now: number) => {
      const elapsed = clamp((now - startTime) / duration)
      const next = lerp(startProgress, target, smooth(elapsed))
      progressRef.current = next
      applyMorph(elements, next)

      if (elapsed < 1) {
        frameRef.current = scheduleFrame(tick)
      } else {
        progressRef.current = target
        applyMorph(elements, target)
        frameRef.current = null
      }
    }

    frameRef.current = scheduleFrame(tick)

    return () => {
      if (frameRef.current !== null) {
        cancelFrame(frameRef.current)
        frameRef.current = null
      }
    }
  }, [theme])

  const isDark = theme === "dark"
  const label = isDark ? "Przełącz na motyw jasny" : "Przełącz na motyw ciemny"

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      data-theme={theme}
      className="inline-flex size-10 items-center justify-center rounded-sm bg-transparent p-0 text-foreground outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-px"
    >
      <svg
        ref={svgRef}
        viewBox="0 0 96 96"
        className="size-7 overflow-visible"
        style={{ transformOrigin: "center" }}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <mask
            id={maskId}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="96"
            height="96"
          >
            <rect x="0" y="0" width="96" height="96" fill="#fff" />
            <circle
              ref={cutRef}
              cx={48 + CUT_START[0]}
              cy={48 + CUT_START[1]}
              r={CUT_RADIUS_LIGHT}
              fill="#000"
            />
          </mask>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop
              ref={stopStartRef}
              offset="0"
              stopColor={SUN_GRADIENT[0]}
            />
            <stop ref={stopEndRef} offset="1" stopColor={SUN_GRADIENT[1]} />
          </linearGradient>
        </defs>
        <g>
          <g
            ref={raysGroupRef}
            strokeLinecap="round"
            strokeWidth="3.6"
            fill="none"
          >
            {INITIAL_RAYS.map((ray, index) => (
              <line
                key={index}
                ref={(element) => {
                  rayRefs.current[index] = element
                }}
                x1={ray.x1.toFixed(2)}
                y1={ray.y1.toFixed(2)}
                x2={ray.x2.toFixed(2)}
                y2={ray.y2.toFixed(2)}
                stroke={SUN_RAY_COLOR}
                strokeOpacity="1"
              />
            ))}
          </g>
          <circle
            ref={discRef}
            cx="48"
            cy="48"
            r={DISC_RADIUS_LIGHT}
            fill={`url(#${gradientId})`}
            mask={`url(#${maskId})`}
          />
        </g>
      </svg>
    </button>
  )
}
