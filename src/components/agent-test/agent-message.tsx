import { useState } from 'react'
import { motion } from 'motion/react'
import { BookmarkPlus, ChevronDown, Repeat } from 'lucide-react'
import { AgentAvatar } from '@/components/agent-test/agent-avatar'
import { Markdown } from '@/components/markdown'
import type { AIState } from '@/components/smoothui/ai-core'
import AIApproval from '@/components/smoothui/ai-approval'
import AIMessage from '@/components/smoothui/ai-message'
import AIReasoning from '@/components/smoothui/ai-reasoning'
import AIToolCall from '@/components/smoothui/ai-tool-call'
import type { AgentTurn, DelegateStep, TestAgent, ToolStep } from '@/lib/agent-test'
import { cn } from '@/lib/utils'

const toolStatus = (status: ToolStep['status']) => (status === 'success' ? 'success' : status === 'running' ? 'running' : 'pending')

export function AgentMessage({ turn, agent, agents, onChange, onOpenMemory }: {
  turn: AgentTurn
  agent: TestAgent
  agents: TestAgent[]
  onChange: (turn: AgentTurn) => void
  onOpenMemory: () => void
}) {
  const thinking = turn.status === 'thinking'
  const state: AIState = thinking ? 'thinking' : turn.status === 'streaming' ? 'streaming' : 'done'

  return (
    <AIMessage from="assistant" bubble={false} avatar={<AgentAvatar agent={agent} size={28} state={state} />} copyText={turn.answer}>
      <div className="flex flex-col gap-3">
        {/* Tool calls and calls to other agents live inside the reasoning: open while the agent works,
            folded under "Thought for…" once the answer is there. The row is as tall as the avatar box
            (28px + its 2px offset) so the label sits on the face's centre line. */}
        <AIReasoning isStreaming={thinking} duration={turn.thinkingSeconds} collapseWhenDone className="[&>button]:h-8 [&>button]:py-0">
          <div className="flex flex-col gap-2 py-1">
            <p>{turn.reasoning}</p>
            {turn.steps.map((step) =>
              step.kind === 'tool' ? (
                <AIToolCall
                  key={step.id}
                  name={step.name}
                  status={toolStatus(step.status)}
                  summary={step.status === 'success' ? step.summary : undefined}
                  args={<code className="text-xs">{step.args}</code>}
                  result={step.status === 'success' ? step.result : undefined}
                />
              ) : (
                <DelegateCard key={step.id} step={step} caller={agent} callee={agents.find((item) => item.id === step.agentId)} />
              ),
            )}
          </div>
        </AIReasoning>

        {turn.routine && (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Repeat className="size-3.5" aria-hidden="true" /> Routine « {turn.routine} »
          </span>
        )}

        {!thinking && (
          <>
            <Markdown>{turn.answer}</Markdown>
            {turn.remembered && (
              <button
                type="button"
                onClick={onOpenMemory}
                className="flex items-center gap-1.5 self-start rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <BookmarkPlus className="size-3.5" aria-hidden="true" />
                Ajouté à la mémoire : « {turn.remembered} »
              </button>
            )}
            {turn.approval && turn.status === 'done' && (
              <AIApproval
                question={turn.approval.question}
                resolvedId={turn.approval.decision}
                options={[
                  { id: 'approve', label: 'Valider', detail: turn.approval.detail },
                  { id: 'reject', label: 'Refuser', destructive: true },
                ]}
                onDecide={(option) => onChange({ ...turn, approval: { ...turn.approval!, decision: option.id as 'approve' | 'reject' } })}
              />
            )}
            {turn.status === 'done' && (
              <span className="text-xs text-muted-foreground tabular-nums">{turn.tokens.toLocaleString('fr')} tokens</span>
            )}
          </>
        )}
      </div>
    </AIMessage>
  )
}

// One agent asking another: who asked whom, the question, what the called agent did, its answer.
function DelegateCard({ step, caller, callee }: { step: DelegateStep; caller: TestAgent; callee?: TestAgent }) {
  // Open by default: the conversation between the two agents is the interesting part.
  const [open, setOpen] = useState(true)
  if (!callee) return null
  const running = step.status !== 'success'
  return (
    <div className="rounded-xl border bg-card">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm"
      >
        <span className="flex shrink-0 -space-x-1.5">
          <AgentAvatar agent={caller} size={20} />
          <AgentAvatar agent={callee} size={20} state={running ? 'thinking' : 'done'} />
        </span>
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium">{caller.name}</span>
          <span className="text-muted-foreground"> a demandé à </span>
          <span className="font-medium">{callee.name}</span>
        </span>
        <span className={cn('shrink-0 text-xs', running ? 'text-blue-600 dark:text-blue-400' : 'text-muted-foreground')}>
          {running ? 'En cours…' : 'Répondu'}
        </span>
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="flex flex-col gap-2.5 border-t px-3 py-3">
          {/* The two agents talking, like a small chat: the called agent's tool calls sit under the question. */}
          <ExchangeLine agent={caller} text={step.question} />
          {step.steps.length > 0 && (
            <div className="ml-7 flex flex-col gap-2">
              {step.steps.map((sub) => (
                <AIToolCall
                  key={sub.id}
                  name={sub.name}
                  status={toolStatus(sub.status)}
                  summary={sub.status === 'success' ? sub.summary : undefined}
                  args={<code className="text-xs">{sub.args}</code>}
                  result={sub.status === 'success' ? sub.result : undefined}
                />
              ))}
            </div>
          )}
          {running ? (
            <p className="ml-7 text-xs text-muted-foreground">{callee.name} travaille…</p>
          ) : (
            (step.exchange ?? [{ from: 'callee' as const, text: step.answer }]).slice(1).map((line, index) => (
              <ExchangeLine key={index} agent={line.from === 'caller' ? caller : callee} text={line.text} />
            ))
          )}
        </motion.div>
      )}
    </div>
  )
}

function ExchangeLine({ agent, text }: { agent: TestAgent; text: string }) {
  return (
    <div className="flex gap-2">
      <span className="mt-0.5"><AgentAvatar agent={agent} size={20} /></span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-foreground">{agent.name}</p>
        <Markdown className="text-foreground">{text}</Markdown>
      </div>
    </div>
  )
}
