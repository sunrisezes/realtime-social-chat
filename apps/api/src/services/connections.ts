import mongoose from "mongoose";
import { createClient, type RedisClientType } from "redis";
import type { AppConfig } from "../config/env.js";
import { createLogger } from "../utils/logger.js";

export type DependencyStatus = "connected" | "not_configured" | "disconnected";
export interface ServiceStatus {
  mongodb: DependencyStatus;
  redis: DependencyStatus;
}

export async function connectServices(config: AppConfig): Promise<{
  getStatus: () => ServiceStatus;
  close: () => Promise<void>;
  redisClient?: RedisClientType | undefined;
}> {
  const logger = createLogger(config);
  let mongodb: DependencyStatus = config.MONGODB_URI ? "disconnected" : "not_configured";
  let redisStatus: DependencyStatus = config.REDIS_URL ? "disconnected" : "not_configured";
  let redisClient: RedisClientType | undefined;

  const close = async () => {
    const shutdowns: Promise<unknown>[] = [];
    if (redisClient?.isOpen) shutdowns.push(redisClient.quit());
    if (mongoose.connection.readyState !== 0) shutdowns.push(mongoose.disconnect());
    await Promise.all(shutdowns);
  };

  try {
    if (config.MONGODB_URI) {
      mongoose.connection.on("disconnected", () => {
        mongodb = "disconnected";
        logger.warn("MongoDB connection lost");
      });
      mongoose.connection.on("connected", () => {
        mongodb = "connected";
      });
      try {
        await mongoose.connect(config.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
        mongodb = "connected";
      } catch (error) {
        mongodb = "disconnected";
        logger.error({ err: error }, "MongoDB connection failed");
      }
    }

    if (config.REDIS_URL) {
      redisClient = createClient({ url: config.REDIS_URL });
      redisClient.on("error", (error) => {
        redisStatus = "disconnected";
        logger.error({ err: error }, "Redis client error");
      });
      redisClient.on("ready", () => {
        redisStatus = "connected";
      });
      redisClient.on("end", () => {
        redisStatus = "disconnected";
      });
      try {
        await redisClient.connect();
        redisStatus = "connected";
      } catch (error) {
        redisStatus = "disconnected";
        logger.error({ err: error }, "Redis connection failed");
      }
    }
  } catch (error) {
    try {
      await close();
    } catch (closeError) {
      logger.error({ err: closeError }, "Service cleanup after startup failure failed");
    }
    throw error;
  }

  return {
    getStatus: () => ({ mongodb, redis: redisStatus }),
    close,
    redisClient
  };
}
