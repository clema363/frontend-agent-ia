import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { AgentAvatar } from '@/components/agent-test/agent-avatar'
import AILoader from '@/components/smoothui/ai-loader'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { generateAgentDraft, toolCatalog, type AgentDraft } from '@/lib/agent-test'

const examples = [
  'Un agent qui repère les doublons et les US floues dans le backlog',
  'Un agent qui me dit ce qui a été livré sur GitLab',
  'Un agent qui suit le budget de tokens de l’équipe',
]

const blank: AgentDraft = { name: '', color: 'atlas', instructions: '', card: '', tools: ['board', 'context'], projectIds: [], callable: [] }

// Two steps: describe the agent in one sentence (or skip), then review what was generated and save.
export function NewAgentDialog({ open, onOpenChange, onCreate }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreate: (draft: AgentDraft) => void
}) {
  const [description, setDescription] = useState('')
  const [draft, setDraft] = useState<AgentDraft | null>(null)
  const [generating, setGenerating] = useState(false)

  function reset(next: boolean) {
    if (!next) {
      setDescription('')
      setDraft(null)
      setGenerating(false)
    }
    onOpenChange(next)
  }

  function generate() {
    setGenerating(true)
    // Stands in for the backend call that drafts the agent.
    setTimeout(() => {
      setDraft(generateAgentDraft(description))
      setGenerating(false)
    }, 1200)
  }

  return (
    <Dialog open={open} onOpenChange={reset}>
      <DialogContent className="sm:max-w-lg">
        {!draft ? (
          <>
            <DialogHeader>
              <DialogTitle>Nouvel agent</DialogTitle>
              <DialogDescription>Décris ce qu’il doit faire. Je propose un nom, des instructions et les outils dont il a besoin ; tu relis avant d’enregistrer.</DialogDescription>
            </DialogHeader>
            <Textarea
              autoFocus
              rows={3}
              value={description}
              placeholder="Un agent qui…"
              onChange={(event) => setDescription(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && description.trim()) generate() }}
              disabled={generating}
            />
            <div className="flex flex-wrap gap-1.5">
              {examples.map((example) => (
                <button
                  key={example}
                  type="button"
                  disabled={generating}
                  onClick={() => setDescription(example)}
                  className="rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  {example}
                </button>
              ))}
            </div>
            <DialogFooter>
              <Button variant="ghost" className="mr-auto" disabled={generating} onClick={() => setDraft(blank)}>Créer à la main</Button>
              <Button disabled={!description.trim() || generating} onClick={generate}>
                {generating ? <AILoader variant="dots" label="Génération" className="scale-75" /> : <Sparkles />}
                Générer
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Vérifie ton agent</DialogTitle>
              <DialogDescription>Tout reste modifiable ensuite dans son panneau.</DialogDescription>
            </DialogHeader>
            <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto pr-1">
              <div className="flex items-center gap-3">
                <AgentAvatar agent={draft} size={44} />
                <Input value={draft.name} placeholder="Nom" aria-label="Nom" onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
              </div>
              <label className="flex flex-col gap-1.5 text-sm">
                Instructions
                <Textarea rows={6} value={draft.instructions} onChange={(event) => setDraft({ ...draft, instructions: event.target.value })} />
              </label>
              <label className="flex flex-col gap-1.5 text-sm">
                Comment les autres bots le voient
                <Textarea rows={2} value={draft.card} onChange={(event) => setDraft({ ...draft, card: event.target.value })} />
              </label>
              <div className="flex flex-col gap-1.5 text-sm">
                Outils
                <div className="divide-y divide-background rounded-xl bg-muted/60">
                  {toolCatalog.map((tool) => (
                    <div key={tool.id} className="flex items-center gap-3 px-3 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block">{tool.label}</span>
                        <span className="block text-xs text-muted-foreground">{tool.description}</span>
                      </span>
                      <Switch
                        size="sm"
                        aria-label={tool.label}
                        checked={draft.tools.includes(tool.id)}
                        onCheckedChange={(on) => setDraft({ ...draft, tools: on ? [...draft.tools, tool.id] : draft.tools.filter((id) => id !== tool.id) })}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" className="mr-auto" onClick={() => setDraft(null)}>Retour</Button>
              <Button disabled={!draft.name.trim()} onClick={() => { onCreate({ ...draft, name: draft.name.trim() }); reset(false) }}>Créer l’agent</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
