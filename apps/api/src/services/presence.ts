export interface PresenceStoreClient {
  zAdd(key: string, members: { score: number; value: string }[]): Promise<number>;
  zCard(key: string): Promise<number>;
  zRangeByScore(key: string, min: number | string, max: number | string): Promise<string[]>;
  zRangeWithScores(key: string, start: number, stop: number): Promise<{ value: string; score: number }[]>;
  zRem(key: string, members: string | string[]): Promise<number>;
  zRemRangeByScore(key: string, min: number | string, max: number | string): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
}

const onlineUsersKey = "presence:online-users";
const leaseSeconds = 60;

function connectionsKey(userId: string) {
  return `presence:user:${userId}`;
}

async function pruneAndGetLatest(client: PresenceStoreClient, userId: string, nowSeconds: number) {
  const key = connectionsKey(userId);
  await client.zRemRangeByScore(key, "-inf", nowSeconds);
  const [latest] = await client.zRangeWithScores(key, -1, -1);
  if (latest) await client.zAdd(onlineUsersKey, [{ score: latest.score, value: userId }]);
  return latest;
}

export async function connectPresence(
  client: PresenceStoreClient,
  userId: string,
  connectionId: string,
  now = Date.now()
) {
  const nowSeconds = Math.floor(now / 1000);
  const key = connectionsKey(userId);
  await client.zRemRangeByScore(key, "-inf", nowSeconds);
  const wasOnline = (await client.zCard(key)) > 0;
  await client.zAdd(key, [{ score: nowSeconds + leaseSeconds, value: connectionId }]);
  await client.expire(key, leaseSeconds * 2);
  await pruneAndGetLatest(client, userId, nowSeconds);
  return !wasOnline;
}

export async function refreshPresence(
  client: PresenceStoreClient,
  userId: string,
  connectionId: string,
  now = Date.now()
) {
  const nowSeconds = Math.floor(now / 1000);
  const key = connectionsKey(userId);
  await client.zRemRangeByScore(key, "-inf", nowSeconds);
  await client.zAdd(key, [{ score: nowSeconds + leaseSeconds, value: connectionId }]);
  await client.expire(key, leaseSeconds * 2);
  await pruneAndGetLatest(client, userId, nowSeconds);
}

export async function disconnectPresence(
  client: PresenceStoreClient,
  userId: string,
  connectionId: string,
  now = Date.now()
) {
  const key = connectionsKey(userId);
  await client.zRem(key, connectionId);
  const latest = await pruneAndGetLatest(client, userId, Math.floor(now / 1000));
  if (latest) return false;
  await client.zRem(onlineUsersKey, userId);
  return true;
}

export async function listOnlineUserIds(client: PresenceStoreClient, now = Date.now()) {
  const nowSeconds = Math.floor(now / 1000);
  const userIds = await client.zRangeByScore(onlineUsersKey, nowSeconds + 1, "+inf");
  const onlineUserIds: string[] = [];

  for (const userId of userIds) {
    const latest = await pruneAndGetLatest(client, userId, nowSeconds);
    if (latest) onlineUserIds.push(userId);
    else await client.zRem(onlineUsersKey, userId);
  }

  return onlineUserIds;
}
