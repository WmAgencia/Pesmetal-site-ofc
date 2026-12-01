'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { api, API_URL, getToken } from '@/lib/api'
import { CalendarDays, Check, FileDown, Pencil, Plus, Send, UserRound } from 'lucide-react'

type Tab = 'quotes' | 'agenda' | 'client'
const money = (n: any) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dateLabel = (s: any) => {
  if (!s) return '—'
  const d = new Date(String(s).length === 10 ? String(s) + 'T12:00:00' : String(s))
  return isNaN(d.getTime()) ? String(s) : d.toLocaleDateString('pt-BR')
}
const qStatus: Record<string, string> = { draft: 'Rascunho', sent: 'Enviado', accepted: 'Aceito', expired: 'Expirado' }
const aTypes: Record<string, string> = { meeting: 'Reunião', visit: 'Visita', call: 'Ligação', quote: 'Orçamento', delivery: 'Entrega', return: 'Retorno', other: 'Outro' }
const emptyAppointment = () => ({
  title: '', type: 'meeting', date: new Date().toLocaleDateString('sv-SE'),
  time: '', notes: '', status: 'scheduled',
})
const contactFields = ['name', 'phone', 'email', 'company', 'document',
  'state_registration', 'address_line', 'address_neighborhood',
  'address_city', 'address_state', 'address_zip'] as const
const contactLabels = ['Nome / Razão social', 'Telefone', 'E-mail', 'Empresa',
  'CPF / CNPJ', 'RG / IE', 'Endereço', 'Bairro', 'Cidade', 'UF', 'CEP']

export default function ConversaInspector({
  conversation, onUpdated,
}: { conversation: any; onUpdated?: (patch: any) => void }) {
  const router = useRouter()
  const [tab, setTab] = useState<Tab>('quotes')
  const [quotes, setQuotes] = useState<any[]>([])
  const [agenda, setAgenda] = useState<any[]>([])
  const [client, setClient] = useState<any>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [revision, setRevision] = useState(0)
  const [appointmentOpen, setAppointmentOpen] = useState(false)
  const [appointmentId, setAppointmentId] = useState<string | null>(null)
  const [appointment, setAppointment] = useState(emptyAppointment)
  const [clientOpen, setClientOpen] = useState(false)
  const [clientForm, setClientForm] = useState<Record<string, string>>({})

  const convId = String(conversation?.id || '')
  const contactId = String(conversation?.contact_id || '')
  const phone = String(conversation?.contact_phone || '')
  const name = String(conversation?.custom_name || conversation?.contact_name || phone || 'Cliente')
  useEffect(() => {
    let cancelled = false
    if (!convId) return
    const token = getToken()
    if (!token) return
    setLoading(true)
    setError('')
    setQuotes([])
    setAgenda([])
    setClient(null)
    setAppointmentOpen(false)
    setClientOpen(false)
    const calls = [
      api('/quotes?conversation_id=' + encodeURIComponent(convId), {}, token),
      contactId ? api('/quotes?contact_id=' + encodeURIComponent(contactId), {}, token) : Promise.resolve({ quotes: [] }),
      contactId ? api('/appointments?contact_id=' + encodeURIComponent(contactId), {}, token) : Promise.resolve({ appointments: [] }),
      contactId ? api('/contacts/' + encodeURIComponent(contactId), {}, token) : Promise.resolve({ contact: null }),
    ]
    Promise.allSettled(calls).then(results => {
      if (cancelled) return
      const val = (n: number): any => results[n].status === 'fulfilled' ? (results[n] as PromiseFulfilledResult<any>).value : {}
      const all = [...(val(0).quotes || []), ...(val(1).quotes || [])]
      const quotesById = new Map<string, any>()
      all.forEach((q: any) => { if (q?.id) quotesById.set(String(q.id), q) })
      setQuotes(Array.from(quotesById.values())
        .filter((q: any) => q.status !== 'deleted')
        .sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at))))
      setAgenda((val(2).appointments || []).sort((a: any, b: any) =>
        (String(a.date) + String(a.time)).localeCompare(String(b.date) + String(b.time))))
      setClient(val(3).contact || null)
      if (results.some(r => r.status === 'rejected')) setError('Falha ao buscar alguns dados; tente atualizar.')
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [convId, contactId, revision])

  function newQuote() {
    const p = new URLSearchParams({
      novo: '1', contact_id: contactId, contact_name: name,
      contact_phone: phone, conversation_id: convId,
    })
    router.push('/orcamentos?' + p.toString())
  }
  async function quotePdf(q: any) {
    setBusy(true); setError('')
    try {
      const res = await fetch(API_URL + '/quotes/' + encodeURIComponent(q.id) + '/pdf', {
        headers: { Authorization: 'Bearer ' + (getToken() || '') },
      })
      if (!res.ok) throw new Error('PDF indisponível')
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url; a.download = 'PES-METAL-Orcamento-' + (q.number || q.id) + '.pdf'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e: any) { setError(e.message || 'Falha no PDF') }
    finally { setBusy(false) }
  }
  async function quoteSend(q: any) {
    if (!window.confirm('Enviar este orçamento pelo WhatsApp do cliente?')) return
    setBusy(true); setError('')
    try {
      await api('/quotes/' + encodeURIComponent(q.id) + '/send', {
        method: 'POST', body: JSON.stringify({ phone: phone || undefined }),
      }, getToken()!)
      setRevision(n => n + 1)
    } catch (e: any) { setError(e.message || 'Falha no envio') }
    finally { setBusy(false) }
  }
  async function quoteAccept(q: any) {
    if (!window.confirm('Marcar como aceito? Isto não registra um pagamento.')) return
    setBusy(true); setError('')
    try {
      await api('/quotes/' + encodeURIComponent(q.id), {
        method: 'PUT', body: JSON.stringify({ status: 'accepted' }),
      }, getToken()!)
      setRevision(n => n + 1)
    } catch (e: any) { setError(e.message || 'Falha ao atualizar') }
    finally { setBusy(false) }
  }
  function editAppointment(a?: any) {
    setAppointmentId(a?.id || null)
    setAppointment(a ? {
      title: a.title || '', type: a.type || 'meeting', date: String(a.date || '').slice(0, 10),
      time: String(a.time || '').slice(0, 5), notes: a.notes || '', status: a.status || 'scheduled',
    } : emptyAppointment())
    setAppointmentOpen(true); setError('')
  }
  async function saveAppointment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!contactId) { setError('Contato não vinculado a esta conversa.'); return }
    setBusy(true); setError('')
    try {
      const url = appointmentId ? '/appointments/' + encodeURIComponent(appointmentId) : '/appointments'
      await api(url, {
        method: appointmentId ? 'PUT' : 'POST',
        body: JSON.stringify({ ...appointment, time: appointment.time || undefined,
          contact_id: contactId, lead_id: conversation?.lead_id || undefined }),
      }, getToken()!)
      setAppointmentOpen(false)
      setRevision(n => n + 1)
    } catch (e: any) { setError(e.message || 'Falha ao salvar compromisso') }
    finally { setBusy(false) }
  }
  function editClient() {
    const data: Record<string, string> = {}
    contactFields.forEach(key => { data[key] = String(client?.[key] || '') })
    data.name ||= name; data.phone ||= phone
    setClientForm(data); setClientOpen(true); setError('')
  }
  async function saveClient(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      if (!contactId) throw new Error('Esta conversa não tem contato vinculado ao CRM.')
      await api('/contacts/' + encodeURIComponent(contactId), {
        method: 'PUT', body: JSON.stringify(clientForm),
      }, getToken()!)
      onUpdated?.({ contact_name: clientForm.name, contact_phone: clientForm.phone, contact_company: clientForm.company })
      setClientOpen(false)
      setRevision(n => n + 1)
    } catch (e: any) { setError(e.message || 'Falha ao salvar cliente') }
    finally { setBusy(false) }
  }

  return <div className="pm-inspector">
    <div className="pm-inspector-tabs" role="tablist" aria-label="Informações da conversa">
      {([['quotes', 'Orçamentos'], ['agenda', 'Agenda'], ['client', 'Detalhes']] as Array<[Tab, string]>).map(([key, text]) =>
        <button key={key} type="button" role="tab" aria-selected={tab === key}
          className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{text}</button>)}
    </div>
    <section className="pm-inspector-panel">
      {tab === 'quotes' && <>
        <div className="pm-inspector-head">
          <h3>Últimos orçamentos</h3>
          <button type="button" className="btn btn-primary btn-sm" onClick={newQuote}><Plus size={13} /> Criar orçamento</button>
        </div>
        <div className="pm-inspector-list">
          {!loading && quotes.length === 0 && <p className="pm-side-empty">Nenhum orçamento para este contato.</p>}
          {quotes.map(q => <article key={q.id} className="pm-side-card">
            <div className="pm-side-card-top"><small>#{q.number || q.id.slice(0, 8)}</small><small>{qStatus[q.status] || q.status}</small></div>
            <strong>{q.title}</strong><b className="pm-side-money">{money(q.amount)}</b><small>{dateLabel(q.created_at)}</small>
            <div className="pm-side-actions">
              <button type="button" title="Editar" onClick={() => router.push('/orcamentos?editar=' + encodeURIComponent(q.id))}><Pencil size={14} /></button>
              <button type="button" title="Baixar PDF" disabled={busy} onClick={() => quotePdf(q)}><FileDown size={14} /></button>
              <button type="button" title="Enviar WhatsApp" disabled={busy} onClick={() => quoteSend(q)}><Send size={14} /></button>
              {q.status !== 'accepted' && <button className="pm-side-accept" type="button" disabled={busy} onClick={() => quoteAccept(q)}><Check size={13} /> Aceito</button>}
            </div>
          </article>)}
        </div>
      </>}
      {tab === 'agenda' && <>
        <div className="pm-inspector-head">
          <h3>Agenda do cliente</h3>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => editAppointment()}><Plus size={13} /> Novo compromisso</button>
        </div>
        <div className="pm-inspector-list">
          {!loading && agenda.length === 0 && <p className="pm-side-empty">Nenhum compromisso para este contato.</p>}
          {agenda.map(a => <article key={a.id} className="pm-side-card">
            <div className="pm-side-card-top"><small>{aTypes[a.type] || a.type}</small><button type="button" title="Editar compromisso" onClick={() => editAppointment(a)}><Pencil size={14} /></button></div>
            <strong>{a.title}</strong>
            <div className="pm-side-date"><CalendarDays size={13} /> {dateLabel(a.date)} · {a.time ? String(a.time).slice(0, 5) : 'Sem horário'}</div>
            {a.notes && <small>{a.notes}</small>}
          </article>)}
        </div>
      </>}
      {tab === 'client' && <>
        <div className="pm-inspector-head"><h3>Detalhes do cliente</h3>
          <button type="button" className="btn btn-ghost btn-sm" disabled={!contactId} onClick={editClient}><UserRound size={13} /> {contactId ? 'Editar cliente' : 'Contato indisponível'}</button>
        </div>
        <div className="pm-inspector-list">
          {contactFields.map((field, i) => <div key={field} className="pm-client-field">
            <small>{contactLabels[i]}</small><span>{String(client?.[field] || (field === 'name' ? name : field === 'phone' ? phone : '') || '—')}</span>
          </div>)}
          <div className="pm-client-field"><small>Origem</small><span>{conversation?.lead_source || 'WhatsApp'}</span></div>
          <div className="pm-client-field"><small>Etapa</small><span>{conversation?.stage_name || '—'}</span></div>
          {([
            ['Campanha Meta', conversation?.campaign || conversation?.utm_campaign],
            ['Anúncio', conversation?.ad_name],
            ['Conjunto de anúncios', conversation?.adset],
            ['UTM Source', conversation?.utm_source],
            ['UTM Medium', conversation?.utm_medium],
            ['UTM Content', conversation?.utm_content],
            ['fbclid', conversation?.fbclid],
            ['Status do atendimento', conversation?.status],
            ['Status da automação', conversation?.automation_status],
          ] as Array<[string, any]>).filter(([, value]) => !!value).map(([label, value]) => (
            <div className="pm-client-field" key={label}><small>{label}</small><span>{String(value)}</span></div>
          ))}
        </div>
      </>}
      {loading && <p className="pm-side-empty">Carregando informações...</p>}
      {error && <p className="pm-side-error" role="alert">{error}</p>}
    </section>
    {appointmentOpen && <div className="modal-overlay" onClick={() => setAppointmentOpen(false)}>
      <div className="modal pm-inspector-modal" onClick={e => e.stopPropagation()}>
        <h3>{appointmentId ? 'Editar compromisso' : 'Novo compromisso'}</h3>
        <form className="pm-side-form" onSubmit={saveAppointment}>
          <label>Título<input required className="input" value={appointment.title} onChange={e => setAppointment(f => ({ ...f, title: e.target.value }))} /></label>
          <label>Tipo<select className="input" value={appointment.type} onChange={e => setAppointment(f => ({ ...f, type: e.target.value }))}>
            {Object.entries(aTypes).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
          </select></label>
          <div className="pm-side-form-row">
            <label>Data<input required type="date" className="input" value={appointment.date} onChange={e => setAppointment(f => ({ ...f, date: e.target.value }))} /></label>
            <label>Hora<input type="time" className="input" value={appointment.time} onChange={e => setAppointment(f => ({ ...f, time: e.target.value }))} /></label>
          </div>
          <label>Observações<textarea className="input" rows={3} value={appointment.notes} onChange={e => setAppointment(f => ({ ...f, notes: e.target.value }))} /></label>
          <div className="pm-side-form-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setAppointmentOpen(false)}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>Salvar compromisso</button>
          </div>
        </form>
      </div>
    </div>}
    {clientOpen && <div className="modal-overlay" onClick={() => setClientOpen(false)}>
      <div className="modal pm-inspector-modal" onClick={e => e.stopPropagation()}>
        <h3>Editar cliente</h3><form className="pm-side-form" onSubmit={saveClient}>
          {contactFields.map((field, i) => <label key={field}>{contactLabels[i]}
            <input className="input" required={field === 'name' || field === 'phone'}
              value={clientForm[field] || ''} onChange={e => setClientForm(f => ({ ...f, [field]: e.target.value }))} />
          </label>)}
          <div className="pm-side-form-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setClientOpen(false)}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={busy}>Salvar cliente</button>
          </div>
        </form>
      </div>
    </div>}
  </div>
}
