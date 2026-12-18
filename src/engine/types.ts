export type ExerciseId = 'squat' | 'pushup' | 'curl';
export type ViewMode = 'side' | 'front';
export type Side = 'left' | 'right';
/** Which body chain produced a signal: one anatomical side, or the body midline (front view). */
export type SignalSource = Side | 'mid';

/** One decoded video frame and every pose the model found in it. */
export interface RawSample {
  /** Source-media presentation time of the decoded frame, in seconds. */
  t: number;
  /** Detected poses, each 33 landmarks × [x px, y px, visibility, presence] in source pixels. */
  poses: Float32Array[];
  /** The picture changed abruptly since the previous sample (an edit cut / camera switch). */
  cut?: boolean;
  /** Diagnostic: thumbnail difference to the previous sample (0–1). */
  sceneDiff?: number;
}

export interface AnalysisInput {
  exercise: ExerciseId;
  view: ViewMode;
  /** Display-oriented source frame size in pixels. */
  width: number;
  height: number;
  samples: RawSample[];
  /** Footage is horizontally mirrored (e.g. a mirrored selfie export): swap anatomical labels. */
  mirrored?: boolean;
  /** Clip duration in seconds, if known. */
  duration?: number;
}

export interface TrackedSample {
  t: number;
  /** The tracked subject's pose, or null when missing / rejected. */
  pose: Float32Array | null;
  /** Continuous-tracking segment id. Changes on long gaps, cuts or a change of person. */
  segment: number;
  /** Another person of comparable size was visible in this frame. */
  competing: boolean;
}

/** A per-sample measurement series. Invalid samples are NaN and render as gaps. */
export interface Series {
  source: SignalSource;
  t: Float64Array;
  raw: Float64Array;
  smooth: Float64Array;
  /** Mean landmark visibility of the joints used (0–1), NaN when invalid. */
  quality: Float64Array;
  /** Continuous run id (no long gap, same subject), -1 when invalid. */
  run: Int32Array;
}

export type RepFlag = 'gap' | 'low-confidence' | 'competing' | 'review-bilateral';

export interface Rep {
  /** 1-based order within the set (all arms together). */
  n: number;
  source: SignalSource;
  /** Simultaneous left+right curl counted as one cycle. */
  bilateral: boolean;
  startIdx: number;
  turnIdx: number;
  endIdx: number;
  start: number;
  turn: number;
  end: number;
  /** Values of the primary signal (degrees, or a fraction for front-view signals). */
  startValue: number;
  turnValue: number;
  endValue: number;
  min: number;
  max: number;
  range: number;
  /** Phase durations in seconds: start→turnaround and turnaround→end. */
  phase1: number;
  phase2: number;
  /** Mean angular speed per phase (units per second), null when data are insufficient. */
  speed1: number | null;
  speed2: number | null;
  quality: number;
  validSamples: number;
  flags: RepFlag[];
  support: SupportMetric | null;
}

export type SupportId = 'bodyLine' | 'upperArm';
export interface SupportMetric {
  id: SupportId;
  min: number;
  max: number;
  change: number;
}

export type ReviewKind = 'partial' | 'interrupted' | 'unfinished' | 'too-long' | 'unlike-exercise';
export interface ReviewItem {
  kind: ReviewKind;
  source: SignalSource;
  start: number;
  end: number;
  extreme: number;
}

export type IssueCode =
  | 'no-person'
  | 'joint-hidden'
  | 'joint-out-of-frame'
  | 'competing'
  | 'subject-change'
  | 'view-mismatch-front'
  | 'view-mismatch-side'
  | 'low-sample-rate'
  | 'few-samples';

export interface Issue {
  code: IssueCode;
  /** Joint key for joint issues: shoulder | elbow | wrist | hip | knee | ankle */
  joint?: JointKey;
  severity: 'block' | 'warn';
}

export type JointKey = 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle';

export interface Counts {
  total: number;
  left: number;
  right: number;
  bilateral: number;
  /** Curls only: arms alternated (left and right reps never overlapped). */
  alternating: boolean;
}

export interface Observation {
  kind: 'smaller-range' | 'slower-phase1' | 'slower-phase2';
  rep: number;
  value: number;
  typical: number;
}

export interface SymmetryRep {
  n: number;
  /** Squat / push-up: shoulder drop at the turnaround, as a fraction of baseline shoulder width. */
  leftDrop?: number;
  rightDrop?: number;
  diff?: number;
  maxAbsDiff?: number;
  /** Simultaneous curls: left peak time minus right peak time (s). */
  peakDelta?: number;
  leftPeak?: number;
  rightPeak?: number;
}

export interface Symmetry {
  available: boolean;
  reason?: 'side-view' | 'not-front-footage' | 'shoulders-unreliable' | 'alternating' | 'no-reps' | 'arms-unreliable';
  metric?: 'shoulder-drop' | 'wrist-peak-timing';
  /** Baseline shoulder-line tilt in degrees (positive: anatomical left shoulder lower in the image). */
  baselineTilt?: number;
  tiltWarning?: boolean;
  reps: SymmetryRep[];
  /** Traces aligned with the primary series time base (NaN gaps). */
  left?: Float64Array;
  right?: Float64Array;
}

export type AnalysisStatus = 'ok' | 'no-reps' | 'unclear';

export interface AnalysisResult {
  engineVersion: number;
  exercise: ExerciseId;
  view: ViewMode;
  mirrored: boolean;
  width: number;
  height: number;
  duration: number;
  sampleCount: number;
  /** Median sampling rate of analysed frames (Hz). */
  sampleRate: number;
  status: AnalysisStatus;
  issues: Issue[];
  /** Primary series per source; `main` indexes the one shown by default. */
  series: Series[];
  main: number;
  /** Supporting series (body line / upper arm), keyed by source. */
  support: Series[];
  unit: 'deg' | 'frac';
  reps: Rep[];
  review: ReviewItem[];
  counts: Counts;
  observation: Observation | null;
  symmetry: Symmetry;
  /** Tracked subject poses for overlays, aligned with series time base. */
  tracked: TrackedSample[];
}
