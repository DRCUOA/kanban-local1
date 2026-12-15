import { useEffect, useState } from 'react';
import { Check, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { EFFORT_MAX, EFFORT_MIN } from '@shared/constants';
import {
  contactsToMarkdown,
  GOAL_PLAN_MAX_SUBTASKS,
  noteToMarkdown,
  type ApplyGoalPlan,
  type GoalPlanContact,
  type GoalPlanOptions,
  type GoalPlanSuggestion,
} from '@shared/goal-plan';
import { GOAL_LINK, linkProblem } from '@shared/goal-links';
import { blocksOfGoal } from '@shared/goal-view';
import type { Task } from '@shared/schema';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { useTasks } from '@/hooks/use-tasks';
import { useApplyGoalPlan, useSuggestGoalPlan } from '@/hooks/use-goal-plan';
import { cn } from '@/lib/utils';
import {
  AdoptList,
  BlockLinks,
  isAccepted,
  plannedLinks,
  readLink,
  type PlannedLink,
} from '@/components/GoalPlanLinks';
import { goalDescriptionWithWording, rowsToSave } from '@/lib/goal-plan-save';

interface Row {
  key: string;
  title: string;
  description: string;
  effort: number;
  /** Keys of other rows, or "#id" of existing building-blocks. */
  dependsOn: string[];
  selected: boolean;
  /** Who and where, from web search; saved into the description. */
  contacts: GoalPlanContact[];
  /** Set once saved: the new task's id. */
  savedId?: number;
}

interface GoalDraft {
  title: string;
  description: string;
  apply: boolean;
  applied: boolean;
}

/** Leaves out waiting for an existing block the data rules do not allow (another project's). */
const toRows = (plan: GoalPlanSuggestion, tasks: Task[], goal: Task): Row[] =>
  plan.subtasks.map((s) => ({
    ...s,
    dependsOn: s.dependsOn.filter((d) => {
      const task = tasks.find((t) => `#${t.id}` === d);
      return !task || linkProblem(GOAL_LINK.WAIT_FOR, task, goal) === null;
    }),
    selected: true,
  }));

/**
 * The AI's suggested building-blocks for a goal, all editable before anything
 * is stored: title, description, effort and what each waits for. Save one row,
 * the ticked rows, or all of them; each save is one transaction, and saved
 * rows become real building-blocks that later rows can still wait for. Work
 * already on the board is offered as links instead of new rows: ticked tasks
 * to adopt go with either of the two main saves, and a row's own links go with
 * the row. The suggested goal wording is applied only if ticked.
 */
export function GoalPlanDialog({
  goal: openedGoal,
  open,
  onOpenChange,
  onGoalWordingApplied,
}: {
  goal: Task;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The goal's title and description as saved, after its AI wording is applied. */
  onGoalWordingApplied?: (fields: { title: string; description: string }) => void;
}) {
  const { toast } = useToast();
  const suggest = useSuggestGoalPlan();
  const apply = useApplyGoalPlan();
  const { data: tasks = [] } = useTasks();
  // The goal as saved now: the prop is the task as the form first opened it.
  const goal = tasks.find((t) => t.id === openedGoal.id) ?? openedGoal;
  /** What waits for "Discard the plan?": closing, or planning again. */
  const [confirmDiscard, setConfirmDiscard] = useState<'close' | 'replan' | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [links, setLinks] = useState<PlannedLink[]>([]);
  const [leftOut, setLeftOut] = useState(0);
  const [goalDraft, setGoalDraft] = useState<GoalDraft | null>(null);

  const [options, setOptions] = useState<GoalPlanOptions>({ how: false, whoWhere: false });

  const clear = () => {
    setRows([]);
    setLinks([]);
    setLeftOut(0);
    setGoalDraft(null);
  };

  const run = () => {
    setConfirmDiscard(null);
    clear();
    suggest.mutate(
      { goalId: goal.id, options },
      {
        onSuccess: (plan) => {
          setRows(toRows(plan, tasks, goal));
          setLinks(plannedLinks(plan.links, tasks, goal));
          setLeftOut(plan.leftOut);
          setGoalDraft({ ...plan.goal, apply: false, applied: false });
        },
      },
    );
  };

  // Each opening starts clean: nothing is asked until "Plan this goal".
  // Closing while the AI works stops the request (and its cost).
  useEffect(() => {
    if (!open) {
      suggest.cancel();
      return;
    }
    clear();
    setOptions({ how: false, whoWhere: false });
    suggest.reset();
  }, [open, openedGoal.id]);

  const patch = (key: string, change: Partial<Row>) => {
    setRows((current) => current.map((r) => (r.key === key ? { ...r, ...change } : r)));
  };

  const patchLink = (link: PlannedLink, change: Partial<PlannedLink>) => {
    setLinks((current) =>
      current.map((l) =>
        l.taskId === link.taskId && l.kind === link.kind && l.block === link.block
          ? { ...l, ...change }
          : l,
      ),
    );
  };
  const adoptLinks = links.filter((l) => l.kind === GOAL_LINK.ADOPT);
  /** Accepted, allowed and not saved yet. */
  const isPending = (l: PlannedLink) => !l.saved && isAccepted(l, tasks, goal);
  const toAdopt = adoptLinks.filter(isPending);
  const linksOfRow = (key: string) => links.filter((l) => l.block === key);

  const label = (dep: string): string => {
    if (dep.startsWith('#')) {
      const t = tasks.find((x) => `#${x.id}` === dep);
      return t ? `${dep} ${t.title}` : dep;
    }
    const i = rows.findIndex((r) => r.key === dep);
    const r = rows[i];
    return r ? `${i + 1}. ${r.title}` : dep;
  };

  /**
   * Saves `keys` (unsaved rows only) with every unsaved row they wait for, so
   * no dependency is dropped (GA-20), each with its accepted links, plus the
   * goal wording if ticked and not yet applied, and the tasks in `adopting`.
   */
  const save = (keys: string[], adopting: PlannedLink[] = []) => {
    const { rows: chosen, added } = rowsToSave(rows, keys);
    const savedIdOf = new Map(
      rows.filter((r) => r.savedId !== undefined).map((r) => [r.key, r.savedId]),
    );
    const wording =
      goalDraft?.apply && !goalDraft.applied && goalDraft.title.trim()
        ? {
            title: goalDraft.title.trim(),
            // The new wording first; the description the goal had stays below it (GA-23).
            description: goalDescriptionWithWording(goalDraft.description, goal.description),
          }
        : undefined;
    const plan: ApplyGoalPlan = {
      goal: wording,
      subtasks: chosen.map((r) => ({
        key: r.key,
        title: r.title.trim(),
        // Contacts found by web search and related work travel in the
        // description, as Markdown.
        description: [
          r.description.trim(),
          contactsToMarkdown(r.contacts),
          ...linksOfRow(r.key)
            .filter((l) => l.kind === GOAL_LINK.NOTE && isPending(l))
            .map((l) =>
              noteToMarkdown(
                { id: l.taskId, title: readLink(l, tasks, goal).task?.title ?? '' },
                l.reason,
              ),
            ),
        ]
          .filter(Boolean)
          .join('\n\n'),
        effort: r.effort,
        // A row saved earlier is a real task now, so the link goes to its id.
        dependsOn: [
          ...r.dependsOn.map((d) => {
            const id = d.startsWith('#') ? undefined : savedIdOf.get(d);
            return id !== undefined ? `#${id}` : d;
          }),
          ...linksOfRow(r.key)
            .filter((l) => l.kind === GOAL_LINK.WAIT_FOR && isPending(l))
            .map((l) => `#${l.taskId}`),
        ],
      })),
      adopt: adopting.map((l) => ({ taskId: l.taskId, fromGoalId: l.fromGoalId })),
    };
    if (plan.subtasks.some((s) => s.title === '')) {
      toast({ description: 'Every sub-task being saved needs a title.', variant: 'destructive' });
      return;
    }
    if (plan.subtasks.length === 0 && plan.adopt.length === 0 && !plan.goal) {
      toast({ description: 'Nothing new to save.' });
      return;
    }
    const position = (key: string) => rows.findIndex((r) => r.key === key) + 1;
    apply.mutate(
      { goalId: goal.id, plan },
      {
        onSuccess: ({ created, adopted }) => {
          setRows((current) =>
            current.map((r) => (created[r.key] ? { ...r, savedId: created[r.key] } : r)),
          );
          setLinks((current) =>
            current.map((l) =>
              (l.kind === GOAL_LINK.ADOPT && adopted.includes(l.taskId)) ||
              (l.block !== null && created[l.block] !== undefined)
                ? { ...l, saved: true }
                : l,
            ),
          );
          if (plan.goal) {
            setGoalDraft((g) => (g ? { ...g, applied: true } : g));
            onGoalWordingApplied?.(plan.goal);
          }
          const n = Object.keys(created).length;
          toast({
            title:
              [
                n > 0 && `Saved ${n} building-block${n === 1 ? '' : 's'}`,
                adopted.length > 0 &&
                  `Adopted ${adopted.length} task${adopted.length === 1 ? '' : 's'}`,
              ]
                .filter(Boolean)
                .join('. ') || 'Goal updated',
            description:
              added.length > 0
                ? `Also saved ${added.map(position).join(', ')}: ${added.length === 1 ? 'a step' : 'steps'} the ones you chose wait for.`
                : undefined,
          });
        },
        onError: (error) => {
          toast({ title: 'Not saved', description: error.message, variant: 'destructive' });
        },
      },
    );
  };

  // Blocks that existed before this plan. Rows saved from it are offered by
  // their row number instead, so the same task never appears twice.
  const savedHere = new Set(rows.map((r) => r.savedId));
  const existing = blocksOfGoal(tasks, goal.id).filter(
    (t) => !savedHere.has(t.id) && linkProblem(GOAL_LINK.WAIT_FOR, t, goal) === null,
  );
  const unsaved = rows.filter((r) => r.savedId === undefined);
  const selectedKeys = unsaved.filter((r) => r.selected).map((r) => r.key);
  const selectedCount = selectedKeys.length + toAdopt.length;
  // What closing or planning again would lose (GA-18).
  const unsavedCount = unsaved.length + toAdopt.length;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Closing with unsaved suggestions asks first (GA-18).
        if (!next && unsavedCount > 0) {
          setConfirmDiscard('close');
          return;
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex h-full max-h-full max-w-full flex-col rounded-none lg:h-[90vh] lg:max-w-3xl lg:rounded-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden />
            Plan the building-blocks
          </DialogTitle>
          <DialogDescription className="text-xs">
            Choose how the AI should help, then plan “{goal.title}”. Edit anything, untick what you
            do not want, then save. Nothing is stored until you save.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto pr-1" data-testid="goal-plan-body">
          <section
            className="space-y-3 rounded-md border bg-muted/30 p-3"
            aria-label="How the AI should help"
            data-testid="goal-plan-options"
          >
            <div className="grid gap-2 lg:grid-cols-2">
              <OptionBox
                checked={options.how}
                disabled={suggest.isPending}
                onChange={(how) => {
                  setOptions((o) => ({ ...o, how }));
                }}
                title="Help me on the how"
                detail="Writes plain, numbered steps inside each building-block (boil the water, get a cup from the cupboard…). It does not add more blocks."
                testId="goal-plan-option-how"
              />
              <OptionBox
                checked={options.whoWhere}
                disabled={suggest.isPending}
                onChange={(whoWhere) => {
                  setOptions((o) => ({ ...o, whoWhere }));
                }}
                title="Help me on the who and where"
                detail="Searches the web for the right organisations, with phone numbers, emails, links and addresses."
                testId="goal-plan-option-who-where"
              />
            </div>
            <Button
              type="button"
              onClick={() => {
                if (unsavedCount > 0) setConfirmDiscard('replan');
                else run();
              }}
              disabled={suggest.isPending || apply.isPending}
              className="w-full lg:w-auto"
              data-testid="goal-plan-run"
            >
              {suggest.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : goalDraft ? (
                <RefreshCw className="mr-2 h-4 w-4" />
              ) : (
                <Sparkles className="mr-2 h-4 w-4" />
              )}
              {suggest.isPending ? 'Planning…' : goalDraft ? 'Plan again' : 'Plan this goal'}
            </Button>
          </section>

          {suggest.isPending && (
            <div className="flex flex-col items-center gap-3 py-10 text-center text-sm text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span>
                {options.whoWhere
                  ? 'Searching the web for contacts and planning this goal. This can take a minute or two.'
                  : 'Asking the AI to plan this goal…'}
              </span>
              {suggest.elapsedMs !== null && suggest.elapsedMs >= 1000 && (
                <span className="text-xs tabular-nums" data-testid="goal-plan-elapsed">
                  Still working: {Math.round(suggest.elapsedMs / 1000)} s
                </span>
              )}
            </div>
          )}

          {suggest.isError && (
            <p className="py-6 text-center text-sm text-danger" data-testid="goal-plan-error">
              {suggest.error.message}
            </p>
          )}

          {goalDraft && (
            <section className="space-y-2 rounded-md border p-3" data-testid="goal-plan-goal">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={goalDraft.apply || goalDraft.applied}
                  disabled={goalDraft.applied}
                  onChange={(e) => {
                    setGoalDraft({ ...goalDraft, apply: e.target.checked });
                  }}
                />
                {goalDraft.applied ? 'Goal wording applied' : 'Also apply this wording to the goal'}
              </label>
              <Input
                aria-label="Suggested goal title"
                value={goalDraft.title}
                disabled={goalDraft.applied}
                onChange={(e) => {
                  setGoalDraft({ ...goalDraft, title: e.target.value });
                }}
              />
              <Textarea
                aria-label="Suggested goal description"
                rows={3}
                value={goalDraft.description}
                disabled={goalDraft.applied}
                onChange={(e) => {
                  setGoalDraft({ ...goalDraft, description: e.target.value });
                }}
              />
              {goalDraft.apply && !goalDraft.applied && (
                <p className="text-[10px] text-muted-foreground">
                  Replaces the goal’s current title when you next save. Its current description
                  stays below this one.
                </p>
              )}
            </section>
          )}

          <AdoptList links={adoptLinks} tasks={tasks} goal={goal} onChange={patchLink} />

          {goalDraft && rows.length === 0 && (
            <p className="text-sm text-muted-foreground" data-testid="goal-plan-no-rows">
              The AI suggests no new building-blocks
              {adoptLinks.length > 0 ? ': the work is already on the board.' : '.'}
            </p>
          )}
          {leftOut > 0 && (
            <p className="text-sm text-muted-foreground" data-testid="goal-plan-left-out">
              The AI suggested {leftOut} more than the limit of {GOAL_PLAN_MAX_SUBTASKS}, left out
              here. The goal may be better as two goals.
            </p>
          )}

          {rows.length > 0 && (
            <ol className="space-y-3" data-testid="goal-plan-rows">
              {rows.map((row, i) => {
                const saved = row.savedId !== undefined;
                const earlier = rows.slice(0, i);
                return (
                  <li
                    key={row.key}
                    className={cn('space-y-2 rounded-md border p-3', saved && 'opacity-70')}
                    data-testid={`goal-plan-row-${i + 1}`}
                  >
                    <div className="flex items-center gap-2">
                      {saved ? (
                        <Check className="h-4 w-4 text-success" aria-label="Saved" />
                      ) : (
                        <input
                          type="checkbox"
                          aria-label={`Include ${row.title}`}
                          checked={row.selected}
                          onChange={(e) => {
                            patch(row.key, { selected: e.target.checked });
                          }}
                        />
                      )}
                      <span className="w-5 text-right font-mono text-xs text-muted-foreground">
                        {i + 1}.
                      </span>
                      <Input
                        aria-label={`Sub-task ${i + 1} title`}
                        value={row.title}
                        disabled={saved}
                        onChange={(e) => {
                          patch(row.key, { title: e.target.value });
                        }}
                        className="h-9 flex-1"
                      />
                      {saved ? (
                        <span className="shrink-0 text-xs text-muted-foreground">
                          #{row.savedId}
                        </span>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          className="h-9 shrink-0 px-3 text-xs"
                          disabled={apply.isPending}
                          onClick={() => {
                            save([row.key]);
                          }}
                        >
                          Save
                        </Button>
                      )}
                    </div>
                    <Textarea
                      aria-label={`Sub-task ${i + 1} description`}
                      rows={2}
                      value={row.description}
                      disabled={saved}
                      onChange={(e) => {
                        patch(row.key, { description: e.target.value });
                      }}
                      className="text-sm"
                    />
                    {row.contacts.length > 0 && (
                      <ContactList
                        contacts={row.contacts}
                        disabled={saved}
                        onRemove={(k) => {
                          patch(row.key, { contacts: row.contacts.filter((_, n) => n !== k) });
                        }}
                      />
                    )}
                    <BlockLinks
                      links={linksOfRow(row.key)}
                      tasks={tasks}
                      goal={goal}
                      onChange={patchLink}
                    />
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                      <label className="flex items-center gap-1.5">
                        Effort
                        <select
                          value={row.effort}
                          disabled={saved}
                          onChange={(e) => {
                            patch(row.key, { effort: Number(e.target.value) });
                          }}
                          className="h-7 rounded border bg-background px-1"
                        >
                          {Array.from(
                            { length: EFFORT_MAX - EFFORT_MIN + 1 },
                            (_, k) => k + EFFORT_MIN,
                          ).map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                        <span className="text-muted-foreground">≈ days</span>
                      </label>
                      {(earlier.length > 0 || existing.length > 0) && (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-muted-foreground">Waits for:</span>
                          {[
                            // One the AI linked is in the list above, with its reason.
                            ...existing
                              .filter((t) => !linksOfRow(row.key).some((l) => l.taskId === t.id))
                              .map((t) => `#${t.id}`),
                            ...earlier.map((r) => r.key),
                          ].map((dep) => {
                            const on = row.dependsOn.includes(dep);
                            const text = dep.startsWith('#')
                              ? dep
                              : String(rows.findIndex((r) => r.key === dep) + 1);
                            return (
                              <button
                                key={dep}
                                type="button"
                                disabled={saved}
                                aria-pressed={on}
                                title={label(dep)}
                                onClick={() => {
                                  patch(row.key, {
                                    dependsOn: on
                                      ? row.dependsOn.filter((d) => d !== dep)
                                      : [...row.dependsOn, dep],
                                  });
                                }}
                                className={cn(
                                  'min-w-7 rounded-full border px-2 py-0.5',
                                  on
                                    ? 'border-primary bg-primary/15 font-semibold'
                                    : 'text-muted-foreground',
                                )}
                              >
                                {text}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <div className="flex flex-wrap gap-2 border-t pt-3">
          <div className="flex-1" />
          <Button
            type="button"
            variant="outline"
            disabled={apply.isPending || selectedCount === 0}
            onClick={() => {
              save(selectedKeys, toAdopt);
            }}
            data-testid="goal-plan-save-selected"
          >
            Save ticked ({selectedCount})
          </Button>
          <Button
            type="button"
            disabled={
              apply.isPending ||
              (unsaved.length + toAdopt.length === 0 && (!goalDraft?.apply || goalDraft.applied))
            }
            onClick={() => {
              save(
                unsaved.map((r) => r.key),
                toAdopt,
              );
            }}
            data-testid="goal-plan-save-all"
          >
            {apply.isPending ? 'Saving…' : `Save all (${unsaved.length + toAdopt.length})`}
          </Button>
        </div>
      </DialogContent>

      <AlertDialog
        open={confirmDiscard !== null}
        onOpenChange={(next) => {
          if (!next) setConfirmDiscard(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard the unsaved suggestions?</AlertDialogTitle>
            <AlertDialogDescription>
              {unsavedCount} suggestion{unsavedCount === 1 ? ' is' : 's are'} not saved.{' '}
              {confirmDiscard === 'replan'
                ? 'Planning again replaces them.'
                : 'Closing loses them.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="goal-plan-keep">Keep them</AlertDialogCancel>
            <AlertDialogAction
              data-testid="goal-plan-discard"
              onClick={() => {
                const action = confirmDiscard;
                setConfirmDiscard(null);
                if (action === 'replan') run();
                else onOpenChange(false);
              }}
            >
              {confirmDiscard === 'replan' ? 'Plan again' : 'Discard and close'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}

function OptionBox({
  checked,
  disabled,
  onChange,
  title,
  detail,
  testId,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
  title: string;
  detail: string;
  testId: string;
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-2.5 rounded-md border bg-background p-3 text-sm',
        checked && 'border-primary bg-primary/5',
      )}
    >
      <input
        type="checkbox"
        className="mt-0.5"
        checked={checked}
        disabled={disabled}
        onChange={(e) => {
          onChange(e.target.checked);
        }}
        data-testid={testId}
      />
      <span>
        <span className="font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
    </label>
  );
}

/** Who and where for one suggestion: found by web search, so each shows its source. */
function ContactList({
  contacts,
  disabled,
  onRemove,
}: {
  contacts: GoalPlanContact[];
  disabled: boolean;
  onRemove: (index: number) => void;
}) {
  return (
    <div className="space-y-1.5 rounded-md bg-muted/40 p-2.5" data-testid="goal-plan-contacts">
      <p className="text-xs font-medium">
        Who and where{' '}
        <span className="font-normal text-muted-foreground">(check before relying on it)</span>
      </p>
      <ul className="space-y-1.5">
        {contacts.map((c, k) => (
          <li key={`${c.name}-${k}`} className="flex items-start gap-2 text-xs">
            <span className="min-w-0 flex-1">
              <span className="font-medium">{c.name}</span>
              {c.purpose && <span className="text-muted-foreground">: {c.purpose}</span>}
              <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                {c.phone && (
                  <a className="underline" href={`tel:${c.phone.replace(/[^+\d]/g, '')}`}>
                    {c.phone}
                  </a>
                )}
                {c.email && (
                  <a className="underline" href={`mailto:${c.email}`}>
                    {c.email}
                  </a>
                )}
                {c.website && (
                  <a
                    className="underline"
                    href={c.website}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    Website
                  </a>
                )}
                {c.address && <span>{c.address}</span>}
                {c.source && (
                  <a
                    className="text-muted-foreground underline"
                    href={c.source}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    Source
                  </a>
                )}
              </span>
            </span>
            {!disabled && (
              <button
                type="button"
                aria-label={`Remove ${c.name}`}
                className="text-muted-foreground hover:text-foreground"
                onClick={() => {
                  onRemove(k);
                }}
              >
                ×
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
