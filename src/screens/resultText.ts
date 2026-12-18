/** Plain-language result text shared by the result screen, voice readout and summary image. */
import type { AnalysisResult, ExerciseId, Rep, ReviewItem } from '../engine/types';
import type { I18n, MessageKey } from '../i18n';

const MOVE: Record<ExerciseId, MessageKey> = { squat: 'moveSquat', pushup: 'movePushup', curl: 'moveCurl' };
const PHASE: Record<ExerciseId, [MessageKey, MessageKey]> = {
  squat: ['phaseSquat1', 'phaseSquat2'],
  pushup: ['phasePushup1', 'phasePushup2'],
  curl: ['phaseCurl1', 'phaseCurl2'],
};

export const phaseNames = (ex: ExerciseId, i18n: I18n): [string, string] => [i18n.t(PHASE[ex][0]), i18n.t(PHASE[ex][1])];

export function headlineText(r: AnalysisResult, { t }: I18n): string {
  if (r.status === 'unclear') return t('statusUnclear');
  if (r.status === 'no-reps' || r.counts.total === 0) return t('statusNoReps');
  return t(r.exercise === 'curl' ? 'countHeadlineArms' : 'countHeadline', { n: r.counts.total });
}

export function armsText(r: AnalysisResult, { t }: I18n): string | null {
  if (r.exercise !== 'curl' || r.counts.total === 0) return null;
  const { left, right, bilateral } = r.counts;
  if (bilateral && !left && !right) return t('armsBilateral', { n: bilateral });
  if (bilateral) return t('armsMixed', { l: left, r: right, b: bilateral });
  return t('armsSplit', { l: left, r: right });
}

export function observationText(r: AnalysisResult, { t }: I18n): string | null {
  const o = r.observation;
  if (!o) return null;
  if (o.kind === 'smaller-range') return t('observationSmaller', { n: o.rep, move: t(MOVE[r.exercise]) });
  const [p1, p2] = PHASE[r.exercise];
  return t(o.kind === 'slower-phase1' ? 'observationSlower1' : 'observationSlower2', { n: o.rep, phase: t(o.kind === 'slower-phase1' ? p1 : p2) });
}

export function spokenSummary(r: AnalysisResult, i18n: I18n): string {
  const parts = [headlineText(r, i18n), armsText(r, i18n), observationText(r, i18n)?.replace(/[，,]?\s*(点此回看|Tap to replay)[。.]?$/, '')].filter(Boolean) as string[];
  return parts.join(i18n.lang === 'zh' ? '。' : '. ');
}

export function repSideText(rep: Rep, exercise: ExerciseId, { t }: I18n): string | null {
  if (exercise === 'curl') {
    if (rep.bilateral) return t('repBilateral');
    return rep.source === 'left' ? t('repLeftArm') : rep.source === 'right' ? t('repRightArm') : null;
  }
  return null;
}

const REVIEW: Record<ReviewItem['kind'], MessageKey> = {
  partial: 'reviewPartial',
  interrupted: 'reviewInterrupted',
  unfinished: 'reviewUnfinished',
  'too-long': 'reviewTooLong',
  'unlike-exercise': 'reviewUnlike',
};
export const reviewText = (item: ReviewItem, exName: string, { t }: I18n) => t(REVIEW[item.kind], { ex: exName });

export function fmtSec(v: number, { n }: I18n, digits = 1): string {
  return n(v, digits);
}
