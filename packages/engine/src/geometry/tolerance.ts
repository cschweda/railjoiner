/**
 * The three tolerances from "Tolerances" in docs/DESIGN.md. Keep them here and nowhere else.
 * Lengths are millimeters, angles are degrees.
 */

/** Floating-point comparison of lengths. Sectional loops designed to close must close within this. */
export const EPS = 1e-6
/** Floating-point comparison of angles, in degrees (about 1e-9 rad). */
export const EPS_ANGLE = 1e-7

/** Editor snapping. A screen distance, so it does not change with zoom. */
export const SNAP = { distancePx: 12, heading: 15 } as const

/**
 * Real-track give. Two ends this close are a joint; a joint that needs more than EPS is
 * reported in the layout checks.
 */
export const JOIN_SLACK = { gap: 1, heading: 0.5, height: 0.5 } as const
