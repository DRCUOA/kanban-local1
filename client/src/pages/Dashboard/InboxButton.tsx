import { useState } from 'react';
import { Inbox } from 'lucide-react';
import type { Task } from '@shared/schema';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { InboxList } from './InboxList';

/**
 * The header's inbox: how many tasks mail made that nobody has opened, and
 * the list of them in a dialog. A row opens its task, which takes it out of
 * the inbox. It counts the whole board, whatever the filters leave, so new
 * mail is never hidden by a filter.
 */
export function InboxButton({
  tasks,
  onOpenTask,
}: {
  /** The inbox, already newest first (`inboxTasks`). */
  tasks: Task[];
  onOpenTask: (task: Task) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-md transition-all active:scale-90"
        aria-label={`Inbox, ${tasks.length} new ${tasks.length === 1 ? 'task' : 'tasks'}`}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
        }}
        data-testid="button-inbox"
      >
        <Inbox className="h-5 w-5" aria-hidden />
        {tasks.length > 0 && (
          <span
            className="absolute right-0.5 top-1 inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-warning px-1 text-[10px] font-semibold text-warning-foreground"
            aria-hidden
            data-testid="inbox-badge"
          >
            {tasks.length}
          </span>
        )}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh] gap-0 overflow-y-auto p-0">
          <DialogTitle className="sr-only">Inbox</DialogTitle>
          <DialogDescription className="sr-only">
            Tasks emailed in and not yet opened. A row opens its task.
          </DialogDescription>
          <InboxList
            className="rounded-none border-0 [&>div:first-child]:pr-14"
            tasks={tasks}
            onOpen={(task) => {
              setOpen(false);
              onOpenTask(task);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
