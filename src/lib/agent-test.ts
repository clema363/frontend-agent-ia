import { orbPresets, type OrbColors } from '@/lib/orb-colors'

// UI-only model of the "Agent test" page. The conversation is no longer tied to a project but to an
// agent: one chat per agent, like a teammate you message. Each agent has its instructions, its memory
// (MEMORY.md), a short card that other agents read before calling it, the tools it may use, the
// projects it covers, the agents it may call, and routines.
// The backend does not exist yet: everything lives in localStorage and `simulateAgentReply`
// fakes the answers so the page can be reviewed.

// ---------------------------------------------------------------------------------------------
// Tools an agent can be given. Each entry is a group of the assistant's existing backend tools.

export type ToolId = 'board' | 'search' | 'journal' | 'context' | 'skills' | 'jira' | 'confluence' | 'gitlab'

export type ToolGroup = {
  id: ToolId
  label: string
  description: string
  // Backend functions behind this group, shown in tool calls.
  functions: string[]
  source: 'app' | 'integration'
}

export const toolCatalog: ToolGroup[] = [
  { id: 'board', label: 'Board et US', description: 'Kanban, colonnes, files de review, détail des US.', functions: ['list_stories', 'get_story'], source: 'app' },
  { id: 'search', label: 'Recherche d’US', description: 'Chercher par contenu, repérer les doublons.', functions: ['search_stories'], source: 'app' },
  { id: 'context', label: 'Pages de contexte', description: 'Overview, produit, codebase validés.', functions: ['read_context_page'], source: 'app' },
  { id: 'skills', label: 'Skills', description: 'Conventions et formats du projet.', functions: ['load_skill'], source: 'app' },
  { id: 'journal', label: 'Usage et tokens', description: 'Tokens et appels par projet ou par personne.', functions: ['journal_usage'], source: 'app' },
  { id: 'jira', label: 'Jira', description: 'Lire des tickets, recherches JQL.', functions: ['jira_get_issue', 'jira_search'], source: 'integration' },
  { id: 'confluence', label: 'Confluence', description: 'Chercher et lire des pages.', functions: ['confluence_search', 'confluence_get_page'], source: 'integration' },
  { id: 'gitlab', label: 'GitLab', description: 'Code, recherche dans le dépôt, commits.', functions: ['list_dir', 'search_code', 'read_file', 'git_log'], source: 'integration' },
]

export const toolLabel = (id: ToolId) => toolCatalog.find((tool) => tool.id === id)?.label ?? id

export const modelOptions = [
  { value: 'strong', label: 'Claude Sonnet 5.5', short: 'Sonnet 5.5' },
  { value: 'fast', label: 'Claude Haiku 5.5', short: 'Haiku 5.5' },
] as const
export type ModelKind = (typeof modelOptions)[number]['value']

export const reasoningOptions = [
  { value: 'low', label: 'Faible' },
  { value: 'medium', label: 'Moyenne' },
  { value: 'high', label: 'Élevée' },
] as const
export type ReasoningLevel = (typeof reasoningOptions)[number]['value']

export const routineTriggers = [
  'Chaque jour à 9h',
  'Chaque lundi à 9h',
  'Toutes les heures',
  'Quand une US arrive en review',
  'Quand une US est bloquée 3 jours',
  'Après un merge sur main',
] as const

// ---------------------------------------------------------------------------------------------
// Agents

export type Routine = {
  id: string
  name: string
  trigger: string
  prompt: string
  enabled: boolean
}

export type InstructionsVersion = { text: string; savedAt: number }

export type TestAgent = {
  id: string
  name: string
  // One of `orbPresets`: each agent keeps its own colour.
  color: string
  instructions: string
  instructionsHistory: InstructionsVersion[]
  // MEMORY.md: written by the agent as it learns, editable by the user.
  memory: string
  // What other agents read when deciding whether to call this one.
  card: string
  tools: ToolId[]
  // Empty means every project.
  projectIds: string[]
  callable: string[]
  model: ModelKind
  reasoning: ReasoningLevel
  notifications: boolean
  routines: Routine[]
  turns: ChatTurn[]
  createdAt: number
  updatedAt: number
}

export function agentColors(agent: Pick<TestAgent, 'color'>): OrbColors {
  return (orbPresets.find((preset) => preset.id === agent.color) ?? orbPresets[0]).colors
}

export const memoryFacts = (memory: string) => memory.split('\n').filter((line) => /^\s*[-*]\s+/.test(line)).length

// ---------------------------------------------------------------------------------------------
// Chat turns

export type ToolStep = {
  kind: 'tool'
  id: string
  name: string
  args: string
  summary: string
  result: string
  status: 'pending' | 'running' | 'success'
}

// One message of a conversation between two agents.
export type AgentExchange = { from: 'caller' | 'callee'; text: string }

export type DelegateStep = {
  kind: 'delegate'
  id: string
  agentId: string
  // The task the caller hands over, as it asked it.
  question: string
  // What the called agent did with its own tools.
  steps: ToolStep[]
  // The two agents talking, question first; shown in full once the called agent is done.
  exchange: AgentExchange[]
  answer: string
  status: 'pending' | 'running' | 'success'
}

export type AgentStep = ToolStep | DelegateStep

export type ApprovalRequest = {
  question: string
  detail: string
  decision?: 'approve' | 'reject'
}

export type AgentTurn = {
  id: string
  from: 'agent'
  status: 'thinking' | 'streaming' | 'done'
  reasoning: string
  thinkingSeconds?: number
  steps: AgentStep[]
  answer: string
  // Fact the agent added to its MEMORY.md during this turn.
  remembered?: string
  // A write the agent wants to make: nothing happens until the user approves it.
  approval?: ApprovalRequest
  // Set when a routine started the turn instead of a message.
  routine?: string
  tokens: number
  at: number
}

// `viaAgentId`: the message came from another agent that delegated a task, not from the user.
export type UserTurn = { id: string; from: 'user'; text: string; at: number; viaAgentId?: string }
export type ChatTurn = UserTurn | AgentTurn

export const agentIsRunning = (agent: TestAgent) => agent.turns.some((turn) => turn.from === 'agent' && turn.status !== 'done')

export const agentPending = (agent: TestAgent) =>
  agent.turns.some((turn) => turn.from === 'agent' && turn.status === 'done' && turn.approval && !turn.approval.decision)

export const agentTokens = (agent: TestAgent) => agent.turns.reduce((sum, turn) => sum + (turn.from === 'agent' ? turn.tokens : 0), 0)

// One line under the agent's name in the list: its last message, without markdown.
export function lastLine(agent: TestAgent) {
  const last = agent.turns.at(-1)
  if (!last) return agent.card
  const text = last.from === 'user' ? last.text : last.answer
  return text.replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim()
}

let idSeq = 0
export const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${++idSeq}`

// ---------------------------------------------------------------------------------------------
// Fake replies. Which tools run depends on the words of the question and on the agent's tools;
// a question that needs a tool the agent lacks goes to a callable agent that has it.

const toolTriggers: Record<ToolId, RegExp> = {
  board: /board|kanban|colonne|review|bloqu|statut|\bus\b|stor/i,
  search: /doublon|similaire|existe|cherch|trouve|fusion/i,
  context: /contexte|produit|overview|existe déjà/i,
  skills: /skill|convention|format/i,
  journal: /token|coût|cout|usage|dépens|consomm|budget/i,
  jira: /jira|ticket|epic|sprint/i,
  confluence: /confluence|wiki/i,
  gitlab: /gitlab|code|merg|\bmr\b|commit|dépôt|repo|branche|livr/i,
}

const toolArgs: Record<ToolId, { args: string; summary: string; result: string }> = {
  board: { args: '{ "column": "gate_*", "limit": 20 }', summary: '7 US', result: 'US-101, US-114, US-118 en review depuis plus de 3 jours ; 4 autres attendent des réponses.' },
  search: { args: '{ "query": "notification paiement rejeté" }', summary: '3 résultats', result: 'US-118 (0.91), US-097 (0.84), US-063 (0.52)' },
  context: { args: '{ "page": "product" }', summary: '1 page', result: 'Page « produit » validée au commit 452b582 : écrans Paiements, Journal, Tableau de bord.' },
  skills: { args: '{ "name": "user-story-format" }', summary: '1 skill', result: 'INVEST, critères Given/When/Then, une persona par US.' },
  journal: { args: '{ "period": "30d", "group_by": "project" }', summary: '30 jours', result: 'cashgpt 1,2 M · treasury portal 640 k · total 1,84 M tokens (≈ 41 €).' },
  jira: { args: '{ "jql": "project = CASH AND status = \\"To Do\\"" }', summary: '12 tickets', result: 'CASH-412, CASH-415, CASH-420… 3 sans description.' },
  confluence: { args: '{ "query": "rejet de paiement" }', summary: '2 pages', result: '« Règles de rejet SEPA » (8 mois), « Workflow trésorerie ».' },
  gitlab: { args: '{ "path": "src/payments", "since": "7d" }', summary: '9 commits', result: '3 merge requests fusionnées : relance de paiement, export Excel, correctif SSO.' },
}

const answers: Record<ToolId, string> = {
  board: 'Trois US attendent une validation depuis plus de 3 jours : **US-101**, **US-114** et **US-118**. Les quatre autres attendent des réponses du PO.',
  search: '**US-118** et **US-097** décrivent presque le même besoin : la notification d’un paiement rejeté. Je propose de garder US-118, plus complète, et d’y fusionner US-097.',
  context: 'D’après la page produit, l’écran Paiements permet déjà de relancer un paiement rejeté depuis son détail.',
  skills: 'J’applique le format du projet : INVEST, une persona par US, critères en Given/When/Then.',
  journal: 'Sur les 30 derniers jours : **1,84 M tokens**, soit environ 41 €. *cashgpt* en consomme les deux tiers, surtout à l’étape Specification.',
  jira: '12 tickets sont ouverts dans Jira, dont 3 sans description : CASH-412, CASH-415 et CASH-420.',
  confluence: 'La page « Règles de rejet SEPA » existe mais date de 8 mois : à prendre avec prudence.',
  gitlab: 'Cette semaine, 3 merge requests ont été fusionnées : la relance de paiement, l’export Excel et un correctif SSO.',
}

function toolStep(id: ToolId, index: number, prefix: string): ToolStep {
  const group = toolCatalog.find((tool) => tool.id === id)!
  return { kind: 'tool', id: `${prefix}-t${index}`, name: group.functions[0], status: 'pending', ...toolArgs[id] }
}

const WRITE_INTENT = /\b(crée|créer|ajoute|fusionne|déplace|modifie)\b/i
const MEMORY_INTENT = /(retiens|souviens-toi|n’oublie pas|n'oublie pas|mémorise)\s*(que|:)?\s*(.+)/i
const ASK_INTENT = /\b(demande|dis|vois avec|passe|transmets|délègue|check avec)\b/i

const wantedTools = (text: string) => (Object.keys(toolTriggers) as ToolId[]).filter((tool) => toolTriggers[tool].test(text))

// "Demande à Dev de vérifier si l'export est livré" → Dev, "vérifier si l'export est livré".
function explicitRequest(prompt: string, agent: TestAgent, agents: TestAgent[]) {
  if (!ASK_INTENT.test(prompt)) return undefined
  const target = agents.find((other) => other.id !== agent.id && new RegExp(`\\b${other.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(prompt))
  if (!target) return undefined
  const after = prompt.split(new RegExp(target.name, 'i'))[1] ?? ''
  const task = after.replace(/^\s*(de |d’|d'|:|,)\s*/i, '').replace(/[.?!]+$/, '').trim() || prompt.replace(/[.?!]+$/, '')
  return { target, task }
}

// The called agent works with its own tools and answers the caller; the caller thanks it and relays.
function delegate(id: string, callee: TestAgent, task: string, tools: ToolId[]): DelegateStep {
  const used = tools.length ? tools : callee.tools.slice(0, 1)
  const answer = used.map((tool) => answers[tool]).join(' ') || `Je n’ai pas d’outil pour ça, je ne peux pas te répondre sans inventer.`
  const lower = `${task.charAt(0).toLowerCase()}${task.slice(1)}`
  const question = /^(que|qu’|qu')/.test(lower)
    ? `Salut ${callee.name}, on me demande de te dire ${lower}.`
    : /^(si|quel|quelle|quels|quelles|combien|est-ce|où|quand|comment|pourquoi)\b/.test(lower)
      ? `Salut ${callee.name}, peux-tu me dire ${lower} ?`
      : /^(vérifier|regarder|chercher|trouver|lister|faire|écrire|résumer|voir|checker|me dire)\b/.test(lower)
        ? `Salut ${callee.name}, peux-tu ${lower} ?`
        : `Salut ${callee.name}, ${lower} ?`
  return {
    kind: 'delegate',
    id: `${id}-d`,
    agentId: callee.id,
    question,
    steps: used.map((tool, index) => toolStep(tool, index, `${id}-d`)),
    exchange: [
      { from: 'caller', text: question },
      { from: 'callee', text: answer },
      { from: 'caller', text: 'Merci, je transmets.' },
    ],
    answer,
    status: 'pending',
  }
}

export function buildAgentTurn(id: string, prompt: string, agent: TestAgent, agents: TestAgent[], routine?: string): AgentTurn {
  const base = { id, from: 'agent' as const, status: 'thinking' as const, routine, at: Date.now() }

  // The user asks this agent to go and see another one: they talk, this agent relays the answer.
  const request = explicitRequest(prompt, agent, agents)
  if (request) {
    const { target, task } = request
    if (!agent.callable.includes(target.id)) {
      return {
        ...base,
        reasoning: `Tu veux que je demande à ${target.name}, mais il n’est pas dans les agents que je peux appeler.`,
        steps: [],
        answer: `Je n’ai pas le droit d’appeler **${target.name}**. Ajoute-le dans « Agents qu’il peut appeler » de mes réglages, puis redemande-moi.`,
        tokens: 900,
      }
    }
    const step = delegate(id, target, task, wantedTools(task).filter((tool) => target.tools.includes(tool)))
    return {
      ...base,
      reasoning: `Tu me demandes de voir avec ${target.name}. Sa fiche : « ${target.card} » Je lui transmets la demande et je te résume sa réponse.`,
      steps: [step],
      answer: `J’ai demandé à **${target.name}**. Voici ce qu’il m’a répondu :\n\n> ${step.answer}`,
      tokens: 2600 + step.steps.length * 2400,
    }
  }

  const wanted = wantedTools(prompt)
  const have = wanted.filter((tool) => agent.tools.includes(tool))
  const missing = wanted.filter((tool) => !agent.tools.includes(tool))
  const steps: AgentStep[] = have.map((tool, index) => toolStep(tool, index, id))

  // A tool this agent lacks: ask the first callable agent that has it (its card tells what it does).
  const helper = missing.length
    ? agents.find((other) => agent.callable.includes(other.id) && missing.some((tool) => other.tools.includes(tool)))
    : undefined
  const helperTools = helper ? missing.filter((tool) => helper.tools.includes(tool)) : []
  if (helper) steps.push(delegate(id, helper, prompt.replace(/[.?!]+$/, ''), helperTools))

  const unreachable = missing.filter((tool) => !helperTools.includes(tool))
  const parts = have.map((tool) => answers[tool])
  if (helper) parts.push(`D’après **${helper.name}** : ${helperTools.map((tool) => answers[tool]).join(' ')}`)
  if (unreachable.length) {
    parts.push(`Je n’ai pas accès à ${unreachable.map(toolLabel).join(', ')}, et aucun agent que je peux appeler ne l’a. Tu peux me le donner dans mes paramètres.`)
  }

  const memory = prompt.match(MEMORY_INTENT)
  const remembered = memory ? memory[3].replace(/[.!]+$/, '').trim() : undefined
  if (remembered) parts.push('C’est noté dans ma mémoire.')
  if (!parts.length) parts.push(`${agent.card} Dis-moi ce dont tu as besoin.`)

  const approval: ApprovalRequest | undefined =
    !remembered && WRITE_INTENT.test(prompt) && agent.tools.includes('board')
      ? { question: 'Je fais ce changement sur le board ?', detail: 'Rien n’est écrit sans ta validation.' }
      : undefined

  return {
    ...base,
    reasoning: [
      have.length ? `J’ai besoin de : ${have.map(toolLabel).join(', ')}.` : 'Aucun de mes outils n’est utile ici.',
      helper ? `${helper.name} a ${helperTools.map(toolLabel).join(', ')} : je lui pose la question.` : '',
      'Je relis mes instructions et ma mémoire avant de répondre.',
    ].filter(Boolean).join(' '),
    steps,
    answer: parts.join('\n\n'),
    remembered,
    approval,
    tokens: 1800 + steps.length * 2400 + (helper ? 3100 : 0),
  }
}

// What the called agent keeps of a delegation in its own chat: the caller's message, then its answer.
export function delegationTurns(step: DelegateStep, callerId: string): ChatTurn[] {
  const at = Date.now()
  return [
    { id: `${step.id}-in`, from: 'user', text: step.question, at, viaAgentId: callerId },
    {
      id: `${step.id}-out`,
      from: 'agent',
      status: 'done',
      reasoning: 'Demande d’un autre agent : je réponds avec mes outils.',
      thinkingSeconds: 2,
      steps: step.steps.map((sub) => ({ ...sub, status: 'success' })),
      answer: step.answer,
      tokens: 1200 + step.steps.length * 2400,
      at,
    },
  ]
}

// Plays the turn forward: tools run one after the other (a delegation runs its own tools), then the answer.
export function simulateAgentReply(turn: AgentTurn, update: (next: AgentTurn) => void) {
  const timers: ReturnType<typeof setTimeout>[] = []
  const started = Date.now()
  let current = turn
  const push = (next: AgentTurn) => {
    current = next
    update(next)
  }
  const setStep = (index: number, patch: (step: AgentStep) => AgentStep) =>
    push({ ...current, steps: current.steps.map((step, i) => (i === index ? patch(step) : step)) })

  let at = 600
  turn.steps.forEach((step, index) => {
    timers.push(setTimeout(() => setStep(index, (s) => ({ ...s, status: 'running' })), at))
    if (step.kind === 'delegate') {
      step.steps.forEach((_sub, subIndex) => {
        at += 700
        timers.push(setTimeout(() => setStep(index, (s) => (s.kind === 'delegate'
          ? { ...s, steps: s.steps.map((x, i) => ({ ...x, status: i < subIndex ? 'success' : i === subIndex ? 'running' : 'pending' })) }
          : s)), at))
      })
      at += 900
      timers.push(setTimeout(() => setStep(index, (s) => (s.kind === 'delegate'
        ? { ...s, status: 'success', steps: s.steps.map((x) => ({ ...x, status: 'success' })) }
        : s)), at))
    } else {
      at += 800
      timers.push(setTimeout(() => setStep(index, (s) => ({ ...s, status: 'success' })), at))
    }
    at += 200
  })
  timers.push(setTimeout(() => push({ ...current, status: 'streaming', thinkingSeconds: Math.max(1, Math.round((Date.now() - started) / 1000)) }), at))
  timers.push(setTimeout(() => push({ ...current, status: 'done' }), at + 900))
  return () => timers.forEach(clearTimeout)
}

export function finishTurn(turn: AgentTurn): AgentTurn {
  const done = (step: ToolStep): ToolStep => ({ ...step, status: 'success' })
  return {
    ...turn,
    status: 'done',
    thinkingSeconds: turn.thinkingSeconds ?? 4,
    steps: turn.steps.map((step) => (step.kind === 'delegate' ? { ...step, status: 'success', steps: step.steps.map(done) } : done(step))),
  }
}

export function appendMemory(memory: string, fact: string) {
  return `${memory.trimEnd()}\n- ${fact}\n`
}

// ---------------------------------------------------------------------------------------------
// Fake generation: a one-line description becomes a draft agent the user reviews before saving.

const generationHints: { pattern: RegExp; name: string; tools: ToolId[]; rule: string }[] = [
  { pattern: /doublon|backlog|qualit|flou/i, name: 'Backlog', tools: ['board', 'search', 'context'], rule: 'Ne propose jamais de fusion sans citer les deux US et ce qui les rapproche.' },
  { pattern: /review|valid|bloqu|relance/i, name: 'Review', tools: ['board'], rule: 'Une US est bloquée après 3 jours ouvrés dans une colonne de validation.' },
  { pattern: /token|coût|cout|budget|usage/i, name: 'Coûts', tools: ['journal'], rule: 'Donne toujours les montants en tokens et en euros.' },
  { pattern: /gitlab|code|merge|commit|dev|livr/i, name: 'Dev', tools: ['gitlab', 'context'], rule: 'Ne cite que du code que tu as lu, avec le chemin du fichier et le commit.' },
  { pattern: /jira|ticket/i, name: 'Jira', tools: ['jira', 'board'], rule: 'Cite toujours la clé du ticket Jira.' },
  { pattern: /confluence|doc/i, name: 'Docs', tools: ['confluence', 'context'], rule: 'Signale quand une page Confluence a plus de 6 mois.' },
  { pattern: /rédig|écri|\bus\b|stor/i, name: 'Rédacteur', tools: ['board', 'search', 'context', 'skills'], rule: 'Écris les critères d’acceptation en Given/When/Then.' },
]

export type AgentDraft = Pick<TestAgent, 'name' | 'color' | 'instructions' | 'card' | 'tools' | 'projectIds' | 'callable'>

export function generateAgentDraft(description: string): AgentDraft {
  const hints = generationHints.filter((hint) => hint.pattern.test(description))
  const goal = description.replace(/^(je veux\s+)?(un|une)\s+(agent|bot)\s+(qui\s+)?/i, '').replace(/[.!]+$/, '').trim()
  const goalSentence = goal ? `${goal.charAt(0).toUpperCase()}${goal.slice(1)}.` : 'Aide l’équipe sur le board.'
  return {
    name: hints[0]?.name ?? 'Nouvel agent',
    color: orbPresets[(description.length % (orbPresets.length - 1)) + 1].id,
    instructions: [
      `Ton rôle : ${goal || 'aider l’équipe sur le board'}.`,
      ...hints.map((hint) => hint.rule),
      'Ne modifie rien sur le board sans ma validation. Si une information te manque, pose une question précise plutôt que d’inventer.',
    ].join('\n\n'),
    card: goalSentence,
    tools: [...new Set(hints.flatMap((hint) => hint.tools))].length ? [...new Set(hints.flatMap((hint) => hint.tools))] : ['board', 'context'],
    projectIds: [],
    callable: [],
  }
}

export function createAgent(draft: AgentDraft): TestAgent {
  const now = Date.now()
  return {
    ...draft,
    id: nextId('ag'),
    instructionsHistory: [],
    memory: `# Mémoire de ${draft.name}\n\n`,
    model: 'strong',
    reasoning: 'low',
    notifications: true,
    routines: [],
    turns: [],
    createdAt: now,
    updatedAt: now,
  }
}

// ---------------------------------------------------------------------------------------------
// Storage and examples

const AGENTS_KEY = 'atlas.agentTest.agents'

export function loadAgents(): TestAgent[] {
  let stored: TestAgent[] | null = null
  try {
    stored = JSON.parse(localStorage.getItem(AGENTS_KEY) ?? 'null') as TestAgent[] | null
  } catch {
    stored = null
  }
  const agents = stored?.length ? stored : exampleAgents()
  // A reply interrupted by a reload is closed rather than left spinning.
  return agents.map((agent) => ({
    ...agent,
    turns: agent.turns.map((turn) => (turn.from === 'agent' && turn.status !== 'done' ? finishTurn(turn) : turn)),
  }))
}

export function saveAgents(agents: TestAgent[]) {
  try {
    localStorage.setItem(AGENTS_KEY, JSON.stringify(agents))
  } catch {
    // Storage full or blocked: the page still works for this session.
  }
}

function exampleAgents(): TestAgent[] {
  const now = Date.now()
  const minute = 60_000
  const day = 86_400_000
  const base = (agent: Omit<TestAgent, 'turns' | 'instructionsHistory' | 'model' | 'reasoning' | 'notifications' | 'routines'> & Partial<TestAgent>): TestAgent => ({
    turns: [],
    instructionsHistory: [],
    model: 'strong',
    reasoning: 'low',
    notifications: true,
    routines: [],
    ...agent,
  })

  const agents: TestAgent[] = [
    base({
      id: 'ag-chief',
      name: 'Chief',
      color: 'sunset',
      instructions:
        'Tu es le point d’entrée de l’équipe produit. Tu réponds sur l’état du board, les US en attente et l’usage, et tu délègues aux autres agents ce qui sort de tes outils.\n\nNe cite que des US renvoyées par un outil. Réponds en français, en phrases courtes.\n\nNe modifie rien sur le board sans ma validation.',
      instructionsHistory: [{ text: 'Tu es le point d’entrée de l’équipe produit. Réponds sur l’état du board.', savedAt: now - 6 * day }],
      memory:
        '# Mémoire de Chief\n\n## Équipe\n- Le sprint se termine le jeudi, la démo a lieu le vendredi.\n- Clément valide les US de cashgpt, Julie celles de treasury portal.\n\n## cashgpt\n- Le PO préfère des US courtes, une persona par US.\n- US-101 et US-114 sont liées : le solde multi-devises dépend de l’import.\n',
      card: 'Point d’entrée de l’équipe : état du board, US en attente, usage. Délègue le reste.',
      tools: ['board', 'search', 'context', 'journal'],
      projectIds: [],
      callable: ['ag-dev', 'ag-backlog'],
      routines: [
        { id: 'r-1', name: 'Point du matin', trigger: 'Chaque jour à 9h', prompt: 'Résume les US bloquées et ce qui a été livré hier.', enabled: true },
      ],
      createdAt: now - 20 * day,
      updatedAt: now - 6 * minute,
    }),
    base({
      id: 'ag-backlog',
      name: 'Backlog',
      color: 'atlas',
      instructions:
        'Tu gardes le backlog propre : tu repères les doublons, les US floues et celles sans critère d’acceptation.\n\nNe propose jamais de fusion sans citer les deux US et ce qui les rapproche.',
      memory: '# Mémoire de Backlog\n\n## cashgpt\n- US-097 a déjà été proposée en fusion avec US-118 et refusée : ne pas reproposer.\n',
      card: 'Repère les doublons et les US floues dans le backlog, propose des fusions.',
      tools: ['board', 'search', 'context'],
      projectIds: ['p-6804'],
      callable: [],
      routines: [{ id: 'r-2', name: 'Chasse aux doublons', trigger: 'Chaque lundi à 9h', prompt: 'Cherche les doublons créés la semaine dernière.', enabled: true }],
      createdAt: now - 14 * day,
      updatedAt: now - 50 * minute,
    }),
    base({
      id: 'ag-dev',
      name: 'Dev',
      color: 'night',
      instructions: 'Tu lis le code et l’historique GitLab pour dire ce qui existe et ce qui a été livré.\n\nNe cite que du code que tu as lu, avec le chemin du fichier et le commit. Lecture seule.',
      memory: '# Mémoire de Dev\n\n- Le module paiements est dans src/payments, les écrans dans web/src/pages.\n',
      card: 'Lit le code et les merge requests GitLab : ce qui existe, ce qui a été livré.',
      tools: ['gitlab', 'context'],
      projectIds: [],
      callable: [],
      reasoning: 'medium',
      createdAt: now - 10 * day,
      updatedAt: now - 2 * 60 * minute,
    }),
    base({
      id: 'ag-review',
      name: 'Review',
      color: 'lemon',
      instructions: 'Tu surveilles les colonnes de validation. Une US est bloquée après 3 jours ouvrés dans une colonne gate_*.\n\nPréviens la personne qui doit valider, sans relancer deux fois la même US dans la journée.',
      memory: '# Mémoire de Review\n\n',
      card: 'Surveille les US en review et prévient quand l’une d’elles est bloquée.',
      tools: ['board'],
      projectIds: [],
      callable: [],
      routines: [{ id: 'r-3', name: 'US bloquées', trigger: 'Quand une US est bloquée 3 jours', prompt: 'Préviens la personne qui doit valider.', enabled: true }],
      createdAt: now - 8 * day,
      updatedAt: now - 3 * 60 * minute,
    }),
    base({
      id: 'ag-costs',
      name: 'Coûts',
      color: 'mint',
      instructions: 'Tu suis la consommation de tokens par projet et par personne.\n\nDonne toujours les montants en tokens et en euros.',
      memory: '# Mémoire de Coûts\n\n- Budget mensuel visé : 60 € pour toute l’équipe.\n',
      card: 'Suit les tokens consommés par projet et par personne, en tokens et en euros.',
      tools: ['journal'],
      projectIds: [],
      callable: [],
      model: 'fast',
      createdAt: now - 7 * day,
      updatedAt: now - 26 * 60 * minute,
    }),
  ]

  const conversations: Record<string, string[]> = {
    'ag-chief': ['Qu’est-ce qui a été mergé sur GitLab cette semaine, et quelles US sont bloquées en review ?'],
    'ag-backlog': ['Cherche les doublons autour des notifications de paiement', 'Fusionne US-097 dans US-118'],
    'ag-dev': ['Est-ce que l’export Excel du journal a été livré ?'],
    'ag-review': [],
    'ag-costs': ['Combien de tokens on a consommés ce mois-ci ?'],
  }
  return agents.map((agent) => ({
    ...agent,
    turns: conversations[agent.id].flatMap((text, index): ChatTurn[] => [
      { id: `${agent.id}-u${index}`, from: 'user', text, at: agent.updatedAt },
      { ...finishTurn(buildAgentTurn(`${agent.id}-a${index}`, text, agent, agents)), at: agent.updatedAt },
    ]),
  }))
}
