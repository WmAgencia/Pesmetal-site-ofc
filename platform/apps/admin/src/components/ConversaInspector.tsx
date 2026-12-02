'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { api, API_URL, getToken } from '@/lib/api'
import { CheckCircle2, Clock3, ExternalLink, FileAudio2, Film, Link2, Loader2, MapPin, MessageSquareText, Pencil, RefreshCw, Send, Settings2, UploadCloud, UserRound, XCircle } from 'lucide-react'

type Tab = 'quick' | 'details'
type Kind = 'audio' | 'video' | 'text'
type Preset = { id: Kind; title: string; kind: Kind; mediaUrl: string; mime: string; fileName: string; text: string }
type Delivery = { status: string; at?: string; messageId?: string }
const STORAGE_KEY = 'pesmetal_conversas_envios_rapidos_v1'
const API_PUBLIC = 'https://pesmetal-api-production.up.railway.app'
const DEFAULT_PRESETS: Preset[] = [
  { id: 'audio', title: 'Áudio pronto', kind: 'audio', mediaUrl: '', mime: 'audio/ogg', fileName: 'audio.ogg', text: '' },
  { id: 'video', title: 'Vídeo + texto', kind: 'video', mediaUrl: '', mime: 'video/mp4', fileName: 'video.mp4', text: '' },
  { id: 'text', title: 'Mensagem pronta', kind: 'text', mediaUrl: '', mime: '', fileName: '', text: '' },
]
const isSuccessful = (value: string) => ['sent', 'delivered', 'read'].includes(value)
const nameOf = (c: any) => String(c?.custom_name || c?.contact_name || c?.contact_phone || 'Cliente')
const clientKey = (id: string, kind: Kind) => 'pmfast_' + kind + '_' + id
const validHttps = (url: string) => /^https:\/\//i.test(url)
const googleMapsSource = (v: any) => {
  if (typeof v !== 'string' || !validHttps(v)) return ''
  return /(^https:\/\/(?:www\.)?google\.[^/]+\/maps\b)|(^https:\/\/maps\.google\.)|(^https:\/\/goo\.gl\/maps\/)/i.test(v) ? v : ''
}
function deducedFromHistory(messages: any[], preset: Preset, conversationId: string): Delivery | null {
  for (const m of messages) {
    if (m.direction !== 'outgoing') continue
    const exactId = m.client_id === clientKey(conversationId, preset.id)
    const sameMedia = preset.kind !== 'text' && preset.mediaUrl && m.media_url === preset.mediaUrl && m.type === preset.kind
    const sameText = preset.kind === 'text' && preset.text.trim() && m.type === 'text' && String(m.content || '').trim() === preset.text.trim()
    if (exactId || sameMedia || sameText) return { status: m.status || 'sent', at: m.created_at, messageId: m.id }
  }
  return null
}
function loadPresets(): Preset[] {
  try {
    const obj = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null')
    if (!Array.isArray(obj)) return DEFAULT_PRESETS
    return DEFAULT_PRESETS.map(p => {
      const found = obj.find((x: any) => x?.id === p.id)
      if (!found) return p
      return {
        ...p, mediaUrl: String(found.mediaUrl || ''), mime: String(found.mime || p.mime),
        fileName: String(found.fileName || p.fileName), text: String(found.text || ''),
      }
    })
  } catch { return DEFAULT_PRESETS }
}
function dateTime(v: any) {
  if (!v) return ''
  const date = new Date(v)
  return isNaN(date.getTime()) ? '' : date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

export default function ConversaInspector({
  conversation, onSent,
}: { conversation: any; onSent?: () => void }) {
  const [tab, setTab] = useState<Tab>('quick')
  const [presets, setPresets] = useState<Preset[]>(DEFAULT_PRESETS)
  const [editId, setEditId] = useState<Kind | null>(null)
  const [editValue, setEditValue] = useState<Preset>(DEFAULT_PRESETS[0])
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState<Kind | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [checking, setChecking] = useState(true)
  const [incomplete, setIncomplete] = useState(false)
  const [history, setHistory] = useState<any[]>([])
  const [deliveries, setDeliveries] = useState<Record<string, Delivery>>({})
  const [reload, setReload] = useState(0)
  const [client, setClient] = useState<any>(null)
  const [lead, setLead] = useState<any>(null)
  const requested = useRef('')
  const convId = String(conversation?.id || '')
  const contactId = String(conversation?.contact_id || '')
  const leadId = String(conversation?.lead_id || '')

  useEffect(() => { setPresets(loadPresets()) }, [])

  useEffect(() => {
    let cancelled = false
    setHistory([])
    setDeliveries({})
    setChecking(true)
    setIncomplete(false)
    setClient(null); setLead(null); setError(''); setSuccess('')
    requested.current = convId
    if (!convId || !getToken()) { setChecking(false); return }
    const key = convId
    async function fetchDetails() {
      const tasks = [
        contactId ? api('/contacts/' + encodeURIComponent(contactId), {}, getToken()!) : Promise.resolve({ contact: null }),
        leadId ? api('/leads/' + encodeURIComponent(leadId), {}, getToken()!) : Promise.resolve({ lead: null }),
      ]
      const results = await Promise.allSettled(tasks)
      if (cancelled || requested.current !== key) return
      setClient(results[0].status === 'fulfilled' ? (results[0].value as any).contact || null : null)
      setLead(results[1].status === 'fulfilled' ? (results[1].value as any).lead || null : null)
    }
    async function fetchHistory() {
      try {
        const res: any = await api('/whatsapp/conversations/' + encodeURIComponent(convId) + '/messages?limit=350&offset=0&oldest_first=0', {}, getToken()!)
        if (cancelled || requested.current !== key) return
        setHistory(res.messages || [])
        setIncomplete(Boolean(res.has_more))
      } catch {
        if (!cancelled && requested.current === key) setError('Não foi possível verificar os envios anteriores. Envio rápido bloqueado até atualizar.')
      } finally {
        if (!cancelled && requested.current === key) setChecking(false)
      }
    }
    void fetchDetails()
    void fetchHistory()
    return () => { cancelled = true }
  }, [convId, contactId, leadId, reload])

  const statusMap = useMemo(() => {
    const out: Record<string, Delivery> = {}
    for (const p of presets) {
      const checked = deducedFromHistory(history, p, convId)
      out[p.id] = checked || deliveries[p.id] || { status: 'unsent' }
    }
    return out
  }, [history, presets, deliveries, convId])

  function beginEdit(p: Preset) { setEditValue({ ...p }); setEditId(p.id); setError('') }
  function savePreset() {
    const p = { ...editValue, text: editValue.text.trim(), mediaUrl: editValue.mediaUrl.trim() }
    if (p.kind !== 'text' && p.mediaUrl && !validHttps(p.mediaUrl)) { setError('Use uma URL pública HTTPS para o arquivo.'); return }
    const next = presets.map(x => x.id === p.id ? p : x)
    setPresets(next)
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    setEditId(null); setError('')
  }

  async function uploadPresetFile(file: File | null) {
    if (!file) return
    const kind = editValue.kind
    if ((kind === 'audio' && !file.type.startsWith('audio/')) || (kind === 'video' && !file.type.startsWith('video/'))) {
      setError('Selecione um arquivo de ' + (kind === 'audio' ? 'áudio' : 'vídeo') + '.')
      return
    }
    if (file.size > 15 * 1024 * 1024) { setError('O limite do servidor é de 15 MB por arquivo.'); return }
    setUploading(true); setError('')
    try {
      const form = new FormData()
      form.append('file', file)
      const response = await fetch(API_URL + '/upload/media', {
        method: 'POST', headers: { Authorization: 'Bearer ' + (getToken() || '') }, body: form,
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Falha ao enviar o arquivo')
      if (!result.path || !String(result.path).startsWith('/uploads/')) throw new Error('A API não retornou um caminho de mídia válido.')
      // Use a Railway origin real para que o provedor WhatsApp consiga buscar o arquivo.
      setEditValue(old => ({ ...old, mediaUrl: API_PUBLIC + result.path, mime: result.mime || file.type, fileName: result.filename || file.name }))
    } catch (err: any) { setError(err.message || 'Não foi possível enviar mídia') }
    finally { setUploading(false) }
  }

  async function sendQuick(p: Preset) {
    if (!convId || busy || checking || error.includes('verificar os envios')) return
    const existing = statusMap[p.id]
    if (existing && (isSuccessful(existing.status) || existing.status === 'pending')) return
    if (p.kind !== 'text' && !validHttps(p.mediaUrl)) { setError('Configure primeiro um arquivo HTTPS para este atalho.'); return }
    if (p.kind === 'video' && !p.text.trim()) { setError('Configure também o texto/legenda do vídeo.'); return }
    if (p.kind === 'text' && !p.text.trim()) { setError('Configure o texto antes de enviar.'); return }
    setBusy(p.id); setError(''); setSuccess('')
    try {
      const body: Record<string, any> = { client_id: clientKey(convId, p.id) }
      if (p.text.trim()) body.text = p.text.trim()
      if (p.kind !== 'text') {
        body.media_url = p.mediaUrl
        body.media_type = p.kind
        body.media_mime = p.mime
        body.file_name = p.fileName
      }
      const response = await api('/whatsapp/conversations/' + encodeURIComponent(convId) + '/messages', {
        method: 'POST', body: JSON.stringify(body),
      }, getToken()!)
      const s = String(response.status || 'pending')
      setDeliveries(prev => ({ ...prev, [p.id]: { status: s, messageId: response.id, at: new Date().toISOString() } }))
      setSuccess(isSuccessful(s) ? p.title + ' enviado para esta conversa.' : 'O servidor recebeu o pedido; confira a situação no histórico.')
      setReload(n => n + 1)
      onSent?.()
    } catch (err: any) {
      setDeliveries(prev => ({ ...prev, [p.id]: { status: 'unknown' } }))
      setError('Não foi possível confirmar o envio de ' + p.title.toLowerCase() + ': ' + (err.message || 'erro de rede') + '. Atualize o histórico antes de tentar novamente.')
    } finally { setBusy(null) }
  }

  const contactName = String(client?.custom_name || client?.name || nameOf(conversation))
  const company = String(client?.company || lead?.company || conversation?.contact_company || '')
  const niche = String(lead?.niche || lead?.segment || client?.niche || lead?.interest || client?.tags || conversation?.contact_tags || '')
  const origin = String(lead?.origin || lead?.source || conversation?.lead_source || '')
  const mapsUrl = googleMapsSource(lead?.referrer) || googleMapsSource(lead?.origin) || googleMapsSource(lead?.landing_page) || googleMapsSource(client?.google_maps_url) || ''
  const mapSearch = company ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(company + ' ' + (client?.address_city || '')) : ''
  const fields: Array<[string, any]> = [
    ['Nome do cliente', contactName], ['Empresa', company], ['Telefone', client?.phone || conversation?.contact_phone],
    ['E-mail', client?.email || lead?.email], ['Nicho / segmento', niche], ['Origem do lead', origin],
    ['Google Maps de origem', mapsUrl], ['Tags do contato', client?.tags || conversation?.contact_tags],
    ['Interesse cadastrado', lead?.interest], ['Campanha', conversation?.campaign || lead?.campaign],
    ['Anúncio', conversation?.ad_name || lead?.ad_name], ['Etapa comercial', conversation?.stage_name],
  ]

  return <div className="pm-inspector pm-wa-inspector">
    <div className="pm-inspector-tabs pm-wa-tabs" role="tablist" aria-label="Painel lateral da conversa">
      <button type="button" role="tab" aria-selected={tab === 'quick'} className={tab === 'quick' ? 'active' : ''} onClick={() => setTab('quick')}>Envios rápidos</button>
      <button type="button" role="tab" aria-selected={tab === 'details'} className={tab === 'details' ? 'active' : ''} onClick={() => setTab('details')}>Detalhes do cliente</button>
    </div>
    <section className="pm-inspector-panel pm-wa-panel">
      {tab === 'quick' ? <>
        <div className="pm-wa-heading">
          <div><h3>Envios rápidos</h3><p>Áudio, vídeo e mensagem de um clique.</p></div>
          <button className="pm-wa-icon-button" type="button" onClick={() => setReload(v => v + 1)} title="Atualizar histórico"><RefreshCw size={15} /></button>
        </div>
        <div className="pm-inspector-list pm-wa-list">
          {presets.map(p => {
            const status = statusMap[p.id]?.status || 'unsent'
            const sent = isSuccessful(status)
            const pending = status === 'pending'
            const configured = p.kind === 'text' ? !!p.text.trim() : validHttps(p.mediaUrl) && (p.kind !== 'video' || !!p.text.trim())
            const Icon = p.kind === 'audio' ? FileAudio2 : p.kind === 'video' ? Film : MessageSquareText
            return <article key={p.id} className="pm-wa-quick-card">
              <div className="pm-wa-quick-top">
                <div className="pm-wa-quick-title"><span className="pm-wa-icon"><Icon size={17} /></span><strong>{p.title}</strong></div>
                <button type="button" className="pm-wa-icon-button" title={'Configurar ' + p.title} onClick={() => beginEdit(p)}><Settings2 size={15} /></button>
              </div>
              {p.text && <p className="pm-wa-caption">{p.text}</p>}
              {p.kind !== 'text' && p.mediaUrl && <small className="pm-wa-filename">{p.fileName || 'Arquivo de ' + p.kind}</small>}
              {!configured && <p className="pm-wa-hint">Ainda não configurado. Use o botão de ajustes.</p>}
              {configured && <div className={'pm-wa-delivery ' + (sent ? 'sent' : pending ? 'pending' : status === 'unknown' ? 'warning' : 'unsent')}>
                {sent ? <CheckCircle2 size={13} /> : pending ? <Clock3 size={13} /> : status === 'unknown' ? <XCircle size={13} /> : <Clock3 size={13} />}
                <span>{checking ? 'Conferindo histórico...' : sent ? 'Enviado' + (statusMap[p.id]?.at ? ' · ' + dateTime(statusMap[p.id].at) : '') : pending ? 'Processando' : status === 'unknown' ? 'Envio não confirmado' : incomplete ? 'Não localizado nas 350 mensagens mais recentes' : 'Ainda não enviado'}</span>
              </div>}
              <button type="button" className="pm-wa-send" disabled={!configured || checking || !!busy || sent || pending || status === 'unknown' || !!(error.includes('verificar os envios'))} onClick={() => void sendQuick(p)}>
                {busy === p.id ? <Loader2 size={14} className="animate-spin" /> : sent ? <CheckCircle2 size={14} /> : <Send size={14} />}
                {busy === p.id ? 'Enviando...' : sent ? 'Já enviado' : 'Enviar agora'}
              </button>
            </article>
          })}
          <div className="pm-wa-footnote">As mídias e os textos configurados ficam salvos neste navegador. O status de envio é consultado no histórico do WhatsApp. Arquivos hospedados temporariamente podem exigir novo upload após reinício do servidor.</div>
        </div>
      </> : <>
        <div className="pm-wa-heading"><div><h3>Detalhes do cliente</h3><p>Dados vinculados ao contato e ao lead.</p></div><UserRound size={17} /></div>
        <div className="pm-inspector-list pm-wa-list">
          <div className="pm-wa-contact-header"><div className="pm-wa-avatar">{contactName.slice(0, 1).toUpperCase()}</div><strong>{contactName}</strong><small>{company || 'Empresa não informada'}</small></div>
          {fields.map(([label, val]) => <div className="pm-client-field" key={label}>
            <small>{label}</small>
            {label === 'Google Maps de origem' && mapsUrl ? <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="pm-wa-map-link"><MapPin size={13} /> Abrir anúncio no Google Maps <ExternalLink size={12} /></a>
            : <span>{String(val || 'Não informado')}</span>}
          </div>)}
          {!mapsUrl && mapSearch && <a className="pm-wa-map-search" target="_blank" rel="noopener noreferrer" href={mapSearch}><MapPin size={14} /> Pesquisar empresa no Google Maps <ExternalLink size={12} /></a>}
          {!mapsUrl && <p className="pm-wa-footnote">O link exato de origem no Google Maps não está registrado nos dados disponíveis. A busca acima não comprova a origem.</p>}
        </div>
      </>}
      {error && <p role="alert" className="pm-side-error">{error}</p>}
      {success && <p role="status" className="pm-wa-success">{success}</p>}
    </section>
    {editId && <div className="modal-overlay" onClick={() => { if (!uploading) setEditId(null) }}>
      <div className="modal pm-inspector-modal" onClick={e => e.stopPropagation()}>
        <div className="pm-wa-modal-head"><h3>Configurar {editValue.title.toLowerCase()}</h3><button type="button" className="pm-wa-icon-button" onClick={() => setEditId(null)}><XCircle size={19}/></button></div>
        {editValue.kind !== 'text' && <>
          <label className="pm-wa-field">URL pública HTTPS da mídia<input className="input" type="url" value={editValue.mediaUrl} placeholder="https://..." onChange={e => setEditValue(v => ({ ...v, mediaUrl: e.target.value }))} /></label>
          <label className="pm-wa-upload">
            <UploadCloud size={16} /> {uploading ? 'Enviando arquivo...' : 'Ou escolher arquivo do computador (até 15 MB)'}
            <input type="file" hidden disabled={uploading} accept={editValue.kind === 'audio' ? 'audio/*' : 'video/*'} onChange={e => void uploadPresetFile(e.target.files?.[0] || null)} />
          </label>
          <label className="pm-wa-field">Nome do arquivo<input className="input" value={editValue.fileName} onChange={e => setEditValue(v => ({ ...v, fileName: e.target.value }))} /></label>
          <label className="pm-wa-field">Tipo MIME<input className="input" value={editValue.mime} onChange={e => setEditValue(v => ({ ...v, mime: e.target.value }))} /></label>
        </>}
        <label className="pm-wa-field">{editValue.kind === 'video' ? 'Texto que acompanha o vídeo' : editValue.kind === 'audio' ? 'Legenda (opcional)' : 'Mensagem pronta'}
          <textarea className="input" rows={4} value={editValue.text} onChange={e => setEditValue(v => ({ ...v, text: e.target.value }))} placeholder="Digite o texto a enviar..." />
        </label>
        <p className="pm-wa-footnote">Para envio confiável e reutilizável em vários computadores, prefira arquivo hospedado em uma URL HTTPS permanente. Esta configuração fica neste navegador.</p>
        <div className="pm-side-form-actions">
          <button className="btn btn-ghost" type="button" onClick={() => setEditId(null)} disabled={uploading}>Cancelar</button>
          <button className="btn btn-primary" type="button" onClick={savePreset} disabled={uploading}>Salvar atalho</button>
        </div>
      </div>
    </div>}
  </div>
}
