import { describe, expect, it } from "vitest";
import {
  connectPresence,
  disconnectPresence,
  listOnlineUserIds,
  refreshPresence,
  type PresenceStoreClient
} from "./presence.js";

class MemoryPresenceStore implements PresenceStoreClient {
  private readonly sets = new Map<string, Map<string, number>>();

  async zAdd(key: string, members: { score: number; value: string }[]) {
    const set = this.sets.get(key) ?? new Map<string, number>();
    let added = 0;
    for (const member of members) {
      if (!set.has(member.value)) added += 1;
      set.set(member.value, member.score);
    }
    this.sets.set(key, set);
    return added;
  }

  async zCard(key: string) {
    return this.sets.get(key)?.size ?? 0;
  }

  async zRangeByScore(key: string, min: number | string, max: number | string) {
    const lowerBound = min === "-inf" ? Number.NEGATIVE_INFINITY : Number(min);
    const upperBound = max === "+inf" ? Number.POSITIVE_INFINITY : Number(max);
    return [...(this.sets.get(key) ?? new Map())]
      .filter(([, score]) => score >= lowerBound && score <= upperBound)
      .sort((left, right) => left[1] - right[1])
      .map(([value]) => value);
  }

  async zRangeWithScores(key: string, start: number, stop: number) {
    const sorted = [...(this.sets.get(key) ?? new Map())]
      .sort((left, right) => left[1] - right[1])
      .map(([value, score]) => ({ value, score }));
    const from = start < 0 ? Math.max(sorted.length + start, 0) : start;
    const to = stop < 0 ? sorted.length + stop + 1 : stop + 1;
    return sorted.slice(from, to);
  }

  async zRem(key: string, members: string | string[]) {
    const set = this.sets.get(key);
    if (!set) return 0;
    let removed = 0;
    for (const member of typeof members === "string" ? [members] : members) {
      if (set.delete(member)) removed += 1;
    }
    return removed;
  }

  async zRemRangeByScore(key: string, min: number | string, max: number | string) {
    const lowerBound = min === "-inf" ? Number.NEGATIVE_INFINITY : Number(min);
    const upperBound = max === "+inf" ? Number.POSITIVE_INFINITY : Number(max);
    const set = this.sets.get(key);
    if (!set) return 0;
    let removed = 0;
    for (const [value, score] of set) {
      if (score >= lowerBound && score <= upperBound) {
        set.delete(value);
        removed += 1;
      }
    }
    return removed;
  }

  async expire() {
    return 1;
  }
}

describe("realtime presence leases", () => {
  it("keeps a user online until their last connection closes", async () => {
    const store = new MemoryPresenceStore();
    const first = await connectPresence(store, "user-1", "tab-1", 100_000);
    const second = await connectPresence(store, "user-1", "tab-2", 101_000);

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(await listOnlineUserIds(store, 102_000)).toEqual(["user-1"]);
    expect(await disconnectPresence(store, "user-1", "tab-1", 103_000)).toBe(false);
    expect(await listOnlineUserIds(store, 104_000)).toEqual(["user-1"]);
    expect(await disconnectPresence(store, "user-1", "tab-2", 105_000)).toBe(true);
    expect(await listOnlineUserIds(store, 106_000)).toEqual([]);
  });

  it("expires abandoned connections and refreshes active leases", async () => {
    const store = new MemoryPresenceStore();
    await connectPresence(store, "user-1", "tab-1", 100_000);
    await refreshPresence(store, "user-1", "tab-1", 150_000);

    expect(await listOnlineUserIds(store, 180_000)).toEqual(["user-1"]);
    expect(await listOnlineUserIds(store, 211_000)).toEqual([]);
  });
});
