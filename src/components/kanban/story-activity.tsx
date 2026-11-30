import { useState, type ReactNode } from 'react'
import {
  ArrowRight,
  Bot,
  ChevronRight,
  CircleCheck,
  CirclePlus,
  Copy,
  ExternalLink,
  MessageCircle,
  MessageCircleQuestion,
  MessageSquareText,
  Pencil,
  Sparkles,
} from 'lucide-react'
import { ColumnIcon } from '@/components/kanban/issue-meta'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useJournal } from '@/api/hooks'
import { kanbanColumns, stages, type JournalEntry, type UserStory } from '@/lib/domain'
import { nextColumn } from '@/lib/story-workflow'
import { cn, timeAgo } from '@/lib/utils'

// Only the most recent entries show by default; older ones fold behind "Show N more".
const VISIBLE_LIMIT = 6

// Story activity, modeled on Multica's issue activity: a collapsible "N activities" block,
// one line per journal entry (icon, actor, what happened, when), and the column handoff
// under each approval.
export function StoryActivity({ story }: { story: UserStory }) {
  const { data: journal = [] } = useJournal(story.id)
  const [expanded, setExpanded] = useState(true)
  const [showOlder, setShowOlder] = useState(false)
  const entries = journal
    .filter((entry) => entry.usId === story.id)
    .sort((a, b) => a.at.localeCompare(b.at))

  if (!entries.length) return null

  const hiddenOlder = expanded && !showOlder && entries.length > VISIBLE_LIMIT ? entries.length - VISIBLE_LIMIT : 0
  const visible = hiddenOlder ? entries.slice(-VISIBLE_LIMIT) : entries

  return (
    <section aria-label="Activity" className="mt-4 border-t pt-6 pb-8">
      <h3 className="mb-3 text-sm font-semibold">Activity</h3>
      <div className={cn('text-xs text-muted-foreground', expanded && 'flex flex-col gap-3')}>
        {/* Like Multica, the fold header hides while only the latest entries are shown. */}
        {(!expanded || !hiddenOlder) && (
          <FoldButton open={expanded} onClick={() => setExpanded((value) => !value)}>
            {entries.length} {entries.length === 1 ? 'activity' : 'activities'}
          </FoldButton>
        )}
        {hiddenOlder > 0 && (
          <FoldButton open={false} onClick={() => setShowOlder(true)}>
            Show {hiddenOlder} more {hiddenOlder === 1 ? 'activity' : 'activities'}
          </FoldButton>
        )}
        {expanded && visible.map((entry) => <ActivityRow key={entry.id} entry={entry} />)}
      </div>
    </section>
  )
}

function FoldButton({ open, onClick, children }: { open: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={open} className="flex w-fit items-center gap-1.5 transition-colors hover:text-foreground">
      <ChevronRight className={cn('size-3 shrink-0 transition-transform duration-150 motion-reduce:transition-none', open && 'rotate-90')} />
      <span>{children}</span>
    </button>
  )
}

function ActivityRow({ entry }: { entry: JournalEntry }) {
  const { icon, text, note } = describeEntry(entry)
  const stage = stages.find((item) => item.id === entry.stage)
  // An approval sends the story to the next column and hands it to that column's agent.
  const handoff = entry.action === 'approved' && stage ? kanbanColumns.find((column) => column.id === nextColumn(stage.column)) : undefined
  const isAgent = entry.actorType === 'agent' || stages.some((item) => item.agent === entry.actor)

  return (
    <div>
      <div className="flex items-center">
        <div className="mr-2 flex w-4 shrink-0 justify-center">{icon ?? <ActorAvatar name={entry.actor} agent={isAgent} />}</div>
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <span className="shrink-0 font-medium text-foreground/80">{entry.actor}</span>
          <span className="truncate">{text}</span>
          {note && (
            <span className="ml-auto inline-flex max-w-48 shrink-0 truncate rounded-sm bg-muted px-1.5 py-0.5 text-[11px]" title={note}>
              <span className="truncate">{note}</span>
            </span>
          )}
          <Tooltip>
            <TooltipTrigger render={<time dateTime={entry.at} className={cn('shrink-0 cursor-default pl-2', !note && 'ml-auto')} />}>
              {timeAgo(entry.at)}
            </TooltipTrigger>
            <TooltipContent side="top">{new Date(entry.at).toLocaleString()}</TooltipContent>
          </Tooltip>
        </div>
      </div>
      {handoff && (
        <div className="mt-1.5 ml-6 flex items-center gap-1.5">
          <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
          <span className="inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-foreground/80">
            <ColumnIcon column={handoff.id} className="size-3" />
            {handoff.title}
          </span>
          <span className="flex items-center gap-1">
            <Bot className="size-3" aria-hidden="true" />
            {handoff.agent}
          </span>
        </div>
      )}
    </div>
  )
}

// Sentence, lead icon and optional side note for each journal action.
function describeEntry(entry: JournalEntry): { icon?: ReactNode; text: string; note?: string } {
  const stage = stages.find((item) => item.id === entry.stage)?.label
  const on = stage ? ` ${stage}` : ''
  switch (entry.action) {
    case 'created':
      return { icon: <CirclePlus className="size-4 text-muted-foreground" />, text: `created the US${entry.detail === 'despite duplicates' ? ' despite possible duplicates' : ''}` }
    case 'generated': {
      const tokens = (entry.inputTokens ?? 0) + (entry.outputTokens ?? 0)
      return {
        icon: <Sparkles className="size-4 text-violet-500" />,
        text: entry.detail === 'revision' ? `revised the${on} document` : `wrote the${on} document`,
        note: [entry.model, tokens ? `${tokens.toLocaleString()} tokens` : undefined, entry.durationMs ? `${(entry.durationMs / 1000).toFixed(1)}s` : undefined].filter(Boolean).join(' · ') || undefined,
      }
    }
    case 'approved':
      return { icon: <CircleCheck className="size-4 text-green-600 dark:text-green-400" />, text: `approved${on}` }
    case 'refused':
    case 'rejected':
      return { icon: <MessageSquareText className="size-4 text-amber-600 dark:text-amber-400" />, text: `requested changes on${on}`, note: entry.detail }
    case 'message':
      return { icon: <MessageCircle className="size-4 text-muted-foreground" />, text: `sent a message to the agent${on ? ` on${on}` : ''}`, note: entry.detail }
    case 'asked questions':
      return { icon: <MessageCircleQuestion className="size-4 text-primary" />, text: `asked questions${on ? ` before writing${on}` : ''}`, note: entry.detail }
    case 'answered questions':
      return { icon: <MessageCircleQuestion className="size-4 text-muted-foreground" />, text: "answered the agent's questions" }
    case 'skipped questions':
      return { icon: <MessageCircleQuestion className="size-4 text-muted-foreground" />, text: "skipped the agent's questions" }
    case 'edited':
      return { icon: <Pencil className="size-4 text-muted-foreground" />, text: `edited the${on} document` }
    case 'pushed-to-jira':
      return { icon: <ExternalLink className="size-4 text-muted-foreground" />, text: 'pushed the US to Jira', note: entry.detail }
    case 'flagged-duplicate':
      return { icon: <Copy className="size-4 text-muted-foreground" />, text: 'created a similar requirement', note: entry.detail }
    default:
      return { text: entry.action, note: entry.detail }
  }
}

function ActorAvatar({ name, agent }: { name: string; agent: boolean }) {
  return (
    <span
      className={cn(
        'flex size-4 items-center justify-center rounded-full text-[8px] font-semibold',
        agent ? 'bg-primary/10 text-primary' : 'bg-muted text-foreground/70',
      )}
      aria-hidden="true"
    >
      {agent ? <Bot className="size-2.5" /> : name.slice(0, 1).toUpperCase()}
    </span>
  )
}
