import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { AccessToken } from "livekit-server-sdk";
import mongoose from "mongoose";
import { pinoHttp } from "pino-http";
import type { RedisClientType } from "redis";
import {
  callInviteRequestSchema,
  callTokenRequestSchema,
  profileUpdateRequestSchema,
  blockUserRequestSchema,
  createConversationRequestSchema,
  healthResponseSchema,
  loginRequestSchema,
  mediaSignatureRequestSchema,
  mediaSignatureResponseSchema,
  publicMessageEventSchema,
  publicMessageListSchema,
  publicMessageSchema,
  publicProfileEventSchema,
  publicProfileListSchema,
  presenceEventSchema,
  publicStatusEventSchema,
  publicStatusListSchema,
  publicStatusSchema,
  reportUserRequestSchema,
  registerRequestSchema,
  createStatusRequestSchema,
  setAvatarRequestSchema,
  sendPublicMessageRequestSchema,
  sendMessageRequestSchema
} from "@chat/shared";
import type { AppConfig } from "./config/env.js";
import {
  ConversationModel,
  MessageModel,
  PublicMessageModel,
  PublicStatusModel,
  UserBlockModel,
  UserModel,
  UserReportModel
} from "./models.js";
import type { ServiceStatus } from "./services/connections.js";
import { hashPassword, verifyPassword } from "./services/passwords.js";
import { cloudinaryConfigured, createUploadSignature, isOwnedCloudinaryAsset } from "./services/cloudinary.js";
import { getEngagementBadges, recordDailyEngagement } from "./services/engagement.js";
import {
  connectPresence,
  disconnectPresence,
  listOnlineUserIds,
  refreshPresence
} from "./services/presence.js";
import { getStatusExpiryDate } from "./services/statuses.js";
import { createLogger } from "./utils/logger.js";

const sessionTtlSeconds = 60 * 60 * 24 * 7;
const presenceHeartbeatMilliseconds = 15_000;
const sessionCookieName = "mellow_session";
const csrfCookieName = "mellow_csrf";
const dummyPasswordHash = `scrypt$${"0".repeat(32)}$${"0".repeat(128)}`;

export interface AppDependencies {
  config: AppConfig;
  getServiceStatus: () => ServiceStatus;
  redisClient?: RedisClientType | undefined;
}

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function getCookie(request: express.Request, name: string) {
  const cookies = request.headers.cookie?.split(";") ?? [];
  for (const cookie of cookies) {
    const separator = cookie.indexOf("=");
    if (separator < 0 || cookie.slice(0, separator).trim() !== name) continue;
    return cookie.slice(separator + 1).trim();
  }
  return undefined;
}

function constantTimeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function setSessionCookies(response: express.Response, config: AppConfig, sessionId: string, csrfToken: string) {
  const secure = config.NODE_ENV === "production" ? "; Secure" : "";
  response.setHeader("Set-Cookie", [
    `${sessionCookieName}=${sessionId}; Path=/; Max-Age=${sessionTtlSeconds}; HttpOnly; SameSite=Lax${secure}`,
    `${csrfCookieName}=${csrfToken}; Path=/; Max-Age=${sessionTtlSeconds}; SameSite=Strict${secure}`
  ]);
}

function clearSessionCookies(response: express.Response, config: AppConfig) {
  const secure = config.NODE_ENV === "production" ? "; Secure" : "";
  response.setHeader("Set-Cookie", [
    `${sessionCookieName}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`,
    `${csrfCookieName}=; Path=/; Max-Age=0; SameSite=Strict${secure}`
  ]);
}

async function issueSession(
  redisClient: RedisClientType,
  response: express.Response,
  request: express.Request,
  config: AppConfig,
  userId: string
) {
  const previousSession = getCookie(request, sessionCookieName);
  if (previousSession) await redisClient.del(`session:${sha256(previousSession)}`);

  const sessionId = randomBytes(32).toString("base64url");
  const csrfToken = randomBytes(32).toString("base64url");
  const sessionKey = `session:${sha256(sessionId)}`;
  await redisClient.set(sessionKey, `${userId}:${csrfToken}`, { EX: sessionTtlSeconds });
  setSessionCookies(response, config, sessionId, csrfToken);
  return csrfToken;
}

function isDuplicateKeyError(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

function toMessage(message: {
  _id: mongoose.Types.ObjectId;
  conversationId: mongoose.Types.ObjectId;
  senderId: mongoose.Types.ObjectId;
  clientMessageId: string;
  text: string;
  voiceUrl?: string;
  createdAt: Date;
}) {
  return {
    id: String(message._id),
    conversationId: String(message.conversationId),
    senderId: String(message.senderId),
    clientMessageId: message.clientMessageId,
    text: message.text,
    messageType: message.voiceUrl ? "voice" : "text",
    voiceUrl: message.voiceUrl ?? null,
    createdAt: message.createdAt.toISOString()
  };
}

function createUsername(displayName: string) {
  const base =
    displayName
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 17) || "member";
  return `${base}-${randomBytes(3).toString("hex")}`;
}

function toAuthUser(user: {
  _id: mongoose.Types.ObjectId;
  email: string;
  username?: string;
  displayName: string;
  about?: string;
  avatarUrl?: string;
  engagementStreak?: number;
}) {
  return {
    id: String(user._id),
    email: user.email,
    username: user.username ?? `member-${String(user._id).slice(-8)}`,
    displayName: user.displayName,
    about: user.about ?? "",
    avatarUrl: user.avatarUrl ?? null,
    badges: getEngagementBadges(user.engagementStreak ?? 0)
  };
}

function toPublicProfile(user: {
  _id: mongoose.Types.ObjectId;
  username?: string;
  displayName: string;
  about?: string;
  avatarUrl?: string;
  engagementStreak?: number;
  createdAt: Date;
}) {
  return {
    id: String(user._id),
    username: user.username ?? `member-${String(user._id).slice(-8)}`,
    displayName: user.displayName,
    about: user.about ?? "",
    avatarUrl: user.avatarUrl ?? null,
    badges: getEngagementBadges(user.engagementStreak ?? 0),
    createdAt: user.createdAt.toISOString()
  };
}

function toPublicMessage(
  message: {
    _id: mongoose.Types.ObjectId;
    senderId: mongoose.Types.ObjectId;
    clientMessageId: string;
    text: string;
    voiceUrl?: string;
    createdAt: Date;
  },
  sender: { username?: string; displayName: string }
) {
  return {
    id: String(message._id),
    senderId: String(message.senderId),
    username: sender.username ?? `member-${String(message.senderId).slice(-8)}`,
    displayName: sender.displayName,
    text: message.text,
    messageType: message.voiceUrl ? "voice" : "text",
    voiceUrl: message.voiceUrl ?? null,
    clientMessageId: message.clientMessageId,
    createdAt: message.createdAt.toISOString()
  };
}

async function getBlockedUserIds(userId: string) {
  const blocks = await UserBlockModel.find({
    $or: [{ blockerId: userId }, { blockedId: userId }]
  })
    .select("blockerId blockedId")
    .lean();
  return blocks.map((block) =>
    String(block.blockerId) === userId ? String(block.blockedId) : String(block.blockerId)
  );
}

async function areUsersBlocked(firstUserId: string, secondUserId: string) {
  return Boolean(
    await UserBlockModel.exists({
      $or: [
        { blockerId: firstUserId, blockedId: secondUserId },
        { blockerId: secondUserId, blockedId: firstUserId }
      ]
    })
  );
}

export function createApp({ config, getServiceStatus, redisClient }: AppDependencies) {
  const app = express();
  const logger = createLogger(config);
  const publishProfileUpdate = async (profile: ReturnType<typeof toPublicProfile>) => {
    if (!redisClient?.isReady) return;
    try {
      const event = publicProfileEventSchema.parse({ type: "profile_updated", data: profile });
      await redisClient.publish("events:profiles", JSON.stringify(event));
    } catch (error) {
      logger.error({ err: error, profileId: profile.id }, "Profile was updated but realtime delivery failed");
    }
  };
  const allowedOrigins = new Set([config.WEB_ORIGIN]);
  if (config.NODE_ENV !== "production" && config.WEB_ORIGIN === "http://localhost:5173") {
    allowedOrigins.add("http://127.0.0.1:5173");
  }

  app.disable("x-powered-by");
  app.use(
    pinoHttp({
      logger,
      redact: ["req.headers.authorization", "req.headers.cookie", "res.headers.set-cookie"]
    })
  );
  app.use(express.json({ limit: "32kb" }));

  const requireSameOrigin: RequestHandler = (request, response, next) => {
    const origin = request.get("origin");
    if (!origin || !allowedOrigins.has(origin)) {
      response.status(403).json({
        success: false,
        error: { code: "ORIGIN_NOT_ALLOWED", message: "The request origin is not allowed." }
      });
      return;
    }
    next();
  };

  const requireSession: RequestHandler = async (request, response, next) => {
    if (!redisClient?.isReady) {
      response.status(503).json({
        success: false,
        error: { code: "SESSION_SERVICE_UNAVAILABLE", message: "Session service is unavailable." }
      });
      return;
    }

    const sessionId = getCookie(request, sessionCookieName);
    if (!sessionId) {
      response.status(401).json({
        success: false,
        error: { code: "UNAUTHENTICATED", message: "Sign in to continue." }
      });
      return;
    }

    const sessionKey = `session:${sha256(sessionId)}`;
    const storedSession = await redisClient.get(sessionKey);
    const [userId, csrfToken, ...extra] = storedSession?.split(":") ?? [];
    if (
      !userId ||
      !/^[a-f\d]{24}$/i.test(userId) ||
      !csrfToken ||
      !/^[A-Za-z0-9_-]{32,}$/.test(csrfToken) ||
      extra.length > 0
    ) {
      response.status(401).json({
        success: false,
        error: { code: "UNAUTHENTICATED", message: "Sign in to continue." }
      });
      return;
    }

    request.auth = { userId, csrfToken, sessionKey };
    next();
  };

  const requireCsrf: RequestHandler = (request, response, next) => {
    const expected = request.auth?.csrfToken;
    const cookieToken = getCookie(request, csrfCookieName);
    const headerToken = request.get("x-csrf-token");
    if (!expected || !cookieToken || !headerToken || !constantTimeEqual(expected, cookieToken) ||
      !constantTimeEqual(expected, headerToken)) {
      response.status(403).json({
        success: false,
        error: { code: "CSRF_REJECTED", message: "The request could not be verified." }
      });
      return;
    }
    next();
  };

  const checkAuthRateLimit = async (request: express.Request, email: string) => {
    if (!redisClient?.isReady) return true;
    const address = request.socket.remoteAddress ?? "unknown";
    const rateLimitKey = `auth-limit:${sha256(`${address}:${email}`)}`;
    const count = await redisClient.incr(rateLimitKey);
    if (count === 1) await redisClient.expire(rateLimitKey, 15 * 60);
    return count > 8;
  };

  app.post("/api/v1/auth/register", requireSameOrigin, async (request, response) => {
    const parsed = registerRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_REQUEST", message: "Check the registration details and try again." }
      });
      return;
    }
    if (!redisClient?.isReady || mongoose.connection.readyState !== 1) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Account service is unavailable." }
      });
      return;
    }
    if (await checkAuthRateLimit(request, parsed.data.email)) {
      response.status(429).json({
        success: false,
        error: { code: "RATE_LIMITED", message: "Too many attempts. Try again later." }
      });
      return;
    }

    const existing = await UserModel.exists({ email: parsed.data.email });
    if (existing) {
      response.status(409).json({
        success: false,
        error: { code: "EMAIL_ALREADY_REGISTERED", message: "An account already exists for that email." }
      });
      return;
    }

    try {
      const user = await UserModel.create({
        email: parsed.data.email,
        username: createUsername(parsed.data.displayName),
        displayName: parsed.data.displayName,
        about: "",
        passwordHash: await hashPassword(parsed.data.password)
      });
      const csrfToken = await issueSession(redisClient, response, request, config, String(user._id));
      response.status(201).json({
        success: true,
        data: { user: toAuthUser(user), csrfToken }
      });
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      response.status(409).json({
        success: false,
        error: { code: "EMAIL_ALREADY_REGISTERED", message: "An account already exists for that email." }
      });
    }
  });

  app.post("/api/v1/auth/login", requireSameOrigin, async (request, response) => {
    const parsed = loginRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_REQUEST", message: "Enter a valid email and password." }
      });
      return;
    }
    if (!redisClient?.isReady || mongoose.connection.readyState !== 1) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Account service is unavailable." }
      });
      return;
    }
    if (await checkAuthRateLimit(request, parsed.data.email)) {
      response.status(429).json({
        success: false,
        error: { code: "RATE_LIMITED", message: "Too many attempts. Try again later." }
      });
      return;
    }

    const user = await UserModel.findOne({ email: parsed.data.email }).select("+passwordHash");
    const passwordValid = await verifyPassword(parsed.data.password, user?.passwordHash ?? dummyPasswordHash);
    if (!user || !passwordValid) {
      response.status(401).json({
        success: false,
        error: { code: "INVALID_CREDENTIALS", message: "Email or password is incorrect." }
      });
      return;
    }

    const csrfToken = await issueSession(redisClient, response, request, config, String(user._id));
    response.json({
      success: true,
      data: { user: toAuthUser(user), csrfToken }
    });
  });

  app.get("/api/v1/auth/me", requireSession, async (request, response) => {
    if (mongoose.connection.readyState !== 1 || !request.auth) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Account service is unavailable." }
      });
      return;
    }
    const user = await UserModel.findById(request.auth.userId)
      .select("email username displayName about avatarUrl engagementStreak")
      .lean();
    if (!user) {
      if (redisClient?.isReady) await redisClient.del(request.auth.sessionKey);
      clearSessionCookies(response, config);
      response.status(401).json({
        success: false,
        error: { code: "UNAUTHENTICATED", message: "Sign in to continue." }
      });
      return;
    }
    response.json({
      success: true,
      data: {
        user: toAuthUser(user),
        csrfToken: request.auth.csrfToken
      }
    });
  });

  app.post("/api/v1/auth/logout", requireSameOrigin, requireSession, requireCsrf, async (request, response) => {
    if (redisClient?.isReady && request.auth) await redisClient.del(request.auth.sessionKey);
    clearSessionCookies(response, config);
    response.status(204).end();
  });

  app.get("/api/v1/users", requireSession, async (request, response) => {
    if (mongoose.connection.readyState !== 1 || !request.auth) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "People directory is unavailable." }
      });
      return;
    }

    const search = typeof request.query.search === "string" ? request.query.search.trim() : "";
    if (search.length > 40) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_SEARCH", message: "Search text must be 40 characters or fewer." }
      });
      return;
    }
    const limitValue = typeof request.query.limit === "string" ? Number(request.query.limit) : 50;
    if (!Number.isInteger(limitValue) || limitValue < 1 || limitValue > 50) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_LIMIT", message: "Directory limit must be between 1 and 50." }
      });
      return;
    }

    const hiddenIds = await getBlockedUserIds(request.auth.userId);
    const searchPattern = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const filter = {
      _id: { $nin: [request.auth.userId, ...hiddenIds] },
      ...(search
        ? {
            $or: [
              { username: new RegExp(`^${searchPattern}`, "i") },
              { displayName: new RegExp(searchPattern, "i") }
            ]
          }
        : {})
    };
    const users = await UserModel.find(filter)
      .select("username displayName about avatarUrl createdAt engagementStreak")
      .sort({ username: 1 })
      .limit(limitValue)
      .lean();
    response.json({ success: true, data: publicProfileListSchema.parse(users.map(toPublicProfile)) });
  });

  app.get("/api/v1/users/blocked", requireSession, async (request, response) => {
    if (mongoose.connection.readyState !== 1 || !request.auth) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Blocked users are unavailable." }
      });
      return;
    }
    const blocks = await UserBlockModel.find({ blockerId: request.auth.userId }).select("blockedId").lean();
    const users = await UserModel.find({ _id: { $in: blocks.map((block) => block.blockedId) } })
      .select("username displayName about avatarUrl createdAt engagementStreak")
      .sort({ username: 1 })
      .lean();
    response.json({ success: true, data: publicProfileListSchema.parse(users.map(toPublicProfile)) });
  });

  app.get("/api/v1/profiles/:username", requireSession, async (request, response) => {
    if (mongoose.connection.readyState !== 1 || !request.auth) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Profiles are unavailable." }
      });
      return;
    }
    const username = request.params.username.toLowerCase();
    const user = await UserModel.findOne({ username })
      .select("username displayName about avatarUrl createdAt engagementStreak")
      .lean();
    if (!user || (String(user._id) !== request.auth.userId &&
      await areUsersBlocked(request.auth.userId, String(user._id)))) {
      response.status(404).json({
        success: false,
        error: { code: "PROFILE_NOT_FOUND", message: "Profile not found." }
      });
      return;
    }
    response.json({ success: true, data: toPublicProfile(user) });
  });

  app.post("/api/v1/media/signature", requireSameOrigin, requireSession, requireCsrf, async (request, response) => {
    const parsed = mediaSignatureRequestSchema.safeParse(request.body);
    if (!parsed.success || !request.auth) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_MEDIA_PURPOSE", message: "Choose a supported upload type." }
      });
      return;
    }
    if (!cloudinaryConfigured(config)) {
      response.status(503).json({
        success: false,
        error: { code: "MEDIA_NOT_CONFIGURED", message: "Media uploads are not configured yet." }
      });
      return;
    }
    if (!redisClient?.isReady) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Media uploads are unavailable." }
      });
      return;
    }
    const rateLimitKey = `media-signature-limit:${request.auth.userId}`;
    const requestCount = await redisClient.incr(rateLimitKey);
    if (requestCount === 1) await redisClient.expire(rateLimitKey, 60 * 60);
    if (requestCount > 30) {
      response.status(429).json({
        success: false,
        error: { code: "RATE_LIMITED", message: "You have requested too many uploads. Try again later." }
      });
      return;
    }
    const signature = createUploadSignature(config, request.auth.userId, parsed.data.purpose);
    response.json({ success: true, data: mediaSignatureResponseSchema.parse(signature) });
  });

  app.patch("/api/v1/profiles/me", requireSameOrigin, requireSession, requireCsrf, async (request, response) => {
    const parsed = profileUpdateRequestSchema.safeParse(request.body);
    if (!parsed.success || !request.auth) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_PROFILE", message: "Check your profile details and try again." }
      });
      return;
    }
    if (mongoose.connection.readyState !== 1) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Profiles are unavailable." }
      });
      return;
    }
    const existing = await UserModel.exists({
      username: parsed.data.username,
      _id: { $ne: request.auth.userId }
    });
    if (existing) {
      response.status(409).json({
        success: false,
        error: { code: "USERNAME_TAKEN", message: "That username is already in use." }
      });
      return;
    }

    try {
      const user = await UserModel.findByIdAndUpdate(
        request.auth.userId,
        { $set: parsed.data },
        { new: true, runValidators: true }
      )
        .select("username displayName about avatarUrl createdAt engagementStreak")
        .lean();
      if (!user) {
        response.status(401).json({
          success: false,
          error: { code: "UNAUTHENTICATED", message: "Sign in to continue." }
        });
        return;
      }
      const profile = toPublicProfile(user);
      await publishProfileUpdate(profile);
      response.json({ success: true, data: profile });
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      response.status(409).json({
        success: false,
        error: { code: "USERNAME_TAKEN", message: "That username is already in use." }
      });
    }
  });

  app.patch("/api/v1/profiles/me/avatar", requireSameOrigin, requireSession, requireCsrf, async (request, response) => {
    const parsed = setAvatarRequestSchema.safeParse(request.body);
    if (!parsed.success || !request.auth) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_AVATAR", message: "Choose a valid profile image." }
      });
      return;
    }
    if (!cloudinaryConfigured(config) || mongoose.connection.readyState !== 1 || !redisClient?.isReady) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Profile image uploads are unavailable." }
      });
      return;
    }
    if (
      !isOwnedCloudinaryAsset(
        config,
        request.auth.userId,
        "avatar",
        parsed.data.resourceType,
        parsed.data.publicId,
        parsed.data.secureUrl
      )
    ) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_AVATAR", message: "That image was not uploaded for your profile." }
      });
      return;
    }
    const user = await UserModel.findByIdAndUpdate(
      request.auth.userId,
      { $set: { avatarUrl: parsed.data.secureUrl } },
      { new: true, runValidators: true }
    )
      .select("username displayName about avatarUrl createdAt engagementStreak")
      .lean();
    if (!user) {
      response.status(401).json({
        success: false,
        error: { code: "UNAUTHENTICATED", message: "Sign in to continue." }
      });
      return;
    }
    const profile = toPublicProfile(user);
    await publishProfileUpdate(profile);
    response.json({ success: true, data: profile });
  });

  app.get("/api/v1/statuses", requireSession, async (request, response) => {
    if (mongoose.connection.readyState !== 1 || !request.auth) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Statuses are unavailable." }
      });
      return;
    }
    const hiddenIds = await getBlockedUserIds(request.auth.userId);
    const statuses = await PublicStatusModel.find({
      authorId: { $nin: hiddenIds },
      expiresAt: { $gt: new Date() }
    })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    const authorIds = [...new Set(statuses.map((status) => String(status.authorId)))];
    const authors = await UserModel.find({ _id: { $in: authorIds } })
      .select("username displayName about avatarUrl createdAt engagementStreak")
      .lean();
    const authorById = new Map(authors.map((author) => [String(author._id), author]));
    const result = statuses.flatMap((status) => {
      const author = authorById.get(String(status.authorId));
      if (!author) return [];
      return [
        {
          id: String(status._id),
          author: toPublicProfile(author),
          resourceType: status.resourceType,
          mediaUrl: status.mediaUrl,
          caption: status.caption,
          createdAt: status.createdAt.toISOString(),
          expiresAt: status.expiresAt.toISOString()
        }
      ];
    });
    response.json({ success: true, data: publicStatusListSchema.parse(result) });
  });

  app.post("/api/v1/statuses", requireSameOrigin, requireSession, requireCsrf, async (request, response) => {
    const parsed = createStatusRequestSchema.safeParse(request.body);
    if (!parsed.success || !request.auth) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_STATUS", message: "Check the status media and caption." }
      });
      return;
    }
    if (!cloudinaryConfigured(config) || mongoose.connection.readyState !== 1 || !redisClient?.isReady) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Status uploads are unavailable." }
      });
      return;
    }
    const purpose = parsed.data.resourceType === "image" ? "status-image" : "status-video";
    if (
      !isOwnedCloudinaryAsset(
        config,
        request.auth.userId,
        purpose,
        parsed.data.resourceType,
        parsed.data.publicId,
        parsed.data.secureUrl
      )
    ) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_STATUS_MEDIA", message: "That media was not uploaded for a status." }
      });
      return;
    }
    const rateLimitKey = `status-limit:${request.auth.userId}`;
    const statusCount = await redisClient.incr(rateLimitKey);
    if (statusCount === 1) await redisClient.expire(rateLimitKey, 24 * 60 * 60);
    if (statusCount > 10) {
      response.status(429).json({
        success: false,
        error: { code: "RATE_LIMITED", message: "You have published enough statuses for today." }
      });
      return;
    }

    const existingAuthor = await UserModel.findById(request.auth.userId)
      .select("username displayName about avatarUrl createdAt engagementStreak")
      .lean();
    if (!existingAuthor) {
      response.status(401).json({
        success: false,
        error: { code: "UNAUTHENTICATED", message: "Sign in to continue." }
      });
      return;
    }
    const publishedAt = new Date();
    const status = await PublicStatusModel.create({
      authorId: request.auth.userId,
      resourceType: parsed.data.resourceType,
      publicId: parsed.data.publicId,
      mediaUrl: parsed.data.secureUrl,
      caption: parsed.data.caption,
      createdAt: publishedAt,
      expiresAt: getStatusExpiryDate(publishedAt)
    });
    await recordDailyEngagement(request.auth.userId);
    const author = await UserModel.findById(request.auth.userId)
      .select("username displayName about avatarUrl createdAt engagementStreak")
      .lean();
    if (!author) {
      response.status(401).json({
        success: false,
        error: { code: "UNAUTHENTICATED", message: "Sign in to continue." }
      });
      return;
    }
    const result = publicStatusSchema.parse({
      id: String(status._id),
      author: toPublicProfile(author),
      resourceType: status.resourceType,
      mediaUrl: status.mediaUrl,
      caption: status.caption,
      createdAt: status.createdAt.toISOString(),
      expiresAt: status.expiresAt.toISOString()
    });
    await redisClient.publish("events:statuses", JSON.stringify({ type: "public_status", data: result }));
    response.status(201).json({ success: true, data: result });
  });

  app.post("/api/v1/users/:userId/block", requireSameOrigin, requireSession, requireCsrf, async (request, response) => {
    const parsed = blockUserRequestSchema.safeParse({ userId: request.params.userId });
    if (!parsed.success || !request.auth) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_USER", message: "User ID is invalid." }
      });
      return;
    }
    if (parsed.data.userId === request.auth.userId) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_USER", message: "You cannot block your own account." }
      });
      return;
    }
    if (mongoose.connection.readyState !== 1) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Blocking is unavailable." }
      });
      return;
    }
    const target = await UserModel.exists({ _id: parsed.data.userId });
    if (!target) {
      response.status(404).json({
        success: false,
        error: { code: "USER_NOT_FOUND", message: "User not found." }
      });
      return;
    }
    try {
      await UserBlockModel.updateOne(
        { blockerId: request.auth.userId, blockedId: parsed.data.userId },
        { $setOnInsert: { blockerId: request.auth.userId, blockedId: parsed.data.userId } },
        { upsert: true }
      );
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
    }
    response.status(200).json({ success: true, data: { blocked: true } });
  });

  app.delete("/api/v1/users/:userId/block", requireSameOrigin, requireSession, requireCsrf, async (request, response) => {
    const parsed = blockUserRequestSchema.safeParse({ userId: request.params.userId });
    if (!parsed.success || !request.auth) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_USER", message: "User ID is invalid." }
      });
      return;
    }
    if (mongoose.connection.readyState !== 1) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Blocking is unavailable." }
      });
      return;
    }
    await UserBlockModel.deleteOne({ blockerId: request.auth.userId, blockedId: parsed.data.userId });
    response.status(200).json({ success: true, data: { blocked: false } });
  });

  app.post("/api/v1/reports", requireSameOrigin, requireSession, requireCsrf, async (request, response) => {
    const parsed = reportUserRequestSchema.safeParse(request.body);
    if (!parsed.success || !request.auth) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_REPORT", message: "Check the report details and try again." }
      });
      return;
    }
    if (parsed.data.targetUserId === request.auth.userId) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_REPORT", message: "You cannot report your own account." }
      });
      return;
    }
    if (mongoose.connection.readyState !== 1) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Reporting is unavailable." }
      });
      return;
    }
    if (redisClient?.isReady) {
      const rateLimitKey = `report-limit:${request.auth.userId}`;
      const reportCount = await redisClient.incr(rateLimitKey);
      if (reportCount === 1) await redisClient.expire(rateLimitKey, 60 * 60);
      if (reportCount > 10) {
        response.status(429).json({
          success: false,
          error: { code: "RATE_LIMITED", message: "You have submitted too many reports. Try again later." }
        });
        return;
      }
    }
    const target = await UserModel.exists({ _id: parsed.data.targetUserId });
    if (!target) {
      response.status(404).json({
        success: false,
        error: { code: "USER_NOT_FOUND", message: "User not found." }
      });
      return;
    }
    const report = await UserReportModel.create({
      reporterId: request.auth.userId,
      targetUserId: parsed.data.targetUserId,
      reason: parsed.data.reason,
      ...(parsed.data.details === undefined ? {} : { details: parsed.data.details })
    });
    response.status(201).json({
      success: true,
      data: { id: String(report._id), status: report.status, createdAt: report.createdAt.toISOString() }
    });
  });

  app.get("/api/v1/public-chat/messages", requireSession, async (request, response) => {
    if (mongoose.connection.readyState !== 1 || !request.auth) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Public chat is unavailable." }
      });
      return;
    }

    const limit = typeof request.query.limit === "string" ? Number(request.query.limit) : 50;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_LIMIT", message: "Message limit must be between 1 and 100." }
      });
      return;
    }
    const filter: Record<string, unknown> = {
      senderId: { $nin: await getBlockedUserIds(request.auth.userId) }
    };
    if (typeof request.query.before === "string") {
      const before = new Date(request.query.before);
      if (Number.isNaN(before.getTime())) {
        response.status(400).json({
          success: false,
          error: { code: "INVALID_CURSOR", message: "Message cursor is invalid." }
        });
        return;
      }
      filter.createdAt = { $lt: before };
    }

    const messages = await PublicMessageModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit)
      .lean();
    const senderIds = [...new Set(messages.map((message) => String(message.senderId)))];
    const senders = await UserModel.find({ _id: { $in: senderIds } })
      .select("username displayName")
      .lean();
    const senderById = new Map(senders.map((sender) => [String(sender._id), sender]));
    const result = messages.reverse().flatMap((message) => {
      const sender = senderById.get(String(message.senderId));
      return sender ? [toPublicMessage(message, sender)] : [];
    });
    response.json({ success: true, data: publicMessageListSchema.parse(result) });
  });

  app.get("/api/v1/public-chat/online-users", requireSession, async (request, response) => {
    if (mongoose.connection.readyState !== 1 || !redisClient?.isReady || !request.auth) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Online users are unavailable." }
      });
      return;
    }

    const hiddenIds = new Set(await getBlockedUserIds(request.auth.userId));
    const userIds = (await listOnlineUserIds(redisClient)).filter((userId) => !hiddenIds.has(userId));
    const users = await UserModel.find({ _id: { $in: userIds } })
      .select("username displayName about avatarUrl createdAt engagementStreak")
      .sort({ username: 1 })
      .lean();
    response.json({ success: true, data: publicProfileListSchema.parse(users.map(toPublicProfile)) });
  });

  app.post(
    "/api/v1/public-chat/messages",
    requireSameOrigin,
    requireSession,
    requireCsrf,
    async (request, response) => {
      const parsed = sendPublicMessageRequestSchema.safeParse(request.body);
      if (!parsed.success || !request.auth) {
        response.status(400).json({
          success: false,
          error: { code: "INVALID_MESSAGE", message: "Message details are invalid." }
        });
        return;
      }
      if (parsed.data.voice && !cloudinaryConfigured(config)) {
        response.status(503).json({
          success: false,
          error: { code: "MEDIA_NOT_CONFIGURED", message: "Voice messages are not configured yet." }
        });
        return;
      }
      if (
        parsed.data.voice &&
        !isOwnedCloudinaryAsset(
          config,
          request.auth.userId,
          "voice-message",
          parsed.data.voice.resourceType,
          parsed.data.voice.publicId,
          parsed.data.voice.secureUrl
        )
      ) {
        response.status(400).json({
          success: false,
          error: { code: "INVALID_VOICE_MESSAGE", message: "That audio was not uploaded for voice messages." }
        });
        return;
      }
      if (mongoose.connection.readyState !== 1 || !redisClient?.isReady) {
        response.status(503).json({
          success: false,
          error: { code: "SERVICE_UNAVAILABLE", message: "Public chat is unavailable." }
        });
        return;
      }

      let message = await PublicMessageModel.findOne({
        senderId: request.auth.userId,
        clientMessageId: parsed.data.clientMessageId
      }).lean();
      let created = false;
      if (!message) {
        const rateLimitKey = `public-chat-limit:${request.auth.userId}`;
        const messageCount = await redisClient.incr(rateLimitKey);
        if (messageCount === 1) await redisClient.expire(rateLimitKey, 60);
        if (messageCount > 30) {
          response.status(429).json({
            success: false,
            error: { code: "RATE_LIMITED", message: "You are sending messages too quickly." }
          });
          return;
        }
        try {
          const createdMessage = await PublicMessageModel.create({
            senderId: request.auth.userId,
            clientMessageId: parsed.data.clientMessageId,
            text: parsed.data.text ?? "",
            ...(parsed.data.voice
              ? { voiceUrl: parsed.data.voice.secureUrl, voicePublicId: parsed.data.voice.publicId }
              : {})
          });
          message = createdMessage.toObject();
          created = true;
        } catch (error) {
          if (!isDuplicateKeyError(error)) throw error;
          message = await PublicMessageModel.findOne({
            senderId: request.auth.userId,
            clientMessageId: parsed.data.clientMessageId
          }).lean();
          if (!message) throw error;
        }
      }

      const sender = await UserModel.findById(request.auth.userId).select("username displayName").lean();
      if (!sender || !message) {
        response.status(401).json({
          success: false,
          error: { code: "UNAUTHENTICATED", message: "Sign in to continue." }
        });
        return;
      }
      const result = publicMessageSchema.parse(toPublicMessage(message, sender));
      const [engagement, delivery] = await Promise.allSettled([
        recordDailyEngagement(request.auth.userId),
        redisClient.publish("events:public-chat", JSON.stringify({ type: "public_message", data: result }))
      ]);
      if (engagement.status === "rejected") {
        logger.error(
          { err: engagement.reason, messageId: result.id },
          "Public message was saved but engagement tracking failed"
        );
      }
      if (delivery.status === "rejected") {
        logger.error(
          { err: delivery.reason, messageId: result.id },
          "Public message was saved but realtime delivery failed"
        );
      }
      response.status(created ? 201 : 200).json({ success: true, data: result });
    }
  );

  app.get("/api/v1/conversations", requireSession, async (request, response) => {
    if (mongoose.connection.readyState !== 1 || !request.auth) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Chat service is unavailable." }
      });
      return;
    }
    const hiddenIds = await getBlockedUserIds(request.auth.userId);
    const conversations = await ConversationModel.find({
      $and: [{ members: request.auth.userId }, { members: { $nin: hiddenIds } }]
    })
      .sort({ updatedAt: -1 })
      .lean();
    const partnerIds = conversations
      .flatMap((conversation) => conversation.members.map(String))
      .filter((memberId) => memberId !== request.auth?.userId);
    const partners = await UserModel.find({ _id: { $in: partnerIds } }).select("username displayName").lean();
    const partnerById = new Map(partners.map((partner) => [String(partner._id), partner]));
    response.json({
      success: true,
      data: conversations.map((conversation) => {
        const partnerId = conversation.members.map(String).find((memberId) => memberId !== request.auth?.userId);
        const partner = partnerId ? partnerById.get(partnerId) : undefined;
        return {
          id: String(conversation._id),
          updatedAt: conversation.updatedAt.toISOString(),
          partner: partnerId && partner
            ? {
                id: partnerId,
                username: partner.username ?? `member-${partnerId.slice(-8)}`,
                displayName: partner.displayName
              }
            : null
        };
      })
    });
  });

  app.post(
    "/api/v1/conversations",
    requireSameOrigin,
    requireSession,
    requireCsrf,
    async (request, response) => {
      const parsed = createConversationRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        response.status(400).json({
          success: false,
          error: { code: "INVALID_REQUEST", message: "Enter a valid email address." }
        });
        return;
      }
      if (!redisClient?.isReady || mongoose.connection.readyState !== 1 || !request.auth) {
        response.status(503).json({
          success: false,
          error: { code: "SERVICE_UNAVAILABLE", message: "Chat service is unavailable." }
        });
        return;
      }

      const partnerQuery = "userId" in parsed.data
        ? UserModel.findById(parsed.data.userId)
        : UserModel.findOne({ email: parsed.data.email });
      const [partner, creator] = await Promise.all([
        partnerQuery.select("username displayName"),
        UserModel.findById(request.auth.userId).select("username displayName").lean()
      ]);
      if (!partner) {
        response.status(404).json({
          success: false,
          error: { code: "USER_NOT_FOUND", message: "No account was found for that email." }
        });
        return;
      }
      if (!creator) {
        response.status(401).json({
          success: false,
          error: { code: "UNAUTHENTICATED", message: "Sign in to continue." }
        });
        return;
      }
      if (String(partner._id) === request.auth.userId) {
        response.status(400).json({
          success: false,
          error: { code: "INVALID_CONVERSATION", message: "You cannot start a conversation with yourself." }
        });
        return;
      }
      if (await areUsersBlocked(request.auth.userId, String(partner._id))) {
        response.status(403).json({
          success: false,
          error: { code: "USER_BLOCKED", message: "This conversation is unavailable." }
        });
        return;
      }

      const members = [request.auth.userId, String(partner._id)].sort();
      const directKey = members.join(":");
      let conversation = await ConversationModel.findOne({ directKey });
      let created = false;
      if (!conversation) {
        try {
          conversation = await ConversationModel.create({ members, directKey });
          created = true;
        } catch (error) {
          if (!isDuplicateKeyError(error)) throw error;
          conversation = await ConversationModel.findOne({ directKey });
          if (!conversation) throw error;
        }
      }

      const data = {
        id: String(conversation._id),
        updatedAt: conversation.updatedAt.toISOString(),
        partner: {
          id: String(partner._id),
          username: partner.username ?? `member-${String(partner._id).slice(-8)}`,
          displayName: partner.displayName
        }
      };
      if (created) {
        await redisClient.publish(
          `events:user:${String(partner._id)}`,
          JSON.stringify({
            type: "conversation",
            data: {
              id: data.id,
              updatedAt: data.updatedAt,
              partner: {
                id: request.auth.userId,
                username: creator.username ?? `member-${request.auth.userId.slice(-8)}`,
                displayName: creator.displayName
              }
            }
          })
        );
      }
      response.status(created ? 201 : 200).json({
        success: true,
        data
      });
    }
  );

  app.get("/api/v1/conversations/:conversationId/messages", requireSession, async (request, response) => {
    const conversationId = request.params.conversationId;
    if (!mongoose.isValidObjectId(conversationId) || !request.auth) {
      response.status(404).json({
        success: false,
        error: { code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." }
      });
      return;
    }
    if (mongoose.connection.readyState !== 1) {
      response.status(503).json({
        success: false,
        error: { code: "SERVICE_UNAVAILABLE", message: "Chat service is unavailable." }
      });
      return;
    }
    const conversation = await ConversationModel.findOne({
      _id: conversationId,
      members: request.auth.userId
    }).select("_id members");
    if (!conversation) {
      response.status(404).json({
        success: false,
        error: { code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." }
      });
      return;
    }
    const partnerId = conversation.members.map(String).find((memberId) => memberId !== request.auth?.userId);
    if (partnerId && await areUsersBlocked(request.auth.userId, partnerId)) {
      response.status(404).json({
        success: false,
        error: { code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." }
      });
      return;
    }

    const limitRaw = typeof request.query.limit === "string" ? request.query.limit : "50";
    const limit = Number(limitRaw);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_LIMIT", message: "Message limit must be between 1 and 100." }
      });
      return;
    }
    const conversationObjectId = new mongoose.Types.ObjectId(conversationId);
    let messages;
    if (typeof request.query.before === "string") {
      const before = new Date(request.query.before);
      if (Number.isNaN(before.getTime())) {
        response.status(400).json({
          success: false,
          error: { code: "INVALID_CURSOR", message: "Message cursor is invalid." }
        });
        return;
      }
      messages = await MessageModel.find({ conversationId: conversationObjectId, createdAt: { $lt: before } })
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit)
        .lean();
    } else {
      messages = await MessageModel.find({ conversationId: conversationObjectId })
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit)
        .lean();
    }
    response.json({ success: true, data: messages.reverse().map(toMessage) });
  });

  app.post(
    "/api/v1/conversations/:conversationId/messages",
    requireSameOrigin,
    requireSession,
    requireCsrf,
    async (request, response) => {
      const conversationId = request.params.conversationId;
      const parsed = sendMessageRequestSchema.safeParse(request.body);
      if (!parsed.success || !mongoose.isValidObjectId(conversationId) || !request.auth) {
        response.status(400).json({
          success: false,
          error: { code: "INVALID_REQUEST", message: "Message details are invalid." }
        });
        return;
      }
      if (parsed.data.voice && !cloudinaryConfigured(config)) {
        response.status(503).json({
          success: false,
          error: { code: "MEDIA_NOT_CONFIGURED", message: "Voice messages are not configured yet." }
        });
        return;
      }
      if (
        parsed.data.voice &&
        !isOwnedCloudinaryAsset(
          config,
          request.auth.userId,
          "voice-message",
          parsed.data.voice.resourceType,
          parsed.data.voice.publicId,
          parsed.data.voice.secureUrl
        )
      ) {
        response.status(400).json({
          success: false,
          error: { code: "INVALID_VOICE_MESSAGE", message: "That audio was not uploaded for voice messages." }
        });
        return;
      }
      if (mongoose.connection.readyState !== 1 || !redisClient?.isReady) {
        response.status(503).json({
          success: false,
          error: { code: "SERVICE_UNAVAILABLE", message: "Chat service is unavailable." }
        });
        return;
      }

      const conversation = await ConversationModel.findOne({
        _id: conversationId,
        members: request.auth.userId
      }).lean();
      if (!conversation) {
        response.status(404).json({
          success: false,
          error: { code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." }
        });
        return;
      }
      const partnerId = conversation.members.map(String).find((memberId) => memberId !== request.auth?.userId);
      if (partnerId && await areUsersBlocked(request.auth.userId, partnerId)) {
        response.status(404).json({
          success: false,
          error: { code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." }
        });
        return;
      }

      let message = await MessageModel.findOne({
        senderId: request.auth.userId,
        conversationId,
        clientMessageId: parsed.data.clientMessageId
      });
      let created = false;
      if (!message) {
        try {
          message = await MessageModel.create({
            conversationId,
            senderId: request.auth.userId,
            clientMessageId: parsed.data.clientMessageId,
            text: parsed.data.text ?? "",
            ...(parsed.data.voice
              ? { voiceUrl: parsed.data.voice.secureUrl, voicePublicId: parsed.data.voice.publicId }
              : {})
          });
          created = true;
        } catch (error) {
          if (!isDuplicateKeyError(error)) throw error;
          message = await MessageModel.findOne({
            senderId: request.auth.userId,
            conversationId,
            clientMessageId: parsed.data.clientMessageId
          });
          if (!message) throw error;
        }
      }

      const result = toMessage(message);
      const event = JSON.stringify({ type: "message", data: result });
      const [engagement, conversationUpdate, delivery] = await Promise.allSettled([
        recordDailyEngagement(request.auth.userId),
        ConversationModel.updateOne({ _id: conversationId }, { $set: { lastMessageAt: message.createdAt } }),
        Promise.all(conversation.members.map((memberId) => redisClient.publish(`events:user:${String(memberId)}`, event)))
      ]);
      if (engagement.status === "rejected") {
        logger.error(
          { err: engagement.reason, messageId: result.id },
          "Direct message was saved but engagement tracking failed"
        );
      }
      if (conversationUpdate.status === "rejected") {
        logger.error(
          { err: conversationUpdate.reason, messageId: result.id },
          "Direct message was saved but conversation metadata update failed"
        );
      }
      if (delivery.status === "rejected") {
        logger.error(
          { err: delivery.reason, messageId: result.id },
          "Direct message was saved but realtime delivery failed"
        );
      }
      response.status(201).json({ success: true, data: result });
    }
  );

  app.get("/api/v1/events", requireSession, async (request, response) => {
    if (!redisClient?.isReady || !request.auth) {
      response.status(503).end();
      return;
    }
    const subscriber = redisClient.duplicate();
    await subscriber.connect();
    const userId = request.auth.userId;
    const userChannel = `events:user:${userId}`;
    const publicChannel = "events:public-chat";
    const profileChannel = "events:profiles";
    const statusChannel = "events:statuses";
    const presenceChannel = "events:presence";
    const connectionId = randomBytes(16).toString("hex");
    let closed = false;
    let presenceRegistered = false;
    const keepAlive = setInterval(() => {
      if (!closed) response.write(": keep-alive\n\n");
    }, 20_000);

    response.status(200).set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no"
    });
    response.flushHeaders();
    response.write("event: ready\ndata: {}\n\n");
    await subscriber.subscribe(userChannel, (message) => {
      if (!closed) response.write(`data: ${message}\n\n`);
    });
    await subscriber.subscribe(publicChannel, async (message) => {
      if (closed) return;
      try {
        const parsed = publicMessageEventSchema.safeParse(JSON.parse(message));
        if (!parsed.success) {
          logger.warn("Ignoring malformed public chat event");
          return;
        }
        if (await areUsersBlocked(userId, parsed.data.data.senderId)) return;
        response.write(`data: ${message}\n\n`);
      } catch (error) {
        logger.error({ err: error }, "Public chat event delivery failed");
      }
    });
    await subscriber.subscribe(profileChannel, async (message) => {
      if (closed) return;
      try {
        const parsed = publicProfileEventSchema.safeParse(JSON.parse(message));
        if (!parsed.success) {
          logger.warn("Ignoring malformed profile update event");
          return;
        }
        if (await areUsersBlocked(userId, parsed.data.data.id)) return;
        response.write(`data: ${message}\n\n`);
      } catch (error) {
        logger.error({ err: error }, "Profile update event delivery failed");
      }
    });
    await subscriber.subscribe(statusChannel, async (message) => {
      if (closed) return;
      try {
        const parsed = publicStatusEventSchema.safeParse(JSON.parse(message));
        if (!parsed.success) {
          logger.warn("Ignoring malformed public status event");
          return;
        }
        if (await areUsersBlocked(userId, parsed.data.data.author.id)) return;
        response.write(`data: ${message}\n\n`);
      } catch (error) {
        logger.error({ err: error }, "Public status event delivery failed");
      }
    });
    await subscriber.subscribe(presenceChannel, async (message) => {
      if (closed) return;
      try {
        const parsed = presenceEventSchema.safeParse(JSON.parse(message));
        if (!parsed.success) {
          logger.warn("Ignoring malformed presence event");
          return;
        }
        const presence = parsed.data.data;
        if (presence.userId === userId || await areUsersBlocked(userId, presence.userId)) return;
        response.write(`data: ${message}\n\n`);
      } catch (error) {
        logger.error({ err: error }, "Presence event delivery failed");
      }
    });

    const publishPresenceChange = async (online: boolean) => {
      const event = presenceEventSchema.parse({ type: "presence", data: { userId, online } });
      await redisClient.publish(presenceChannel, JSON.stringify(event));
    };
    try {
      const becameOnline = await connectPresence(redisClient, userId, connectionId);
      presenceRegistered = true;
      if (becameOnline) await publishPresenceChange(true);
    } catch (error) {
      logger.error({ err: error, userId }, "Could not register realtime presence");
    }
    const presenceHeartbeat = setInterval(() => {
      if (!closed && presenceRegistered) {
        void refreshPresence(redisClient, userId, connectionId).catch((error: unknown) =>
          logger.error({ err: error, userId }, "Could not refresh realtime presence")
        );
      }
    }, presenceHeartbeatMilliseconds);

    request.on("close", () => {
      closed = true;
      clearInterval(keepAlive);
      clearInterval(presenceHeartbeat);
      void subscriber
        .unsubscribe([userChannel, publicChannel, profileChannel, statusChannel, presenceChannel])
        .then(() => subscriber.quit())
        .catch((error: unknown) => logger.error({ err: error }, "SSE subscriber cleanup failed"));
      if (presenceRegistered) {
        void disconnectPresence(redisClient, userId, connectionId)
          .then(async (wentOffline) => {
            if (wentOffline) await publishPresenceChange(false);
          })
          .catch((error: unknown) => logger.error({ err: error, userId }, "Could not clear realtime presence"));
      }
    });
  });

  app.post(
    "/api/v1/calls/invite",
    requireSameOrigin,
    requireSession,
    requireCsrf,
    async (request, response) => {
      const parsed = callInviteRequestSchema.safeParse(request.body);
      if (!parsed.success || !request.auth) {
        response.status(400).json({
          success: false,
          error: { code: "INVALID_REQUEST", message: "Call details are invalid." }
        });
        return;
      }
      if (mongoose.connection.readyState !== 1 || !redisClient?.isReady) {
        response.status(503).json({
          success: false,
          error: { code: "SERVICE_UNAVAILABLE", message: "Call service is unavailable." }
        });
        return;
      }
      const conversation = await ConversationModel.findOne({
        _id: parsed.data.conversationId,
        members: request.auth.userId
      }).lean();
      if (!conversation) {
        response.status(404).json({
          success: false,
          error: { code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." }
        });
        return;
      }
      const partnerId = conversation.members.map(String).find((memberId) => memberId !== request.auth?.userId);
      if (partnerId && await areUsersBlocked(request.auth.userId, partnerId)) {
        response.status(404).json({
          success: false,
          error: { code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." }
        });
        return;
      }
      const recipientId = conversation.members.map(String).find((memberId) => memberId !== request.auth?.userId);
      const inviter = await UserModel.findById(request.auth.userId).select("username displayName").lean();
      if (!recipientId || !inviter) {
        response.status(404).json({
          success: false,
          error: { code: "USER_NOT_FOUND", message: "Call participant not found." }
        });
        return;
      }
      await redisClient.publish(
        `events:user:${recipientId}`,
        JSON.stringify({
          type: "call_invite",
          data: {
            conversationId: parsed.data.conversationId,
            kind: parsed.data.kind,
            from: {
              id: request.auth.userId,
              username: inviter.username ?? `member-${request.auth.userId.slice(-8)}`,
              displayName: inviter.displayName
            }
          }
        })
      );
      response.status(202).json({ success: true, data: { invited: true } });
    }
  );

  app.post(
    "/api/v1/calls/token",
    requireSameOrigin,
    requireSession,
    requireCsrf,
    async (request, response) => {
      const parsed = callTokenRequestSchema.safeParse(request.body);
      if (!parsed.success || !request.auth) {
        response.status(400).json({
          success: false,
          error: { code: "INVALID_REQUEST", message: "Call details are invalid." }
        });
        return;
      }
      if (
        !config.LIVEKIT_URL ||
        !config.LIVEKIT_API_KEY ||
        !config.LIVEKIT_API_SECRET ||
        mongoose.connection.readyState !== 1
      ) {
        response.status(503).json({
          success: false,
          error: { code: "LIVEKIT_UNAVAILABLE", message: "LiveKit calls are not configured." }
        });
        return;
      }
      const conversation = await ConversationModel.findOne({
        _id: parsed.data.conversationId,
        members: request.auth.userId
      }).select("_id members");
      if (!conversation) {
        response.status(404).json({
          success: false,
          error: { code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." }
        });
        return;
      }
      const partnerId = conversation.members.map(String).find((memberId) => memberId !== request.auth?.userId);
      if (partnerId && await areUsersBlocked(request.auth.userId, partnerId)) {
        response.status(404).json({
          success: false,
          error: { code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." }
        });
        return;
      }
      const user = await UserModel.findById(request.auth.userId).select("displayName").lean();
      if (!user) {
        response.status(401).json({
          success: false,
          error: { code: "UNAUTHENTICATED", message: "Sign in to continue." }
        });
        return;
      }

      const roomName = `conversation-${parsed.data.conversationId}`;
      const token = new AccessToken(config.LIVEKIT_API_KEY, config.LIVEKIT_API_SECRET, {
        identity: request.auth.userId,
        name: user.displayName,
        ttl: "10m"
      });
      token.addGrant({
        roomJoin: true,
        room: roomName,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true
      });
      response.json({
        success: true,
        data: { url: config.LIVEKIT_URL, room: roomName, token: await token.toJwt() }
      });
    }
  );

  app.get("/health/live", (_request, response) => {
    response.status(200).json({ success: true, data: { status: "ok" } });
  });

  app.get("/health/ready", (_request, response) => {
    const services = getServiceStatus();
    const status = services.mongodb === "connected" && services.redis === "connected" ? "ok" : "degraded";
    const result = healthResponseSchema.parse({
      success: true,
      data: { status, services: { api: "ok", ...services } }
    });
    response.status(status === "ok" ? 200 : 503).json(result);
  });

  app.get("/api/v1/openapi.json", (_request, response) => {
    response.json({
      openapi: "3.1.0",
      info: { title: "Realtime Social Chat API", version: "1.0.0" },
      servers: [{ url: "/api/v1" }],
      paths: {
        "/auth/register": { post: { summary: "Create an account" } },
        "/auth/login": { post: { summary: "Create a session" } },
        "/auth/me": { get: { summary: "Get the current user" } },
        "/auth/logout": { post: { summary: "Revoke the current session" } },
        "/users": { get: { summary: "Search public user profiles" } },
        "/users/blocked": { get: { summary: "List blocked users" } },
        "/users/{userId}/block": {
          post: { summary: "Block a user" },
          delete: { summary: "Unblock a user" }
        },
        "/profiles/{username}": { get: { summary: "View a public profile" } },
        "/profiles/me": { patch: { summary: "Edit the current public profile" } },
        "/profiles/me/avatar": { patch: { summary: "Set the current profile image" } },
        "/media/signature": { post: { summary: "Create a scoped Cloudinary upload signature" } },
        "/statuses": {
          get: { summary: "List unexpired public image and video statuses" },
          post: { summary: "Publish a status that expires after 24 hours" }
        },
        "/reports": { post: { summary: "Submit a user report for review" } },
        "/conversations": {
          get: { summary: "List conversations" },
          post: { summary: "Create or find a direct conversation" }
        },
        "/conversations/{conversationId}/messages": {
          get: { summary: "List conversation messages" },
          post: { summary: "Persist a message" }
        },
        "/public-chat/messages": {
          get: { summary: "List public chat messages" },
          post: { summary: "Publish a public chat message" }
        },
        "/public-chat/online-users": { get: { summary: "List currently online public chat members" } },
        "/events": { get: { summary: "Subscribe to authenticated realtime events" } },
        "/calls/invite": { post: { summary: "Invite a conversation member to a call" } },
        "/calls/token": { post: { summary: "Create a LiveKit participant token" } },
        "/health/live": {
          get: {
            summary: "Check whether the API process is alive",
            responses: { "200": { description: "API process is running" } }
          }
        },
        "/health/ready": {
          get: {
            summary: "Check API and dependency readiness",
            responses: {
              "200": { description: "All configured dependencies are connected" },
              "503": { description: "One or more dependencies are unavailable" }
            }
          }
        }
      }
    });
  });

  app.use((_request, response) => {
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "The requested resource was not found." }
    });
  });

  const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
    logger.error({ err: error }, "Unhandled request error");
    if (response.headersSent) return;
    if (
      typeof error === "object" &&
      error !== null &&
      "status" in error &&
      error.status === 400
    ) {
      response.status(400).json({
        success: false,
        error: { code: "INVALID_JSON", message: "Request body must contain valid JSON." }
      });
      return;
    }
    response.status(500).json({
      success: false,
      error: { code: "INTERNAL_SERVER_ERROR", message: "An unexpected error occurred." }
    });
  };
  app.use(errorHandler);

  return app;
}
