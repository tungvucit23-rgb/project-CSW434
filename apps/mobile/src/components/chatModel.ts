import type { PlaceComment } from '../types';
export function conversationOrder(comments: PlaceComment[]) {
  return [...comments].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}
