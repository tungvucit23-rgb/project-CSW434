import type { Place, PlaceActivity } from '../types';

const finiteCount = (value: number) => Number.isFinite(value) ? Math.max(0, value) : 0;
export function activityPriority(activity?: PlaceActivity): number {
  if (!activity) return 0;
  const count = finiteCount(activity.ratingCount), comments = finiteCount(activity.commentCount);
  const average = Number.isFinite(activity.ratingAverage) ? Math.min(5, Math.max(1, activity.ratingAverage!)) : 0;
  const rating = count && average ? Math.max(0, (average - 2) / 3) * (.7 + .3 * count / (count + 2)) : 0;
  // Logarithmic growth keeps a long discussion from making an unbounded marker.
  const discussion = Math.min(1, Math.log1p(comments) / Math.log1p(20));
  return Math.min(1, Math.max(0, 1 - (1 - rating) * (1 - discussion)));
}

export function activityMarker(activity?: PlaceActivity) {
  const priority = activityPriority(activity);
  return { priority, size: 36 + Math.round(20 * priority), highlighted: priority >= .55 };
}

export function prioritizePlaces(places: Place[], activity: Record<string, PlaceActivity>) {
  return places.map((place, index) => ({ place, index, priority: activityPriority(activity[place.id]) }))
    .sort((a, b) => b.priority - a.priority || a.index - b.index).map(item => item.place);
}
