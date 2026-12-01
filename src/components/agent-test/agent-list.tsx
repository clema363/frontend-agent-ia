import { useState } from 'react'
import { CircleAlert, Plus, Search } from 'lucide-react'
import { AgentAvatar } from '@/components/agent-test/agent-avatar'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { agentIsRunning, agentPending, lastLine, type TestAgent } from '@/lib/agent-test'
import { cn } from '@/lib/utils'

// Left column: one line per agent, like a messaging app. The agent's face, its name, the time of the
// last message and that message on a second line ("En cours…" while it works).
export function AgentList({ agents, activeId, onSelect, onCreate }: {
  agents: TestAgent[]
  activeId: string | null
  onSelect: (id: string) => void
  onCreate: () => void
}) {
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const sorted = [...agents]
    .filter((agent) => !needle || agent.name.toLowerCase().includes(needle) || agent.card.toLowerCase().includes(needle))
    .sort((a, b) => b.updatedAt - a.updatedAt)

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r bg-background">
      <div className="flex items-center gap-1 px-3 pt-3 pb-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 text-muted-foreground">
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Escape') setQuery('') }}
            placeholder="Rechercher un agent"
            aria-label="Rechercher un agent"
            className="h-7 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
          />
        </label>
        <Tooltip>
          <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Nouvel agent" onClick={onCreate} className="text-muted-foreground hover:text-foreground" />}>
            <Plus />
          </TooltipTrigger>
          <TooltipContent side="bottom">Nouvel agent</TooltipContent>
        </Tooltip>
      </div>

      <p className="px-4 pt-2 pb-1.5 text-xs font-medium text-muted-foreground">Agents</p>
      <nav aria-label="Agents" className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {sorted.length === 0 && (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">
            {query ? `Aucun agent ne correspond à « ${query} ».` : 'Aucun agent. Crée le premier avec +.'}
          </p>
        )}
        <ul className="flex flex-col gap-0.5">
          {sorted.map((agent) => {
            const running = agentIsRunning(agent)
            const pending = !running && agentPending(agent)
            const active = agent.id === activeId
            return (
              <li key={agent.id}>
                <button
                  type="button"
                  onClick={() => onSelect(agent.id)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex w-full min-w-0 items-center gap-3 rounded-xl px-2.5 py-2.5 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                    active && 'bg-muted',
                  )}
                >
                  <span className="shrink-0"><AgentAvatar agent={agent} size={36} state={running ? 'thinking' : pending ? 'listening' : 'idle'} /></span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{agent.name}</span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{clock(agent.updatedAt)}</span>
                    </span>
                    {running ? (
                      <span className="text-xs font-medium text-blue-600 dark:text-blue-400">En cours…</span>
                    ) : pending ? (
                      <span className="flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-500">
                        <CircleAlert className="size-3.5" aria-hidden="true" /> À valider
                      </span>
                    ) : (
                      <span className="truncate text-xs text-muted-foreground">{lastLine(agent)}</span>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
    </aside>
  )
}

// "15:47" today, "lun." this week, "12/11" before.
function clock(at: number) {
  const date = new Date(at)
  const now = new Date()
  if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString('fr', { hour: '2-digit', minute: '2-digit' })
  if (now.getTime() - at < 6 * 86_400_000) return date.toLocaleDateString('fr', { weekday: 'short' })
  return date.toLocaleDateString('fr', { day: '2-digit', month: '2-digit' })
}
