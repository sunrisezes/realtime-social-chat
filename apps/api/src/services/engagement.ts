import { UserModel } from "../models.js";

export type EngagementBadge = "week" | "month" | "hundred-day";

export function getEngagementBadges(streak: number): EngagementBadge[] {
  const badges: EngagementBadge[] = [];
  if (streak >= 7) badges.push("week");
  if (streak >= 30) badges.push("month");
  if (streak >= 100) badges.push("hundred-day");
  return badges;
}

export async function recordDailyEngagement(userId: string, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  await UserModel.updateOne(
    { _id: userId, lastEngagementDate: { $ne: today } },
    [
      {
        $set: {
          engagementStreak: {
            $cond: [
              { $eq: ["$lastEngagementDate", yesterday] },
              { $add: [{ $ifNull: ["$engagementStreak", 0] }, 1] },
              1
            ]
          },
          lastEngagementDate: today
        }
      }
    ]
  );
}
