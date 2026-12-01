'use client'
import { useEffect, useState, useMemo, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import AppShell from '@/components/AppShell'
import { Card, Empty, Loading } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Input, Textarea } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { DatePicker } from '@/components/ui/DatePicker'
import { api, getToken, API_URL, invalidateCache } from '@/lib/api'
import { useRealtime } from '@/lib/realtime'
import { formatCurrency, formatDate } from '@/lib/utils'
import {
  Search, Plus, Pencil, FileDown, Send, Copy, Trash2, X, Save, UserPlus, Check, RefreshCw, Calendar,
} from 'lucide-react'

interface QuoteItem {
  id?: string
  description: string
  quantity: number
  unit_price: number
  unit?: string
}

interface Contact {
  id: string
  name?: string | null
  custom_name?: string | null
  phone?: string | null
  email?: string | null
  company?: string | null
  document?: string | null
  address_line?: string | null
  address_city?: string | null
  address_state?: string | null
  address_zip?: string | null
  address_neighborhood?: string | null
  state_registration?: string | null
}

interface Quote {
  id: string
  number?: string | number
  title: string
  description?: string
  status: string
  amount: number
  valid_until?: string
  delivery_text?: string
  delivery_date?: string
  created_at: string
  updated_at?: string
  contact_id?: string
  contact_name?: string
  contact_phone?: string
  contact_email?: string
  contact_company?: string
  contact_document?: string
  conversation_id?: string
  payment_method?: string | null
  installments?: number | null
  discount_type?: string | null
  discount_value?: number | null
  discount_label?: string | null
  address_line?: string | null
  address_neighborhood?: string | null
  address_city?: string | null
  address_state?: string | null
  address_zip?: string | null
  state_registration?: string | null
  items?: QuoteItem[]
  notes?: string
}

const STATUS_FILTERS = [
  { id: 'all', label: 'Todos' },
  { id: 'draft', label: 'Rascunho' },
  { id: 'sent', label: 'Enviado' },
  { id: 'accepted', label: 'Aceito' },
  { id: 'expired', label: 'Expirado' },
]

const STATUS_BADGE: Record<string, 'muted' | 'info' | 'success' | 'warn' | 'danger'> = {
  draft: 'muted',
  sent: 'info',
  accepted: 'success',
  expired: 'warn',
  deleted: 'danger',
}

const STATUS_LABEL: Record<string, string> = {
  draft: 'Rascunho',
  sent: 'Enviado',
  accepted: 'Aceito',
  expired: 'Expirado',
  deleted: 'Excluído',
}

/** Baixa o PDF via fetch autenticado → Blob → download local. Nunca abre a URL da API direto. */
async function downloadPdf(quoteId: string, fileName?: string) {
  const token = getToken()
  if (!token) throw new Error('Sessão expirada. Faça login novamente.')
  const res = await fetch(`${API_URL}/quotes/${quoteId}/pdf`, { headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    try { msg = (await res.json()).error || msg } catch { /* noop */ }
    const err: any = new Error(msg)
    err.code = res.status === 401 ? 'unauthorized' : undefined
    throw err
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName || `PES-METAL-Orcamento-${quoteId}.pdf`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}

type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'

export default function OrcamentosPage() {
  const router = useRouter()

  const [quotes, setQuotes] = useState<Quote[]>([])
  const [loading, setLoading] = useState(true)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')

  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<Quote | null>(null)
  const [saving, setSaving] = useState(false)
  const [sendingId, setSendingId] = useState<string | null>(null)
  const [sentOkId, setSentOkId] = useState<string | null>(null)
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null)
  const [sendPhoneOpen, setSendPhoneOpen] = useState<string | null>(null)
  const [sendPhone, setSendPhone] = useState('')
  const [sendMsg, setSendMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)

  // autosave state
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saveInFlight = useRef(false)
  const pendingSave = useRef(false)

  // editor form state
  const [form, setForm] = useState({
    title: '',
    description: '',
    valid_until: '',
    delivery_text: '',
    delivery_date: '',
    status: 'draft',
    notes: '',
    contact_id: '',
    conversation_id: '',
    payment_method: '',
    installments: 1,
    discount_type: '',
    discount_value: 0,
    discount_label: '',
  })
  const [items, setItems] = useState<QuoteItem[]>([
    { description: '', quantity: 1, unit_price: 0, unit: '' },
  ])

  // cliente: busca + seleção + criação + edição
  const [contacts, setContacts] = useState<Contact[]>([])
  const [contactSearch, setContactSearch] = useState('')
  const [contactPickerOpen, setContactPickerOpen] = useState(false)
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null)
  const [newContactMode, setNewContactMode] = useState(false)
  const [editContactMode, setEditContactMode] = useState(false)
  const [newContact, setNewContact] = useState({
    name: '', phone: '', email: '', company: '', document: '',
    address_line: '', address_city: '', address_state: '', address_zip: '',
    address_neighborhood: '', state_registration: '',
  })
  const [creatingContact, setCreatingContact] = useState(false)

  const subtotal = useMemo(() => {
    return items.reduce((sum, it) => sum + (it.quantity || 0) * (it.unit_price || 0), 0)
  }, [items])
  const discountAmount = useMemo(() => {
    const v = Math.max(0, Number(form.discount_value) || 0)
    if (form.discount_type === 'percent') return Math.min(subtotal, subtotal * (Math.min(100, v) / 100))
    if (form.discount_type === 'fixed') return Math.min(subtotal, v)
    return 0
  }, [subtotal, form.discount_type, form.discount_value])
  const total = Math.max(0, subtotal - discountAmount)

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 400)
    return () => clearTimeout(t)
  }, [searchInput])

  const loadQuotes = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    try {
      const r = await api('/quotes?limit=200', {}, getToken()!)
      setQuotes(r.quotes || r.data || (Array.isArray(r) ? r : []))
    } catch { /* silencioso */ }
    finally { if (showLoading) setLoading(false) }
  }, [])

  const searchContacts = async (q: string) => {
    try {
      const r = await api(`/contacts?customers=1&search=${encodeURIComponent(q)}&limit=50`, {}, getToken()!)
      setContacts(r.contacts || [])
    } catch { setContacts([]) }
  }

  useEffect(() => {
    loadQuotes(true)
    searchContacts('')
    const params = new URLSearchParams(window.location.search)
    if (params.get('novo') === '1') {
      openEditorFromParams(params)
    } else if (params.get('editar')) {
      // Atalho da guia Conversas: abre o orçamento existente no editor.
      const id = params.get('editar')!
      api('/quotes/' + encodeURIComponent(id), {}, getToken()!)
        .then((result: any) => { if (result.quote) openEditorEdit(result.quote) })
        .catch((err: any) => alert(err.message || 'Não foi possível abrir o orçamento'))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // realtime: orçamento criado/atualizado reflete automaticamente
  useRealtime((ev) => {
    if (ev.entity !== 'quotes') return
    invalidateCache('/quotes')
    loadQuotes()
  })

  const resetEditor = (params?: URLSearchParams) => {
    setEditing(null)
    setContactPickerOpen(false)
    setEditContactMode(false)
    setNewContactMode(!params?.get('contact_id'))
    setNewContact(contactToForm({ id: '' }))
    setSelectedContact(null)
    setSaveState('idle')
    setForm({
      title: '',
      description: '',
      valid_until: '',
      delivery_text: '',
      delivery_date: '',
      status: 'draft',
      notes: '',
      contact_id: params?.get('contact_id') || '',
      conversation_id: params?.get('conversation_id') || '',
      payment_method: '',
      installments: 1,
      discount_type: '',
      discount_value: 0,
      discount_label: '',
    })
    setItems([{ description: '', quantity: 1, unit_price: 0, unit: '' }])
    if (params?.get('contact_id')) {
      const name = params.get('contact_name') || ''
      const phone = params.get('contact_phone') || ''
      setSelectedContact({ id: params.get('contact_id')!, name, phone })
      setNewContact({ name, phone, email: '', company: '', document: '', address_line: '', address_city: '', address_state: '', address_zip: '', address_neighborhood: '', state_registration: '' })
      if (name) setForm(f => ({ ...f, title: `Orçamento — ${name}` }))
    }
    setEditorOpen(true)
  }

  const openEditorFromParams = (params: URLSearchParams) => {
    resetEditor(params)
  }

  const openEditorEdit = (q: Quote) => {
    setEditing(q)
    setContactPickerOpen(false)
    setNewContactMode(false)
    setEditContactMode(false)
    setNewContact(contactToForm({ id: '' }))
    setForm({
      title: q.title || '',
      description: q.description || '',
      valid_until: q.valid_until ? q.valid_until.split('T')[0] : '',
      delivery_text: q.delivery_text || '',
      delivery_date: q.delivery_date ? q.delivery_date.split('T')[0] : '',
      status: q.status || 'draft',
      notes: q.notes || '',
      contact_id: q.contact_id || '',
      conversation_id: q.conversation_id || '',
      payment_method: q.payment_method || '',
      installments: Number(q.installments) || 1,
      discount_type: q.discount_type || '',
      discount_value: Number(q.discount_value) || 0,
      discount_label: q.discount_label || '',
    })
    setItems(q.items && q.items.length > 0 ? q.items.map(i => ({ ...i, quantity: Number(i.quantity) || 1 })) : [{ description: '', quantity: 1, unit_price: 0, unit: '' }])
    if (q.contact_id) {
      setSelectedContact({
        id: q.contact_id, name: q.contact_name, phone: q.contact_phone,
        email: q.contact_email, company: q.contact_company, document: q.contact_document,
        address_line: q.address_line, address_city: q.address_city,
        address_state: q.address_state, address_zip: q.address_zip,
        address_neighborhood: q.address_neighborhood, state_registration: q.state_registration,
      })
    }
    setSaveState('idle')
    setEditorOpen(true)
  }

  const buildBody = useCallback(() => {
    return {
      title: form.title,
      description: form.description || undefined,
      valid_until: form.valid_until || undefined,
      delivery_text: form.delivery_text || undefined,
      delivery_date: form.delivery_date || undefined,
      status: form.status,
      notes: form.notes || undefined,
      contact_id: form.contact_id || undefined,
      conversation_id: form.conversation_id || undefined,
      items: items.filter(i => i.description.trim()),
      amount: total,
      payment_method: form.payment_method || null,
      installments: form.payment_method === 'card' ? Number(form.installments) || 1 : (form.payment_method ? 1 : null),
      discount_type: form.discount_type || null,
      discount_value: form.discount_type ? Number(form.discount_value) || 0 : null,
      discount_label: form.discount_type ? (form.discount_label || null) : null,
    }
  }, [form, items, total])

  /** Autosave com debounce + retry seguro. Idempotente via PUT. */
  const scheduleAutosave = useCallback(() => {
    if (!editing?.id) return
    setSaveState('dirty')
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(async () => {
      if (saveInFlight.current) { pendingSave.current = true; return }
      saveInFlight.current = true
      setSaveState('saving')
      try {
        await api(`/quotes/${editing.id}`, { method: 'PUT', body: JSON.stringify(buildBody()) }, getToken()!)
        invalidateCache('/quotes')
        setSaveState('saved')
        pendingSave.current = false
      } catch {
        setSaveState('error')
        // retry seguro após 3s
        setTimeout(() => { if (editing?.id) scheduleAutosave() }, 3000)
      } finally {
        saveInFlight.current = false
      }
    }, 900)
  }, [editing?.id, buildBody])

  const handleSave = async () => {
    if (!form.title.trim()) { alert('Título é obrigatório'); return }
    setSaving(true)
    const customer = newContactMode ? newContact : undefined
    if (customer && (!customer.name.trim() || !customer.phone.trim())) {
      setSaving(false)
      alert('Preencha nome e telefone do cliente ou selecione um cadastro existente')
      return
    }
    if (saveTimer.current) clearTimeout(saveTimer.current)
    const body = { ...buildBody(), contact_id: form.contact_id || null, customer }
    try {
      if (editing) {
        await api(`/quotes/${editing.id}`, { method: 'PUT', body: JSON.stringify(body) }, getToken()!)
        invalidateCache('/quotes')
      } else {
        const r = await api('/quotes', { method: 'POST', body: JSON.stringify(body) }, getToken()!)
        invalidateCache('/quotes')
        // vira edição para ativar autosave
        setEditing(prev => ({ ...(prev as Quote), id: r.id, number: r.number }))
      }
      setEditorOpen(false)
      loadQuotes()
    } catch (e: any) {
      alert(e.message || 'Erro ao salvar')
    } finally {
      setSaving(false)
    }
  }

  // autosave dispara em qualquer mudança de form/items enquanto editando
  useEffect(() => {
    if (editing?.id && editorOpen) scheduleAutosave()
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, items, editing?.id, editorOpen])

  const handleSend = async (quoteId: string, phone?: string) => {
    setSendingId(quoteId)
    setSentOkId(null)
    setSendMsg(null)
    try {
      const body: any = {}
      if (phone) body.phone = phone
      const r = await api(`/quotes/${quoteId}/send`, { method: 'POST', body: JSON.stringify(body) }, getToken()!)
      setSentOkId(quoteId)
      setSendMsg({ kind: 'ok', text: r.message || 'Orçamento enviado com sucesso!' })
      invalidateCache('/quotes')
      loadQuotes()
    } catch (e: any) {
      setSendMsg({ kind: 'err', text: e.message || 'Falha ao enviar' })
    } finally {
      setSendingId(null)
      if (phone) setSendPhoneOpen(null)
    }
  }

  const handleDuplicate = async (quoteId: string) => {
    setDuplicatingId(quoteId)
    try {
      await api(`/quotes/${quoteId}/duplicate`, { method: 'POST', body: JSON.stringify({}) }, getToken()!)
      invalidateCache('/quotes')
      loadQuotes()
    } catch (e: any) {
      alert(e.message || 'Falha ao duplicar')
    } finally {
      setDuplicatingId(null)
    }
  }

  const handleDelete = async (quoteId: string) => {
    if (!confirm('Excluir este orçamento?')) return
    try {
      await api(`/quotes/${quoteId}`, { method: 'DELETE' }, getToken()!)
      invalidateCache('/quotes')
      loadQuotes()
    } catch (e: any) {
      alert(e.message || 'Falha ao excluir')
    }
  }

  const handlePdf = async (q: Quote) => {
    setDownloadingId(q.id)
    try {
      await downloadPdf(q.id, `PES-METAL-Orcamento-${q.number || q.id}.pdf`)
    } catch (e: any) {
      alert(e.message || 'Não foi possível gerar o PDF')
    } finally {
      setDownloadingId(null)
    }
  }

  const pickContact = (c: Contact) => {
    setSelectedContact(c)
    setForm(f => ({ ...f, contact_id: c.id }))
    setNewContact(contactToForm(c))
    setContactPickerOpen(false)
    setNewContactMode(false)
  }

  const contactToForm = (c: Contact) => ({
    name: c.name || c.custom_name || '', phone: c.phone || '',
    email: c.email || '', company: c.company || '', document: c.document || '',
    address_line: c.address_line || '', address_city: c.address_city || '',
    address_state: c.address_state || '', address_zip: c.address_zip || '',
    address_neighborhood: c.address_neighborhood || '', state_registration: c.state_registration || '',
  })

  const clearContact = () => {
    setSelectedContact(null)
    setForm(f => ({ ...f, contact_id: '' }))
  }

  const saveContact = async () => {
    if (!selectedContact?.id) return
    if (!newContact.name.trim() || !newContact.phone.trim()) {
      alert('Preencha nome e telefone do cliente')
      return
    }
    setCreatingContact(true)
    try {
      const id = selectedContact.id
      await api('/contacts/' + id, { method: 'PUT', body: JSON.stringify(newContact) }, getToken()!)
      setSendMsg({ kind: 'ok', text: 'Cliente atualizado.' })
      const updated: Contact = {
        id, name: newContact.name, phone: newContact.phone, email: newContact.email || null,
        company: newContact.company || null, document: newContact.document || null,
        address_line: newContact.address_line || null, address_city: newContact.address_city || null,
        address_state: newContact.address_state || null, address_zip: newContact.address_zip || null,
        address_neighborhood: newContact.address_neighborhood || null, state_registration: newContact.state_registration || null,
      }
      setSelectedContact(updated)
      setForm(f => ({ ...f, contact_id: id }))
      setNewContactMode(false)
      setEditContactMode(false)
      invalidateCache('/contacts')
      searchContacts('')
      // força autosave do orçamento para persistir o vínculo
      if (editing?.id) scheduleAutosave()
    } catch (e: any) {
      alert(e.message || 'Erro ao salvar cliente')
    } finally {
      setCreatingContact(false)
    }
  }

  const filtered = quotes.filter((q) => {
    if (statusFilter !== 'all' && q.status !== statusFilter) return false
    if (!search) return true
    const s = search.toLowerCase()
    return (
      (q.title || '').toLowerCase().includes(s) ||
      (q.contact_name || '').toLowerCase().includes(s) ||
      String(q.number || q.id || '').toLowerCase().includes(s)
    )
  })

  const updateItem = (idx: number, patch: Partial<QuoteItem>) => {
    setItems(prev => prev.map((it, i) => i === idx ? { ...it, ...patch } : it))
  }
  const addItem = () => setItems(prev => [...prev, { description: '', quantity: 1, unit_price: 0, unit: '' }])
  const removeItem = (idx: number) => setItems(prev => prev.filter((_, i) => i !== idx))

  const saveIndicator = () => {
    switch (saveState) {
      case 'dirty': return <span className="flex items-center gap-1 text-xs text-text-muted"><RefreshCw size={11} /> Pendente...</span>
      case 'saving': return <span className="flex items-center gap-1 text-xs text-text-dim"><span className="w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin" /> Salvando...</span>
      case 'saved': return <span className="flex items-center gap-1 text-xs text-brand-dark"><Check size={11} /> Salvo</span>
      case 'error': return <span className="flex items-center gap-1 text-xs text-danger">Não foi possível salvar. Tentando novamente...</span>
      default: return null
    }
  }

  return (
    <AppShell title="Orçamentos">
      <div className="flex items-center justify-between mb-4 gap-4 flex-wrap">
        <div className="flex items-center gap-3 flex-1 min-w-[240px]">
          <div className="flex items-center gap-2 bg-bg-2 border border-border rounded-lg px-3 py-2 flex-1 max-w-md">
            <Search size={16} className="text-text-muted" />
            <input
              className="bg-transparent border-none outline-none flex-1 text-sm"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar por título, cliente, número..."
            />
          </div>
        </div>
        <Button variant="primary" onClick={() => resetEditor()}>
          <Plus size={15} /> Novo Orçamento
        </Button>
      </div>

      <div className="flex gap-2 mb-4 flex-wrap">
        {STATUS_FILTERS.map(f => (
          <button
            key={f.id}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${statusFilter === f.id ? 'bg-gradient-to-br from-brand to-brand-dark text-white border-brand' : 'bg-transparent text-text-dim border-border hover:bg-bg-2'}`}
            onClick={() => setStatusFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <Loading message="Carregando orçamentos..." />
      ) : filtered.length === 0 ? (
        <Card>
          <Empty
            icon="📄"
            title="Nenhum orçamento"
            description="Crie um novo orçamento ou gere a partir de uma conversa de cliente."
            action={
              <Button variant="primary" onClick={() => resetEditor()}>
                <Plus size={15} /> Criar primeiro orçamento
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="bg-bg-1 border border-border rounded-xl shadow-[0_1px_3px_rgba(16,24,40,0.06)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Nº</th>
                  <th>Título</th>
                  <th>Cliente</th>
                  <th>Valor</th>
                  <th>Entrega</th>
                  <th>Status</th>
                  <th>Data</th>
                  <th className="text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((q) => (
                  <tr key={q.id}>
                    <td className="font-mono text-xs text-text-muted">#{q.number || q.id.slice(0, 8)}</td>
                    <td className="font-semibold">{q.title}</td>
                    <td>{q.contact_name || '—'}</td>
                    <td className="font-semibold text-brand-dark">{formatCurrency(q.amount)}</td>
                    <td className="text-xs text-text-dim">{q.delivery_date ? formatDate(q.delivery_date) : (q.delivery_text || '—')}</td>
                    <td>
                      <Badge variant={STATUS_BADGE[q.status] || 'muted'}>
                        {STATUS_LABEL[q.status] || q.status}
                      </Badge>
                    </td>
                    <td className="text-xs text-text-dim">{formatDate(q.created_at)}</td>
                    <td>
                      <div className="flex items-center gap-1 justify-end">
                        <button className="p-1.5 rounded hover:bg-bg-2 text-text-dim hover:text-brand" title="Editar" onClick={() => openEditorEdit(q)}>
                          <Pencil size={14} />
                        </button>
                        <button
                          className="p-1.5 rounded hover:bg-bg-2 text-text-dim hover:text-brand"
                          title="PDF"
                          disabled={downloadingId === q.id}
                          onClick={() => handlePdf(q)}
                        >
                          {downloadingId === q.id ? <span className="w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin block" /> : <FileDown size={14} />}
                        </button>
                        <button
                          className="p-1.5 rounded hover:bg-bg-2 text-text-dim hover:text-brand"
                          title="Enviar WhatsApp"
                          disabled={sendingId === q.id}
                          onClick={() => {
                            if (q.contact_id) {
                              handleSend(q.id)
                            } else {
                              setSendPhoneOpen(q.id)
                              setSendPhone(q.contact_phone || '')
                            }
                          }}
                        >
                          {sendingId === q.id ? <span className="w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin block" /> : sentOkId === q.id ? <span className="text-brand-dark"><Send size={14} /></span> : <Send size={14} />}
                        </button>
                        <button className="p-1.5 rounded hover:bg-bg-2 text-text-dim hover:text-brand" title="Duplicar" disabled={duplicatingId === q.id} onClick={() => handleDuplicate(q.id)}>
                          <Copy size={14} />
                        </button>
                        <button className="p-1.5 rounded hover:bg-bg-2 text-text-dim hover:text-danger" title="Excluir" onClick={() => handleDelete(q.id)}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {sendMsg && (
        <div className={`fixed bottom-6 right-6 rounded-lg shadow-lg px-4 py-3 text-sm z-50 border ${sendMsg.kind === 'ok' ? 'bg-bg-1 border-border' : 'bg-danger text-white border-danger'}`}>
          {sendMsg.text}
          <button className={`ml-3 ${sendMsg.kind === 'ok' ? 'text-text-muted' : 'text-white/70'}`} onClick={() => setSendMsg(null)}><X size={14} /></button>
        </div>
      )}

      {/* Modal: Send phone */}
      {sendPhoneOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={() => setSendPhoneOpen(null)}>
          <div className="bg-bg-1 border border-border rounded-2xl p-6 w-[92%] max-w-sm" onClick={e => e.stopPropagation()}>
            <h3 className="font-display font-bold text-lg mb-4">Enviar por WhatsApp</h3>
            <p className="text-xs text-text-dim mb-3">Este orçamento não tem cliente com telefone válido. Informe o número:</p>
            <Input
              value={sendPhone}
              onChange={(e) => setSendPhone(e.target.value)}
              placeholder="+55 (15) 99999-9999"
            />
            <div className="flex gap-2 justify-end mt-4">
              <Button variant="ghost" onClick={() => setSendPhoneOpen(null)}>Cancelar</Button>
              <Button variant="primary" disabled={!sendPhone.trim() || sendingId === sendPhoneOpen} onClick={() => handleSend(sendPhoneOpen, sendPhone.trim())}>
                {sendingId === sendPhoneOpen ? <><span className="w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin" /> Enviando...</> : <><Send size={14} /> Enviar</>}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Editor */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? `Editar Orçamento #${editing.number || editing.id.slice(0, 8)}` : 'Novo Orçamento'}
        size="lg"
      >
        <div className="mb-5">
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-text-dim">Cliente</label>
            {selectedContact && (
              <div className="flex gap-1">
                <button className="p-1.5 rounded hover:bg-bg-2 text-text-dim hover:text-brand text-xs flex items-center gap-1" onClick={() => { setEditContactMode(true); setContactPickerOpen(false); setNewContactMode(false); setNewContact(contactToForm(selectedContact)) }}>
                  <Pencil size={12} /> Editar cliente
                </button>
                <button className="p-1.5 rounded hover:bg-bg-2 text-text-muted hover:text-danger" title="Remover cliente" onClick={clearContact}>
                  <X size={13} />
                </button>
              </div>
            )}
          </div>
          {selectedContact ? (
            <div className="bg-bg-2 border border-border rounded-lg px-3 py-2.5 cursor-pointer hover:border-brand/60 transition-colors" onClick={() => { setContactPickerOpen(true); setNewContactMode(false); setEditContactMode(false); searchContacts(''); }}>
              <div className="text-sm font-semibold text-text truncate">{selectedContact.name || selectedContact.custom_name || 'Sem nome'}</div>
              <div className="text-xs text-text-dim truncate">
                {[selectedContact.phone, selectedContact.document, selectedContact.email, selectedContact.company].filter(Boolean).join(' · ') || 'Clique para trocar'}
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <button className="flex-1 flex items-center justify-center gap-2 border border-dashed border-border rounded-lg px-3 py-2.5 text-sm text-text-dim hover:border-brand hover:text-brand transition-all" onClick={() => { setContactPickerOpen(true); setNewContactMode(false); setEditContactMode(false); searchContacts(''); }}>
                <Search size={14} /> Selecionar cliente
              </button>
              <button className="flex-1 flex items-center justify-center gap-2 border border-dashed border-border rounded-lg px-3 py-2.5 text-sm text-text-dim hover:border-brand hover:text-brand transition-all" onClick={() => { setNewContactMode(true); setContactPickerOpen(false); setEditContactMode(false); }}>
                <UserPlus size={14} /> Novo Cliente
              </button>
            </div>
          )}
        </div>

        {/* Picker de cliente */}
        {contactPickerOpen && (
          <div className="mb-5 border border-border rounded-xl overflow-hidden">
            <div className="flex items-center gap-2 bg-bg-2 px-3 py-2 border-b border-border">
              <Search size={14} className="text-text-muted" />
              <input
                className="bg-transparent border-none outline-none flex-1 text-sm"
                placeholder="Buscar cliente por nome, telefone, empresa..."
                value={contactSearch}
                onChange={(e) => { setContactSearch(e.target.value); searchContacts(e.target.value) }}
              />
              <button className="p-1 rounded hover:bg-bg-3 text-text-muted" onClick={() => { setContactPickerOpen(false); setNewContactMode(true); setEditContactMode(false); }}>
                <UserPlus size={15} /> <span className="text-xs font-semibold">Novo</span>
              </button>
            </div>
            <div className="max-h-52 overflow-y-auto">
              {contacts.length === 0 ? (
                <div className="text-center py-6 text-xs text-text-muted">Nenhum cliente encontrado.</div>
              ) : contacts.map((c) => (
                <button
                  key={c.id}
                  className="w-full text-left px-3 py-2 hover:bg-bg-2 border-b border-border last:border-0"
                  onClick={() => pickContact(c)}
                >
                  <div className="text-sm font-semibold text-text">{c.custom_name || c.name || 'Sem nome'}</div>
                  <div className="text-xs text-text-dim truncate">{[c.phone, c.company, c.email].filter(Boolean).join(' · ') || '—'}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Novo cliente / Editar cliente */}
        {(newContactMode || editContactMode) && !contactPickerOpen && (
          <div className="mb-5 border border-brand/30 bg-brand-soft/20 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-bold text-sm text-brand-dark">{editContactMode ? 'Editar Cliente' : 'Novo Cliente'}</h3>
              <button className="p-1 rounded hover:bg-bg-3 text-text-muted" onClick={() => { setNewContactMode(false); setEditContactMode(false); setContactPickerOpen(true); }}>
                <X size={14} />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Input label="Nome / Razão Social *" value={newContact.name} onChange={(e) => setNewContact({ ...newContact, name: e.target.value })} placeholder="Nome completo" />
              <Input label="Nome fantasia" value={newContact.company} onChange={(e) => setNewContact({ ...newContact, company: e.target.value })} placeholder="Nome fantasia / empresa" />
              <Input label="Telefone / WhatsApp *" value={newContact.phone} onChange={(e) => setNewContact({ ...newContact, phone: e.target.value })} placeholder="+55 (15) 99999-9999" />
              <Input label="E-mail" value={newContact.email} onChange={(e) => setNewContact({ ...newContact, email: e.target.value })} placeholder="cliente@email.com" />
              <Input label="CPF / CNPJ" value={newContact.document} onChange={(e) => setNewContact({ ...newContact, document: e.target.value })} placeholder="000.000.000-00" />
              <Input label="RG / IE" value={newContact.state_registration} onChange={(e) => setNewContact({ ...newContact, state_registration: e.target.value })} placeholder="RG / Inscrição estadual" />
              <div className="md:col-span-2">
                <Input label="Endereço" value={newContact.address_line} onChange={(e) => setNewContact({ ...newContact, address_line: e.target.value })} placeholder="Rua, número, complemento" />
              </div>
              <Input label="Bairro" value={newContact.address_neighborhood} onChange={(e) => setNewContact({ ...newContact, address_neighborhood: e.target.value })} placeholder="Bairro" />
              <Input label="Cidade" value={newContact.address_city} onChange={(e) => setNewContact({ ...newContact, address_city: e.target.value })} />
              <div className="grid grid-cols-2 gap-3">
                <Input label="UF" value={newContact.address_state} onChange={(e) => setNewContact({ ...newContact, address_state: e.target.value })} placeholder="SP" />
                <Input label="CEP" value={newContact.address_zip} onChange={(e) => setNewContact({ ...newContact, address_zip: e.target.value })} placeholder="00000-000" />
              </div>
            </div>
            {editContactMode ? <div className="flex justify-end mt-4">
              <Button variant="primary" size="sm" disabled={creatingContact} onClick={saveContact}>
                {creatingContact ? <><span className="w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin" /> Salvando...</> : <><Save size={14} /> Salvar alterações</>}
              </Button>
            </div> : <p className="mt-3 text-xs text-text-muted">O cliente será registrado ao salvar o orçamento.</p>}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <Input
              label="Título *"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Orçamento — Cliente X"
            />
          </div>
          <div className="md:col-span-2">
            <Textarea
              label="Descrição"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Descrição geral do orçamento..."
              rows={2}
            />
          </div>
          <DatePicker
            label="Válido até"
            value={form.valid_until}
            onChange={(v) => setForm({ ...form, valid_until: v })}
            min={new Date().toISOString().split('T')[0]}
          />
          <DatePicker
            label="Entrega prevista (data)"
            value={form.delivery_date}
            onChange={(v) => setForm({ ...form, delivery_date: v })}
          />
          <div className="md:col-span-2">
            <Input
              label="Prazo de entrega (texto)"
              value={form.delivery_text}
              onChange={(e) => setForm({ ...form, delivery_text: e.target.value })}
              placeholder="Ex.: 15 dias úteis, 20 dias corridos, a combinar..."
            />
          </div>

          <div className="md:col-span-2 border-t border-border pt-4">
            <h3 className="font-display font-bold text-sm mb-3">Pagamento e desconto</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-text-dim mb-1.5">Forma de pagamento</label>
                <select
                  className="w-full px-3.5 py-2.5 rounded-md bg-bg-2 border border-border text-sm focus:outline-none focus:border-brand focus:bg-bg-1"
                  value={form.payment_method}
                  onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                >
                  <option value="">A combinar</option>
                  <option value="pix">Pix (à vista)</option>
                  <option value="card">Cartão de crédito</option>
                  <option value="boleto">Boleto (à vista)</option>
                </select>
              </div>
              {form.payment_method === 'card' && (
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-text-dim mb-1.5">Parcelas</label>
                  <select
                    className="w-full px-3.5 py-2.5 rounded-md bg-bg-2 border border-border text-sm focus:outline-none focus:border-brand focus:bg-bg-1"
                    value={form.installments}
                    onChange={(e) => setForm({ ...form, installments: Number(e.target.value) })}
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>{n}x{n > 1 ? ` de ${formatCurrency(total / n)}` : ' (à vista)'}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-text-dim mb-1.5">Desconto</label>
                <div className="flex gap-2">
                  <select
                    className="flex-1 px-3.5 py-2.5 rounded-md bg-bg-2 border border-border text-sm focus:outline-none focus:border-brand focus:bg-bg-1"
                    value={form.discount_type}
                    onChange={(e) => setForm({ ...form, discount_type: e.target.value, discount_value: 0 })}
                  >
                    <option value="">Sem desconto</option>
                    <option value="percent">Porcentagem (%)</option>
                    <option value="fixed">Valor fixo (R$)</option>
                  </select>
                  {form.discount_type && (
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className="w-28 px-3 py-2.5 rounded-md bg-bg-2 border border-border text-sm text-right focus:outline-none focus:border-brand focus:bg-bg-1"
                      placeholder={form.discount_type === 'percent' ? '%' : 'R$'}
                      value={form.discount_value}
                      onChange={(e) => setForm({ ...form, discount_value: parseFloat(e.target.value) || 0 })}
                    />
                  )}
                </div>
              </div>
              {form.discount_type && (
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wide text-text-dim mb-1.5">Nome do desconto</label>
                  <input
                    className="w-full px-3.5 py-2.5 rounded-md bg-bg-2 border border-border text-sm focus:outline-none focus:border-brand focus:bg-bg-1"
                    placeholder="Ex.: Pagamento à vista"
                    value={form.discount_label}
                    onChange={(e) => setForm({ ...form, discount_label: e.target.value })}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Items */}
        <div className="mt-6">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display font-bold text-sm">Itens do Orçamento</h3>
            <Button size="sm" variant="ghost" onClick={addItem}>
              <Plus size={13} /> Adicionar item
            </Button>
          </div>
          <div className="space-y-2">
            {items.map((item, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-start">
                <div className="col-span-12 md:col-span-5">
                  <input
                    className="w-full px-3 py-2 rounded-md bg-bg-2 border border-border text-sm focus:outline-none focus:border-brand focus:bg-bg-1"
                    placeholder="Descrição do item"
                    value={item.description}
                    onChange={(e) => updateItem(idx, { description: e.target.value })}
                  />
                </div>
                <div className="col-span-3 md:col-span-2">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    className="w-full px-3 py-2 rounded-md bg-bg-2 border border-border text-sm text-center focus:outline-none focus:border-brand focus:bg-bg-1"
                    placeholder="Qtd"
                    value={item.quantity}
                    onChange={(e) => updateItem(idx, { quantity: parseFloat(e.target.value) || 0 })}
                  />
                </div>
                <div className="col-span-5 md:col-span-3">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="w-full px-3 py-2 rounded-md bg-bg-2 border border-border text-sm text-right focus:outline-none focus:border-brand focus:bg-bg-1"
                    placeholder="Preço unit."
                    value={item.unit_price}
                    onChange={(e) => updateItem(idx, { unit_price: parseFloat(e.target.value) || 0 })}
                  />
                </div>
                <div className="col-span-4 md:col-span-2 flex items-center justify-end gap-1">
                  <span className="text-xs font-semibold text-text-dim">
                    {formatCurrency((item.quantity || 0) * (item.unit_price || 0))}
                  </span>
                  {items.length > 1 && (
                    <button className="p-1 rounded hover:bg-bg-3 text-text-muted hover:text-danger" onClick={() => removeItem(idx)}>
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-end mt-3 pt-3 border-t border-border">
            <div className="text-right space-y-1">
              <div className="text-xs text-text-dim">Subtotal: <strong className="text-text">{formatCurrency(subtotal)}</strong></div>
              {discountAmount > 0 && (
                <div className="text-xs text-danger">
                  Desconto{form.discount_label ? ` (${form.discount_label})` : form.discount_type === 'percent' ? ` (${form.discount_value}%)` : ''}: -{formatCurrency(discountAmount)}
                </div>
              )}
              <div className="text-[11px] text-text-dim uppercase tracking-wide font-semibold">Total</div>
              <div className="font-display font-bold text-2xl text-brand-dark">{formatCurrency(total)}</div>
            </div>
          </div>
        </div>

        <div className="mt-4">
          <Textarea
            label="Observações"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Notas internas, condições, etc..."
            rows={2}
          />
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between mt-6 pt-4 border-t border-border">
          <div className="flex items-center gap-2">
            {editing && (
              <>
                <Button variant="ghost" size="sm" disabled={downloadingId === editing.id} onClick={() => handlePdf(editing)}>
                  {downloadingId === editing.id ? <><span className="w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin" /> Gerando...</> : <><FileDown size={14} /> Gerar PDF</>}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={sendingId === editing.id}
                  onClick={() => {
                    if (editing.contact_id) handleSend(editing.id)
                    else { setSendPhoneOpen(editing.id); setSendPhone(editing.contact_phone || '') }
                  }}
                >
                  {sendingId === editing.id
                    ? <><span className="w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin" /> Enviando...</>
                    : sentOkId === editing.id ? <><Send size={14} /> Enviado ✓</> : <><Send size={14} /> Enviar WhatsApp</>}
                </Button>
                <div className="ml-1 min-w-[120px]">{saveIndicator()}</div>
              </>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setEditorOpen(false)}>Cancelar</Button>
            <Button variant="primary" disabled={saving} onClick={handleSave}>
              {saving ? <><span className="w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin" /> Salvando...</> : <><Save size={14} /> Salvar</>}
            </Button>
          </div>
        </div>
      </Modal>
    </AppShell>
  )
}