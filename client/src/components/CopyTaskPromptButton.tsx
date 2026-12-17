import { useEffect, useState } from 'react';
import { Bot, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useToast } from '@/hooks/use-toast';
import { copyToClipboard } from '@/lib/clipboard';
import { isRichTextEmpty } from '@/lib/rich-text';
import { buildTaskPrompt, hasAttachedFiles, type TaskPromptInput } from '@/lib/task-prompt';
import { cn } from '@/lib/utils';

const LABEL = 'Copy agent prompt';
/** How long the icon shows its tick after a copy. */
const COPIED_FEEDBACK_MS = 1500;

export interface CopyTaskPromptButtonProps extends Omit<TaskPromptInput, 'now' | 'origin'> {
  className?: string;
}

/** Copies one building-block as a prompt an LLM agent can be started with. */
export function CopyTaskPromptButton({ className, ...input }: CopyTaskPromptButtonProps) {
  const { task } = input;
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => {
      setCopied(false);
    }, COPIED_FEEDBACK_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [copied]);

  const handleCopy = async () => {
    const text = buildTaskPrompt({ ...input, now: new Date(), origin: window.location.origin });
    if (!(await copyToClipboard({ text }))) {
      toast({
        title: 'Copy failed',
        description: 'Your browser blocked clipboard access.',
        variant: 'destructive',
      });
      return;
    }
    setCopied(true);
    // What would make the prompt weaker than it looks, said while it can be fixed.
    const note = isRichTextEmpty(task.description)
      ? ' The task has no description, so the agent has only its title and the goal to go on.'
      : hasAttachedFiles(task)
        ? ' Its attached files are linked, not included.'
        : '';
    toast({
      title: 'Agent prompt copied',
      description: `Paste it into an agent to start task #${task.id}.${note}`,
    });
  };

  const Icon = copied ? Check : Bot;

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`${LABEL} for #${task.id} ${task.title}`}
            className={cn('shrink-0 text-muted-foreground hover:text-foreground', className)}
            onClick={() => {
              void handleCopy();
            }}
            data-testid={`task-prompt-${task.id}`}
          >
            <Icon aria-hidden />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="left" className="px-3 py-1.5 text-xs">
          {LABEL}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
