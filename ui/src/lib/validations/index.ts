/**
 * Zod validation schemas for API input validation
 *
 * Usage in API routes:
 * ```typescript
 * import { recordingUpdateSchema } from '@/lib/validations';
 *
 * const body = await request.json();
 * const result = recordingUpdateSchema.safeParse(body);
 * if (!result.success) {
 *   return NextResponse.json({ error: 'Invalid input', details: result.error.flatten() }, { status: 400 });
 * }
 * const data = result.data;
 * ```
 */

import { z } from 'zod';

// === Common Schemas ===

export const uuidSchema = z.string().uuid('Invalid UUID format');

export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
});

export const dateSchema = z.coerce.date();

// null/undefined are matched BEFORE the coercing member: z.coerce.date() turns
// null into new Date(0) (1970-01-01), so "clear the due date" stored the epoch.
export const optionalDateSchema = z.union([
  z.null(),
  z.undefined(),
  z.coerce.date(),
]).optional();

// === Recording Schemas ===

// What the OWNER may change on a recording. Everything else on the row is
// server-owned: storageUrl is what the analysis pipeline downloads (a client
// value reached insightstream's trusted, un-guarded download path — SSRF),
// durationSeconds is what meeting time is billed on (0 meant a free meeting),
// and status/platform/meetingUrl are set by the bot and pipeline. .strict()
// rejects any of them with a 400. projectId must also be one of the caller's
// own projects — the route checks that.
export const recordingUpdateSchema = z.object({
  title: z.string().min(1).max(255).optional(),
  projectId: uuidSchema.optional().nullable(),
}).strict();

export const recordingCreateSchema = z.object({
  title: z.string().min(1).max(255),
  platform: z.enum(['google-meet', 'zoom', 'teams', 'webex', 'other']),
  meetingUrl: z.string().url().optional(),
});

// === Meeting Join Schema ===

export const meetingJoinSchema = z.object({
  meetingUrl: z.string().url('Invalid meeting URL'),
  botName: z.string().min(1).max(100).default('AI Notetaker'),
  recordAudio: z.boolean().default(true),
  recordVideo: z.boolean().default(true),
  transcribe: z.boolean().default(true),
  webhookUrl: z.string().url().optional(),
}).strict();

// === Project Schemas ===

// JSON-compatible schema for Prisma InputJsonValue
const jsonValueSchema: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ])
);

export const projectCreateSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(2000).optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Invalid hex color').optional(),
  icon: z.string().max(50).optional(),
  status: z.enum(['active', 'archived', 'completed']).default('active'),
  settings: jsonValueSchema.optional(),
  stakeholders: z.array(z.string()).optional(),
}).strict();

export const projectUpdateSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(2000).optional().nullable(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Invalid hex color').optional().nullable(),
  icon: z.string().max(50).optional().nullable(),
  status: z.enum(['active', 'archived', 'completed']).optional(),
  settings: jsonValueSchema.optional(),
  stakeholders: z.array(z.string()).optional(),
}).strict();

// === Saved Item Schemas ===

export const savedItemCreateSchema = z.object({
  recordingId: uuidSchema,
  itemType: z.enum(['task', 'insight', 'highlight', 'note', 'question']),
  sourceTaskId: uuidSchema.optional(),
  sourceInsightId: uuidSchema.optional(),
  sourceHighlightId: uuidSchema.optional(),
  organizationId: uuidSchema.optional(),
  projectId: uuidSchema.optional(),
  workstreamId: uuidSchema.optional(),
  userTitle: z.string().max(500).optional(),
  userNotes: z.string().max(5000).optional(),
  userStatus: z.enum(['pending', 'in_progress', 'completed', 'dismissed']).default('pending'),
  userPriority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  userDueDate: optionalDateSchema,
  userAssignees: z.array(z.string()).optional(),
  userTags: z.array(z.string()).optional(),
}).strict();

export const savedItemUpdateSchema = z.object({
  projectId: uuidSchema.optional().nullable(),
  workstreamId: uuidSchema.optional().nullable(),
  userTitle: z.string().max(500).optional(),
  userNotes: z.string().max(5000).optional(),
  userStatus: z.enum(['pending', 'in_progress', 'completed', 'dismissed']).optional(),
  userPriority: z.enum(['low', 'medium', 'high', 'urgent']).optional().nullable(),
  userDueDate: optionalDateSchema,
  userAssignees: z.array(z.string()).optional(),
  userTags: z.array(z.string()).optional(),
}).strict();

// === Tag Schemas ===

// Tag.name is VarChar(100), Tag.color VarChar(20) and the FKs are uuid columns:
// a value outside those reached Postgres and came back as a 500. An empty
// string FK in particular slipped past assertOwnsRefs (which treats it as
// "not supplied") and was then written as-is.
const tagFields = {
  name: z.string().trim().min(1, 'Name is required').max(100),
  color: z.string().max(20).optional().nullable(),
  scope: z.enum(['global', 'project', 'personal']).optional(),
};

export const tagCreateSchema = z.object({
  ...tagFields,
  organizationId: uuidSchema.optional().nullable(),
  projectId: uuidSchema.optional().nullable(),
}).strict();

export const tagPatchSchema = z.object({
  name: tagFields.name.optional(),
  color: tagFields.color,
  scope: tagFields.scope,
}).strict();

export const tagUpdateSchema = tagPatchSchema.extend({
  projectId: uuidSchema.optional().nullable(),
}).strict();

// === Task Schemas ===

export const taskCreateSchema = z.object({
  title: z.string().min(1).max(500),
  description: z.string().max(5000).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  status: z.enum(['pending', 'in_progress', 'completed', 'cancelled']).default('pending'),
  dueDate: optionalDateSchema,
  assignees: z.array(z.string()).optional(),
  recordingId: uuidSchema.optional(),
  analysisId: uuidSchema.optional(),
}).strict();

export const taskUpdateSchema = z.object({
  title: z.string().min(1).max(500).optional(),
  description: z.string().max(5000).optional().nullable(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  status: z.enum(['pending', 'in_progress', 'completed', 'cancelled']).optional(),
  dueDate: optionalDateSchema,
  assignees: z.array(z.string()).optional(),
}).strict();

// === Bot Logs Query Schema ===

export const botLogsQuerySchema = z.object({
  recordingId: uuidSchema.optional(),
  correlationId: z.string().optional(),
  level: z.enum(['debug', 'info', 'warn', 'error']).optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(50),
});

// === Analytics Query Schema ===

export const analyticsQuerySchema = z.object({
  startDate: dateSchema.optional(),
  endDate: dateSchema.optional(),
  groupBy: z.enum(['day', 'week', 'month']).default('day'),
});

// === Webhook Schemas ===

export const webhookRecordingSchema = z.object({
  event: z.enum(['recording.started', 'recording.completed', 'recording.failed', 'bot.joined', 'bot.left']),
  recordingId: uuidSchema,
  timestamp: z.string().datetime(),
  data: z.record(z.string(), z.unknown()).optional(),
}).strict();

// === Agent Schemas ===

export const agentCreateSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(1000).optional(),
  type: z.string().min(1).max(50),
  prompt: z.string().min(1).max(10000),
  icon: z.string().max(50).optional(),
  configuration: z.record(z.string(), z.unknown()).optional(),
}).strict();

export const agentUpdateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().max(1000).optional().nullable(),
  type: z.string().min(1).max(50).optional(),
  prompt: z.string().min(1).max(10000).optional(),
  icon: z.string().max(50).optional().nullable(),
  configuration: z.record(z.string(), z.unknown()).optional(),
}).strict();

// === Upload Schemas ===

export const uploadRecordingSchema = z.object({
  title: z.string().min(1).max(255),
  filename: z.string().min(1).max(255),
  contentType: z.string().regex(/^(video|audio)\//, 'Must be video or audio file'),
  fileSize: z.number().int().positive().max(10 * 1024 * 1024 * 1024), // 10GB max
}).strict();

// === Bulk Operations ===

export const bulkAssignSchema = z.object({
  itemIds: z.array(uuidSchema).min(1).max(100),
  projectId: uuidSchema.optional().nullable(),
  workstreamId: uuidSchema.optional().nullable(),
  status: z.enum(['pending', 'in_progress', 'completed', 'dismissed']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
}).strict();

// === Helper function for validation ===

export function validateBody<T extends z.ZodType>(
  schema: T,
  body: unknown
): { success: true; data: z.infer<T> } | { success: false; error: z.ZodError } {
  const result = schema.safeParse(body);
  if (result.success) {
    return { success: true, data: result.data };
  }
  return { success: false, error: result.error };
}

export function validateQuery<T extends z.ZodType>(
  schema: T,
  params: URLSearchParams
): { success: true; data: z.infer<T> } | { success: false; error: z.ZodError } {
  const obj: Record<string, string> = {};
  params.forEach((value, key) => {
    obj[key] = value;
  });
  return validateBody(schema, obj);
}

// Export types
export type RecordingUpdate = z.infer<typeof recordingUpdateSchema>;
export type RecordingCreate = z.infer<typeof recordingCreateSchema>;
export type MeetingJoin = z.infer<typeof meetingJoinSchema>;
export type ProjectCreate = z.infer<typeof projectCreateSchema>;
export type ProjectUpdate = z.infer<typeof projectUpdateSchema>;
export type SavedItemCreate = z.infer<typeof savedItemCreateSchema>;
export type SavedItemUpdate = z.infer<typeof savedItemUpdateSchema>;
export type TaskCreate = z.infer<typeof taskCreateSchema>;
export type TaskUpdate = z.infer<typeof taskUpdateSchema>;
export type BotLogsQuery = z.infer<typeof botLogsQuerySchema>;
export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;
export type WebhookRecording = z.infer<typeof webhookRecordingSchema>;
export type AgentCreate = z.infer<typeof agentCreateSchema>;
export type AgentUpdate = z.infer<typeof agentUpdateSchema>;
export type UploadRecording = z.infer<typeof uploadRecordingSchema>;
export type BulkAssign = z.infer<typeof bulkAssignSchema>;
