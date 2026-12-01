import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown, Download, FileText, History, Play, Plus, Trash2, X } from 'lucide-react'
import { AgentAvatar } from '@/components/agent-test/agent-avatar'
import { Markdown } from '@/components/markdown'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  memoryFacts,
  modelOptions,
  nextId,
  reasoningOptions,
  routineTriggers,
  toolCatalog,
  type ModelKind,
  type ReasoningLevel,
  type Routine,
  type TestAgent,
  type ToolId,
} from '@/lib/agent-test'
import { orbPresets } from '@/lib/orb-colors'
import { cn } from '@/lib/utils'

type Patch = (patch: Partial<TestAgent>) => void

// Right column: everything that makes the agent what it is. Every change applies from the next message.
export function AgentPanel({ agent, agents, projects, memoryOpen, onMemoryOpenChange, onChange, onRunRoutine, onDelete, onClose }: {
  agent: TestAgent
  agents: TestAgent[]
  projects: { id: string; name: string }[]
  memoryOpen: boolean
  onMemoryOpenChange: (open: boolean) => void
  onChange: Patch
  onRunRoutine: (routine: Routine) => void
  onDelete: () => void
  onClose: () => void
}) {
  return (
    <aside aria-label={`Réglages de ${agent.name}`} className="flex h-full w-96 shrink-0 flex-col border-l bg-background">
      <div className="flex items-center justify-end px-3 pt-3">
        <Button variant="ghost" size="icon-sm" aria-label="Fermer le panneau" onClick={onClose} className="text-muted-foreground"><X /></Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
        <Identity agent={agent} onChange={onChange} />
        <Routines agent={agent} onChange={onChange} onRun={onRunRoutine} />
        <Settings agent={agent} onChange={onChange} />
        <Instructions agent={agent} onChange={onChange} />
        <Memory agent={agent} open={memoryOpen} onOpenChange={onMemoryOpenChange} onChange={onChange} />
        <Section title="Comment les autres bots le voient" hint="Ce que lisent les autres agents avant de l’appeler.">
          <DraftTextarea value={agent.card} onCommit={(card) => onChange({ card })} rows={3} aria-label="Comment les autres bots le voient" />
        </Section>
        <Tools agent={agent} onChange={onChange} />
        <Projects agent={agent} projects={projects} onChange={onChange} />
        <Callable agent={agent} agents={agents} onChange={onChange} />
        <div className="mt-8 border-t pt-4">
          <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={onDelete}>
            <Trash2 /> Supprimer l’agent
          </Button>
        </div>
      </div>
    </aside>
  )
}

function Section({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-7 first:mt-2">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="text-sm text-muted-foreground">{title}</h3>
        <span className="ml-auto">{action}</span>
      </div>
      {hint && <p className="-mt-1 mb-2 text-xs text-muted-foreground/80">{hint}</p>}
      {children}
    </section>
  )
}

// Grey rounded box holding rows, like a settings list.
function Box({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-2xl bg-muted/60', className)}>{children}</div>
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-12 items-center gap-3 px-4 py-2 text-sm">
      <span className="min-w-0 flex-1">{label}</span>
      {children}
    </div>
  )
}

// Edits locally and saves on blur, so typing does not rewrite the agent at each key.
function DraftTextarea({ value, onCommit, ...props }: { value: string; onCommit: (value: string) => void } & Omit<React.ComponentProps<typeof Textarea>, 'value' | 'onChange'>) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <Textarea
      {...props}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => { if (draft.trim() !== value.trim()) onCommit(draft.trim()) }}
      className={cn('rounded-2xl bg-background px-4 py-3 text-sm leading-relaxed', props.className)}
    />
  )
}

function Identity({ agent, onChange }: { agent: TestAgent; onChange: Patch }) {
  const [name, setName] = useState(agent.name)
  useEffect(() => setName(agent.name), [agent.name])
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl bg-muted/60 px-4 pt-6 pb-4">
      <AgentAvatar agent={agent} size={72} live />
      <Input
        value={name}
        aria-label="Nom de l’agent"
        onChange={(event) => setName(event.target.value)}
        onBlur={() => onChange({ name: name.trim() || agent.name })}
        onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
        className="h-8 border-transparent bg-transparent text-center text-base font-medium shadow-none hover:border-input focus-visible:border-input"
      />
      <div className="flex gap-1.5" role="radiogroup" aria-label="Couleur">
        {orbPresets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            role="radio"
            aria-checked={agent.color === preset.id}
            aria-label={preset.label}
            onClick={() => onChange({ color: preset.id })}
            className={cn('size-5 rounded-full ring-offset-2 ring-offset-muted', agent.color === preset.id && 'ring-2 ring-foreground/60')}
            style={{ background: preset.colors.body }}
          />
        ))}
      </div>
    </div>
  )
}

function Routines({ agent, onChange, onRun }: { agent: TestAgent; onChange: Patch; onRun: (routine: Routine) => void }) {
  const [editing, setEditing] = useState<Routine | null>(null)
  const save = (routine: Routine) => {
    const exists = agent.routines.some((item) => item.id === routine.id)
    onChange({ routines: exists ? agent.routines.map((item) => (item.id === routine.id ? routine : item)) : [...agent.routines, routine] })
    setEditing(null)
  }
  return (
    <Section title="Routines">
      <Box className="divide-y divide-background">
        {agent.routines.map((routine) => (
          <div key={routine.id} className="group/routine flex items-center gap-3 px-4 py-2.5">
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(routine)}>
              <span className="block truncate text-sm">{routine.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{routine.trigger}</span>
            </button>
            <Tooltip>
              <TooltipTrigger render={<Button variant="ghost" size="icon-xs" aria-label={`Lancer ${routine.name} maintenant`} onClick={() => onRun(routine)} className="text-muted-foreground opacity-0 group-hover/routine:opacity-100 focus-visible:opacity-100" />}>
                <Play />
              </TooltipTrigger>
              <TooltipContent>Lancer maintenant</TooltipContent>
            </Tooltip>
            <Switch
              size="sm"
              checked={routine.enabled}
              aria-label={`Activer ${routine.name}`}
              onCheckedChange={(enabled) => onChange({ routines: agent.routines.map((item) => (item.id === routine.id ? { ...item, enabled } : item)) })}
            />
          </div>
        ))}
        <button
          type="button"
          onClick={() => setEditing({ id: nextId('r'), name: '', trigger: routineTriggers[0], prompt: '', enabled: true })}
          className="flex h-12 w-full items-center px-4 text-left text-sm hover:text-foreground"
        >
          Nouvelle routine <Plus className="ml-auto size-4 text-muted-foreground" aria-hidden="true" />
        </button>
      </Box>
      {editing && (
        <RoutineDialog
          routine={editing}
          isNew={!agent.routines.some((item) => item.id === editing.id)}
          onSave={save}
          onDelete={() => { onChange({ routines: agent.routines.filter((item) => item.id !== editing.id) }); setEditing(null) }}
          onClose={() => setEditing(null)}
        />
      )}
    </Section>
  )
}

function RoutineDialog({ routine, isNew, onSave, onDelete, onClose }: {
  routine: Routine
  isNew: boolean
  onSave: (routine: Routine) => void
  onDelete: () => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState(routine)
  const triggers = routineTriggers.map((value) => ({ value, label: value }))
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isNew ? 'Nouvelle routine' : 'Routine'}</DialogTitle>
          <DialogDescription>L’agent se lance tout seul et poste le résultat dans son chat. Ses écritures attendent toujours ta validation.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-sm">
            Nom
            <Input value={draft.name} autoFocus placeholder="Point du matin" onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          </label>
          <div className="flex flex-col gap-1.5 text-sm">
            Quand
            <Select items={triggers} value={draft.trigger} onValueChange={(value) => value && setDraft({ ...draft, trigger: value })}>
              <SelectTrigger aria-label="Quand"><SelectValue /></SelectTrigger>
              <SelectContent>
                {triggers.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <label className="flex flex-col gap-1.5 text-sm">
            Ce que l’agent doit faire
            <Textarea rows={3} value={draft.prompt} placeholder="Résume les US bloquées et ce qui a été livré hier." onChange={(event) => setDraft({ ...draft, prompt: event.target.value })} />
          </label>
        </div>
        <DialogFooter>
          {!isNew && <Button variant="ghost" className="mr-auto text-destructive hover:text-destructive" onClick={onDelete}>Supprimer</Button>}
          <Button variant="outline" onClick={onClose}>Annuler</Button>
          <Button disabled={!draft.name.trim() || !draft.prompt.trim()} onClick={() => onSave({ ...draft, name: draft.name.trim(), prompt: draft.prompt.trim() })}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Settings({ agent, onChange }: { agent: TestAgent; onChange: Patch }) {
  const [open, setOpen] = useState(true)
  const models = modelOptions.map(({ value, label }) => ({ value, label }))
  const levels = reasoningOptions.map(({ value, label }) => ({ value, label }))
  return (
    <Section
      title="Paramètres"
      action={
        <Button variant="ghost" size="icon-xs" aria-label={open ? 'Replier les paramètres' : 'Déplier les paramètres'} aria-expanded={open} onClick={() => setOpen((value) => !value)} className="text-muted-foreground">
          <ChevronDown className={cn('transition-transform', open && 'rotate-180')} />
        </Button>
      }
    >
      {open && (
        <Box className="divide-y divide-background">
          <Row label="Modèle">
            <Select items={models} value={agent.model} onValueChange={(value) => value && onChange({ model: value as ModelKind })}>
              <SelectTrigger size="sm" className="border-0 bg-transparent shadow-none" aria-label="Modèle"><SelectValue /></SelectTrigger>
              <SelectContent>{models.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
            </Select>
          </Row>
          <Row label="Réflexion">
            <Select items={levels} value={agent.reasoning} onValueChange={(value) => value && onChange({ reasoning: value as ReasoningLevel })}>
              <SelectTrigger size="sm" className="bg-background" aria-label="Réflexion"><SelectValue /></SelectTrigger>
              <SelectContent>{levels.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
            </Select>
          </Row>
          <Row label="Notifications">
            <Switch checked={agent.notifications} aria-label="Notifications" onCheckedChange={(notifications) => onChange({ notifications })} />
          </Row>
        </Box>
      )}
    </Section>
  )
}

function Instructions({ agent, onChange }: { agent: TestAgent; onChange: Patch }) {
  const commit = (instructions: string) =>
    onChange({ instructions, instructionsHistory: [{ text: agent.instructions, savedAt: Date.now() }, ...agent.instructionsHistory].slice(0, 10) })
  return (
    <Section
      title="Instructions"
      action={
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-xs" aria-label="Versions précédentes" disabled={!agent.instructionsHistory.length} className="text-muted-foreground" />}>
            <History />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72">
            <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">Restaurer une version</p>
            {agent.instructionsHistory.map((version) => (
              <DropdownMenuItem key={version.savedAt} onClick={() => commit(version.text)} className="flex-col items-start gap-0.5">
                <span className="text-xs text-muted-foreground">{new Date(version.savedAt).toLocaleString('fr', { dateStyle: 'short', timeStyle: 'short' })}</span>
                <span className="line-clamp-2 text-xs">{version.text}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      }
    >
      <DraftTextarea value={agent.instructions} onCommit={commit} rows={9} aria-label="Instructions" />
    </Section>
  )
}

function Memory({ agent, open, onOpenChange, onChange }: { agent: TestAgent; open: boolean; onOpenChange: (open: boolean) => void; onChange: Patch }) {
  const [draft, setDraft] = useState(agent.memory)
  const [editing, setEditing] = useState(false)
  useEffect(() => { if (open) { setDraft(agent.memory); setEditing(false) } }, [open, agent.memory])
  const facts = memoryFacts(agent.memory)

  function download() {
    const url = URL.createObjectURL(new Blob([agent.memory], { type: 'text/markdown' }))
    const link = Object.assign(document.createElement('a'), { href: url, download: `${agent.name}-MEMORY.md` })
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Section title="Mémoire" hint="L’agent l’écrit au fil des échanges. Tu peux la corriger.">
      <Box className="flex items-center gap-3 px-4 py-3">
        <button type="button" onClick={() => onOpenChange(true)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm">MEMORY.md</span>
            <span className="block text-xs text-muted-foreground">{facts ? `${facts} fait${facts > 1 ? 's' : ''} retenu${facts > 1 ? 's' : ''}` : 'Vide pour l’instant'}</span>
          </span>
        </button>
        <Button variant="ghost" size="icon-sm" aria-label="Télécharger MEMORY.md" onClick={download} className="text-muted-foreground"><Download /></Button>
      </Box>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>MEMORY.md · {agent.name}</DialogTitle>
            <DialogDescription>Ce que {agent.name} a retenu. Il la relit avant chaque réponse ; tes instructions passent avant.</DialogDescription>
          </DialogHeader>
          {editing ? (
            <Textarea rows={16} value={draft} onChange={(event) => setDraft(event.target.value)} className="font-mono text-xs leading-relaxed" aria-label="Contenu de MEMORY.md" />
          ) : (
            <div className="max-h-[60vh] overflow-y-auto rounded-xl bg-muted/50 px-4 py-3">
              {agent.memory.trim() ? <Markdown>{agent.memory}</Markdown> : <p className="text-sm text-muted-foreground">Rien de retenu pour l’instant.</p>}
            </div>
          )}
          <DialogFooter>
            {editing ? (
              <>
                <Button variant="outline" onClick={() => { setDraft(agent.memory); setEditing(false) }}>Annuler</Button>
                <Button onClick={() => { onChange({ memory: draft }); setEditing(false) }}>Enregistrer</Button>
              </>
            ) : (
              <>
                <Button variant="ghost" className="mr-auto text-destructive hover:text-destructive" onClick={() => onChange({ memory: `# Mémoire de ${agent.name}\n\n` })}>Tout effacer</Button>
                <Button variant="outline" onClick={() => setEditing(true)}>Modifier</Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  )
}

function Tools({ agent, onChange }: { agent: TestAgent; onChange: Patch }) {
  const toggle = (id: ToolId, on: boolean) => onChange({ tools: on ? [...agent.tools, id] : agent.tools.filter((tool) => tool !== id) })
  return (
    <Section title="Outils" hint="Moins d’outils, moins d’erreurs : donne-lui seulement ce dont il a besoin.">
      {(['app', 'integration'] as const).map((source) => (
        <Box key={source} className="mb-2 divide-y divide-background">
          <p className="px-4 pt-2.5 pb-1 text-xs font-medium text-muted-foreground">{source === 'app' ? 'Dans l’app' : 'Connexions'}</p>
          {toolCatalog.filter((tool) => tool.source === source).map((tool) => (
            <Row key={tool.id} label={<><span className="block">{tool.label}</span><span className="block text-xs text-muted-foreground">{tool.description}</span></>}>
              <Switch size="sm" checked={agent.tools.includes(tool.id)} aria-label={tool.label} onCheckedChange={(on) => toggle(tool.id, on)} />
            </Row>
          ))}
        </Box>
      ))}
    </Section>
  )
}

function Projects({ agent, projects, onChange }: { agent: TestAgent; projects: { id: string; name: string }[]; onChange: Patch }) {
  const all = agent.projectIds.length === 0
  return (
    <Section title="Projets">
      <Box className="divide-y divide-background">
        <Row label="Tous les projets">
          <Switch size="sm" checked={all} aria-label="Tous les projets" onCheckedChange={(on) => onChange({ projectIds: on ? [] : projects.slice(0, 1).map((p) => p.id) })} />
        </Row>
        {!all && projects.map((project) => (
          <label key={project.id} className="flex min-h-11 cursor-pointer items-center gap-3 px-4 text-sm">
            <Checkbox
              checked={agent.projectIds.includes(project.id)}
              onCheckedChange={(on) => {
                const next = on ? [...agent.projectIds, project.id] : agent.projectIds.filter((id) => id !== project.id)
                // Unticking the last project means every project again.
                onChange({ projectIds: next })
              }}
            />
            <span className="truncate">{project.name}</span>
          </label>
        ))}
      </Box>
    </Section>
  )
}

function Callable({ agent, agents, onChange }: { agent: TestAgent; agents: TestAgent[]; onChange: Patch }) {
  const others = agents.filter((item) => item.id !== agent.id)
  return (
    <Section title="Agents qu’il peut appeler" hint="Il lit leur fiche pour savoir à qui demander.">
      <Box className="divide-y divide-background">
        {others.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground">Aucun autre agent.</p>}
        {others.map((other) => {
          // No loops: an agent that already calls this one cannot be called back.
          const loop = other.callable.includes(agent.id)
          const checked = agent.callable.includes(other.id)
          return (
            <label key={other.id} className={cn('flex items-start gap-3 px-4 py-3', loop ? 'opacity-60' : 'cursor-pointer')}>
              <Checkbox
                className="mt-1"
                disabled={loop}
                checked={checked}
                onCheckedChange={(on) => onChange({ callable: on ? [...agent.callable, other.id] : agent.callable.filter((id) => id !== other.id) })}
              />
              <AgentAvatar agent={other} size={24} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm">{other.name}</span>
                <span className="block text-xs text-muted-foreground">{loop ? `${other.name} appelle déjà ${agent.name}.` : other.card}</span>
              </span>
            </label>
          )
        })}
      </Box>
    </Section>
  )
}
