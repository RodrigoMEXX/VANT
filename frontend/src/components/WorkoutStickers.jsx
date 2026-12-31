import { mountReceiptCarousel } from '../lib/workout-sharing/receipt/carousel.mjs'
import '../lib/workout-sharing/receipt/carousel.css'
import { useEffect, useLayoutEffect, useId, useMemo, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t, useLang } from '../lib/i18n.js'
import { SPORT_LABEL } from '../lib/activities.js'
import { MOBILE, saveImageToPhotos } from '../lib/mobile.js'
import { decodePhoto } from '../lib/share-photo.js'
import { useWorkoutWatch } from '../lib/use-healthsync-workouts.js'
import { useStudioWatch } from '../lib/use-studio-watch.js'
import { useSheetKeyboard } from '../lib/use-sheet-keyboard.js'
import { activityShareData, buildShareModel, STUDIO_FAMILIES, shareAvailability, stickerMetricIds, performanceRows } from '../lib/workout-sharing/model.js'
import { copyWorkoutPng, canShareWorkoutPng, shareWorkoutPng, WORKOUT_PNG_NAME, workoutShareFile } from '../lib/workout-sharing/output.js'
import { loadExamplePhoto } from '../lib/workout-sharing/example-photo.js'
import { renderWorkoutPng, paintMessagePreview } from '../lib/workout-sharing/render.js'
import { sharingText as s } from '../lib/workout-sharing/strings.js'
import { TYPEFACES, STUDIO_PALETTE, supportsCreativeColor, creativeColor, normalizeCreativeColor, previewInk, studioDesigns, studioDesign, studioFace, studioFont } from '../lib/workout-sharing/creative.js'
import '../lib/workout-sharing/creative-fonts.css'
import { MESSAGE_PRESETS, messageContent, iMessageBubblePath, fitWrappedMessage } from '../lib/workout-sharing/message.js'
import { Button, Slider } from './ui.jsx'
import Icon from './Icon.jsx'
import ShareWorkout from './ShareWorkout.jsx'
import './WorkoutStickers.css'
import { WorkoutSyncPilot } from './ConnectSyncPilot.jsx'

const defaults = {}
const basePan = { x: 0, y: 0, zoom: 1 }
const groups = {
  social: ['01', '17', '02', '03', '04', '11', '12', 'V10'],
  typography: ['05', '06', '14', '16', '18', '19', '20', '22', '23', '24', 'V14', 'V25', 'V27', 'V04-R','V03B-R','V15'],
  performanceFilter: ['07', '08', '13', '21', 'V17', 'V21'],
  moments: ['09', '10', 'V26'],
}


// Encode one canvas at a time. Keep each prepared PNG until its options change or the sheet
// closes, so returning to a card never restarts its rendering during a scroll.
let renderQueue = Promise.resolve()
function usePreparedImage(id, model, options, enabled) {
  const request = useMemo(() => ({ id, model, options }), [id, model, options])
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    setResult(null)
    if (!enabled) return
    let alive = true
    let url
    const launch = () => requestAnimationFrame(() => {
      renderQueue = renderQueue.then(async () => {
        if (!alive) return
        try {
          const image = await renderWorkoutPng(request.id, request.model, request.options)
          if (!alive) return
          if (!image) throw new Error('canvas')
          url = URL.createObjectURL(image.blob)
          // Warm the actual PNG before displaying it. Keep the copy action
          // disabled until this exact configuration is ready.
          if (typeof globalThis.createImageBitmap === 'function' && typeof Image.prototype.decode === 'function') {
            const preview = new Image()
            preview.src = url
            try { await preview.decode() } catch { /* older engines decode on display */ }
          }
          if (!alive) return
          setResult({ ...image, request, token: Symbol(), url, file: workoutShareFile(image.blob) })
        } catch {
          if (alive) setResult({ request, error: true })
        }
      })
    })
    let frame
    const delay = ['01', '17'].includes(id) && options.messagePrompt === 'custom' ? 120 : 0
    const timeout = delay ? setTimeout(() => { frame = launch() }, delay) : (frame = launch(), null)
    return () => {
      alive = false
      if (timeout !== null) clearTimeout(timeout)
      if (frame != null) cancelAnimationFrame(frame)
      if (url) URL.revokeObjectURL(url)
    }
  }, [request, enabled, attempt])
  return { result: enabled && result?.request === request ? result : null, retry: () => setAttempt(a => a + 1) }
}

function useNearViewport() {
  const ref = useRef(null)
  const supported = typeof IntersectionObserver === 'function'
  const [entered, setEntered] = useState(!supported)
  useEffect(() => {
    if (!supported || !ref.current) return
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      setEntered(true)
    }, { rootMargin: '180px 0px' })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [supported])
  return [ref, entered]
}

function Choice({ label, value, options, onChange }) {
  return <label className="vant-sticker-field">
    <span>{label}</span>
    <select className="input" value={value} onChange={e => onChange(e.target.value)}>
      {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
  </label>
}

function Metrics({ family, model, slots, update }) {
  const setMetric = (i, id) => {
    const next = [...slots]
    const other = id ? next.indexOf(id) : -1
    if (other >= 0) next[other] = next[i]
    next[i] = id
    update({ metricIds: next })
  }
  return <fieldset className="vant-sticker-metrics">
    <legend>{s('metrics')}</legend>
    {slots.map((id, i) => <Choice key={i} label={i === 0 ? s('primary') : s('secondary') + ' ' + (i + 1)}
      value={id} options={i === 0
        ? model.metrics.map(m => [m.id, m.label])
        : [['', t('None')], ...model.metrics.filter(m => id || m.id !== slots[0]).map(m => [m.id, m.label])]}
      onChange={id => setMetric(i, id)} />)}
    {family.slots > 0 && model.metrics.some(m => m.id === 'volume' || m.id === 'distance' || m.id.startsWith('distance:')) &&
      <div className="vant-sticker-units">
        {model.metrics.some(m => m.id === 'volume') && <Choice label={s('weightUnit')} value={model.weightUnit}
          options={[[ 'kg', 'kg' ], [ 'lb', 'lb' ]]} onChange={weightUnit => update({ weightUnit })} />}
        {model.metrics.some(m => m.id === 'distance' || m.id.startsWith('distance:')) && <Choice label={s('distanceUnit')} value={model.distanceUnit}
          options={[[ 'km', 'km' ], [ 'mi', 'mi' ]]} onChange={distanceUnit => update({ distanceUnit })} />}
      </div>}
  </fieldset>
}

function PngSave({ image, label, perform, reserve = false }) {
  if (!image?.blob && !reserve) return null
  if (MOBILE || !image?.blob) return <Button variant="plain" className="vant-png-download" disabled={!image?.blob}
    onClick={() => perform('save', image)}>{label}</Button>
  return <a className="btn plain vant-png-download" href={image.url} download={WORKOUT_PNG_NAME}>{label}</a>
}

function PhotoEditor({ family, model, options, update, fileRef, photoBusy, perform }) {
  const [composition, setComposition] = useState(false)
  const composedOptions = useMemo(() => ({ ...options, composition: true }), [options])
  const preview = usePreparedImage(family.id, model, composedOptions, family.id === '06' && !!options.photo && composition)
  const pan = options.pan || basePan
  return <>
    <div className="vant-sticker-actions">
      <Button variant="tinted" icon="image" onClick={() => fileRef.current?.click()} disabled={photoBusy}>{t('Choose photo')}</Button>
      {options.photo && <Button variant="plain" onClick={() => update({ photo: null, pan: basePan })}>{t('Remove photo')}</Button>}
    </div>
    {options.photo && <>
      <div className="vant-sticker-crop">
        <label><span>{t('Zoom')}</span><Slider ariaLabel={t('Zoom')} value={pan.zoom} min={1} max={4} step={.01} onChange={zoom => update({ pan: { ...pan, zoom } })} /></label>
        <label><span>{s('horizontal')}</span><Slider ariaLabel={s('horizontal')} value={pan.x} min={-1} max={1} step={.01} onChange={x => update({ pan: { ...pan, x } })} /></label>
        <label><span>{s('vertical')}</span><Slider ariaLabel={s('vertical')} value={pan.y} min={-1} max={1} step={.01} onChange={y => update({ pan: { ...pan, y } })} /></label>
      </div>
      {family.id === '06' && <>
        <Button variant="plain" aria-expanded={composition} onClick={() => setComposition(value => !value)}>{s('previewComposition')}</Button>
        {composition && (preview.result?.blob
          ? <div className="vant-sticker-composition">
            <img src={preview.result.url} alt={s('previewComposition')} />
            <PngSave image={preview.result} label={s('composition')} perform={perform} />
          </div>
          : <p className="small muted">{s(preview.result?.error ? 'renderError' : 'preparing')}</p>)}
      </>}
    </>}
  </>
}

// One measurement per grid, not a resize listener on every option. The
// native font is measured at its actual size and reacts to viewport changes.
function useMessageGridGeometry(ref, enabled) {
  const [geometry, setGeometry] = useState(null)
  useLayoutEffect(() => {
    if (!enabled || !ref.current) return
    const grid = ref.current
    let ctx
    const measure = () => {
      const button = grid.querySelector('.vant-message-choice')
      const bubble = button?.querySelector('.vant-message-bubble')
      if (!button?.clientWidth || !bubble) return
      const buttonStyle = getComputedStyle(button), bubbleStyle = getComputedStyle(bubble)
      const horizontal = style => parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
      const padding = horizontal(bubbleStyle)
      const max = Math.floor(button.clientWidth - horizontal(buttonStyle) - padding - 2)
      if (!(max > 0)) return
      ctx ||= document.createElement('canvas').getContext('2d')
      if (!ctx) return
      const font = `${bubbleStyle.fontWeight} ${bubbleStyle.fontSize} ${bubbleStyle.fontFamily}`
      ctx.font = font
      setGeometry(current => current?.max === max && current?.font === font && current?.padding === padding
        ? current : { max, font, padding, ctx })
    }
    measure()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    observer?.observe(grid)
    if (!observer) window.addEventListener('resize', measure)
    return () => { observer?.disconnect(); if (!observer) window.removeEventListener('resize', measure) }
  }, [enabled, ref])
  return geometry
}

function MessageBubble({ family, children, geometry }) {
  const fit = useMemo(() => {
    if (!geometry) return null
    const { ctx, max, padding, font } = geometry
    ctx.font = font
    return fitWrappedMessage(children, line => ctx.measureText(line).width, max, padding + 2)
  }, [children, geometry])
  const imessage = family.id === '01'
  // Same contour as the PNG, at miniature scale. The existing grid
  // measurement supplies exact body width and wrapped line count.
  const width = fit?.width || 100
  const height = 12 + 14.4 * Math.max(1, fit?.lines.length || 1)
  return <span className={'vant-message-bubble' + (imessage ? ' vant-message-bubble--imessage' : '')} style={{ textAlign: family.id === '17' ? 'left' : 'right', ...(fit ? { width: fit.width, whiteSpace: 'pre' } : {}) }}>{fit ? fit.lines.join('\n') : children}
    {imessage && <svg aria-hidden="true" className="vant-message-tail" viewBox={`0 0 ${width + 4} ${height}`} preserveAspectRatio="none"><path d={iMessageBubblePath(0, 0, width, height, .5)} /></svg>}
  </span>
}

function StickerEditor({ family, model, options, inkOverride, slots, update, fileRef, photoBusy, perform, onDone }) {
  const textInput = useRef(null)
  const messageGrid = useRef(null)
  const messageGeometry = useMessageGridGeometry(messageGrid, ['01', '17'].includes(family.id))
  const onFocus = useSheetKeyboard(textInput, ['06', '10', '01', '17', 'V26'].includes(family.id), { reveal: true })
  return <div className="vant-sticker-editor kb-lift">
    {['01', '17'].includes(family.id) && options.messagePrompt === 'custom' && <label className="vant-sticker-field vant-message-input"><span>{s('yourMessage')}</span>
      <input ref={textInput} onFocus={onFocus} className="input" aria-label={s('yourMessage')} value={options.messageText || ''} maxLength={80}
        placeholder={s('writeMessage')} onChange={e => update({ messageText: e.target.value })} />
    </label>}
    <div className="vant-editor-heading"><strong>{s('customize')}</strong><button type="button" className="vant-editor-done" aria-label={s('finishEdit')} onClick={onDone}>{s('finishEdit')} <Icon name="check" /></button></div>
    {['01', '17'].includes(family.id) && <div className={'vant-message-editor' + (family.id === '17' ? ' vant-message-editor--ig' : '')}>
      <span>{s('messagePrompts')}</span>
      <div role="group" aria-label={s('messagePrompts')} className="vant-message-grid" ref={messageGrid}>
        <button type="button" data-message-prompt="custom" aria-pressed={options.messagePrompt === 'custom'} className="vant-message-choice"
          onClick={() => update({ messagePrompt: 'custom' })}>
          <Icon name="pencil" /><MessageBubble family={family} geometry={messageGeometry}>{options.messageText || s('writeMessage')}</MessageBubble>
          <small>{messageContent(model, { messagePrompt: 'balance' }).summary}</small>
        </button>
        {MESSAGE_PRESETS.map(preset => {
          const content = messageContent(model, { messagePrompt: preset.id })
          return <button key={preset.id} type="button" data-message-prompt={preset.id} className="vant-message-choice"
            aria-pressed={(options.messagePrompt || 'original') === preset.id} onClick={() => update({ messagePrompt: preset.id })}>
            <MessageBubble family={family} geometry={messageGeometry}>{content.headline}</MessageBubble><small>{content.summary}</small>
          </button>
        })}
      </div>
    </div>}
    {family.id !== '01' && !family.fixedTypeface && <div className="vant-editor-typeface">
      <span>{s('typeface')}</span>
      <div role="group" aria-label={s('typeface')} className="vant-font-rail">
        {TYPEFACES.map(face => <button type="button" key={face.id} className="vant-font-option"
          aria-label={s(face.id)} aria-pressed={(options.typeface || 'original') === face.id}
          onClick={() => update({ typeface: face.id })}>
          <span aria-hidden="true" style={{ fontFamily: face.family || undefined, fontWeight: face.weight, fontStyle: face.italic ? 'italic' : 'normal' }}>12,5</span>
          <small>{s(face.id)}</small>
        </button>)}
      </div>
    </div>}
    {family.ink && options.variant !== 'solid' && <div className="vant-editor-color">
      <span>{s('textColor')}</span>
      <div className="vant-editor-swatches" role="group" aria-label={s('textColor')}>
        {[['', 'galleryInk'], ['white', 'lightText'], ['black', 'darkText']].map(([ink, label]) =>
          <button key={label} type="button" className="vant-editor-swatch" aria-label={s(label)}
            aria-pressed={!options.color && (inkOverride || '') === ink} onClick={() => update({ ink, color: '' })}>
            {ink ? <span className={'vant-ink-sample ' + ink} aria-hidden="true">Aa</span> : <Icon name="slider" />}
            <span>{s(ink ? (ink === 'white' ? 'whiteInk' : 'blackInk') : 'autoInk')}</span>
          </button>)}
      </div>
      {supportsCreativeColor(family.id, options.variant) && <div className="vant-palette" role="group" aria-label={s('palette')}>
        {STUDIO_PALETTE.map(({ id, value }) => <button type="button" key={id} className="vant-palette-button"
          aria-label={s(id)} aria-pressed={options.color === value} onClick={() => update({ color: value })}>
          <span className="vant-palette-dot" style={{ backgroundColor: value }} aria-hidden="true" />
        </button>)}
        <label className="vant-color-custom" title={s('customColor')}>
          <input aria-label={s('customColor')} type="color" value={creativeColor(family.id, options) || (options.ink === 'black' ? '#000000' : '#FFFFFF')}
            onChange={e => update({ color: normalizeCreativeColor(e.target.value) })} />
          <span aria-hidden="true">+</span>
        </label>
        {options.color && <output className="vant-color-code">{options.color}</output>}
      </div>}
    </div>}
    {!family.fixedMetrics && family.slots > 0 && slots.length > 0 && <Metrics family={family} model={model} slots={slots} update={update} />}
    {family.fixedTypeface && family.required?.includes('distance') && <Choice label={s('distanceUnit')} value={model.distanceUnit} options={[[ 'km','km' ],[ 'mi','mi' ]]} onChange={distanceUnit=>update({distanceUnit})} />}
    {family.id === '09' && model.records.length > 1 && <Choice label={s('personalBest')} value={options.recordIndex || 0}
      options={model.records.map((record, i) => [i, record.name])} onChange={value => update({ recordIndex: Number(value) })} />}
    {family.id === '09' && <Choice label={s('weightUnit')} value={model.weightUnit}
      options={[[ 'kg', 'kg' ], [ 'lb', 'lb' ]]} onChange={weightUnit => update({ weightUnit })} />}
    {family.id === '06' && <>
      <Choice label={s('style')} value={options.variant || 'purpose'}
        options={[[ 'purpose', s('purpose') ], [ 'stronger', s('stronger') ]]} onChange={variant => update({ variant })} />
      <label className="vant-sticker-field"><span>{s('headline')}</span>
        <input className="input" ref={textInput} onFocus={onFocus} value={options.headline || ''} maxLength={100} placeholder={s(options.variant === 'stronger' ? 'stronger' : 'purpose')}
          onChange={e => update({ headline: e.target.value })} />
      </label>
    </>}
    {family.id === '08' && <Choice label={s('style')} value={options.variant || 'overlay'}
      options={[[ 'overlay', s('overlay') ], [ 'solid', s('report') ]]} onChange={variant => update({ variant })} />}
    {family.details && (family.id==='08' ? performanceRows(model).length : model.rows.length) > (family.id === '08' ? 6 : 9) && <Button variant="plain"
      aria-pressed={!!options.details} onClick={() => update({ details: !options.details })}>{s(options.details ? 'hideDetails' : 'showDetails')}</Button>}
    {family.photo && <PhotoEditor {...{ family, model, options, update, fileRef, photoBusy, perform }} />}
    {['10','V26'].includes(family.id) && <label className="vant-sticker-field"><span>{t('Note')}</span>
      <input className="input" ref={textInput} onFocus={onFocus} value={options.note || ''} maxLength={family.id==='V26'?36:70} onChange={e => update({ note: e.target.value })} />
    </label>}
  </div>
}

// Draw synchronously in the existing large preview. PNG encoding remains
// separate, so the copy button can never export an earlier draft.
function LiveMessagePreview({ id, model, options }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    let active = true
    const draw = () => {
      if (!active) return
      const size = paintMessagePreview(canvas, id, model, options)
      if (size) {
        // Match the roughly 12px prompt text instead of zooming short
        // messages to fill the entire large card. Export stays unchanged.
        canvas.style.setProperty('--vant-live-width', Math.round(size.width * .54) + 'px')
        canvas.style.setProperty('--vant-live-height', Math.round(size.height * .54) + 'px')
      }
    }
    draw()
    const face = id === '17' ? studioFace(options.typeface) : null
    if (face && document.fonts?.load && !document.fonts.check(studioFont(face, 32))) {
      document.fonts.load(studioFont(face, 32), 'VANT ÁÉÍÓÚÑ Ü 0123456789').then(draw).catch(() => {})
    }
    return () => { active = false }
  }, [id, model, options])
  return <canvas ref={ref} className="vant-message-live" aria-hidden="true" />
}

function StickerTile({ family, data, base, editor, onEdit, lock, galleryInk }) {
  const [picks, setOptions] = useState(defaults)
  const ink = family.ink && picks.variant !== 'solid' ? previewInk(creativeColor(family.id, picks), picks.ink || galleryInk) : 'white'
  const options = useMemo(() => ({ ...picks, ink }), [picks, ink])
  const update = patch => setOptions(current => ({ ...current, ...patch }))
  const slots = useMemo(() => {
    const count = Math.min(family.slots, base.metrics.length)
    const preferred = options.metricIds || stickerMetricIds(family, base)
    return Array.from({ length: count }, (_, i) => base.metrics.some(m => m.id === preferred[i]) ? preferred[i] : '')
  }, [base, family, options.metricIds])
  const model = useMemo(() => ({
    ...buildShareModel(data, { ...options, metricIds: slots.filter(Boolean) }),
    distanceUnit: options.distanceUnit || data.distanceUnit,
    weightUnit: options.weightUnit || data.weightUnit,
  }), [data, options, slots])
  const reason = shareAvailability(family.id, model, options)
  const [ref, entered] = useNearViewport()
  const [examplePhoto, setExamplePhoto] = useState(null)
  useEffect(() => {
    if (family.photo !== 'required' || !entered || examplePhoto) return
    let active = true
    loadExamplePhoto().then(photo => { if (active) setExamplePhoto(photo) }).catch(() => {})
    return () => { active = false }
  }, [family.photo, entered, examplePhoto])
  const exampleOptions = useMemo(() => ({ ...options, photo: examplePhoto }), [options, examplePhoto])
  const showExample = reason === 'photo' && !!examplePhoto
  const { result: example } = usePreparedImage(family.id, model, exampleOptions, showExample && entered)
  const { result, retry } = usePreparedImage(family.id, model, options, !reason && (entered || editor))
  const [feedback, setFeedback] = useState(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoError, setPhotoError] = useState(false)
  const fileRef = useRef(null)
  const life = useRef(0)
  useEffect(() => () => { life.current++ }, [])
  useEffect(() => () => options.photo?.image.close?.(), [options.photo])
  const image = result?.blob ? result : null
  const guidanceId = useId()
  const canOfferShare = MOBILE || typeof globalThis.navigator?.share === 'function'
  const shareable = canOfferShare && canShareWorkoutPng(image?.file)

  const perform = async (action, target = image) => {
    if (!target || lock.current) return
    lock.current = true
    const context = { token: target.token, composition: !!target.request.options.composition }
    setFeedback({ ...context, key: action === 'copy' ? 'copying' : null })
    try {
      if (action === 'copy') {
        await copyWorkoutPng(target.blob)
        setFeedback({ ...context, key: 'copied' })
      }
      if (action === 'share') await shareWorkoutPng(target.file)
      if (action === 'save') {
        const saved = await saveImageToPhotos(target.blob, WORKOUT_PNG_NAME)
        if (saved !== 'saved') throw new Error('save')
        setFeedback({ ...context, label: t('Saved to Photos') })
      }
    } catch {
      setFeedback({ ...context, key: action + 'Error' })
    } finally {
      lock.current = false
    }
  }

  const choosePhoto = async e => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const version = ++life.current
    setPhotoBusy(true)
    setPhotoError(false)
    try {
      const photo = await decodePhoto(file)
      if (life.current === version) update({ photo, pan: basePan })
      else photo.image.close?.()
    } catch {
      if (life.current === version) setPhotoError(true)
    } finally {
      if (life.current === version) setPhotoBusy(false)
    }
  }

  const name = s(family.name)
  const messageEditable = family.id === '01' || family.id === '17'
  const liveMessage = messageEditable && options.messagePrompt === 'custom' && !reason && (editor || !image)
  const designs = studioDesigns(family.id)
  const activeDesign = studioDesign(family.id, options.design)
  // Keep a separate, display-only reference to the outgoing PNG until the
  // exact incoming image is ready. Never expose it to copy/save/share.
  const [slide, setSlide] = useState(null)
  const outgoingUrl = slide?.url
  useEffect(() => () => { if (outgoingUrl) URL.revokeObjectURL(outgoingUrl) }, [outgoingUrl])
  useEffect(() => {
    if (!slide) return
    if (reason || result?.error) { setSlide(null); return }
    if (!image) return
    // animationend handles the normal path. A timeout also handles hidden tabs
    // and media-query changes that suppress the animation event.
    const timer = setTimeout(() => setSlide(current => current === slide ? null : current), 400)
    return () => clearTimeout(timer)
  }, [slide, image, reason, result?.error])
  const switchDesign = (design, direction = designs.indexOf(design) > designs.indexOf(activeDesign) ? 'forward' : 'backward') => {
    if (design === activeDesign) return
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) setSlide(null)
    else if (image) setSlide({ url: URL.createObjectURL(image.blob), width: image.width, height: image.height, direction })
    else if (slide) setSlide({ ...slide, direction })
    update({ design })
  }
  const swipe = useRef(null)
  const suppressCopy = useRef(false)
  const pointerDown = event => {
    suppressCopy.current = false
    if (designs.length > 1 && event.pointerType === 'touch') swipe.current = { x: event.clientX, y: event.clientY }
  }
  const pointerUp = event => {
    const start = swipe.current
    swipe.current = null
    if (!start) return
    const dx = event.clientX - start.x, dy = event.clientY - start.y
    if (Math.abs(dx) < 35 || Math.abs(dx) < 1.4 * Math.abs(dy)) return
    suppressCopy.current = true
    const next = (designs.indexOf(activeDesign) + (dx < 0 ? 1 : -1) + designs.length) % designs.length
    switchDesign(designs[next], dx < 0 ? 'forward' : 'backward')
  }
  const previewClick = event => {
    if (event.detail !== 0 && suppressCopy.current) { suppressCopy.current = false; return }
    if (!slide) perform('copy')
  }

  useEffect(() => {
    if (feedback?.key !== 'copied') return
    const timer = setTimeout(() => setFeedback(current => current === feedback ? null : current), 1320)
    return () => clearTimeout(timer)
  }, [feedback])
  const activeFeedback = image && feedback?.token === image.token ? feedback : null
  const compositionFeedback = feedback?.composition && editor ? feedback : null
  const status = activeFeedback || compositionFeedback
  const unavailable = reason ? s(reason === 'photo' ? 'needPhoto' : reason === 'record' ? 'noRecord' : reason) : ''
  const busy = activeFeedback?.key === 'copying'
  const copied = activeFeedback?.key === 'copied'
  const copyStatus = status?.key === 'copied' || status?.key === 'copying'
  const showOutputs = editor || status?.key === 'copyError'
  const description = family.record && model.record
    ? model.record.name + ' · ' + model.record.value
    : [...(family.start ? [model.startTime] : []), ...(family.date ? [model.weekday] : []), ...model.selected.map(metric => metric.label + ' ' + metric.value)].filter(Boolean).join(' · ')
  return <article ref={ref} className="vant-sticker" data-sticker={family.id} aria-label={name}>
    <button type="button" className={'vant-sticker-preview' + (options.ink === 'black' && options.variant !== 'solid' ? ' is-light' : '')}
      aria-label={s('copy') + ' · ' + name + (designs.length > 1 ? ' · ' + s(activeDesign) : '')} aria-busy={!reason && (!result || !!slide || busy)} data-slide-direction={slide?.direction} data-copy-confirmed={copied ? '' : undefined} data-compact-message={editor && liveMessage ? '' : undefined}
      aria-describedby={image ? undefined : guidanceId} aria-description={image ? description : undefined} aria-disabled={busy || undefined}
      disabled={!image || !!slide} onClick={previewClick} onPointerDown={pointerDown} onPointerUp={pointerUp}
      onPointerCancel={() => { swipe.current = null }} style={designs.length > 1 ? { touchAction: 'pan-y' } : undefined}>
      {slide && <img data-slide-outgoing className={image ? 'vant-slide-out' : undefined} src={slide.url} alt="" aria-hidden="true" width={slide.width} height={slide.height} draggable="false" />}
      {liveMessage ? <LiveMessagePreview id={family.id} model={model} options={options} /> : image ? <img key={image.url} data-slide-incoming={slide ? '' : undefined} className={slide ? 'vant-slide-in' : undefined}
          onAnimationEnd={() => setSlide(current => current === slide ? null : current)}
          src={image.url} alt="" width={image.width} height={image.height} draggable="false" decoding="async" />
        : slide ? null : example?.blob ? <img src={example.url} alt="" width={example.width} height={example.height} draggable="false" decoding="async" />
          : <span>{unavailable || s(result?.error ? 'renderError' : 'preparing')}</span>}
      {copied && <span className="vant-copy-confirmation" aria-hidden="true"><Icon name="check" /><span>{s('copyConfirmed')}</span></span>}
      {example?.blob && !image && <span className="vant-sticker-example-label" aria-hidden="true">{s('examplePhoto')}</span>}
      {!image && <span id={guidanceId} className="vant-sticker-guidance">
        {example?.blob ? s('examplePhoto') + ' · ' + s('needPhoto') : unavailable || s(result?.error ? 'renderError' : 'preparing')}
      </span>}
    </button>
    {designs.length > 1 && !reason && <div className="vant-design-rail" role="group" aria-label={s('designChoice') + ' · ' + name}>
      {designs.map((design, i) => <button type="button" key={design} data-design={design}
        aria-label={s(design) + ' · ' + (i + 1) + '/' + designs.length}
        aria-pressed={activeDesign === design} onClick={() => switchDesign(design)}><span aria-hidden="true" /></button>)}
    </div>}
    {family.photo && <input type="file" accept="image/*" ref={fileRef} onChange={choosePhoto} hidden />}
    <div className="vant-sticker-caption">
      <h4>{name}</h4>
      {!reason && !result?.error && <button type="button" className={'vant-sticker-edit' + (messageEditable ? ' vant-message-edit' : '')}
        aria-label={t('Edit') + ' · ' + name} aria-expanded={editor} onClick={onEdit}
        title={t('Edit')}><Icon name={messageEditable ? 'pencil' : 'slider'} /><span className="vant-sticker-guidance">{t('Edit')}</span></button>}
      {!reason && result?.error && <Button variant="plain" onClick={retry}>{t('Retry')}</Button>}
    </div>
    {reason === 'photo' && <div className="vant-sticker-actions"><Button variant="plain" icon="image"
      disabled={photoBusy} onClick={() => fileRef.current?.click()}>{t('Choose photo')}</Button></div>}
    <div className={'vant-sticker-status small' + (!photoError && copyStatus && !compositionFeedback ? ' vant-sticker-guidance' : '')} role="status" aria-live="polite">
      {photoError ? t('Could not open that photo.') : status?.label || (status?.key ? s(status.key) : '')}
    </div>
    {editor && <StickerEditor {...{ family, model, options, slots, update, fileRef, photoBusy, perform }} inkOverride={picks.ink} onDone={onEdit} />}
    {!reason && showOutputs && <div className="vant-sticker-actions vant-sticker-outputs">
      <PngSave image={image} label={s('save')} perform={perform} reserve />
      {canOfferShare && <Button variant="plain" icon="share" disabled={!shareable} onClick={() => perform('share')}>{t('Share')}</Button>}
    </div>}
  </article>
}

function ReceiptTile({ model }) {
  const ref = useRef(null)
  const [status, setStatus] = useState('')
  useEffect(() => {
    const data = {
      title: model.title,
      date: [model.date, model.time].filter(Boolean).join(' · '),
      metrics: model.metrics.map(({ label, value }) => ({ label, value })),
      items: model.rows.filter(row => row.type !== 'lap').map(({ label, value }) => ({ name: label, value })),
    }
    const carousel = mountReceiptCarousel(ref.current, data, {
      heading: s('receipt'),
      instruction: s('receiptSwipe'),
      copyFeedback: s('copyConfirmed'),
      onExport: ({ blobPromise }) => {
        if (!globalThis.isSecureContext || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('clipboard')
        return navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]).then(() => setStatus(s('copied')))
      },
      onError: () => setStatus(s('copyError')),
    })
    return () => carousel.destroy()
  }, [model])
  return <article className="vant-sticker" data-sticker="07" aria-label={s('receipt')}><div ref={ref} /><div className={'vant-sticker-status small' + (status === s('copied') ? ' vant-sticker-guidance' : '')} role="status">{status}</div></article>
}

// Keep prompts per saved session bounded to this app lifetime, not every polling
// re-render or returning to the gallery. The manual retry remains available.
const promptedRescues = new Set()
const rememberRescue = key => {
  promptedRescues.add(key)
  if(promptedRescues.size>100)promptedRescues.delete(promptedRescues.values().next().value)
}

function ActuallyRescueSheet({ dismiss, retry }) {
  const ref=useRef(null)
  const title=useId()
  useLayoutEffect(()=>{
    const dialog=ref.current
    if(!dialog)return
    if(typeof dialog.showModal==='function')dialog.showModal()
    else dialog.setAttribute('open','')
    return ()=>{if(dialog.open && typeof dialog.close==='function')dialog.close()}
  },[])
  return <dialog ref={ref} className="vant-sync-panel" aria-labelledby={title} onCancel={e=>{e.preventDefault();dismiss()}}
    onClick={e=>{if(e.target===ref.current)dismiss()}}>
    <div className="vant-sync-content">
      <span className="vant-sync-grab" aria-hidden="true"/>
      <div className="vant-sync-visual" aria-hidden="true"><Icon name="heart"/><Icon name="chevronRight"/><Icon name="checkCircle"/></div>
      <h2 id={title}>{s('actuallyRescueTitle')}</h2>
      <strong>{s('actuallyRescueSaved')}</strong>
      <p>{s('actuallyRescueInstructions')}</p>
      <a className="btn primary" href="https://apps.apple.com/app/actually-free-health-data/id6847408042" target="_blank" rel="noopener noreferrer">{s('actuallyRescueOpen')}</a>
      <button type="button" className="btn tinted" onClick={()=>{dismiss();retry()}}>{s('actuallyReturned')}</button>
      <button type="button" className="btn plain" onClick={dismiss}>{s('actuallyRescueDismiss')}</button>
    </div>
  </dialog>
}

export default function WorkoutStickers({ session, source = 'workout', importedModel, close, compact = false }) {
  const state = useStore(store => store.S)
  const lang = useLang()
  const [editor, setEditor] = useState(null)
  const [group, setGroup] = useState('all')
  const [legacy, setLegacy] = useState(false)
  const [galleryInk, setGalleryInk] = useState('white')
  const [rescueFor, setRescueFor] = useState(null)
  const [watchChoice,setWatchChoice]=useState(null)
  const owner = useStore(store => store.user?.id)
  const rescueSession = JSON.stringify([owner, session?.id, session?.start, session?.end])
  const rescueOpen = rescueFor === rescueSession
  const sheets = useUI(store=>store.sheets)
  const initialSheet = useRef(sheets.at(-1)?.id)
  const [visible,setVisible]=useState(!document.hidden)
  const lock = useRef(false)
  const ordinaryWatch = useWorkoutWatch(source === 'workout' ? session : null, state, source === 'workout' && !compact)
  const late = useStudioWatch(session, source === 'workout' && compact)
  const watch = compact ? late.watch : ordinaryWatch
  const overlayFree = !editor && !legacy && sheets.at(-1)?.id===initialSheet.current
  useEffect(()=>{
    const update=()=>setVisible(!document.hidden)
    document.addEventListener('visibilitychange',update)
    return ()=>document.removeEventListener('visibilitychange',update)
  },[])
  useEffect(()=>{
    if(!late.rescue || !overlayFree) { if(rescueOpen)setRescueFor(null); return }
    if(!visible || promptedRescues.has(rescueSession))return
    // Do not interrupt an editor or other active modal. Once actually shown, stay dismissed.
    rememberRescue(rescueSession)
    setRescueFor(rescueSession)
  },[late.rescue,overlayFree,visible,rescueSession,rescueOpen])

  const data = useMemo(() => activityShareData(session, state, source, watch), [session, state, source, watch, lang])
  const model = useMemo(() => buildShareModel(data), [data])
  const choiceId=watchChoice?.key===rescueSession && late.candidates.some(row=>row.id===watchChoice.id) ? watchChoice.id : ''
  const candidateLabel=row=>{
    const date=new Date(row.start), seconds=Number(row.seconds)>0?Number(row.seconds):(new Date(row.end)-date)/1000
    const time=new Intl.DateTimeFormat(model.locale,{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'}).format(date)
    const sport=row.sport==='hybrid'?s('hybrid'):t(SPORT_LABEL[row.sport] || (row.sport==='strength'?'Strength':row.sport==='walk'?'Walk':'Other sport'))
    const total=Math.round(seconds),minutes=Math.floor(total/60),remainder=total%60
    return [sport,time,`${minutes}:${String(remainder).padStart(2,'0')}`].join(' · ')
  }
  const summaryIds = model.type === 'running' ? ['distance', 'pace', 'duration']
    : model.type === 'strength' || model.type === 'hybrid' ? ['duration', 'volume', 'sets']
      : ['distance', 'duration', 'speed']
  const summary = summaryIds.map(id => model.metrics.find(metric => metric.id === id)).filter(Boolean)
  // Show only real, immediately useful designs in the completion gallery.
  // Full Studio retains its other examples, but lap/series-only artwork must never
  // appear as an empty placeholder if real lap/set data is unavailable.
  const families = STUDIO_FAMILIES.filter(family => {
    const unavailable = shareAvailability(family.id, model, defaults)
    if (compact) return family.id !== '07' && !unavailable
    return !((family.laps || family.series) && unavailable)
  })
  const visibleGroups = Object.keys(groups).filter(id => !compact || families.some(family => groups[id].includes(family.id)))
  const activeGroup = visibleGroups.includes(group) ? group : 'all'
  return <div className={'vant-sharing' + (compact ? ' is-compact' : '')}>
    {legacy
      ? <>
        <Button variant="tinted" icon="image" onClick={() => setLegacy(false)}>{s('gallery')}</Button>
        <ShareWorkout w={importedModel ? { id: session.id, d: session.d, entries: [] } : session} importedModel={importedModel} close={close} />
      </>
      : <>
        <div className="vant-sticker-heading">
          <div className="vant-sharing-title">
            <h3>{s('galleryTitle')}</h3>
            {summary.length > 0 && <p className="vant-sharing-session"
              aria-label={summary.map(metric => metric.label + ' ' + metric.value).join(' · ')}>
              {summary.map(metric => metric.inline || metric.value).join(' · ')}
            </p>}
          </div>
          {!compact && (source === 'workout' || importedModel) && <Button variant="plain" onClick={() => setLegacy(true)}>{s('legacy')}</Button>}
        </div>
        {compact && source === 'workout' && <>
          {late.status === 'pending' || late.status === 'waiting' ? <div className="vant-studio-watch" data-studio-watch={late.status}>
            <span role="status">{s(late.status === 'pending' ? 'wearablePending' : 'wearableWaiting')}</span>
            {late.status === 'waiting' && <button type="button" className="btn plain sm" onClick={late.retry}>{s('wearableRetry')}</button>}
          </div> : null}
          {late.status==='choose' && late.candidates.length>0 && <div className="vant-studio-watch" data-studio-watch="choose">
            <p role="status">{s('wearableChooseGuide')}</p>
            <label className="vant-sticker-field"><span>{s('wearableChoose')}</span>
              <select className="input" aria-label={s('wearableChoose')} value={choiceId} onChange={e=>setWatchChoice({key:rescueSession,id:e.target.value})}>
                <option value="">{s('wearableChoosePlaceholder')}</option>
                {late.candidates.map(row=><option key={row.id} value={row.id}>{candidateLabel(row)}</option>)}
              </select>
            </label>
            <button type="button" className="btn tinted sm" disabled={!choiceId} onClick={()=>late.choose(choiceId)}>{s('wearableConfirm')}</button>
          </div>}
          {late.manual && <div className="vant-studio-watch" data-studio-watch="manual"><span role="status">{s('wearableSelected')}</span>
            <button type="button" className="btn plain sm" onClick={()=>{late.clearChoice();setWatchChoice(null)}}>{s('wearableClear')}</button>
          </div>}
          {late.rescue && <div className="vant-studio-watch" data-actually-rescue>
            <button type="button" className="btn tinted sm" aria-expanded={rescueOpen} disabled={!overlayFree} onClick={()=>{rememberRescue(rescueSession);setRescueFor(rescueSession)}}>{s('actuallyRescue')}</button>
            {rescueOpen && overlayFree && <ActuallyRescueSheet dismiss={()=>setRescueFor(null)} retry={late.rescueRetry}/>}
          </div>}
          <WorkoutSyncPilot session={session} watch={watch} verifiedConnection={late.legacyConnection} />
        </>}
        <div className="vant-sticker-toolbar">
          <div className="vant-sticker-filters" role="group" aria-label={s('styles')}>
            {['all', ...visibleGroups].map(id => <button key={id} type="button"
              className={'vant-sticker-filter' + (activeGroup === id ? ' is-selected' : '')}
              aria-pressed={activeGroup === id} onClick={() => setGroup(id)}>{s(id)}</button>)}
          </div>
        <div className="vant-sticker-quick">
        <div className="vant-sticker-hint"><Icon name="copy" /><div><strong>{s('copyHint')}</strong><span>{s('transparentHint')}</span></div></div>
        <div className="vant-sticker-ink" role="group" aria-label={s('textColor')}>
          {['white', 'black'].map(ink => <Button key={ink} variant={galleryInk === ink ? 'tinted' : 'plain'}
            aria-label={s(ink === 'white' ? 'lightText' : 'darkText')} aria-pressed={galleryInk === ink} onClick={() => setGalleryInk(ink)}>
            <span className={'vant-ink-sample ' + ink} aria-hidden="true">Aa</span><span className="vant-sticker-guidance">{s(ink === 'white' ? 'lightText' : 'darkText')}</span>
          </Button>)}
        </div>
        </div>
        </div>
        <div className="vant-sticker-grid">
          {families.map(family => <div key={family.id} className={(editor === family.id ? 'vant-sticker-expanded ' : '') + (!compact && ['07', '08', '09', '10', '13'].includes(family.id) ? 'vant-sticker-wide' : '')} hidden={activeGroup !== 'all' && !groups[activeGroup].includes(family.id)}>
            {family.id === '07' ? <ReceiptTile model={model} /> : <StickerTile family={family} data={data} base={model} galleryInk={galleryInk}
              editor={editor === family.id} onEdit={() => setEditor(editor === family.id ? null : family.id)} lock={lock} />}
          </div>)}
        </div>
      </>}
  </div>
}
