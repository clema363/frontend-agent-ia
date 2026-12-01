import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Bot } from 'lucide-react'
import { useProjects } from '@/api/hooks'
import { AgentAvatar } from '@/components/agent-test/agent-avatar'
import { AgentList } from '@/components/agent-test/agent-list'
import { AgentMessage } from '@/components/agent-test/agent-message'
import { AgentPanel } from '@/components/agent-test/agent-panel'
import { NewAgentDialog } from '@/components/agent-test/new-agent-dialog'
import { PageHeader } from '@/components/layout/page-header'
import AIConversation from '@/components/smoothui/ai-conversation'
import type { AIState } from '@/components/smoothui/ai-core'
import AIMessage from '@/components/smoothui/ai-message'
import AIPromptInput from '@/components/smoothui/ai-prompt-input'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  appendMemory,
  buildAgentTurn,
  createAgent,
  delegationTurns,
  loadAgents,
  modelOptions,
  nextId,
  reasoningOptions,
  saveAgents,
  simulateAgentReply,
  toolLabel,
  type AgentTurn,
  type DelegateStep,
  type ModelKind,
  type Routine,
  type TestAgent,
} from '@/lib/agent-test'
import { cn } from '@/lib/utils'

const PANEL_KEY = 'atlas.agentTest.panelOpen'

// Test page for agents: one chat per agent (left), the chat (center), and the agent's settings (right),
// opened from its face at the top of the chat. Nothing here touches the existing Story chat.
export function AgentTestPage() {
  const [params, setParams] = useSearchParams()
  const { data: projects = [] } = useProjects()
  const [agents, setAgents] = useState<TestAgent[]>(loadAgents)
  useEffect(() => saveAgents(agents), [agents])
  const [panelOpen, setPanelOpen] = useState(() => {
    try { return localStorage.getItem(PANEL_KEY) !== 'false' } catch { return true }
  })
  const [memoryOpen, setMemoryOpen] = useState(false)
  const [creating, setCreating] = useState(false)

  // Each agent replies on its own: several can work in parallel.
  const stops = useRef(new Map<string, () => void>())
  useEffect(() => () => stops.current.forEach((stop) => stop()), [])

  const agent = agents.find((item) => item.id === params.get('agent')) ?? [...agents].sort((a, b) => b.updatedAt - a.updatedAt)[0]
  const running = agent?.turns.find((turn): turn is AgentTurn => turn.from === 'agent' && turn.status !== 'done')
  const state: AIState = running ? (running.status === 'thinking' ? 'thinking' : 'streaming') : 'idle'

  function select(id: string) {
    setParams({ agent: id }, { replace: true })
  }

  function togglePanel(open = !panelOpen) {
    setPanelOpen(open)
    try { localStorage.setItem(PANEL_KEY, String(open)) } catch { /* per-browser preference only */ }
  }

  function patchAgent(id: string, patch: (agent: TestAgent) => TestAgent) {
    setAgents((current) => current.map((item) => (item.id === id ? patch(item) : item)))
  }

  // When a turn finishes: a fact to remember goes to the agent's MEMORY.md, and every agent it called
  // keeps the exchange in its own chat, so its history stays complete.
  function updateTurn(agentId: string, next: AgentTurn) {
    setAgents((current) => {
      const owner = current.find((item) => item.id === agentId)
      const before = owner?.turns.find((turn) => turn.id === next.id)
      const finished = next.status === 'done' && before?.from === 'agent' && before.status !== 'done'
      const delegations = finished ? next.steps.filter((step): step is DelegateStep => step.kind === 'delegate') : []
      return current.map((item) => {
        if (item.id === agentId) {
          return {
            ...item,
            memory: finished && next.remembered ? appendMemory(item.memory, next.remembered) : item.memory,
            turns: item.turns.map((turn) => (turn.id === next.id ? next : turn)),
          }
        }
        const received = delegations.filter((step) => step.agentId === item.id)
        if (!received.length) return item
        return { ...item, updatedAt: Date.now(), turns: [...item.turns, ...received.flatMap((step) => delegationTurns(step, agentId))] }
      })
    })
  }

  function start(target: TestAgent, turn: AgentTurn, userText?: string) {
    patchAgent(target.id, (item) => ({
      ...item,
      updatedAt: Date.now(),
      turns: [...item.turns, ...(userText ? [{ id: nextId('turn'), from: 'user' as const, text: userText, at: Date.now() }] : []), turn],
    }))
    stops.current.set(target.id, simulateAgentReply(turn, (next) => updateTurn(target.id, next)))
  }

  function send(text: string) {
    if (!agent || running) return
    start(agent, buildAgentTurn(nextId('turn'), text, agent, agents), text)
  }

  function runRoutine(routine: Routine) {
    if (!agent || running) return
    start(agent, buildAgentTurn(nextId('turn'), routine.prompt, agent, agents, routine.name))
  }

  function stop() {
    if (!agent || !running) return
    stops.current.get(agent.id)?.()
    updateTurn(agent.id, { ...running, status: 'done' })
  }

  function create(draft: Parameters<typeof createAgent>[0]) {
    const created = createAgent(draft)
    setAgents((current) => [created, ...current])
    select(created.id)
    togglePanel(true)
  }

  function remove(id: string) {
    stops.current.get(id)?.()
    setAgents((current) => current.filter((item) => item.id !== id).map((item) => ({ ...item, callable: item.callable.filter((other) => other !== id) })))
    setParams({}, { replace: true })
  }

  const models = modelOptions.map(({ value, short }) => ({ value, label: short }))

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader title="Agent test" icon={Bot} />
      <div className="flex min-h-0 flex-1">
        <AgentList agents={agents} activeId={agent?.id ?? null} onSelect={select} onCreate={() => setCreating(true)} />

        <div className="relative flex min-w-0 flex-1 flex-col">
          {!agent ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm text-muted-foreground">Aucun agent pour l’instant.</p>
              <Button onClick={() => setCreating(true)}>Créer un agent</Button>
            </div>
          ) : (
            <>
              {/* The agent's face at the top of the chat opens its settings. */}
              <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center">
                <button
                  type="button"
                  onClick={() => togglePanel()}
                  aria-expanded={panelOpen}
                  aria-label={`${panelOpen ? 'Masquer' : 'Afficher'} les réglages de ${agent.name}`}
                  className={cn(
                    'pointer-events-auto flex items-center gap-2 rounded-full border bg-background py-1 pr-3.5 pl-1.5 text-sm font-medium shadow-xs transition-colors hover:bg-muted',
                    panelOpen && 'bg-muted',
                  )}
                >
                  <AgentAvatar agent={agent} size={24} state={state} />
                  {agent.name}
                </button>
              </div>

              {agent.turns.length === 0 ? (
                <EmptyChat agent={agent} onSend={send} />
              ) : (
                <AIConversation
                  className="flex-1"
                  contentKey={JSON.stringify(agent.turns.map((t) => (t.from === 'agent' ? t.status + t.steps.map((s) => s.status).join() : t.id)))}
                >
                  <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pt-16 pb-6">
                    {agent.turns.map((turn) =>
                      turn.from === 'user' ? (
                        turn.viaAgentId ? (
                          <FromAgentMessage key={turn.id} text={turn.text} caller={agents.find((item) => item.id === turn.viaAgentId)} onOpen={select} />
                        ) : (
                          <AIMessage key={turn.id} from="user" copyText={turn.text}>
                            <p className="whitespace-pre-wrap">{turn.text}</p>
                          </AIMessage>
                        )
                      ) : (
                        <AgentMessage
                          key={turn.id}
                          turn={turn}
                          agent={agent}
                          agents={agents}
                          onChange={(next) => updateTurn(agent.id, next)}
                          onOpenMemory={() => { togglePanel(true); setMemoryOpen(true) }}
                        />
                      ),
                    )}
                  </div>
                </AIConversation>
              )}

              <div className="mx-auto w-full max-w-3xl px-4 pb-4">
                <AIPromptInput
                  aria-label={`Message à ${agent.name}`}
                  placeholder={`Message à ${agent.name}`}
                  state={state}
                  onSubmit={send}
                  onStop={stop}
                >
                  <Select
                    items={models}
                    value={agent.model}
                    onValueChange={(value) => value && patchAgent(agent.id, (item) => ({ ...item, model: value as ModelKind }))}
                  >
                    <SelectTrigger size="sm" className="border-0 bg-muted/60 shadow-none" aria-label="Modèle">
                      <SelectValue />
                      <span className="text-muted-foreground">{reasoningOptions.find((option) => option.value === agent.reasoning)?.label}</span>
                    </SelectTrigger>
                    <SelectContent>
                      {models.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </AIPromptInput>
              </div>
            </>
          )}
        </div>

        {agent && panelOpen && (
          <AgentPanel
            key={agent.id}
            agent={agent}
            agents={agents}
            projects={projects}
            memoryOpen={memoryOpen}
            onMemoryOpenChange={setMemoryOpen}
            onChange={(patch) => patchAgent(agent.id, (item) => ({ ...item, ...patch }))}
            onRunRoutine={runRoutine}
            onDelete={() => remove(agent.id)}
            onClose={() => togglePanel(false)}
          />
        )}
      </div>
      <NewAgentDialog open={creating} onOpenChange={setCreating} onCreate={create} />
    </div>
  )
}

// A message another agent sent while delegating a task: its face and name instead of a user bubble.
function FromAgentMessage({ text, caller, onOpen }: { text: string; caller?: TestAgent; onOpen: (id: string) => void }) {
  if (!caller) return null
  return (
    <div className="flex flex-col items-end gap-1">
      <button type="button" onClick={() => onOpen(caller.id)} className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
        <AgentAvatar agent={caller} size={16} /> Demande de {caller.name}
      </button>
      <div className="max-w-[80%] rounded-2xl border bg-muted/60 px-4 py-2.5 text-sm">{text}</div>
    </div>
  )
}

// A fresh agent: its face, what it does, and a few first questions built from its tools.
function EmptyChat({ agent, onSend }: { agent: TestAgent; onSend: (text: string) => void }) {
  const ideas: Partial<Record<string, string>> = {
    board: 'Quelles US sont bloquées en review ?',
    search: 'Y a-t-il des doublons dans le backlog ?',
    journal: 'Combien de tokens ce mois-ci ?',
    gitlab: 'Qu’est-ce qui a été mergé cette semaine ?',
    jira: 'Quels tickets Jira n’ont pas de description ?',
    confluence: 'Que dit Confluence sur le rejet de paiement ?',
  }
  const suggestions = agent.tools.map((tool) => ideas[tool]).filter(Boolean).slice(0, 3) as string[]
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <AgentAvatar agent={agent} size={64} live />
      <div className="max-w-md">
        <h2 className="text-lg font-medium">{agent.name}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{agent.card}</p>
        <p className="mt-2 text-xs text-muted-foreground">Outils : {agent.tools.map(toolLabel).join(', ') || 'aucun'}</p>
      </div>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2">
          {suggestions.map((suggestion) => (
            <Button key={suggestion} variant="outline" size="sm" className="rounded-full font-normal" onClick={() => onSend(suggestion)}>
              {suggestion}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}

