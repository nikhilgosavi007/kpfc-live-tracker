import { motion, type Transition } from 'motion/react'

export type ArtName = 'crest' | 'ball' | 'clock' | 'cards' | 'pencil' | 'pause' | 'extra' | 'table' | 'knockout' | 'shirts' | 'sun' | 'list' | 'check' | 'whistle'

const loop = (duration: number, extra: Transition = {}): Transition => ({ duration, repeat: Infinity, ease: 'easeInOut', ...extra })
/** Turn or scale around a point of the 84 by 84 drawing. */
const around = (x: number, y: number) => ({ transformBox: 'view-box' as const, transformOrigin: `${x}px ${y}px` })
const navy = '#0b1636', green = '#35d482', gold = '#ffd23b', red = '#e5323b', blue = '#2f6bff'

/** Small looping pictures that show what a step is about. */
export function Art({ name }: { name: ArtName }) {
  if (name === 'crest') {
    return <motion.img src="/crest.webp" alt="" className="h-24 w-auto" initial={{ scale: 0.6, rotate: -8, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 14 }} />
  }
  return (
    <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden className="shrink-0">
      <rect width="84" height="84" rx="18" fill={navy} />
      {pictures[name]}
    </svg>
  )
}

const shirt = 'M11 3 3 7.500 5.500 14 9 12.800V29h14V12.800l3.500 1.200L29 7.500 21 3c-1 2.300-2.800 3.500-5 3.500S12 5.300 11 3Z'
const stroke = { fill: 'none', stroke: '#fff', strokeWidth: 4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

const pictures: Record<Exclude<ArtName, 'crest'>, React.ReactNode> = {
  ball: (
    <>
      <path d="M50 18h22v48H50M57 18v48M64 18v48M50 30h22M50 42h22M50 54h22" {...stroke} strokeWidth={2} opacity={0.6} />
      <motion.g animate={{ x: [0, 40, 40, 0], y: [0, -12, -12, 0], opacity: [1, 1, 1, 0] }} transition={loop(2, { times: [0, 0.45, 0.9, 1] })}>
        <motion.g animate={{ rotate: [0, 300, 300] }} transition={loop(2, { times: [0, 0.45, 1] })}>
          <circle cx="20" cy="54" r="10" fill="#fff" /><path d="m20 49 5 3.500-2 5.500h-6l-2-5.500Z" fill={navy} />
        </motion.g>
      </motion.g>
    </>
  ),
  clock: (
    <>
      <circle cx="42" cy="44" r="24" {...stroke} /><path d="M36 12h12M42 12v8" {...stroke} />
      <motion.path d="M42 44V28" {...stroke} stroke={green} animate={{ rotate: 360 }} transition={loop(3, { ease: 'linear' })} style={around(42, 44)} />
      <circle cx="42" cy="44" r="3.500" fill={green} />
    </>
  ),
  whistle: (
    <>
      <path d="M32 34h38v12H47a16 16 0 1 1-15-12Z" {...stroke} /><circle cx="32" cy="50" r="5" fill={green} />
      {['M20 26l-6-8', 'M33 22V12', 'M46 26l6-8'].map((d, i) => <motion.path key={d} d={d} {...stroke} stroke={gold} animate={{ opacity: [0.15, 1, 0.15] }} transition={loop(1.200, { delay: i * 0.150 })} />)}
    </>
  ),
  cards: (
    <>
      <motion.rect x="18" y="22" width="26" height="38" rx="4" fill={gold} animate={{ rotate: [-6, -14, -6], y: [0, -3, 0] }} transition={loop(2)} style={around(31, 60)} />
      <motion.rect x="40" y="22" width="26" height="38" rx="4" fill={red} animate={{ rotate: [6, 14, 6], y: [0, -3, 0] }} transition={loop(2, { delay: 0.200 })} style={around(53, 60)} />
    </>
  ),
  pencil: (
    <>
      <motion.path d="M16 62h40" {...stroke} stroke={green} animate={{ pathLength: [0, 1, 1] }} transition={loop(2, { times: [0, 0.600, 1] })} />
      <motion.path d="m24 52 26-32 9 7-26 32-11 4Z" {...stroke} strokeWidth={3.500} animate={{ x: [-6, 14, 14, -6] }} transition={loop(2, { times: [0, 0.600, 0.850, 1] })} />
    </>
  ),
  pause: (
    <>
      <circle cx="42" cy="42" r="26" {...stroke} />
      <motion.path d="M34 32v20M50 32v20" {...stroke} strokeWidth={6} animate={{ opacity: [1, 1, 0, 0, 1] }} transition={loop(2.600)} />
      <motion.path d="m36 30 18 12-18 12Z" fill={green} animate={{ opacity: [0, 0, 1, 1, 0] }} transition={loop(2.600)} />
    </>
  ),
  extra: (
    <>
      <circle cx="42" cy="42" r="26" {...stroke} opacity={0.350} />
      <motion.circle cx="42" cy="42" r="26" {...stroke} stroke={gold} transform="rotate(-90 42 42)" animate={{ pathLength: [0, 0.300] }} transition={loop(2.400)} />
      <motion.text x="42" y="50" textAnchor="middle" fill={gold} fontSize="24" fontWeight="700" fontFamily="Barlow Condensed" animate={{ scale: [1, 1.150, 1] }} transition={loop(1.200)} style={around(42, 42)}>+0:20</motion.text>
    </>
  ),
  table: (
    <>
      <motion.rect x="14" y="16" width="56" height="12" rx="4" fill={green} animate={{ y: [0, 16, 16, 0, 0] }} transition={loop(3.200)} />
      <motion.rect x="14" y="32" width="56" height="12" rx="4" fill="#fff" animate={{ y: [0, -16, -16, 0, 0] }} transition={loop(3.200)} />
      <rect x="14" y="48" width="56" height="12" rx="4" fill="#fff" opacity="0.700" /><path d="M14 65h56" stroke={gold} strokeWidth="2.500" strokeDasharray="5 4" /><rect x="14" y="69" width="56" height="6" rx="3" fill="#fff" opacity="0.300" />
    </>
  ),
  knockout: (
    <>
      <path d="M14 22h18v16H14M14 54h18V38M32 38h14" {...stroke} opacity={0.350} />
      <motion.path d="M14 22h18v16h14" {...stroke} stroke={green} animate={{ pathLength: [0, 1, 1] }} transition={loop(2.400, { times: [0, 0.600, 1] })} />
      <motion.path d="M52 28h18v8a9 9 0 0 1-18 0ZM61 45v8M54 55h14" {...stroke} stroke={gold} animate={{ scale: [0.900, 0.900, 1.100, 1] }} transition={loop(2.400)} style={around(61, 42)} />
    </>
  ),
  shirts: (
    <>
      {[[10, 20, red], [42, 20, blue], [26, 40, '#fff']].map(([x, y, c], i) => (
        <motion.g key={i} animate={{ y: [0, -5, 0] }} transition={loop(1.600, { delay: i * 0.200 })}><path d={shirt} transform={`translate(${x} ${y})`} fill={String(c)} stroke={navy} strokeWidth="1.500" /></motion.g>
      ))}
    </>
  ),
  sun: (
    <>
      <circle cx="42" cy="42" r="13" fill={gold} />
      <motion.path d="M42 14v8M42 62v8M14 42h8M62 42h8M22 22l6 6M56 56l6 6M62 22l-6 6M28 56l-6 6" {...stroke} stroke={gold} animate={{ rotate: 90 }} transition={loop(6, { ease: 'linear' })} style={around(42, 42)} />
    </>
  ),
  list: (
    <>
      {[0, 1, 2].map((i) => (
        <motion.g key={i} animate={{ x: [16, 0, 0], opacity: [0, 1, 1] }} transition={loop(2.800, { delay: i * 0.200, times: [0, 0.250, 1] })}>
          <rect x="14" y={16 + i * 19} width="56" height="14" rx="4" fill="#fff" opacity={i ? 0.550 : 1} /><circle cx="22" cy={23 + i * 19} r="3.500" fill={[red, blue, green][i]} />
        </motion.g>
      ))}
    </>
  ),
  check: (
    <>
      <motion.circle cx="42" cy="42" r="27" fill={green} animate={{ scale: [0.920, 1, 0.920] }} transition={loop(1.800)} style={around(42, 42)} />
      <motion.path d="m29 43 9 9 18-19" {...stroke} stroke={navy} strokeWidth={6} animate={{ pathLength: [0, 1, 1] }} transition={loop(1.800, { times: [0, 0.400, 1] })} />
    </>
  ),
}
