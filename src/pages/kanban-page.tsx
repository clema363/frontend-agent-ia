import { useState, type ReactNode } from 'react'
import type * as React from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { Bot, EyeOff, GitPullRequest, Loader, MessageCircleQuestion, MessageSquareText, MoreHorizontal, Plus, SquareKanban, TriangleAlert } from 'lucide-react'
import { BoardScroller } from '@/components/kanban/board-scroller'
import { CodingAgentChip } from '@/components/kanban/coding-agent'
import { ColumnIcon, IssueTypeIcon, PriorityBars, PriorityIcon } from '@/components/kanban/issue-meta'
import { KanbanFilterChips, KanbanToolbarActions, type FilterKey, type KanbanFilters, type KanbanScope, type KanbanView } from '@/components/kanban/kanban-toolbar'
import { NewStoryDialog, type NewStoryInput } from '@/components/kanban/new-story-dialog'
import { PageHeader } from '@/components/layout/page-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { kanbanColumnStyle, useTheme } from '@/lib/theme'
import { cn, timeAgo } from '@/lib/utils'
import { ApiError } from '@/api/client'
import { toApiError } from '@/api/rtk-api'
import { useJournal, useMe, useProjects, useSavePreferences, useStories, useStoryMutations, useUpdateMe } from '@/api/hooks'
import { issueTypes, kanbanColumns, priorities, type KanbanColumnId, type NewStoryRequest, type Role, type UserStory } from '@/lib/domain'
import { canReview, stageForColumn, storyStatus } from '@/lib/story-workflow'

const filterKeys: FilterKey[] = ['project', 'type', 'priority', 'column']
const columnIds = kanbanColumns.map((column) => column.id)

// Reads a comma-separated URL list, keeping only known values when a whitelist is given.
function readList<T extends string>(params: URLSearchParams, key: string, allowed?: readonly T[]): T[] {
  const values = (params.get(key) ?? '').split(',').filter(Boolean) as T[]
  return allowed ? values.filter((value) => allowed.includes(value)) : values
}

export function KanbanPage() {
  // Kanban filters stay in the URL and are preserved when returning from a ticket.
  const [searchParams, setSearchParams] = useSearchParams()
  const { theme } = useTheme()
  const filters: KanbanFilters = {
    project: readList(searchParams, 'project'),
    type: readList(searchParams, 'type', issueTypes),
    priority: readList(searchParams, 'priority', priorities),
    column: readList(searchParams, 'column', columnIds),
  }
  const scope: KanbanScope = searchParams.get('review') === 'mine' ? 'mine' : 'all'
  const navigate = useNavigate()
  const selectedStoryId = searchParams.get('us')
  function updateParams(changes: Record<string, string | null>) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const [key, value] of Object.entries(changes)) {
          if (value === null) next.delete(key)
          else next.set(key, value)
        }
        return next
      },
      { replace: true },
    )
  }
  function toggleFilter(key: FilterKey, value: string) {
    const current = filters[key] as string[]
    const next = current.includes(value) ? current.filter((item) => item !== value) : [...current, value]
    updateParams({ [key]: next.length ? next.join(',') : null })
  }
  const clearFilters = () => updateParams({ ...Object.fromEntries(filterKeys.map((key) => [key, null])), review: null })
  const setYourReview = (on: boolean) => updateParams({ review: on ? 'mine' : null })

  const returnParams = new URLSearchParams(searchParams)
  returnParams.delete('us')
  const returnTo = `/kanban${returnParams.size ? `?${returnParams}` : ''}`
  function openStory(id: string) {
    navigate(`/kanban/${encodeURIComponent(id)}`, { state: { returnTo } })
  }
  // The signed-in user's business role (PATCH /auth/me) determines who can approve each stage.
  const { data: me } = useMe()
  const updateMe = useUpdateMe()
  const savePreferences = useSavePreferences()
  const role = me?.role ?? 'PO'
  const [error, setError] = useState<string>()
  const { data: allStories = [] } = useStories()
  const { data: projects = [] } = useProjects()
  const mutations = useStoryMutations()
  const matches = <T extends string>(values: T[], value: T) => values.length === 0 || values.includes(value)
  const matchingStories = allStories.filter(
    (story) => matches(filters.project, story.projectId)
      && matches(filters.type, story.type)
      && matches(filters.priority, story.priority)
      && matches(filters.column, story.column),
  )
  const mineCount = matchingStories.filter((story) => canReview(story, role)).length
  const stories = scope === 'mine' ? matchingStories.filter((story) => canReview(story, role)) : matchingStories
  const hasFilters = filterKeys.some((key) => filters[key].length > 0) || scope === 'mine'

  const onError = (cause: Error) => setError(cause instanceof ApiError ? describe(cause) : cause.message)
  const onSuccess = () => setError(undefined)

  // The title, parent epic and links are not part of POST /us; links are appended to the requirement.
  function createStory(input: NewStoryInput, force = false) {
    const body: NewStoryRequest = {
      need: [input.raw, ...input.contextLinks].join('\n'),
      project: input.projectId,
      priority: input.priority,
      issueTypeName: input.type,
      force,
    }
    mutations.create.trigger(body).unwrap().then((story) => {
      onSuccess()
      openStory(story.id)
    }).catch((error: unknown) => {
      const cause = toApiError(error)
      // 409: confirm before creating a story that resembles an existing requirement.
      if (cause.status === 409 && !force) {
        if (window.confirm(`${describe(cause)}\n\nCreate the US anyway?`)) createStory(input, true)
        return
      }
      onError(cause)
    })
  }

  // Board or list view: use the URL value if present, otherwise the user's saved preference.
  const view: KanbanView = searchParams.get('view') === 'list' || (!searchParams.get('view') && me?.preferences?.kanbanView === 'list') ? 'list' : 'board'
  function setView(value: KanbanView) {
    updateParams({ view: value })
    savePreferences.trigger({ kanbanView: value })
  }

  // Columns hidden from the board (Display menu), saved in the user's preferences.
  // savePreferences patches the cached profile optimistically, so the toggle is instant.
  const savedHidden = me?.preferences?.hiddenColumns
  const hidden = Array.isArray(savedHidden) ? savedHidden.filter((id): id is KanbanColumnId => columnIds.includes(id)) : []
  function toggleColumn(column: KanbanColumnId) {
    const next = hidden.includes(column) ? hidden.filter((id) => id !== column) : [...hidden, column]
    savePreferences.trigger({ hiddenColumns: next })
  }
  // A stage filter shows exactly the filtered columns; otherwise the Display preference applies.
  const visibleColumns = kanbanColumns.filter((column) =>
    filters.column.length ? filters.column.includes(column.id) : !hidden.includes(column.id),
  )

  // Comment counts per story, read from the journal.
  const { data: journal = [] } = useJournal()
  const commentCount = (story: UserStory) =>
    journal.filter((entry) => entry.usId === story.id && entry.detail && (entry.action === 'refused' || entry.action === 'rejected')).length
  // Latest journal entry per story: the card's "updated … ago" hint.
  const lastActivity = new Map<string, string>()
  for (const entry of journal) {
    const current = lastActivity.get(entry.usId)
    if (!current || entry.at > current) lastActivity.set(entry.usId, entry.at)
  }
  const projectName = (story: UserStory) => projects.find((item) => item.id === story.projectId)?.name
  const cardProps = (story: UserStory) => ({
    story,
    mine: canReview(story, role),
    comments: commentCount(story),
    onOpen: () => openStory(story.id),
  })

  const newStoryDialog = (trigger?: React.ReactElement) => (
    <NewStoryDialog projects={projects} epics={allStories.filter((story) => story.type === 'Epic')} onCreate={createStory} trigger={trigger} />
  )

  // Legacy panel links redirect to the full page.
  if (selectedStoryId) {
    return <Navigate to={`/kanban/${encodeURIComponent(selectedStoryId)}`} replace state={{ returnTo }} />
  }

  return (
    <>
      <PageHeader
        title="Kanban"
        icon={SquareKanban}
        trail={
          <KanbanFilterChips
            yourReview={scope === 'mine'}
            onYourReviewChange={setYourReview}
            filters={filters}
            onClearFilter={(key) => updateParams({ [key]: null })}
            onClearAll={clearFilters}
            projects={projects}
          />
        }
        actions={
          <>
            <KanbanToolbarActions
              yourReview={scope === 'mine'}
              onYourReviewChange={setYourReview}
              reviewCount={mineCount}
              filters={filters}
              onToggleFilter={toggleFilter}
              onClearAll={clearFilters}
              projects={projects}
              view={view}
              onViewChange={setView}
              role={role}
              onRoleChange={(value: Role) => updateMe.trigger({ role: value })}
              hiddenColumns={hidden}
              onToggleColumn={toggleColumn}
            />
            {newStoryDialog()}
          </>
        }
      />

      {/* Full-height page: the header stays on top, only the board (or the list) scrolls. */}
      <div className="flex min-h-0 flex-1 flex-col">
        {error && (
          <Alert variant="destructive" className="mx-4 mt-3 w-auto">
            <TriangleAlert />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {hasFilters && stories.length === 0 && (
          <p role="status" className="mx-4 mt-3 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            No tickets match these filters{scope === 'mine' ? ` for your role (${role})` : ''}. Change or clear the filters to see more tickets.
          </p>
        )}

        {view === 'board' ? (
          // Multica board metrics: 280px columns (p-2, then a p-1 card area), 16px apart, 8px between cards.
          <BoardScroller className="gap-4 px-4 pt-3 pb-2">
            {visibleColumns.map((column) => {
              const columnStories = stories.filter((story) => story.column === column.id)
              return (
                <section
                  key={column.id}
                  className="flex min-h-0 w-[280px] shrink-0 flex-col rounded-xl bg-[color-mix(in_oklab,var(--muted)_40%,transparent)] p-2"
                  style={kanbanColumnStyle(theme.kanbanColumns[column.id])}
                >
                  <BoardColumnHeader
                    column={column}
                    count={columnStories.length}
                    onHide={filters.column.length ? undefined : () => toggleColumn(column.id)}
                    // New stories always start in the first column.
                    add={column.id === kanbanColumns[0].id ? newStoryDialog(<ColumnButton label="New US"><Plus /></ColumnButton>) : undefined}
                  />
                  {/* Vertical-only scroller: overscroll-y keeps horizontal swipes chaining to the board. */}
                  <div data-column-list className="flex min-h-0 flex-1 cursor-auto flex-col gap-2 overflow-x-hidden overflow-y-auto overscroll-y-contain rounded-lg p-1 scrollbar-thin">
                    {columnStories.length === 0 ? (
                      <p className="py-8 text-center text-xs text-muted-foreground">No US</p>
                    ) : (
                      columnStories.map((story) => (
                        <StoryCard key={story.id} {...cardProps(story)} role={role} updatedAt={lastActivity.get(story.id)} />
                      ))
                    )}
                  </div>
                </section>
              )
            })}
          </BoardScroller>
        ) : (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pt-3 pb-6">
            {visibleColumns.map((column) => {
              const columnStories = stories.filter((story) => story.column === column.id)
              return (
                <section key={column.id}>
                  <ColumnHeader column={column} count={columnStories.length} className="h-9 rounded-md bg-muted/50 px-3" />
                  {columnStories.length > 0 && (
                    <ul className="divide-y">
                      {columnStories.map((story) => (
                        <StoryRow key={story.id} {...cardProps(story)} project={projectName(story)} />
                      ))}
                    </ul>
                  )}
                </section>
              )
            })}
          </div>
        )}
      </div>
    </>
  )
}

  type Column = (typeof kanbanColumns)[number]

  function ColumnHeader({ column, count, className }: { column: Column; count: number; className?: string }) {
    return (
      <h2 className={cn('flex items-center gap-2 text-sm font-medium', className)}>
        <ColumnIcon column={column.id} />
        {column.title}
        <span className="font-normal text-muted-foreground tabular-nums">{count}</span>
        <span className="ml-2 flex items-center gap-1 text-xs font-normal text-muted-foreground">
          <Bot className="size-3.5" aria-hidden="true" />
          {column.agent}
        </span>
      </h2>
    )
  }

  // Board column header (Multica): status icon, title and count on the left; menu and add on the right.
  function BoardColumnHeader({ column, count, add, onHide }: { column: Column; count: number; add?: ReactNode; onHide?: () => void }) {
    return (
      <div className="mb-2 flex h-7 items-center justify-between gap-2 px-1.5">
        <h2 className="flex min-w-0 items-center gap-2">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold">
            <ColumnIcon column={column.id} className="size-3" />
            <span className="truncate">{column.title}</span>
          </span>
          <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
        </h2>
        <div className="flex shrink-0 items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger render={<ColumnButton label="Column actions" />}>
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="flex items-center gap-1.5">
                  <Bot className="size-3.5" aria-hidden="true" />
                  {column.agent}
                </DropdownMenuLabel>
              </DropdownMenuGroup>
              {onHide && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={onHide}>
                    <EyeOff />
                    Hide column
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          {add}
        </div>
      </div>
    )
  }

  function ColumnButton({ label, ...props }: React.ComponentProps<'button'> & { label: string }) {
    return (
      <button
        type="button"
        aria-label={label}
        className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground [&_svg]:size-3.5"
        {...props}
      />
    )
  }

  type StoryItemProps = {
    story: UserStory
    // The current stage document is awaiting approval from the selected role.
    mine: boolean
    comments: number
    onOpen: () => void
  }

  // Card, laid out like Multica's board card: priority + key, title, chips, then assignee and last update.
  function StoryCard({ story, mine, comments, onOpen, role, updatedAt }: StoryItemProps & { role: Role; updatedAt?: string }) {
    const stage = stageForColumn(story.column)
    const status = storyStatus(story)
    const hasChips = Boolean(story.parentKey) || status === 'needs-input' || status === 'changes-requested' || comments > 0 || Boolean(story.codingAgent?.pullRequest || story.codingAgent?.status === 'failed')
    return (
      <article
        className={cn(
          'relative rounded-lg border-[0.5px] border-border bg-card px-2.5 py-3 text-card-foreground shadow-[0_1px_2px_rgb(15_23_42/0.04),0_1px_1px_rgb(15_23_42/0.03)] transition-colors hover:border-foreground/15 hover:bg-muted dark:shadow-[0_1px_2px_rgb(0_0_0/0.2),0_1px_1px_rgb(0_0_0/0.16)]',
          mine && 'ring-1 ring-primary/40',
        )}
      >
        {/* Row 1: priority + key (left), agent activity (right). */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="inline-flex size-5 shrink-0 items-center justify-center">
              <PriorityBars priority={story.priority} className={priorityColor[story.priority]} />
            </span>
            <p className="truncate text-xs text-muted-foreground">{story.key}</p>
            <IssueTypeIcon type={story.type} className="size-3" />
          </div>
          {status === 'agent-working' && <Loader className="size-3.5 shrink-0 animate-spin text-muted-foreground" aria-label={`${stage?.agent ?? 'Agent'} is working`} />}
        </div>

        {/* Row 2: title. The button's expanded pseudo-element makes the entire card clickable. */}
        <h3 className="mt-1 line-clamp-2 text-sm leading-snug font-medium">
          <button
            type="button"
            onClick={onOpen}
            className="text-left after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {story.title}
          </button>
        </h3>

        {/* Chip row: parent epic, questions, review comments, merge request. */}
        {hasChips && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {story.parentKey && <Chip>{story.parentKey}</Chip>}
            {status === 'needs-input' && (
              <Chip className="bg-primary/10 text-primary" title={`${stage?.agent} has questions for you`}>
                <MessageCircleQuestion className="size-3" aria-hidden="true" />
                Questions
              </Chip>
            )}
            {(comments > 0 || status === 'changes-requested') && (
              <Chip
                className={cn(status === 'changes-requested' && 'bg-amber-500/10 text-amber-700 dark:text-amber-400')}
                title={status === 'changes-requested' ? 'Changes requested' : `${comments} comments`}
              >
                <MessageSquareText className="size-3" aria-hidden="true" />
                {comments > 0 ? comments : 'Changes'}
              </Chip>
            )}
            {(story.codingAgent?.pullRequest || story.codingAgent?.status === 'failed') && <MergeRequestChip run={story.codingAgent} />}
          </div>
        )}

        {/* Meta row: assignee agent (left), reviewers or last update (right). */}
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5">
            <AgentFace column={story.column} working={status === 'agent-working' || story.codingAgent?.status === 'working'} />
            <span className="min-w-0 truncate text-xs text-foreground">{story.codingAgent?.agent ?? stage?.agent ?? 'OpenCode'}</span>
          </span>
          {status === 'to-review' && stage ? (
            <Reviewers approvers={stage.approvers} role={role} mine={mine} />
          ) : (
            updatedAt && <span className="shrink-0 text-xs text-muted-foreground">Updated {timeAgo(updatedAt)}</span>
          )}
        </div>
      </article>
    )
  }

  const priorityColor: Record<UserStory['priority'], string> = {
    High: 'text-orange-500',
    Medium: 'text-amber-500',
    Low: 'text-muted-foreground',
  }

  // Small rounded chip (Multica's project / label chips).
  function Chip({ className, ...props }: React.ComponentProps<'span'>) {
    return (
      <span
        className={cn('inline-flex max-w-40 items-center gap-1 rounded-full bg-muted/60 px-1.5 py-0.5 text-[11px] leading-[15px] text-muted-foreground', className)}
        {...props}
      />
    )
  }

  // Small static agent face (no WebGL: a board holds dozens of them), tinted by the column.
  const agentColors: Record<UserStory['column'], string> = {
    'to-author': '#8b5cf6',
    'to-refine': '#f97316',
    'to-specify': '#14b8a6',
    'review-for-dev': '#6366f1',
    coding: '#22c55e',
  }

  function AgentFace({ column, working }: { column: UserStory['column']; working?: boolean }) {
    const color = agentColors[column]
    return (
      <span
        className={cn('relative flex size-5 shrink-0 items-center justify-center gap-[3px] rounded-full', working && 'animate-pulse')}
        style={{ background: `radial-gradient(circle at 35% 30%, color-mix(in oklch, ${color} 25%, white), ${color} 75%)` }}
        aria-hidden="true"
      >
        <span className="h-1.5 w-[3px] rounded-full bg-black/75" />
        <span className="h-1.5 w-[3px] rounded-full bg-black/75" />
      </span>
    )
  }

  // Roles expected to approve, as stacked avatars; the viewer's own role is ringed.
  function Reviewers({ approvers, role, mine }: { approvers: Role[]; role: Role; mine: boolean }) {
    return (
      <span className="ml-auto flex shrink-0 items-center -space-x-1" title={`Validation by ${approvers.join(' or ')}`}>
        {approvers.map((approver) => (
          <span
            key={approver}
            className={cn(
              'flex size-5 items-center justify-center rounded-full border-2 border-card text-[8px] font-semibold',
              mine && approver === role ? 'z-10 bg-primary/10 text-primary ring-1 ring-primary' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200',
            )}
          >
            {approver.slice(0, 2).toUpperCase()}
          </span>
        ))}
      </span>
    )
  }

  // Coding column footer: merge request state instead of the stage agent.
  // Coding column chip: merge request and pipeline state.
  function MergeRequestChip({ run }: { run: NonNullable<UserStory['codingAgent']> }) {
    const mr = run.pullRequest
    const failed = run.status === 'failed' || mr?.ci === 'failed'
    return (
      <Chip className={failed ? 'bg-red-500/10 text-red-600 dark:text-red-400' : 'bg-green-500/10 text-green-700 dark:text-green-400'}>
        <GitPullRequest className="size-3" aria-hidden="true" />
        {failed ? (mr ? `CI failed !${mr.number}` : 'Failed') : `MR !${mr?.number}`}
      </Chip>
    )
  }

function StoryRow({ story, mine, comments, onOpen, project }: StoryItemProps & { project?: string }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex h-10 w-full items-center gap-3 px-3 text-left text-sm transition-colors hover:bg-muted/50">
        <span className={cn('size-1.5 shrink-0 rounded-full', mine ? 'bg-primary' : 'bg-transparent')} aria-hidden="true" />
        <PriorityIcon priority={story.priority} />
        <IssueTypeIcon type={story.type} />
        <span className="w-16 shrink-0 font-mono text-xs text-muted-foreground">{story.key}</span>
        <span className="min-w-0 flex-1 truncate font-medium">{story.title}</span>
        <span className="flex shrink-0 items-center gap-2.5">
          <StoryIndicators story={story} mine={mine} comments={comments} />
        </span>
        {project && <span className="hidden w-40 shrink-0 truncate text-right text-xs text-muted-foreground md:block">{project}</span>}
      </button>
    </li>
  )
}

// Story indicators: current stage status, comments, approvers and coding agent.
function StoryIndicators({ story, mine, comments }: Omit<StoryItemProps, 'onOpen'>) {
  const stage = stageForColumn(story.column)
  const status = storyStatus(story)

  return (
    <>
      {status === 'needs-input' && (
        <span className="flex items-center gap-1 rounded-full bg-primary/10 px-1.5 py-px text-xs text-primary" title={`${stage?.agent} has questions for you`}>
          <MessageCircleQuestion className="size-3.5" aria-hidden="true" />
          Questions
        </span>
      )}
      {status === 'agent-working' && (
        <span className="flex items-center gap-1 text-xs text-muted-foreground" title={`${stage?.agent} is working`}>
          <Loader className="size-3.5 animate-spin" aria-hidden="true" />
          Agent
        </span>
      )}
      {comments > 0 && (
        <span
          className={cn('flex items-center gap-1 text-xs tabular-nums', status === 'changes-requested' ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground')}
          title={status === 'changes-requested' ? 'Changes requested' : `${comments} comments`}
        >
          <MessageSquareText className="size-3.5" aria-hidden="true" />
          {comments}
        </span>
      )}
      {status === 'changes-requested' && comments === 0 && (
        <MessageSquareText className="size-3.5 text-amber-700 dark:text-amber-400" aria-label="Changes requested" />
      )}
      {story.codingAgent && <CodingAgentChip run={story.codingAgent} />}
      {status === 'to-review' && stage && (
        <span className={cn('ml-auto text-xs', mine ? 'font-medium text-primary' : 'text-muted-foreground')} title={`Validation by ${stage.approvers.join(' or ')}`}>
          {mine ? 'Your review' : stage.approvers.join(' · ')}
        </span>
      )}
    </>
  )
}

function describe(error: ApiError) {
  const detail = error.detail
  if (typeof detail === 'string') return detail
  if (detail && typeof detail === 'object' && 'message' in detail) return String(detail.message)
  return `Request failed (${error.status})`
}
