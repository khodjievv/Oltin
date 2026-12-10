/**
 * Padlock one-time-code card (adapted from 21st.dev for Oltin: Tailwind classes rewritten as plain CSS
 * in the Oltin palette, words passed in through `copy` for EN / RU / UZ).
 * It snaps shut when it appears and stays shut until the code is right. Pull the shackle and it holds.
 * Phases: closing → idle → checking → set (digits catch one by one) → open, or wrong.
 */
import { animate, motion, useMotionValue, useReducedMotion, useTransform, type Transition } from "motion/react"
import * as React from "react"

type Phase = "closing" | "idle" | "checking" | "set" | "open" | "wrong"

export const defaultCopy = {
  title: "Enter your code to unlock",
  description: "We sent 6 digits to your email.",
  openTitle: "Unlocked",
  openDescription: "Welcome back.",
  expires: "Expires in",
  expired: "This code has expired",
  checking: "Checking",
  wrong: "Wrong code. Try again.",
  accepted: "Code accepted",
  resend: "Send a new code",
}

export interface PadlockOtpProps {
  value: string
  onValueChange: (value: string) => void
  /** Return true, or a promise of true, when the code is correct. */
  onVerify: (code: string) => boolean | Promise<boolean>
  onOpen?: () => void
  onResend?: () => void
  length?: number
  /** Seconds until the code expires. */
  expiresIn?: number
  /** Colour of the shackle. Any CSS colour. */
  metal?: string
  copy?: Partial<typeof defaultCopy>
  disabled?: boolean
  className?: string
}

/** Every shade of the metal is worked out from the one colour it is given. */
const tone = (color: string, light: number, chroma = 1, hue = 0, alpha = 1) =>
  `oklch(from ${color} ${light} calc(c * ${chroma}) calc(h + ${hue}) / ${alpha})`

/** Lightness, chroma and hue across a round bar, from its edge to the shine. */
const BAR = [
  [0.46, 0.7, -6],
  [0.36, 0.75, -8],
  [0.45, 0.9, -6],
  [0.57, 0.95, -3],
  [0.67, 0.9, 0],
  [0.75, 0.8, 2],
  [0.83, 0.6, 4],
  [0.95, 0.25, 6],
]
const SHACKLE = "M19 144V88a72 72 0 0 1 144 0V222"

function Shackle({ metal, ...grip }: { metal: string } & React.SVGProps<SVGPathElement>) {
  const id = React.useId().replace(/:/g, "")
  return (
    <svg viewBox="0 0 182 222" fill="none" className="po-svg">
      <defs>
        <mask id={`${id}-bar`} maskUnits="userSpaceOnUse" x="0" y="0" width="182" height="222">
          <path d={SHACKLE} stroke="white" strokeWidth="26" />
        </mask>
        <linearGradient id={`${id}-light`} gradientUnits="userSpaceOnUse" x1="0" y1="3" x2="0" y2="126">
          <stop offset="0" style={{ stopColor: tone(metal, 0.98, 0.2, 6, 0.3) }} />
          <stop offset="0.35" style={{ stopColor: tone(metal, 0.98, 0.2, 6, 0) }} />
          <stop offset="0.7" style={{ stopColor: tone(metal, 0.2, 0.4, -8, 0) }} />
          <stop offset="1" style={{ stopColor: tone(metal, 0.2, 0.4, -8, 0.6) }} />
        </linearGradient>
      </defs>
      <g mask={`url(#${id}-bar)`}>
        {BAR.map(([l, c, h], i) => {
          const u = i / (BAR.length - 1)
          return (
            <path
              key={i}
              d={SHACKLE}
              strokeWidth={27 * (1 - u) + 1.6}
              transform={`translate(${-u * 4.6} ${-u * 4})`}
              style={{ stroke: tone(metal, l, c, h), filter: i > 1 ? "blur(0.8px)" : undefined }}
            />
          )
        })}
        <path d={SHACKLE} strokeWidth="27" stroke={`url(#${id}-light)`} />
      </g>
      <path d="M32 124h-5.5a4 4 0 0 0 0 9H32z" style={{ fill: tone(metal, 0.2, 0.4, -10) }} />
      <ellipse cx="19" cy="144" rx="13" ry="2.4" style={{ fill: tone(metal, 0.4, 0.8, -8) }} />
      {/* a wider, unseen path that is easy to grab */}
      <path d={SHACKLE} strokeWidth="44" stroke="transparent" {...grip} />
    </svg>
  )
}

const FACES = [-2, -1, 0, 1, 2]

/** One number wheel. A new digit turns into place and the next ones stay in sight. */
function Wheel({ digit }: { digit: number }) {
  const reduced = useReducedMotion() ?? false
  const faces = React.useRef<(HTMLSpanElement | null)[]>([])
  React.useLayoutEffect(() => {
    const paint = (p: number) =>
      FACES.forEach((offset, n) => {
        const el = faces.current[n]
        if (!el) return
        const k = Math.round(p) + offset
        const angle = (k - p) * 0.9
        el.textContent = String(((k % 10) + 10) % 10)
        el.style.transform = `translateY(${Math.sin(angle) * 32}px) scaleY(${Math.max(0, Math.cos(angle))})`
        el.style.opacity = String(Math.abs(angle) > 1.5 ? 0 : 1 - 0.7 * Math.min(1, Math.abs(k - p)))
      })
    paint(reduced ? digit : digit - 2)
    if (reduced) return
    const turn = animate(digit - 2, digit, { duration: 0.2, ease: [0.2, 0.7, 0.2, 1], onUpdate: paint })
    return () => turn.stop()
  }, [digit, reduced])
  return (
    <>
      {FACES.map((offset, n) => (
        <span key={offset} ref={(el) => { faces.current[n] = el }} className="po-face" />
      ))}
    </>
  )
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
const CATCH = 60
/** The further you pull, the harder it gets. */
const resist = (distance: number, limit: number) => Math.sign(distance) * limit * (1 - 1 / (Math.abs(distance) / limit + 1))

const PO_CSS = `
.po{--po-ink:#1d3b2f;--po-soft:rgba(29,59,47,.72);--po-line:rgba(29,59,47,.18);--po-err:#b8443f;--po-ring:#c9a45c;
  position:relative;width:392px;max-width:100%;padding-top:122px;font-family:'Inter Tight',ui-sans-serif,system-ui,sans-serif;color:var(--po-ink);margin:0 auto}
.po *{box-sizing:border-box}
.po-rel{position:relative}
.po-shackle{pointer-events:none;position:absolute;top:-148px;left:50%;margin-left:-91px;height:222px;width:182px;filter:drop-shadow(0 12px 14px rgba(40,30,10,.25))}
.po-grip{width:100%;height:100%;touch-action:none}
.po-svg{width:100%;height:100%;overflow:visible}
.po-grab{pointer-events:auto;cursor:grab;touch-action:none}.po-grab:active{cursor:grabbing}
.po-card{position:relative;border-radius:22px;border:1px solid var(--po-line);background:rgba(251,248,242,.9);padding:24px 28px 20px;
  box-shadow:0 30px 60px -20px rgba(30,40,25,.45);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px)}
.po-collar{position:absolute;top:-5px;left:50%;height:5px;width:36px;border-radius:3px 3px 0 0}
.po-title{margin:0;font:400 26px/1.1 'Instrument Serif',Georgia,serif;font-style:italic;letter-spacing:0;text-transform:none;color:var(--po-ink)}
.po-hint{margin:6px 0 0;font-size:14px;color:var(--po-soft)}
.po-hint b{color:var(--po-ink)}
.po-row{position:relative;margin-top:20px;display:flex;gap:8px}
.po-row.is-off{opacity:.6}
.po-box{position:relative;height:58px;min-width:0;flex:1;overflow:hidden;border-radius:11px;border:1px solid var(--po-line);background:rgba(255,255,255,.75);
  font-size:26px;font-weight:500;font-variant-numeric:tabular-nums;transition:border-color .1s,box-shadow .1s}
.po-box.is-active{border-color:var(--po-ring);box-shadow:0 0 0 3px rgba(201,164,92,.3)}
.po-box.is-wrong{border-color:var(--po-err)}
.po-face{position:absolute;inset:0;display:grid;place-items:center}
.po-fade{position:absolute;inset:0;background:linear-gradient(#fff,transparent 36%,transparent 64%,#fff);opacity:.8;pointer-events:none}
.po-caret{position:absolute;top:50%;left:50%;margin-top:-12px;height:24px;width:1.5px;background:var(--po-ink)}
.po-input{all:unset;position:absolute;inset:0;width:100%;height:100%;cursor:text;opacity:0;color:transparent}
.po-input:disabled{cursor:not-allowed}
.po-foot{margin-top:16px;display:flex;height:36px;align-items:center;justify-content:space-between;font-size:13px}
.po-state{display:flex;align-items:center;gap:8px;font-variant-numeric:tabular-nums;color:var(--po-soft)}
.po-state.is-wrong{color:var(--po-err)}
.po-ico{width:16px;height:16px}
.po-spin{animation:poSpin 1s linear infinite}
@keyframes poSpin{to{transform:rotate(360deg)}}
.po-resend{all:unset;margin-right:-12px;height:36px;padding:0 12px;border-radius:8px;font-weight:600;cursor:pointer;color:var(--po-ink);transition:background .15s}
.po-resend:hover{background:rgba(29,59,47,.08)}
.po-resend:focus-visible{outline:2px solid var(--po-ring)}
.po-resend:disabled{pointer-events:none;opacity:.45}
.po-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (prefers-reduced-motion:reduce){.po-spin{animation:none}}
`

export function PadlockOtp({
  value,
  onValueChange,
  onVerify,
  onOpen,
  onResend,
  length = 6,
  expiresIn = 600,
  metal = "#cfa14e",
  copy,
  disabled = false,
  className = "",
}: PadlockOtpProps) {
  const text = { ...defaultCopy, ...copy }
  const reduced = useReducedMotion() ?? false
  const id = React.useId().replace(/:/g, "")
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [phase, setPhase] = React.useState<Phase>("closing")
  const [focused, setFocused] = React.useState(false)
  const [left, setLeft] = React.useState(expiresIn)
  const callbacks = React.useRef({ onVerify, onOpen, onValueChange })
  React.useEffect(() => {
    callbacks.current = { onVerify, onOpen, onValueChange }
  })

  React.useEffect(() => {
    const tick = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(tick)
  }, [])

  const full = value.length === length
  React.useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout>
    const wait = (ms: number) => new Promise<void>((done) => { timer = setTimeout(done, reduced ? ms / 4 : ms) })
    const run = async () => {
      if (!full) {
        await wait(400) // the first time, let the shackle swing in and drop
        if (live) setPhase("idle")
        return
      }
      const answer = Promise.resolve().then(() => callbacks.current.onVerify(value)).catch(() => false)
      await wait(180)
      if (!live) return
      setPhase("checking")
      const [ok] = await Promise.all([answer, wait(520)])
      if (!live) return
      if (ok) {
        setPhase("set")
        await wait(length * CATCH + 140)
        if (!live) return
        setPhase("open")
        callbacks.current.onOpen?.()
      } else {
        setPhase("wrong")
        await wait(1200)
        if (!live) return
        callbacks.current.onValueChange("")
        setPhase("idle")
        inputRef.current?.focus()
      }
    }
    void run()
    return () => { live = false; clearTimeout(timer) }
  }, [full, value, length, reduced])

  // pulling the shackle: it has a little play, then the whole lock comes along
  const pullX = useMotionValue(0)
  const pullY = useMotionValue(0)
  const play = useTransform(pullY, [-8, 0], [-4, 0])
  const tilt = useTransform(pullX, (x) => x * 0.14)
  const from = React.useRef<{ x: number; y: number } | null>(null)
  const letGo = () => {
    if (!from.current) return
    from.current = null
    const back: Transition = reduced ? { duration: 0 } : { type: "spring", stiffness: 900, damping: 26 }
    animate(pullX, 0, { ...back, velocity: 0 })
    animate(pullY, 0, { ...back, velocity: 0 })
  }

  const open = phase === "open"
  const wrong = phase === "wrong"
  const caught = phase === "set" || open
  const busy = phase === "checking" || phase === "set"
  const expired = left === 0 && !full
  const still: Transition = { duration: 0 }

  return (
    <div data-phase={phase} className={`po ${className}`}>
      <style dangerouslySetInnerHTML={{ __html: PO_CSS }} />
      <motion.div style={{ x: pullX, y: pullY, rotate: tilt, originY: 0 }}>
        <motion.div
          initial={false}
          animate={{ x: wrong && !reduced ? [0, -5, 5, -4, 3, 0] : 0, y: phase === "idle" && !reduced ? [0, 2.5, 0] : 0 }}
          transition={{ x: { duration: 0.4 }, y: { duration: 0.16 } }}
          className="po-rel"
        >
          <motion.div
            aria-hidden="true"
            className="po-shackle"
            style={{ originX: 0.896, originY: 0.6, transformPerspective: 700 }}
            initial={reduced ? false : { y: 0, rotateY: -38 }}
            animate={{ y: open ? 0 : wrong && !reduced ? [26, 21, 26, 21, 26] : 26, rotateY: open ? -38 : 0 }}
            transition={
              reduced
                ? still
                : open
                  ? { y: { duration: 0.12, ease: "easeOut" }, rotateY: { type: "spring", duration: 0.5, bounce: 0.1, delay: 0.1 } }
                  : phase === "closing"
                    ? { rotateY: { duration: 0.18, delay: 0.1, ease: [0.4, 0, 0.6, 1] }, y: { duration: 0.1, delay: 0.3, ease: "easeIn" } }
                    : { duration: 0.4 }
            }
          >
            <motion.div className="po-grip" style={{ y: play }}>
              <Shackle
                metal={metal}
                className={open ? "" : "po-grab"}
                onMouseDown={(e) => e.preventDefault()} // keeps the focus in the code field
                onPointerDown={(e) => {
                  if (open || e.button) return
                  e.preventDefault()
                  e.currentTarget.setPointerCapture(e.pointerId)
                  pullX.stop()
                  pullY.stop()
                  from.current = { x: e.clientX, y: e.clientY }
                }}
                onPointerMove={(e) => {
                  if (!from.current) return
                  pullX.set(resist(e.clientX - from.current.x, 40))
                  pullY.set(resist(e.clientY - from.current.y, 46))
                }}
                onPointerUp={letGo}
                onPointerCancel={letGo}
              />
            </motion.div>
          </motion.div>

          <div className="po-card">
            {[-90, 54].map((ml) => (
              <span
                key={ml}
                aria-hidden="true"
                className="po-collar"
                style={{
                  marginLeft: ml,
                  background: `linear-gradient(90deg, ${tone(metal, 0.36, 0.75, -8)}, ${tone(metal, 0.78, 0.7, 3)} 28%, ${tone(metal, 0.52, 0.95, -4)} 70%, ${tone(metal, 0.36, 0.75, -8)})`,
                }}
              />
            ))}

            <h2 className="po-title">{open ? text.openTitle : text.title}</h2>
            <p id={`${id}-hint`} className="po-hint">{open ? text.openDescription : text.description}</p>

            <div className={`po-row${disabled || expired ? " is-off" : ""}`}>
              {Array.from({ length }, (_, i) => {
                const digit = value[i]
                const active = focused && !full && i === value.length
                return (
                  <div
                    key={i}
                    aria-hidden="true"
                    className={`po-box${wrong ? " is-wrong" : active ? " is-active" : ""}`}
                    style={caught ? { borderColor: metal, transitionDelay: reduced ? undefined : `${i * CATCH}ms` } : undefined}
                  >
                    {digit && <Wheel key={digit} digit={Number(digit)} />}
                    <span className="po-fade" />
                    {active && (
                      <motion.span
                        className="po-caret"
                        animate={reduced ? undefined : { opacity: [1, 1, 0, 0] }}
                        transition={{ duration: 1.06, times: [0, 0.5, 0.5, 1], repeat: Infinity, ease: "linear" }}
                      />
                    )}
                  </div>
                )
              })}
              <input
                ref={inputRef}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                aria-label={text.title}
                aria-describedby={`${id}-hint`}
                aria-invalid={wrong}
                disabled={disabled || expired}
                readOnly={full}
                value={value}
                onChange={(e) => onValueChange(e.target.value.replace(/\D/g, "").slice(0, length))}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                className="po-input"
              />
            </div>

            <div className="po-foot">
              <span className={`po-state${wrong ? " is-wrong" : ""}`}>
                {busy && (
                  <svg viewBox="0 0 16 16" className="po-ico po-spin" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <circle cx="8" cy="8" r="6.5" opacity="0.25" />
                    <path d="M14.5 8A6.5 6.5 0 0 0 8 1.5" strokeLinecap="round" />
                  </svg>
                )}
                {open && (
                  <svg viewBox="0 0 16 16" className="po-ico" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 8.5l3.3 3.3L13 5" />
                  </svg>
                )}
                {open ? text.accepted : wrong ? text.wrong : busy ? text.checking : expired ? text.expired : `${text.expires} ${clock(left)}`}
              </span>
              {!open && (
                <button
                  type="button"
                  disabled={disabled || full}
                  onClick={() => {
                    setLeft(expiresIn)
                    onValueChange("")
                    onResend?.()
                    inputRef.current?.focus()
                  }}
                  className="po-resend"
                >
                  {text.resend}
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </motion.div>
      <span role="status" className="po-sr">{open ? text.openTitle : wrong ? text.wrong : busy ? text.checking : ""}</span>
    </div>
  )
}

export default PadlockOtp
