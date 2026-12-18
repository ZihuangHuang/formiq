/**
 * FormIQ recognition settings — the single source of truth for every threshold.
 *
 * These are INITIAL RECOGNITION SETTINGS used to segment a recorded set into
 * repetitions. They are not exercise targets, depth standards or technique rules,
 * and a missed repetition never means the movement was wrong.
 *
 * Angles are projected 2D camera-view estimates in degrees. Front-view signals are
 * dimensionless fractions of a body length measured in the same video.
 */
import type { ExerciseId, ViewMode, JointKey } from './types';

export type SignalKind =
  /** Joint angle at the middle landmark (side view). Decreases during the first phase. */
  | 'angle'
  /** Downward displacement of a body point, normalised by a body length (front view). Increases. */
  | 'drop'
  /** Wrist lift between hip and shoulder height, normalised by torso length (front-view curl). Increases. */
  | 'lift';

export interface RecognitionRule {
  kind: SignalKind;
  /** 'down': the value falls from the rest zone to the turnaround; 'up': it rises. */
  direction: 'down' | 'up';
  /** Rest-zone boundary. A repetition starts in and returns to the rest zone. */
  rest: number;
  /** The turnaround must pass this value for the cycle to count. */
  deep: number;
  /** Leaving the rest zone requires passing rest ∓ hysteresis (rejects threshold jitter). */
  hysteresis: number;
  /** Minimum time to confirm a rest zone (seconds). */
  minDwell: number;
  /** Minimum max−min excursion within an accepted repetition. */
  minExcursion: number;
  minRepDuration: number;
  maxRepDuration: number;
  /** Fraction of the rest→deep distance that marks a non-counted cycle for review. */
  partialFraction: number;
  /** Tolerance used to locate the movement onset / settle near the rest plateau. */
  onsetTolerance: number;
  /** Joints required for this signal. */
  joints: JointKey[];
}

const angleBase = {
  kind: 'angle' as const,
  direction: 'down' as const,
  hysteresis: 5,
  minDwell: 0.12,
  minRepDuration: 0.45,
  maxRepDuration: 12,
  partialFraction: 0.45,
  onsetTolerance: 4,
};

export const RECOGNITION: Record<ExerciseId, Record<ViewMode, RecognitionRule>> = {
  squat: {
    // Hip–knee–ankle: above 150° → below 110° → above 150°
    side: { ...angleBase, rest: 150, deep: 110, minExcursion: 35, joints: ['hip', 'knee', 'ankle'] },
    // Mid-hip drop as a fraction of standing hip–ankle length.
    front: {
      kind: 'drop', direction: 'up', rest: 0.08, deep: 0.2, hysteresis: 0.025, minDwell: 0.12,
      minExcursion: 0.12, minRepDuration: 0.45, maxRepDuration: 12, partialFraction: 0.45,
      onsetTolerance: 0.02, joints: ['shoulder', 'hip', 'knee', 'ankle'],
    },
  },
  pushup: {
    // Shoulder–elbow–wrist: above 150° → below 105° → above 150°
    side: { ...angleBase, rest: 150, deep: 105, minExcursion: 35, joints: ['shoulder', 'elbow', 'wrist'] },
    // Mid-shoulder drop as a fraction of baseline shoulder width.
    front: {
      kind: 'drop', direction: 'up', rest: 0.1, deep: 0.25, hysteresis: 0.03, minDwell: 0.12,
      minExcursion: 0.15, minRepDuration: 0.4, maxRepDuration: 12, partialFraction: 0.45,
      onsetTolerance: 0.02, joints: ['shoulder', 'elbow', 'wrist'],
    },
  },
  curl: {
    // Shoulder–elbow–wrist: above 145° → below 70° → above 145°
    side: { ...angleBase, rest: 145, deep: 70, minExcursion: 55, joints: ['shoulder', 'elbow', 'wrist'] },
    // Wrist height between hip (0) and shoulder (1).
    front: {
      kind: 'lift', direction: 'up', rest: 0.3, deep: 0.62, hysteresis: 0.04, minDwell: 0.12,
      minExcursion: 0.3, minRepDuration: 0.45, maxRepDuration: 12, partialFraction: 0.45,
      onsetTolerance: 0.03, joints: ['shoulder', 'elbow', 'wrist', 'hip'],
    },
  },
};

/** Data-quality gates shared by all exercises. */
export const QUALITY = {
  /** Landmark visibility / presence required to use a joint. */
  minVisibility: 0.5,
  minPresence: 0.5,
  /** Landmarks outside the frame by more than this fraction are rejected. */
  frameMargin: 0.02,
  /** Segment shorter than this fraction of the frame diagonal is treated as unreliable. */
  minSegmentFraction: 0.02,
  /** A gap longer than this (s) ends a continuous run; reps never span runs. */
  maxGap: 0.5,
  /** Gaps inside an accepted rep longer than this (s) flag the rep. */
  repGapFlag: 0.2,
  /** Half-width (s) of the time-centred median filter. Preserves sustained extrema. */
  smoothHalfWindow: 0.1,
  /** Subject continuity: torso-normalised centre speed (1/s) that signals a jump / cut. */
  maxCentreSpeed: 6,
  /** Torso length ratio change within one step that signals a different person or a cut. */
  maxScaleJump: 0.4,
  /** A second pose this large relative to the subject counts as a competing person. */
  competingScale: 0.55,
  /** Share of frames with a competing person that triggers a warning. */
  competingShare: 0.2,
  /** Share of frames that must contain the subject. */
  minPersonShare: 0.35,
  /** Share of frames with a valid primary signal needed for analysis. */
  minValidShare: 0.4,
  /** Speeds are suppressed below this median sampling rate (Hz). */
  minRateForSpeed: 6,
  /** Minimum samples inside a phase to estimate its speed. */
  minPhaseSamples: 3,
  /** Shoulder width / torso length above which footage looks like a front view. */
  frontRatio: 0.5,
  /** Baseline shoulder-line tilt (deg) that triggers a camera-level caution. */
  tiltWarning: 6,
};

/** Overlap ratio (intersection / shorter duration) above which two reps are the same cycle. */
export const SAME_CYCLE_OVERLAP = 0.3;
/** Below this overlap ratio a merged bilateral curl is flagged for review. */
export const CONFIDENT_BILATERAL_OVERLAP = 0.6;

export const ENGINE_VERSION = 1;
