import { z } from 'zod';
import {
  insertTaskSchema,
  insertStageSchema,
  insertSubStageSchema,
  insertProjectSchema,
  insertOwnerSchema,
  type Task,
  type Stage,
  type SubStage,
  type Project,
  type ProjectSummary,
  type Owner,
  type OwnerSummary,
  type TaskHistoryEntry,
  type TaskAttachment,
  type TaskDependency,
} from './schema';
import { exportQuerySchema, taskExportBundleSchema } from './export';
import { inboxJsonSchema, type InboxReceipt } from './inbox';
import { taskListQuerySchema } from './project-scope';
import { bulkUpdateRequestSchema, type BulkUpdateResult } from './bulk-edit';
import {
  applyGoalPlanSchema,
  updateAiSettingsSchema,
  type AiSettingsResponse,
  type ApplyGoalPlanResult,
  type GoalPlanSuggestion,
} from './goal-plan';
import type { GoalAssessment } from './goal-assessment';
import { polishRequestSchema, type PolishResponse } from './description-polish';

export const api = {
  health: {
    method: 'GET' as const,
    path: '/api/health',
    responses: {
      200: z.object({ ok: z.literal(true) }),
    },
  },
  tasks: {
    list: {
      method: 'GET' as const,
      path: '/api/tasks',
      /** `?projectId=<id>|none` scopes the list; absent returns every task. */
      query: taskListQuerySchema,
      responses: {
        200: z.array(z.custom<Task>()),
        400: z.object({ error: z.string(), status: z.number() }),
      },
    },
    create: {
      method: 'POST' as const,
      path: '/api/tasks',
      input: insertTaskSchema,
      responses: {
        201: z.custom<Task>(),
        400: z.object({ message: z.string() }),
      },
    },
    update: {
      method: 'PATCH' as const,
      path: '/api/tasks/:id',
      // `moveBlocks`: a goal changing project takes its building-blocks with it (goal-move.ts).
      input: insertTaskSchema.partial().extend({ moveBlocks: z.boolean().optional() }),
      responses: {
        200: z.custom<Task>(),
        404: z.object({ message: z.string() }),
      },
    },
    delete: {
      method: 'DELETE' as const,
      path: '/api/tasks/:id',
      responses: {
        204: z.void(),
        404: z.object({ message: z.string() }),
      },
    },
    archived: {
      method: 'GET' as const,
      path: '/api/tasks/archived',
      query: taskListQuerySchema,
      responses: {
        200: z.array(z.custom<Task>()),
        400: z.object({ error: z.string(), status: z.number() }),
      },
    },
    archive: {
      method: 'POST' as const,
      path: '/api/tasks/:id/archive',
      responses: {
        200: z.custom<Task>(),
        404: z.object({ message: z.string() }),
      },
    },
    unarchive: {
      method: 'POST' as const,
      path: '/api/tasks/:id/unarchive',
      responses: {
        200: z.custom<Task>(),
        404: z.object({ message: z.string() }),
      },
    },
    /** Marks a task seen: it stops counting as new (the board's inbox). */
    viewed: {
      method: 'POST' as const,
      path: '/api/tasks/:id/viewed',
      responses: {
        200: z.custom<Task>(),
        404: z.object({ message: z.string() }),
      },
    },
    deleted: {
      method: 'GET' as const,
      path: '/api/tasks/deleted',
      responses: {
        200: z.array(z.custom<Task>()),
      },
    },
    bin: {
      method: 'POST' as const,
      path: '/api/tasks/:id/bin',
      responses: {
        200: z.custom<Task>(),
        404: z.object({ message: z.string() }),
      },
    },
    restore: {
      method: 'POST' as const,
      path: '/api/tasks/:id/restore',
      responses: {
        200: z.custom<Task>(),
        404: z.object({ message: z.string() }),
      },
    },
    history: {
      method: 'GET' as const,
      path: '/api/tasks/:id/history',
      responses: {
        200: z.array(z.custom<TaskHistoryEntry>()),
        404: z.object({ message: z.string() }),
      },
    },
    /**
     * Owner names as plain strings. Superseded by `GET /api/owners`, and kept
     * only for the consumers that read it before EPIC-06. OWN-10 removes it.
     * Nothing new should read this.
     */
    owners: {
      method: 'GET' as const,
      path: '/api/tasks/owners',
      responses: {
        200: z.array(z.string()),
      },
    },
  },
  bulkUpdate: {
    /** Set one field to one value on many tasks, all or nothing. */
    run: {
      method: 'POST' as const,
      path: '/api/tasks/bulk-update',
      input: bulkUpdateRequestSchema,
      responses: {
        200: z.custom<BulkUpdateResult>(),
        400: z.object({ error: z.string(), status: z.number() }),
      },
    },
  },
  goalPlan: {
    /** Ask the AI assistant whether a saved task, of any type, merits being a goal. Nothing is saved. */
    assess: {
      method: 'POST' as const,
      path: '/api/tasks/:id/goal-assessment',
      responses: {
        200: z.custom<GoalAssessment>(),
        400: z.object({ error: z.string(), status: z.number() }),
      },
    },
    /**
     * Ask the AI assistant to break a saved goal into building-blocks. Nothing
     * is saved. A request the user can fix is a JSON 400; otherwise the 200 is
     * a `text/event-stream` of `progress` events ending in one `result`
     * (the suggestion) or `error` (`GoalPlanStreamEvent`).
     */
    suggest: {
      method: 'POST' as const,
      path: '/api/tasks/:id/goal-plan',
      responses: {
        200: z.custom<GoalPlanSuggestion>(),
        400: z.object({ error: z.string(), status: z.number() }),
      },
    },
    /** Save the edited plan: optional goal text, new blocks and their dependencies, atomically. */
    apply: {
      method: 'POST' as const,
      path: '/api/tasks/:id/goal-plan/apply',
      input: applyGoalPlanSchema,
      responses: {
        201: z.custom<ApplyGoalPlanResult>(),
        400: z.object({ error: z.string(), status: z.number() }),
      },
    },
  },
  descriptionPolish: {
    /** Apply an instruction to a task description with the AI assistant. Nothing is saved. */
    run: {
      method: 'POST' as const,
      path: '/api/ai/polish',
      input: polishRequestSchema,
      responses: {
        200: z.custom<PolishResponse>(),
        400: z.object({ error: z.string(), status: z.number() }),
      },
    },
  },
  aiSettings: {
    get: {
      method: 'GET' as const,
      path: '/api/settings/ai',
      responses: { 200: z.custom<AiSettingsResponse>() },
    },
    update: {
      method: 'PUT' as const,
      path: '/api/settings/ai',
      input: updateAiSettingsSchema,
      responses: {
        200: z.custom<AiSettingsResponse>(),
        400: z.object({ error: z.string(), status: z.number() }),
      },
    },
  },
  taskDependencies: {
    /** Every predecessor → successor edge, for the form pickers and for critical-path views. */
    list: {
      method: 'GET' as const,
      path: '/api/task-dependencies',
      responses: {
        200: z.array(z.custom<TaskDependency>()),
      },
    },
  },
  owners: {
    /** Every owner, archived ones last, each with its live task count. */
    list: {
      method: 'GET' as const,
      path: '/api/owners',
      responses: {
        200: z.array(z.custom<OwnerSummary>()),
      },
    },
    create: {
      method: 'POST' as const,
      path: '/api/owners',
      input: insertOwnerSchema,
      responses: {
        201: z.custom<Owner>(),
        400: z.object({ error: z.string(), status: z.number() }),
        409: z.object({ error: z.string(), status: z.number() }),
      },
    },
    update: {
      method: 'PATCH' as const,
      path: '/api/owners/:id',
      input: insertOwnerSchema.partial(),
      responses: {
        200: z.custom<Owner>(),
        404: z.object({ error: z.string(), status: z.number() }),
        409: z.object({ error: z.string(), status: z.number() }),
      },
    },
    /** Deleting an owner releases their tasks and unbinds their lanes. */
    delete: {
      method: 'DELETE' as const,
      path: '/api/owners/:id',
      responses: {
        204: z.void(),
        404: z.object({ error: z.string(), status: z.number() }),
      },
    },
  },
  projects: {
    /** Every project, archived ones last, each with its live task count. */
    list: {
      method: 'GET' as const,
      path: '/api/projects',
      responses: {
        200: z.array(z.custom<ProjectSummary>()),
      },
    },
    create: {
      method: 'POST' as const,
      path: '/api/projects',
      input: insertProjectSchema,
      responses: {
        201: z.custom<Project>(),
        400: z.object({ error: z.string(), status: z.number() }),
        409: z.object({ error: z.string(), status: z.number() }),
      },
    },
    update: {
      method: 'PATCH' as const,
      path: '/api/projects/:id',
      input: insertProjectSchema.partial(),
      responses: {
        200: z.custom<Project>(),
        404: z.object({ error: z.string(), status: z.number() }),
        409: z.object({ error: z.string(), status: z.number() }),
      },
    },
    /** Deleting a project releases its tasks (their `projectId` becomes null). */
    delete: {
      method: 'DELETE' as const,
      path: '/api/projects/:id',
      responses: {
        204: z.void(),
        404: z.object({ error: z.string(), status: z.number() }),
      },
    },
  },
  inbox: {
    /**
     * Mail for the board, from whatever receives it for the domain (shared/
     * inbox.ts, INBOX_SETUP.md). The body is the raw email (`message/rfc822`),
     * a note (`text/plain`, first line the subject) or `inboxJsonSchema`.
     * Opened by an inbox token (`Authorization: Bearer`), queued for the
     * inbound worker and acknowledged at once; a redelivery answers with the
     * row it already has (`duplicate: true`).
     */
    ingest: {
      method: 'POST' as const,
      path: '/api/inbox',
      input: inboxJsonSchema,
      responses: {
        202: z.custom<InboxReceipt>(),
        400: z.object({ error: z.string(), status: z.number() }),
        403: z.object({ error: z.string(), status: z.number() }),
        413: z.object({ error: z.string(), status: z.number() }),
        415: z.object({ error: z.string(), status: z.number() }),
      },
    },
  },
  export: {
    get: {
      method: 'GET' as const,
      path: '/api/export',
      query: exportQuerySchema,
      responses: {
        200: taskExportBundleSchema,
        400: z.object({ error: z.string(), status: z.number() }),
      },
    },
  },
  attachments: {
    /**
     * The file as a raw `application/octet-stream` body; its own type and
     * URL-encoded name travel in the `x-attachment-type` / `x-attachment-name`
     * headers (shared/attachments.ts). The row stays unbound until a saved
     * description references its `url`.
     */
    upload: {
      method: 'POST' as const,
      path: '/api/attachments',
      responses: {
        201: z.custom<TaskAttachment & { url: string }>(),
        400: z.object({ error: z.string(), status: z.number() }),
        413: z.object({ error: z.string(), status: z.number() }),
        415: z.object({ error: z.string(), status: z.number() }),
      },
    },
    /**
     * The file itself. `?download=1` forces a download; types a browser can't
     * show safely are always served as one.
     */
    get: {
      method: 'GET' as const,
      path: '/api/attachments/:id',
      responses: {
        200: z.unknown(),
        404: z.object({ error: z.string(), status: z.number() }),
      },
    },
  },
  stages: {
    list: {
      method: 'GET' as const,
      path: '/api/stages',
      responses: {
        200: z.array(z.custom<Stage>()),
      },
    },
    create: {
      method: 'POST' as const,
      path: '/api/stages',
      input: insertStageSchema,
      responses: {
        201: z.custom<Stage>(),
        400: z.object({ message: z.string() }),
      },
    },
    update: {
      method: 'PATCH' as const,
      path: '/api/stages/:id',
      input: insertStageSchema.partial(),
      responses: {
        200: z.custom<Stage>(),
        404: z.object({ message: z.string() }),
      },
    },
    delete: {
      method: 'DELETE' as const,
      path: '/api/stages/:id',
      responses: {
        204: z.void(),
        404: z.object({ message: z.string() }),
      },
    },
  },
  subStages: {
    list: {
      method: 'GET' as const,
      path: '/api/sub-stages',
      responses: {
        200: z.array(z.custom<SubStage>()),
      },
    },
    listByStage: {
      method: 'GET' as const,
      path: '/api/stages/:stageId/sub-stages',
      responses: {
        200: z.array(z.custom<SubStage>()),
      },
    },
    create: {
      method: 'POST' as const,
      path: '/api/sub-stages',
      input: insertSubStageSchema,
      responses: {
        201: z.custom<SubStage>(),
        400: z.object({ message: z.string() }),
      },
    },
    update: {
      method: 'PATCH' as const,
      path: '/api/sub-stages/:id',
      input: insertSubStageSchema.partial(),
      responses: {
        200: z.custom<SubStage>(),
        404: z.object({ message: z.string() }),
      },
    },
    delete: {
      method: 'DELETE' as const,
      path: '/api/sub-stages/:id',
      responses: {
        204: z.void(),
        404: z.object({ message: z.string() }),
      },
    },
  },
};
