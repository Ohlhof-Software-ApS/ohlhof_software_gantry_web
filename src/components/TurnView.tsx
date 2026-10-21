import type { Turn } from '../api/types'
import AnswerText from './AnswerText'

const VOICE_COLORS: Record<string, string> = {
  lead: 'bg-blue-100 text-blue-800',
  critic: 'bg-rose-100 text-rose-800',
  ux: 'bg-emerald-100 text-emerald-800',
  marketing: 'bg-purple-100 text-purple-800',
}

function timeOf(created: string): string {
  if (!created) return ''
  const d = new Date(created)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })
}

/** Props of one rendered turn. */
export type TurnViewProps = { turn: Turn }

/** Renders one turn: Frank right-aligned, voices left with voice pill and model, tool notes compact. */
export default function TurnView({ turn }: TurnViewProps) {
  const time = timeOf(turn.created)

  if (turn.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-lg bg-neutral-900 px-3 py-2 text-white">
          <div className="mb-1 flex items-center gap-2 text-xs text-neutral-300">
            <span className="font-semibold">Frank</span>
            {time && <span>{time}</span>}
          </div>
          <AnswerText text={turn.content} />
        </div>
      </div>
    )
  }

  if (turn.role === 'tool') {
    return (
      <div className="flex justify-start">
        <div className="max-w-[85%] rounded border border-dashed border-neutral-300 px-2 py-1 text-xs text-neutral-500">
          <div className="mb-0.5 flex gap-2">
            <span className="font-semibold">tool</span>
            {turn.voice && <span>{turn.voice}</span>}
            {time && <span>{time}</span>}
          </div>
          <AnswerText text={turn.content} />
        </div>
      </div>
    )
  }

  const color = VOICE_COLORS[turn.voice] ?? 'bg-neutral-200 text-neutral-800'
  return (
    <div className="flex justify-start">
      <div className="max-w-[85%] rounded-lg border border-neutral-200 bg-white px-3 py-2 shadow-sm">
        <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
          {turn.voice && <span className={`rounded-full px-2 py-0.5 font-semibold ${color}`}>{turn.voice}</span>}
          {turn.model && <span className="text-neutral-500">{turn.model}</span>}
          {time && <span className="text-neutral-400">{time}</span>}
        </div>
        <AnswerText text={turn.content} />
      </div>
    </div>
  )
}
