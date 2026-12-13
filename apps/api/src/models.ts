import mongoose, { Schema } from "mongoose";

export interface UserRecord {
  email: string;
  username?: string;
  displayName: string;
  about?: string;
  avatarUrl?: string;
  engagementStreak?: number;
  lastEngagementDate?: string;
  passwordHash: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConversationRecord {
  members: mongoose.Types.ObjectId[];
  directKey: string;
  lastMessageAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface MessageRecord {
  conversationId: mongoose.Types.ObjectId;
  senderId: mongoose.Types.ObjectId;
  clientMessageId: string;
  text: string;
  voiceUrl?: string;
  voicePublicId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicMessageRecord {
  senderId: mongoose.Types.ObjectId;
  clientMessageId: string;
  text: string;
  voiceUrl?: string;
  voicePublicId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicStatusRecord {
  authorId: mongoose.Types.ObjectId;
  resourceType: "image" | "video";
  publicId: string;
  mediaUrl: string;
  caption: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserBlockRecord {
  blockerId: mongoose.Types.ObjectId;
  blockedId: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserReportRecord {
  reporterId: mongoose.Types.ObjectId;
  targetUserId: mongoose.Types.ObjectId;
  reason: "harassment" | "spam" | "impersonation" | "inappropriate_content" | "other";
  details?: string;
  status: "pending" | "reviewed" | "dismissed" | "actioned";
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserRecord>(
  {
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254, unique: true },
    username: { type: String, lowercase: true, trim: true, minlength: 3, maxlength: 24, unique: true, sparse: true },
    displayName: { type: String, required: true, trim: true, maxlength: 64 },
    about: { type: String, trim: true, maxlength: 280, default: "" },
    avatarUrl: { type: String, maxlength: 2048 },
    engagementStreak: { type: Number, min: 0, default: 0 },
    lastEngagementDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    passwordHash: { type: String, required: true, select: false }
  },
  { timestamps: true }
);

const conversationSchema = new Schema<ConversationRecord>(
  {
    members: { type: [Schema.Types.ObjectId], required: true },
    directKey: { type: String, required: true, unique: true },
    lastMessageAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);
conversationSchema.index({ members: 1, updatedAt: -1 });

const messageSchema = new Schema<MessageRecord>(
  {
    conversationId: { type: Schema.Types.ObjectId, required: true },
    senderId: { type: Schema.Types.ObjectId, required: true },
    clientMessageId: { type: String, required: true },
    text: { type: String, default: "", maxlength: 4000 },
    voiceUrl: { type: String, maxlength: 2048 },
    voicePublicId: { type: String, maxlength: 200 }
  },
  { timestamps: true }
);
messageSchema.index({ conversationId: 1, createdAt: -1, _id: -1 });
messageSchema.index({ senderId: 1, conversationId: 1, clientMessageId: 1 }, { unique: true });

const publicMessageSchema = new Schema<PublicMessageRecord>(
  {
    senderId: { type: Schema.Types.ObjectId, required: true },
    clientMessageId: { type: String, required: true },
    text: { type: String, default: "", maxlength: 1000 },
    voiceUrl: { type: String, maxlength: 2048 },
    voicePublicId: { type: String, maxlength: 200 }
  },
  { timestamps: true }
);
publicMessageSchema.index({ createdAt: -1, _id: -1 });
publicMessageSchema.index({ senderId: 1, clientMessageId: 1 }, { unique: true });

const publicStatusSchema = new Schema<PublicStatusRecord>(
  {
    authorId: { type: Schema.Types.ObjectId, required: true },
    resourceType: { type: String, enum: ["image", "video"], required: true },
    publicId: { type: String, required: true, maxlength: 200 },
    mediaUrl: { type: String, required: true, maxlength: 2048 },
    caption: { type: String, maxlength: 280, default: "" },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
);
publicStatusSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
publicStatusSchema.index({ authorId: 1, createdAt: -1 });

const userBlockSchema = new Schema<UserBlockRecord>(
  {
    blockerId: { type: Schema.Types.ObjectId, required: true },
    blockedId: { type: Schema.Types.ObjectId, required: true }
  },
  { timestamps: true }
);
userBlockSchema.index({ blockerId: 1, blockedId: 1 }, { unique: true });
userBlockSchema.index({ blockedId: 1, blockerId: 1 });

const userReportSchema = new Schema<UserReportRecord>(
  {
    reporterId: { type: Schema.Types.ObjectId, required: true },
    targetUserId: { type: Schema.Types.ObjectId, required: true },
    reason: {
      type: String,
      enum: ["harassment", "spam", "impersonation", "inappropriate_content", "other"],
      required: true
    },
    details: { type: String, maxlength: 500 },
    status: { type: String, enum: ["pending", "reviewed", "dismissed", "actioned"], default: "pending" }
  },
  { timestamps: true }
);
userReportSchema.index({ status: 1, createdAt: 1 });

export const UserModel = mongoose.models.User
  ? mongoose.model<UserRecord>("User")
  : mongoose.model<UserRecord>("User", userSchema);
export const ConversationModel = mongoose.models.Conversation
  ? mongoose.model<ConversationRecord>("Conversation")
  : mongoose.model<ConversationRecord>("Conversation", conversationSchema);
export const MessageModel = mongoose.models.Message
  ? mongoose.model<MessageRecord>("Message")
  : mongoose.model<MessageRecord>("Message", messageSchema);
export const PublicMessageModel = mongoose.models.PublicMessage
  ? mongoose.model<PublicMessageRecord>("PublicMessage")
  : mongoose.model<PublicMessageRecord>("PublicMessage", publicMessageSchema);
export const PublicStatusModel = mongoose.models.PublicStatus
  ? mongoose.model<PublicStatusRecord>("PublicStatus")
  : mongoose.model<PublicStatusRecord>("PublicStatus", publicStatusSchema);
export const UserBlockModel = mongoose.models.UserBlock
  ? mongoose.model<UserBlockRecord>("UserBlock")
  : mongoose.model<UserBlockRecord>("UserBlock", userBlockSchema);
export const UserReportModel = mongoose.models.UserReport
  ? mongoose.model<UserReportRecord>("UserReport")
  : mongoose.model<UserReportRecord>("UserReport", userReportSchema);
