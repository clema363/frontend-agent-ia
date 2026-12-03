import type { ReactNode } from 'react'
import { Columns3, Filter, FolderOpen, List, SlidersHorizontal, UserCheck, X } from 'lucide-react'
import { ColumnIcon, IssueTypeIcon, PriorityIcon } from '@/components/kanban/issue-meta'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { issueTypes, kanbanColumns, priorities, roles, type IssueType, type KanbanColumnId, type Priority, type Role } from '@/lib/domain'

export type KanbanView = 'board' | 'list'
export type KanbanScope = 'all' | 'mine'

// Multi-value filters, each stored in the URL as a comma-separated list.
export type KanbanFilters = {
  project: string[]
  type: IssueType[]
  priority: Priority[]
  column: KanbanColumnId[]
}
export type FilterKey = keyof KanbanFilters

type Option = { value: string; label: string; icon?: ReactNode }

type ToolbarProps = {
  // "Your review": only the stories the viewer's role can review (stored as ?review=mine).
  yourReview: boolean
  onYourReviewChange: (on: boolean) => void
  reviewCount: number
  filters: KanbanFilters
  onToggleFilter: (key: FilterKey, value: string) => void
  onClearFilter: (key: FilterKey) => void
  onClearAll: () => void
  projects: { id: string; name: string }[]
  view: KanbanView
  onViewChange: (view: KanbanView) => void
  role: Role
  onRoleChange: (role: Role) => void
  hiddenColumns: KanbanColumnId[]
  onToggleColumn: (column: KanbanColumnId) => void
}

type FilterGroup = { key: FilterKey; label: string; icon: ReactNode; options: Option[] }

function filterGroups(projects: { id: string; name: string }[]): FilterGroup[] {
  return [
    {
      key: 'column',
      label: 'Stage',
      icon: <ColumnIcon column="to-refine" />,
      options: kanbanColumns.map((column) => ({ value: column.id, label: column.title, icon: <ColumnIcon column={column.id} /> })),
    },
    {
      key: 'priority',
      label: 'Priority',
      icon: <PriorityIcon priority="Medium" className="text-muted-foreground" />,
      options: [...priorities].reverse().map((priority) => ({ value: priority, label: priority, icon: <PriorityIcon priority={priority} /> })),
    },
    {
      key: 'type',
      label: 'Issue type',
      icon: <IssueTypeIcon type="Story" className="text-muted-foreground" />,
      options: issueTypes.map((type) => ({ value: type, label: type, icon: <IssueTypeIcon type={type} /> })),
    },
    {
      key: 'project',
      label: 'Project',
      icon: <FolderOpen className="size-3.5 text-muted-foreground" />,
      options: projects.map((project) => ({ value: project.id, label: project.name })),
    },
  ]
}

// The Kanban toolbar lives in the page header: active filters as removable chips after the
// title (KanbanFilterChips), Filter / Display / view switch next to "New US" (KanbanToolbarActions).
export function KanbanToolbarActions(props: Omit<ToolbarProps, 'onClearFilter'>) {
  const { yourReview, onYourReviewChange, reviewCount, filters, onToggleFilter, onClearAll, projects } = props
  const groups = filterGroups(projects)
  const activeCount = groups.reduce((total, group) => total + filters[group.key].length, yourReview ? 1 : 0)

  return (
    <div className="flex items-center gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="sm" className={cn(activeCount > 0 && 'text-primary')} />}>
          <Filter />
          Filter
          {activeCount > 0 && <span className="rounded bg-primary/10 px-1 text-xs tabular-nums">{activeCount}</span>}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuCheckboxItem checked={yourReview} onCheckedChange={(checked) => onYourReviewChange(checked)} closeOnClick={false}>
            <UserCheck />
            Your review
            <span className={cn('ml-auto text-xs tabular-nums', reviewCount > 0 ? 'text-primary' : 'text-muted-foreground')}>{reviewCount}</span>
          </DropdownMenuCheckboxItem>
          <DropdownMenuSeparator />
          {groups.map((group) => (
            <DropdownMenuSub key={group.key}>
              <DropdownMenuSubTrigger>
                {group.icon}
                {group.label}
                {filters[group.key].length > 0 && (
                  <span className="ml-auto text-xs text-muted-foreground tabular-nums">{filters[group.key].length}</span>
                )}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="min-w-48">
                {group.options.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">Nothing to filter</p>}
                {group.options.map((option) => (
                  <DropdownMenuCheckboxItem
                    key={option.value}
                    checked={(filters[group.key] as string[]).includes(option.value)}
                    onCheckedChange={() => onToggleFilter(group.key, option.value)}
                  >
                    {option.icon}
                    <span className="truncate">{option.label}</span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ))}
          {activeCount > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onClearAll}>
                <X />
                Clear all filters
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <DisplayMenu {...props} />

      <div className="ml-1 flex items-center rounded-lg border p-0.5" role="group" aria-label="View">
        <ViewButton active={props.view === 'board'} onClick={() => props.onViewChange('board')} label="Board view">
          <Columns3 />
        </ViewButton>
        <ViewButton active={props.view === 'list'} onClick={() => props.onViewChange('list')} label="List view">
          <List />
        </ViewButton>
      </div>
    </div>
  )
}

export function KanbanFilterChips({
  yourReview,
  onYourReviewChange,
  filters,
  onClearFilter,
  onClearAll,
  projects,
}: Pick<ToolbarProps, 'yourReview' | 'onYourReviewChange' | 'filters' | 'onClearFilter' | 'onClearAll' | 'projects'>) {
  const activeGroups = filterGroups(projects).filter((group) => filters[group.key].length > 0)
  if (activeGroups.length === 0 && !yourReview) return null

  return (
    <div className="ml-3 flex min-w-0 items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&>*]:shrink-0">
      {yourReview && (
        <span className="flex h-6 items-center overflow-hidden rounded-md border text-xs">
          <span className="flex items-center gap-1 px-1.5 font-medium">
            <UserCheck className="size-3.5 text-muted-foreground" />
            Your review
          </span>
          <button
            type="button"
            aria-label="Remove Your review filter"
            onClick={() => onYourReviewChange(false)}
            className="flex h-full items-center border-l px-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        </span>
      )}
      {activeGroups.map((group) => {
        const labels = group.options.filter((option) => (filters[group.key] as string[]).includes(option.value))
        return (
          <span key={group.key} className="flex h-6 items-center overflow-hidden rounded-md border text-xs">
            <span className="flex items-center gap-1 px-1.5 text-muted-foreground">
              {group.icon}
              {group.label}
            </span>
            <span className="border-l px-1.5 text-muted-foreground">{labels.length > 1 ? 'is any of' : 'is'}</span>
            <span className="flex items-center gap-1 border-l px-1.5 font-medium">
              {labels.length > 2 ? `${labels.length} values` : labels.map((option) => option.label).join(', ')}
            </span>
            <button
              type="button"
              aria-label={`Remove ${group.label} filter`}
              onClick={() => onClearFilter(group.key)}
              className="flex h-full items-center border-l px-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="size-3" />
            </button>
          </span>
        )
      })}
      <Button variant="ghost" size="xs" onClick={onClearAll} className="text-muted-foreground">
        Clear
      </Button>
    </div>
  )
}

// Display options: who the viewer reviews as, and which board columns are shown.
function DisplayMenu({ role, onRoleChange, hiddenColumns, onToggleColumn }: Pick<ToolbarProps, 'role' | 'onRoleChange' | 'hiddenColumns' | 'onToggleColumn'>) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
        <SlidersHorizontal />
        Display
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>View as</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={role} onValueChange={(value) => onRoleChange(value as Role)}>
            {roles.map((item) => (
              <DropdownMenuRadioItem key={item} value={item} closeOnClick={false}>
                {item}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Columns</DropdownMenuLabel>
          {kanbanColumns.map((column) => (
            <DropdownMenuCheckboxItem
              key={column.id}
              checked={!hiddenColumns.includes(column.id)}
              onCheckedChange={() => onToggleColumn(column.id)}
            >
              <ColumnIcon column={column.id} />
              {column.title}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ViewButton({ active, onClick, label, children }: { active: boolean; onClick: () => void; label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      className={cn(
        'flex size-6 items-center justify-center rounded-md transition-colors [&_svg]:size-3.5',
        active ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {children}
    </button>
  )
}
