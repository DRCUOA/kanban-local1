/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-misused-promises, @typescript-eslint/no-floating-promises, @typescript-eslint/no-confusing-void-expression, @typescript-eslint/prefer-nullish-coalescing, @typescript-eslint/return-await, @typescript-eslint/no-unnecessary-condition, @typescript-eslint/no-unused-vars, @typescript-eslint/no-empty-function, @typescript-eslint/no-redundant-type-constituents, @typescript-eslint/no-unnecessary-type-conversion, @typescript-eslint/no-unnecessary-boolean-literal-compare, @typescript-eslint/require-await, @typescript-eslint/no-unused-expressions, @typescript-eslint/no-non-null-assertion, @typescript-eslint/prefer-optional-chain -- R2 baseline: strict fixes deferred to follow-up tasks */
import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
  type QueryClient,
} from '@tanstack/react-query';
import { api } from '@shared/routes';
import type { Task, InsertTask, TaskDependency } from '@shared/schema';
import {
  PROJECT_SCOPE_ALL,
  serializeProjectScope,
  withProjectScopeParam,
  type ProjectScope,
} from '@shared/project-scope';
import { apiGet, apiPost, apiPatch, apiDelete } from '@/lib/api';
import type { BulkUpdateRequest, BulkUpdateResult } from '@shared/bulk-edit';

/**
 * Live tasks, filtered server-side to the given project scope. The scope is
 * part of the query key so each scope caches on its own, while the mutations
 * below still invalidate every scope at once by the `[path]` prefix.
 */
export function useTasks(scope: ProjectScope = PROJECT_SCOPE_ALL) {
  return useQuery({
    queryKey: [api.tasks.list.path, serializeProjectScope(scope)],
    queryFn: () => apiGet<Task[]>(withProjectScopeParam(api.tasks.list.path, scope)),
    // Switching scope keeps the current board on screen until the new list
    // arrives instead of dropping to the full-page loading state.
    placeholderData: keepPreviousData,
  });
}

/** Every predecessor → successor edge. Refetched with the task list, since a task write can change it. */
export function useTaskDependencies() {
  return useQuery({
    queryKey: [api.taskDependencies.list.path],
    queryFn: () => apiGet<TaskDependency[]>(api.taskDependencies.list.path),
  });
}

/** A goal that moves project takes its archived and binned building-blocks too. */
function invalidateClosedTasks(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: [api.tasks.archived.path] });
  queryClient.invalidateQueries({ queryKey: [api.tasks.deleted.path] });
}

/** Set one field to one value on many tasks; all or nothing. */
export function useBulkUpdateTasks() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: BulkUpdateRequest) =>
      apiPost<BulkUpdateResult>(api.bulkUpdate.run.path, body),
    onSettled: (_result, _error, { moveBlocks }) => {
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      if (moveBlocks) {
        queryClient.invalidateQueries({ queryKey: [api.taskDependencies.list.path] });
        invalidateClosedTasks(queryClient);
      }
    },
  });
}

export function useCreateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (task: InsertTask) => apiPost<Task>(api.tasks.create.path, task),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.taskDependencies.list.path] });
      // New task may have introduced a brand-new owner label; refresh the picker.
      queryClient.invalidateQueries({ queryKey: [api.tasks.owners.path] });
    },
  });
}

export function useUpdateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...updates
    }: { id: number; moveBlocks?: boolean } & Partial<InsertTask>) => {
      const url = api.tasks.update.path.replace(':id', id.toString());
      return apiPatch<Task>(url, updates);
    },
    onSuccess: (_task, { moveBlocks }) => {
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      if (moveBlocks) invalidateClosedTasks(queryClient);
      queryClient.invalidateQueries({ queryKey: [api.taskDependencies.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.tasks.owners.path] });
    },
  });
}

/**
 * Marks a task seen, so it stops counting as new. Fired when a task is opened;
 * the lists refetch so the inbox count drops with it.
 */
export function useMarkTaskViewed() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => apiPost<Task>(api.tasks.viewed.path.replace(':id', String(id))),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
    },
  });
}

/** Permanent removal — the row is gone. Reached only from the Bin's "Delete forever". */
export function useDeleteTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => {
      const url = api.tasks.delete.path.replace(':id', id.toString());
      return apiDelete(url);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.tasks.deleted.path] });
    },
  });
}

export function useDeletedTasks() {
  return useQuery({
    queryKey: [api.tasks.deleted.path],
    queryFn: () => apiGet<Task[]>(api.tasks.deleted.path),
  });
}

/** Soft delete — the task moves to the Bin and can be restored. */
export function useBinTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => {
      const url = api.tasks.bin.path.replace(':id', id.toString());
      return apiPost<Task>(url);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.tasks.archived.path] });
      queryClient.invalidateQueries({ queryKey: [api.tasks.deleted.path] });
    },
  });
}

export function useRestoreTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => {
      const url = api.tasks.restore.path.replace(':id', id.toString());
      return apiPost<Task>(url);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.tasks.archived.path] });
      queryClient.invalidateQueries({ queryKey: [api.tasks.deleted.path] });
    },
  });
}

export function useArchivedTasks(scope: ProjectScope = PROJECT_SCOPE_ALL) {
  return useQuery({
    queryKey: [api.tasks.archived.path, serializeProjectScope(scope)],
    queryFn: () => apiGet<Task[]>(withProjectScopeParam(api.tasks.archived.path, scope)),
    placeholderData: keepPreviousData,
  });
}

export function useArchiveTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => {
      const url = api.tasks.archive.path.replace(':id', id.toString());
      return apiPost<Task>(url);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.tasks.archived.path] });
    },
  });
}

export function useUnarchiveTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => {
      const url = api.tasks.unarchive.path.replace(':id', id.toString());
      return apiPost<Task>(url);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.tasks.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.tasks.archived.path] });
    },
  });
}
