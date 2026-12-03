import type { PlaceRow } from "../catalogue/types.js";
import type { placeView } from "../../places.js";
import type { ActivityItem } from "../groups/types.js";

/** Wishlist entries are Place DTOs plus the group's note (B4; additive field). */
export type WishlistItemDto = ReturnType<typeof placeView> & { note: string };
export type CommentDto = {
  id: string;
  groupId: string;
  userId: string;
  userName: string;
  avatarColor: string;
  placeId: string | null;
  planId: string | null;
  content: string;
  createdAt: string;
  editedAt: string | null;
};
export type NotificationDto = {
  id: string;
  groupId: string | null;
  title: string;
  message: string;
  type: string;
  readAt: string | null;
  createdAt: string;
  planId: string | null;
};
export type ActivityDto = {
  id: string;
  action: string;
  message: string;
  createdAt: string;
  actor: { id: string; name: string; avatarColor: string } | null;
};
export type CommentTarget = { placeId?: string; planId?: string };
export type Paged<T> = { items: T[]; nextCursor: string | null };
export type PageRequest = { limit?: number; cursor?: string };

/**
 * Collaboration (Backend plan stage 5): wishlist, comments, activity, notifications.
 * Errors keep legacy statuses/messages. Mutations return what the route needs to announce;
 * with Firestore the durable outbox does the announcing instead (see realtime/outbox.ts).
 */
export interface CollaborationRepository {
  readonly kind: "sql" | "firestore";
  wishlist(groupId: string, uid: string): Promise<WishlistItemDto[]>;
  /** Catalogue rows of the wishlist, oldest first (planner/report input; no membership check). */
  wishlistPlaceRows(groupId: string): Promise<PlaceRow[]>;
  addToWishlist(groupId: string, uid: string, placeId: string): Promise<{ wishlist: WishlistItemDto[]; activity: ActivityItem | null }>;
  removeFromWishlist(groupId: string, uid: string, placeId: string): Promise<{ wishlist: WishlistItemDto[]; activity: ActivityItem | null }>;
  /** B4: any active member may edit the shared note of a wishlist place. */
  setWishlistNote(groupId: string, uid: string, placeId: string, note: string): Promise<WishlistItemDto[]>;
  /** Exactly one target; the place must be on the group's wishlist or in one of its plans (C16). */
  validateCommentTarget(groupId: string, uid: string, target: CommentTarget): Promise<void>;
  listComments(groupId: string, uid: string, target: CommentTarget, page?: PageRequest): Promise<Paged<CommentDto>>;
  createComment(groupId: string, uid: string, target: CommentTarget, content: string): Promise<{ comment: CommentDto; activity: ActivityItem }>;
  updateComment(commentId: string, uid: string, content: string): Promise<CommentDto>;
  deleteComment(commentId: string, uid: string): Promise<{ id: string; groupId: string }>;
  listActivity(groupId: string, uid: string, page?: PageRequest): Promise<Paged<ActivityDto>>;
  listNotifications(uid: string, page?: PageRequest): Promise<Paged<NotificationDto>>;
  markNotificationRead(uid: string, notificationId: string): Promise<NotificationDto>;
}

/** Default page sizes equal the old fixed LIMITs, so a request without paging returns the same rows. */
export const PAGE = { comments: 300, activity: 100, notifications: 200 } as const;
