import { useState, type ReactNode } from 'react'
import type * as React from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router'
import { Bot, GitPullRequest, Loader, MessageCircleQuestion, MessageSquareText, Plus, SquareKanban, TriangleAlert } from 'lucide-react'
import { BoardScroller } from '@/components/kanban/board-scroller'
import { CodingAgentChip } from '@/components/kanban/coding-agent'
import { ColumnIcon, IssueTypeIcon, PriorityIcon } from '@/components/kanban/issue-meta'
import { KanbanToolbar, type FilterKey, type KanbanFilters, type KanbanScope, type KanbanView } from '@/components/kanban/kanban-toolbar'
import { NewStoryDialog, type NewStoryInput } from '@/components/kanban/new-story-dialog'
import { PageHeader } from '@/components/layout/page-header'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { kanbanColumnStyle, useTheme } from '@/lib/theme'
import { cn } from '@/lib/utils'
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
  const clearFilters = () => updateParams(Object.fromEntries(filterKeys.map((key) => [key, null])))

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
      <PageHeader title="Kanban" icon={SquareKanban} actions={newStoryDialog()} />

      {/* Full-height page: the toolbar stays on top, only the board (or the list) scrolls. */}
      <div className="flex min-h-0 flex-1 flex-col">
        <KanbanToolbar
          scope={scope}
          onScopeChange={(value) => updateParams({ review: value === 'mine' ? 'mine' : null })}
          counts={{ all: matchingStories.length, mine: mineCount }}
          filters={filters}
          onToggleFilter={toggleFilter}
          onClearFilter={(key) => updateParams({ [key]: null })}
          onClearAll={clearFilters}
          projects={projects}
          view={view}
          onViewChange={setView}
          role={role}
          onRoleChange={(value: Role) => updateMe.trigger({ role: value })}
          hiddenColumns={hidden}
          onToggleColumn={toggleColumn}
        />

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
          // Multica-style board: fixed-width columns on a canvas that pans left and right.
          <BoardScroller className="px-4 pt-3 pb-2">
            {visibleColumns.map((column) => {
              const columnStories = stories.filter((story) => story.column === column.id)
              return (
                <section
                  key={column.id}
                  className="flex min-h-0 w-80 shrink-0 flex-col rounded-xl p-1"
                  style={kanbanColumnStyle(theme.kanbanColumns[column.id])}
                >
                  <ColumnHeader
                    column={column}
                    count={columnStories.length}
                    className="h-9 px-2"
                    // New stories always start in the first column.
                    add={column.id === kanbanColumns[0].id ? newStoryDialog(<ColumnButton label="New US"><Plus /></ColumnButton>) : undefined}
                  />
                  {/* Vertical-only scroller: overscroll-y keeps horizontal swipes chaining to the board. */}
                  <div data-column-list className="-mx-1 flex min-h-0 flex-1 cursor-auto flex-col gap-2 overflow-x-hidden overflow-y-auto overscroll-y-contain px-1 pt-2 pb-1 scrollbar-thin">
                    {columnStories.map((story) => (
                      <StoryCard key={story.id} {...cardProps(story)} role={role} />
                    ))}
                  </div>
                </section>
              )
            })}
            {/* Trailing spacer so the last column can scroll clear of the right arrow. */}
            <div className="w-1 shrink-0" aria-hidden="true" />
          </BoardScroller>
        ) : (
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pt-3 pb-6">
            {visibleColumns.map((column) => {
              const columnStories = stories.filter((story) => story.column === column.id)
              return (
                <section key={column.id}>
                  <ColumnHeader column={column} count={columnStories.length} className="h-9 rounded-md bg-muted/50 px-3" showAgent />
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

  function ColumnHeader({ column, count, className, showAgent, add }: { column: Column; count: number; className?: string; showAgent?: boolean; add?: ReactNode }) {
    return (
      <h2 className={cn('flex items-center gap-2 text-sm font-medium', className)}>
        <ColumnIcon column={column.id} />
        {column.title}
        <span className="font-normal text-muted-foreground tabular-nums">{count}</span>
        {showAgent ? (
          <span className="ml-2 flex items-center gap-1 text-xs font-normal text-muted-foreground">
            <Bot className="size-3.5" aria-hidden="true" />
            {column.agent}
          </span>
        ) : (
          <span className="ml-auto flex items-center gap-0.5">
            {add}
            <Tooltip>
              <TooltipTrigger render={<ColumnButton label={column.agent} />}>
                <Bot />
              </TooltipTrigger>
              <TooltipContent>{column.agent}</TooltipContent>
            </Tooltip>
          </span>
        )}
      </h2>
    )
  }

  function ColumnButton({ label, ...props }: React.ComponentProps<'button'> & { label: string }) {
    return (
      <button
        type="button"
        aria-label={label}
        className="flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground [&_svg]:size-3.5"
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

  // Card: key and parent, type and priority, title, then the stage agent, comments and reviewers.
  function StoryCard({ story, mine, comments, onOpen, role }: StoryItemProps & { role: Role }) {
    const stage = stageForColumn(story.column)
    const status = storyStatus(story)
    return (
      <article
        className={cn(
          'relative flex flex-col gap-2 rounded-xl border border-black/5 bg-card/85 p-3 text-sm text-card-foreground shadow-[0_1px_2px_rgb(0_0_0/0.06)] transition-colors hover:bg-card dark:border-white/10',
          mine && 'ring-1 ring-primary/30',
        )}
      >
        <div className="flex h-5 items-center gap-1.5 text-xs">
          <span className="font-mono text-muted-foreground">{story.key}</span>
          {story.parentKey && (
            <span className="rounded bg-muted px-1 py-px text-[10px] font-semibold text-foreground/70">{story.parentKey}</span>
          )}
          <span className="ml-auto flex items-center gap-1.5">
            <IssueTypeIcon type={story.type} />
            <PriorityIcon priority={story.priority} />
          </span>
        </div>
        <h3 className="line-clamp-3 leading-snug font-medium">
          {/* The button's expanded pseudo-element makes the entire card clickable. */}
          <button
            type="button"
            onClick={onOpen}
            className="text-left after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
          >
            {story.title}
          </button>
        </h3>
        <div className="flex min-h-6 items-center gap-2 text-xs text-muted-foreground">
          {story.codingAgent ? (
            <MergeRequestStatus run={story.codingAgent} />
          ) : (
            stage && (
              <span className="flex min-w-0 items-center gap-1.5" title={status === 'agent-working' ? `${stage.agent} is working` : stage.agent}>
                <AgentFace column={story.column} working={status === 'agent-working'} />
                <span className="truncate">{stage.agent}</span>
              </span>
            )
          )}
          {status === 'needs-input' && (
            <span className="flex items-center gap-1 text-primary" title={`${stage?.agent} has questions for you`}>
              <MessageCircleQuestion className="size-3.5" aria-hidden="true" />
              Questions
            </span>
          )}
          {(comments > 0 || status === 'changes-requested') && (
            <span
              className={cn('flex items-center gap-1 tabular-nums', status === 'changes-requested' && 'text-amber-700 dark:text-amber-400')}
              title={status === 'changes-requested' ? 'Changes requested' : `${comments} comments`}
            >
              <MessageSquareText className="size-3.5" aria-hidden="true" />
              {comments > 0 ? comments : 'Changes'}
            </span>
          )}
          {status === 'to-review' && stage && <Reviewers approvers={stage.approvers} role={role} mine={mine} />}
        </div>
      </article>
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
      <span className="ml-auto flex items-center -space-x-1.5" title={`Validation by ${approvers.join(' or ')}`}>
        {approvers.map((approver) => (
          <span
            key={approver}
            className={cn(
              'flex size-6 items-center justify-center rounded-full border-2 border-card text-[9px] font-semibold',
              mine && approver === role ? 'z-10 bg-primary/10 text-primary ring-2 ring-primary' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200',
            )}
          >
            {approver.slice(0, 2).toUpperCase()}
          </span>
        ))}
      </span>
    )
  }

  // Coding column footer: merge request state instead of the stage agent.
  function MergeRequestStatus({ run }: { run: NonNullable<UserStory['codingAgent']> }) {
    const mr = run.pullRequest
    if (run.status === 'failed' || mr?.ci === 'failed') {
      return (
        <span className="flex items-center gap-1.5 text-red-600 dark:text-red-400">
          <GitPullRequest className="size-3.5" aria-hidden="true" />
          {mr ? `CI failed !${mr.number}` : 'Failed'}
        </span>
      )
    }
    if (mr) {
      return (
        <span className="flex items-center gap-1.5 text-green-600 dark:text-green-400">
          <GitPullRequest className="size-3.5" aria-hidden="true" />
          MR created !{mr.number}
        </span>
      )
    }
    return (
      <span className="flex items-center gap-1.5">
        <AgentFace column="coding" working={run.status === 'working'} />
        {run.agent} is coding
      </span>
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
