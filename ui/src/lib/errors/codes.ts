/**
 * Centralized Error Codes
 *
 * Error Code Numbering Scheme:
 * - E1xxx: Validation errors (input format, missing fields, type mismatches)
 * - E2xxx: Authentication/Authorization errors
 * - E3xxx: Resource errors (not found, conflicts, domain-specific)
 *   - E31xx: Recording-specific
 *   - E32xx: Task-specific
 *   - E33xx: Project-specific
 *   - E34xx: Analysis-specific
 *   - E35xx: Meeting/Bot-specific
 *   - E36xx: Agent-specific
 *   - E37xx: Calendar-specific
 * - E4xxx: Logic/Business rule errors
 * - E5xxx: Server/Infrastructure errors
 */

export const ErrorCodes = {
  // ============================================
  // E1xxx: Validation Errors
  // ============================================
  E1001: { code: 'E1001', message: 'Invalid input format', status: 400 },
  E1002: { code: 'E1002', message: 'Required field missing', status: 400 },
  E1003: { code: 'E1003', message: 'Invalid UUID format', status: 400 },
  E1004: { code: 'E1004', message: 'Invalid date format', status: 400 },
  E1005: { code: 'E1005', message: 'Value out of range', status: 400 },
  E1006: { code: 'E1006', message: 'Invalid email format', status: 400 },
  E1007: { code: 'E1007', message: 'Invalid URL format', status: 400 },
  E1008: { code: 'E1008', message: 'String too long', status: 400 },
  E1009: { code: 'E1009', message: 'String too short', status: 400 },
  E1010: { code: 'E1010', message: 'Invalid enum value', status: 400 },
  E1011: { code: 'E1011', message: 'Array too long', status: 400 },
  E1012: { code: 'E1012', message: 'Array too short', status: 400 },
  E1013: { code: 'E1013', message: 'Invalid JSON format', status: 400 },
  E1014: { code: 'E1014', message: 'Invalid file type', status: 400 },
  E1015: { code: 'E1015', message: 'File too large', status: 400 },
  E1016: { code: 'E1016', message: 'Invalid query parameter', status: 400 },
  E1017: { code: 'E1017', message: 'Missing query parameter', status: 400 },
  E1018: { code: 'E1018', message: 'Invalid pagination parameters', status: 400 },

  // ============================================
  // E2xxx: Authentication/Authorization Errors
  // ============================================
  E2001: { code: 'E2001', message: 'Authentication required', status: 401 },
  E2002: { code: 'E2002', message: 'Invalid credentials', status: 401 },
  E2003: { code: 'E2003', message: 'Session expired', status: 401 },
  E2004: { code: 'E2004', message: 'Invalid token', status: 401 },
  E2005: { code: 'E2005', message: 'Token expired', status: 401 },
  E2006: { code: 'E2006', message: 'Access denied', status: 403 },
  E2007: { code: 'E2007', message: 'Insufficient permissions', status: 403 },
  E2008: { code: 'E2008', message: 'Account disabled', status: 403 },
  E2009: { code: 'E2009', message: 'Rate limit exceeded', status: 429 },
  E2010: { code: 'E2010', message: 'OAuth authentication failed', status: 401 },
  E2011: { code: 'E2011', message: 'Calendar provider not connected', status: 401 },

  // ============================================
  // E3xxx: Resource Errors (Generic)
  // ============================================
  E3001: { code: 'E3001', message: 'Resource not found', status: 404 },
  E3002: { code: 'E3002', message: 'Resource already exists', status: 409 },
  E3003: { code: 'E3003', message: 'Resource conflict', status: 409 },
  E3004: { code: 'E3004', message: 'Resource locked', status: 423 },
  E3005: { code: 'E3005', message: 'Resource deleted', status: 410 },
  E3006: { code: 'E3006', message: 'Duplicate entry', status: 409 },

  // ============================================
  // E31xx: Recording-specific Errors
  // ============================================
  E3101: { code: 'E3101', message: 'Recording not found', status: 404 },
  E3102: { code: 'E3102', message: 'Recording upload failed', status: 500 },
  E3103: { code: 'E3103', message: 'Recording processing in progress', status: 409 },
  E3104: { code: 'E3104', message: 'Recording already processed', status: 409 },
  E3105: { code: 'E3105', message: 'Recording URL expired', status: 410 },
  E3106: { code: 'E3106', message: 'Invalid recording format', status: 400 },
  E3107: { code: 'E3107', message: 'Recording transcription failed', status: 500 },
  E3108: { code: 'E3108', message: 'Recording storage limit exceeded', status: 507 },
  E3109: { code: 'E3109', message: 'Recording duration too long', status: 400 },
  E3110: { code: 'E3110', message: 'Recording file corrupted', status: 400 },

  // ============================================
  // E32xx: Task-specific Errors
  // ============================================
  E3201: { code: 'E3201', message: 'Task not found', status: 404 },
  E3202: { code: 'E3202', message: 'Task already completed', status: 409 },
  E3203: { code: 'E3203', message: 'Task assignment failed', status: 500 },
  E3204: { code: 'E3204', message: 'Invalid task status transition', status: 400 },
  E3205: { code: 'E3205', message: 'Task deadline passed', status: 400 },
  E3206: { code: 'E3206', message: 'Task has dependencies', status: 409 },
  E3207: { code: 'E3207', message: 'Circular task dependency detected', status: 400 },

  // ============================================
  // E33xx: Project-specific Errors
  // ============================================
  E3301: { code: 'E3301', message: 'Project not found', status: 404 },
  E3302: { code: 'E3302', message: 'Project already archived', status: 409 },
  E3303: { code: 'E3303', message: 'Project has active recordings', status: 409 },
  E3304: { code: 'E3304', message: 'Project name already exists', status: 409 },
  E3305: { code: 'E3305', message: 'Maximum projects limit reached', status: 403 },

  // ============================================
  // E34xx: Analysis-specific Errors
  // ============================================
  E3401: { code: 'E3401', message: 'Analysis not found', status: 404 },
  E3402: { code: 'E3402', message: 'Analysis already running', status: 409 },
  E3403: { code: 'E3403', message: 'Analysis failed', status: 500 },
  E3404: { code: 'E3404', message: 'Analysis step not found', status: 404 },
  E3405: { code: 'E3405', message: 'Invalid analysis configuration', status: 400 },
  E3406: { code: 'E3406', message: 'Analysis quota exceeded', status: 429 },
  E3407: { code: 'E3407', message: 'Analysis requires transcription', status: 400 },

  // ============================================
  // E35xx: Meeting/Bot-specific Errors
  // ============================================
  E3501: { code: 'E3501', message: 'Meeting not found', status: 404 },
  E3502: { code: 'E3502', message: 'Bot failed to join meeting', status: 500 },
  E3503: { code: 'E3503', message: 'Bot already in meeting', status: 409 },
  E3504: { code: 'E3504', message: 'Meeting already ended', status: 410 },
  E3505: { code: 'E3505', message: 'Invalid meeting URL', status: 400 },
  E3506: { code: 'E3506', message: 'Meeting platform not supported', status: 400 },
  E3507: { code: 'E3507', message: 'Bot was removed from meeting', status: 410 },
  E3508: { code: 'E3508', message: 'Meeting requires password', status: 401 },
  E3509: { code: 'E3509', message: 'Meeting is full', status: 409 },
  E3510: { code: 'E3510', message: 'Waiting room timeout', status: 408 },
  E3511: { code: 'E3511', message: 'Cannot schedule bot for past meeting', status: 400 },

  // ============================================
  // E36xx: Agent-specific Errors
  // ============================================
  E3601: { code: 'E3601', message: 'Agent not found', status: 404 },
  E3602: { code: 'E3602', message: 'Agent execution failed', status: 500 },
  E3603: { code: 'E3603', message: 'Agent timeout', status: 408 },
  E3604: { code: 'E3604', message: 'Agent configuration invalid', status: 400 },
  E3605: { code: 'E3605', message: 'Agent already running', status: 409 },
  E3606: { code: 'E3606', message: 'MCP server connection failed', status: 503 },
  // Auto-run rules and outbox drafts (specs/001-agent-autorun-outbox). The
  // contract names them RULE_LIMIT_REACHED / OUTBOX_DRAFT_LOCKED; see
  // lib/agents/autorun/limits.ts AUTORUN_ERROR_REASONS for that mapping.
  E3607: { code: 'E3607', message: 'Auto-run rule limit reached', status: 409 },
  E3608: { code: 'E3608', message: 'This draft is being sent and can no longer be edited', status: 409 },

  // ============================================
  // E37xx: Calendar-specific Errors
  // ============================================
  E3701: { code: 'E3701', message: 'Calendar event not found', status: 404 },
  E3702: { code: 'E3702', message: 'Calendar sync failed', status: 500 },
  E3703: { code: 'E3703', message: 'Calendar provider error', status: 502 },
  E3704: { code: 'E3704', message: 'Calendar access revoked', status: 401 },
  E3705: { code: 'E3705', message: 'Invalid calendar ID', status: 400 },

  // ============================================
  // E38xx: Tag-specific Errors
  // ============================================
  E3801: { code: 'E3801', message: 'Tag not found', status: 404 },
  E3802: { code: 'E3802', message: 'Tag name already exists', status: 409 },
  E3803: { code: 'E3803', message: 'Maximum tags limit reached', status: 403 },

  // ============================================
  // E39xx: Saved Item-specific Errors
  // ============================================
  E3901: { code: 'E3901', message: 'Saved item not found', status: 404 },
  E3902: { code: 'E3902', message: 'Invalid saved item type', status: 400 },
  E3903: { code: 'E3903', message: 'Classification failed', status: 500 },

  // ============================================
  // E4xxx: Logic/Business Rule Errors
  // ============================================
  E4001: { code: 'E4001', message: 'Operation not allowed', status: 400 },
  E4002: { code: 'E4002', message: 'Invalid state transition', status: 400 },
  E4003: { code: 'E4003', message: 'Precondition failed', status: 412 },
  E4004: { code: 'E4004', message: 'Dependency not satisfied', status: 400 },
  E4005: { code: 'E4005', message: 'Operation timed out', status: 408 },
  E4006: { code: 'E4006', message: 'Concurrent modification detected', status: 409 },
  E4007: { code: 'E4007', message: 'Feature not available', status: 403 },
  E4008: { code: 'E4008', message: 'Quota exceeded', status: 429 },
  E4009: { code: 'E4009', message: 'Invalid operation sequence', status: 400 },

  // ============================================
  // E5xxx: Server/Infrastructure Errors
  // ============================================
  E5001: { code: 'E5001', message: 'Internal server error', status: 500 },
  E5002: { code: 'E5002', message: 'Database error', status: 500 },
  E5003: { code: 'E5003', message: 'External service unavailable', status: 503 },
  E5004: { code: 'E5004', message: 'Storage service error', status: 503 },
  E5005: { code: 'E5005', message: 'AI service error', status: 503 },
  E5006: { code: 'E5006', message: 'Queue service error', status: 503 },
  E5007: { code: 'E5007', message: 'Configuration error', status: 500 },
  E5008: { code: 'E5008', message: 'Service temporarily unavailable', status: 503 },
  E5009: { code: 'E5009', message: 'Request timeout', status: 504 },
  E5010: { code: 'E5010', message: 'Webhook delivery failed', status: 502 },
} as const;

// Type for error code keys
export type ErrorCode = keyof typeof ErrorCodes;

// Type for individual error definition
export type ErrorDefinition = (typeof ErrorCodes)[ErrorCode];

// Helper to get error by code
export function getError(code: ErrorCode): ErrorDefinition {
  return ErrorCodes[code];
}

// Helper to check if a string is a valid error code
export function isValidErrorCode(code: string): code is ErrorCode {
  return code in ErrorCodes;
}
