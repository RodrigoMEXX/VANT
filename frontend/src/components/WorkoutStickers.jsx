import { mountReceiptCarousel } from '../lib/workout-sharing/receipt/carousel.mjs'
import '../lib/workout-sharing/receipt/carousel.css'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { t, useLang } from '../lib/i18n.js'
import { MOBILE, saveImageToPhotos } from '../lib/mobile.js'
import { decodePhoto } from '../lib/share-photo.js'
import { useWorkoutWatch } from '../lib/use-healthsync-workouts.js'
import { useSheetKeyboard } from '../lib/use-sheet-keyboard.js'
import { activityShareData, buildShareModel, SHARE_FAMILIES, shareAvailability, stickerMetricIds } from '../lib/workout-sharing/model.js'
import { copyWorkoutPng, canShareWorkoutPng, shareWorkoutPng, WORKOUT_PNG_NAME, workoutShareFile } from '../lib/workout-sharing/output.js'
import { loadExamplePhoto } from '../lib/workout-sharing/example-photo.js'
import { renderWorkoutPng } from '../lib/workout-sharing/render.js'
import { sharingText as s } from '../lib/workout-sharing/strings.js'
import { Button, Slider } from './ui.jsx'
import ShareWorkout from './ShareWorkout.jsx'
import './WorkoutStickers.css'

const defaults = {}
const basePan = { x: 0, y: 0, zoom: 1 }
const groups = {
  social: ['01', '02', '03', '04', '11', '12'],
  typography: ['05', '06', '14', '15'],
  performanceFilter: ['07', '08', '13'],
  moments: ['09', '10'],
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
    const frame = requestAnimationFrame(() => {
      renderQueue = renderQueue.then(async () => {
        if (!alive) return
        try {
          const image = await renderWorkoutPng(request.id, request.model, request.options)
          if (!alive) return
          if (!image) throw new Error('canvas')
          url = URL.createObjectURL(image.blob)
          setResult({ ...image, request, token: Symbol(), url, file: workoutShareFile(image.blob) })
        } catch {
          if (alive) setResult({ request, error: true })
        }
      })
    })
    return () => {
      alive = false
      cancelAnimationFrame(frame)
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

function StickerEditor({ family, model, options, inkOverride, slots, update, fileRef, photoBusy, perform }) {
  const textInput = useRef(null)
  const onFocus = useSheetKeyboard(textInput, family.id === '06' || family.id === '10', { reveal: true })
  return <div className="vant-sticker-editor kb-lift">
    {!family.fixedMetrics && family.slots > 0 && slots.length > 0 && <Metrics family={family} model={model} slots={slots} update={update} />}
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
    {family.ink && options.variant !== 'solid' && <Choice label={s('textColor')} value={inkOverride || ''}
      options={[[ '', s('galleryInk') ], [ 'white', s('lightText') ], [ 'black', s('darkText') ]]} onChange={ink => update({ ink })} />}
    {family.details && model.rows.length > (family.id === '08' ? 6 : 9) && <Button variant="plain"
      aria-pressed={!!options.details} onClick={() => update({ details: !options.details })}>{s(options.details ? 'hideDetails' : 'showDetails')}</Button>}
    {family.photo && <PhotoEditor {...{ family, model, options, update, fileRef, photoBusy, perform }} />}
    {family.id === '10' && <label className="vant-sticker-field"><span>{t('Note')}</span>
      <input className="input" ref={textInput} onFocus={onFocus} value={options.note || ''} maxLength={70} onChange={e => update({ note: e.target.value })} />
    </label>}
  </div>
}

function StickerTile({ family, data, base, editor, onEdit, lock, galleryInk }) {
  const [picks, setOptions] = useState(defaults)
  const ink = family.ink && picks.variant !== 'solid' ? picks.ink || galleryInk : 'white'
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
  const activeFeedback = image && feedback?.token === image.token ? feedback : null
  const compositionFeedback = feedback?.composition && editor ? feedback : null
  const status = activeFeedback || compositionFeedback
  const unavailable = reason ? s(reason === 'photo' ? 'needPhoto' : reason === 'record' ? 'noRecord' : reason) : ''
  const busy = activeFeedback?.key === 'copying'
  const description = family.record && model.record
    ? model.record.name + ' · ' + model.record.value
    : model.selected.map(metric => metric.label + ' ' + metric.value).join(' · ')
  return <article ref={ref} className="vant-sticker" data-sticker={family.id} aria-label={name}>
    <h4>{name}</h4>
    <button type="button" className={'vant-sticker-preview' + (options.ink === 'black' && options.variant !== 'solid' ? ' is-light' : '')}
      aria-label={s('copy') + ' · ' + name} aria-busy={!reason && !result}
      aria-describedby={image ? undefined : guidanceId} aria-description={image ? description : undefined} aria-disabled={busy || undefined}
      disabled={!image} onClick={() => perform('copy')}>
      {image ? <img src={image.url} alt="" width={image.width} height={image.height} draggable="false" decoding="async" />
        : example?.blob ? <img src={example.url} alt="" width={example.width} height={example.height} draggable="false" decoding="async" />
          : <span>{unavailable || s(result?.error ? 'renderError' : 'preparing')}</span>}
      {example?.blob && !image && <span className="vant-sticker-example-label" aria-hidden="true">{s('examplePhoto')}</span>}
      {!image && <span id={guidanceId} className="vant-sticker-guidance">
        {example?.blob ? s('examplePhoto') + ' · ' + s('needPhoto') : unavailable || s(result?.error ? 'renderError' : 'preparing')}
      </span>}
    </button>
    {family.photo && <input type="file" accept="image/*" ref={fileRef} onChange={choosePhoto} hidden />}
    <div className="vant-sticker-actions">
      {!reason && <Button variant="tinted" icon="copy" disabled={!image && !result?.error}
        aria-disabled={busy || undefined} onClick={result?.error ? retry : () => perform('copy')}>
        {result?.error ? t('Retry') : s('copy')}
      </Button>}
      {!reason && <Button variant="plain" icon="edit" aria-expanded={editor} onClick={onEdit}>{t('Edit')}</Button>}
      {reason === 'photo' && <Button variant="tinted" icon="image" disabled={photoBusy} onClick={() => fileRef.current?.click()}>{t('Choose photo')}</Button>}
      {!reason && <PngSave image={image} label={s('save')} perform={perform} reserve />}
      {!reason && canOfferShare && <Button variant="plain" icon="share" className={shareable ? '' : 'vant-reserved-action'}
        disabled={!shareable} onClick={() => perform('share')}>{t('Share')}</Button>}
    </div>
    <div className="vant-sticker-status small" role="status" aria-live="polite">
      {photoError ? t('Could not open that photo.') : status?.label || (status?.key ? s(status.key) : '')}
    </div>
    {editor && <StickerEditor {...{ family, model, options, slots, update, fileRef, photoBusy, perform }} inkOverride={picks.ink} />}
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
      onExport: ({ blobPromise }) => {
        if (!globalThis.isSecureContext || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('clipboard')
        return navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]).then(() => setStatus(s('copied')))
      },
      onError: () => setStatus(s('copyError')),
    })
    return () => carousel.destroy()
  }, [model])
  return <article className="vant-sticker" data-sticker="07" aria-label={s('receipt')}><div ref={ref} /><div className="vant-sticker-status small" role="status">{status}</div></article>
}

export default function WorkoutStickers({ session, source = 'workout', importedModel, close }) {
  const state = useStore(store => store.S)
  const lang = useLang()
  const [editor, setEditor] = useState(null)
  const [group, setGroup] = useState('all')
  const [legacy, setLegacy] = useState(false)
  const [galleryInk, setGalleryInk] = useState('white')
  const lock = useRef(false)
  const watch = useWorkoutWatch(source === 'workout' ? session : null, state, source === 'workout')
  const data = useMemo(() => activityShareData(session, state, source, watch), [session, state, source, watch, lang])
  const model = useMemo(() => buildShareModel(data), [data])
  return <div className="vant-sharing">
    {legacy
      ? <>
        <Button variant="tinted" icon="image" onClick={() => setLegacy(false)}>{s('gallery')}</Button>
        <ShareWorkout w={importedModel ? { id: session.id, d: session.d, entries: [] } : session} importedModel={importedModel} close={close} />
      </>
      : <>
        <div className="vant-sticker-heading">
          <div><h3>{s('galleryTitle')}</h3><p>{s('gallerySubtitle')}</p></div>
          {(source === 'workout' || importedModel) && <Button variant="plain" onClick={() => setLegacy(true)}>{s('legacy')}</Button>}
        </div>
        <div className="vant-sticker-toolbar">
          <div className="vant-sticker-filters" role="group" aria-label={s('styles')}>
            {['all', ...Object.keys(groups)].map(id => <button key={id} type="button"
              className={'vant-sticker-filter' + (group === id ? ' is-selected' : '')}
              aria-pressed={group === id} onClick={() => setGroup(id)}>{s(id)}</button>)}
          </div>
        <div className="vant-sticker-ink" role="group" aria-label={s('textColor')}>
          {['white', 'black'].map(ink => <Button key={ink} variant={galleryInk === ink ? 'tinted' : 'plain'}
            aria-pressed={galleryInk === ink} onClick={() => setGalleryInk(ink)}>
            {s(ink === 'white' ? 'lightText' : 'darkText')}
          </Button>)}
        </div>
        </div>
        <p className="small muted vant-sticker-hint">{s('copyHint')}</p>
        <div className="vant-sticker-grid">
          {SHARE_FAMILIES.map(family => <div key={family.id} hidden={group !== 'all' && !groups[group].includes(family.id)}>
            {family.id === '07' ? <ReceiptTile model={model} /> : <StickerTile family={family} data={data} base={model} galleryInk={galleryInk}
              editor={editor === family.id} onEdit={() => setEditor(editor === family.id ? null : family.id)} lock={lock} />}
          </div>)}
        </div>
      </>}
  </div>
}
