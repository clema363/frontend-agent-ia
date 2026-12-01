import { useId } from 'react'
import AIOrbFace, { EXPRESSIONS, type EyeShape, type ExpressionName } from '@/components/smoothui/ai-orb-face'
import type { AIState } from '@/components/smoothui/ai-core'
import { agentColors, type TestAgent } from '@/lib/agent-test'

// The agent's little face, in the agent's own colour.
// Small faces (list, chat, pills) are drawn as a still SVG: every live orb is a WebGL canvas, and with a
// dozen on the page the browser drops the oldest contexts, which leaves white squares and stray pixels.
// They use the AI orb face's own geometry and expressions, without blinking or following the pointer.
// Only the big faces (`live`) use the animated orb.
export function AgentAvatar({ agent, size = 28, state = 'idle', live = false }: {
  agent: Pick<TestAgent, 'color' | 'name'>
  size?: number
  state?: AIState
  live?: boolean
}) {
  const colors = agentColors(agent)
  const gradientId = useId()
  if (live) return <AIOrbFace size={size} state={state} gaze colors={colors} />

  const expression = EXPRESSIONS[STATE_EXPRESSION[state] ?? 'neutral']
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`} className="block shrink-0">
      <defs>
        <radialGradient id={gradientId} cx="34%" cy="30%" r="72%">
          <stop offset="0%" stopColor={colors.bodyEdge} />
          <stop offset="100%" stopColor={colors.body} />
        </radialGradient>
      </defs>
      <circle cx={CENTER} cy={CENTER} r={48} fill={`url(#${gradientId})`} />
      <Eye shape={expression.left} side={-1} color={colors.feature} />
      <Eye shape={expression.right} side={1} color={colors.feature} />
    </svg>
  )
}

// Same constants and maths as `renderEye` in the AI orb face.
const VIEWBOX = 100
const CENTER = VIEWBOX / 2
const EYE_OFFSET = 16
const EYE_Y = 44
const EYE_WIDTH = 11
const EYE_HEIGHT = 26
const EYE_RADIUS = 5.5

const STATE_EXPRESSION: Partial<Record<AIState, ExpressionName>> = {
  done: 'neutral',
  error: 'cross',
  idle: 'neutral',
  listening: 'alert',
  streaming: 'focused',
  thinking: 'doubtful',
}

function Eye({ shape, side, color }: { shape: EyeShape; side: -1 | 1; color: string }) {
  const width = EYE_WIDTH * shape.w
  const height = Math.max(EYE_HEIGHT * shape.h, 0.5)
  const x = CENTER + side * EYE_OFFSET - width / 2
  const y = EYE_Y + (EYE_HEIGHT - height) / 2 + (shape.dy ?? 0)
  return (
    <rect
      x={x}
      y={y}
      width={width}
      height={height}
      rx={Math.min(EYE_RADIUS * shape.w, height / 2)}
      fill={color}
      transform={shape.rotate ? `rotate(${shape.rotate} ${x + width / 2} ${y + height / 2})` : undefined}
    />
  )
}
