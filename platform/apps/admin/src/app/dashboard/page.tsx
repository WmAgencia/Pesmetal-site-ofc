'use client'
import { useEffect, useState } from 'react'
import { CalendarDays, Users, MessageSquare, FileText, Radio } from 'lucide-react'
import AppShell from '@/components/AppShell'
import { api, getToken } from '@/lib/api'
import { useRealtime } from '@/lib/realtime'
import { AdPerformance } from '@/components/AdPerformance'
import styles from './overview.module.css'

type Range = { from: string; to: string }
type Period = 'today' | 'week' | 'month' | 'previous' | 'custom'
type Metrics = {
  leads_today: number; leads_period: number; in_attendance: number; quotes: number;
  qualified: number; negotiations: number; won: number; lost: number;
}
type Source = { source: string; reference: string | null; account: string | null; leads: number }
type Overview = { metrics: Metrics; sources: Source[] }

const periods: { id: Period; label: string }[] = [
  { id: 'today', label: 'Hoje' }, { id: 'week', label: '7 dias' },
  { id: 'month', label: 'Este mês' }, { id: 'previous', label: 'Mês passado' },
  { id: 'custom', label: 'Personalizado' },
]
const channels: Record<string, { label: string; color: string }> = {
  meta_ads: { label: 'Meta Ads', color: '#2864c5' },
  campaign_link: { label: 'Link de campanha', color: '#7360ba' },
  whatsapp: { label: 'WhatsApp sem origem paga identificada', color: '#168565' },
  site: { label: 'Site', color: '#0796a5' },
  manual: { label: 'Cadastro manual', color: '#b47524' },
  unknown: { label: 'Origem não identificada', color: '#77889b' },
}
const number = new Intl.NumberFormat('pt-BR')
const utcDate = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
function todayInBrazil() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date())
}
const day = (date: Date) => date.toISOString().slice(0, 10)
function datesFor(period: Exclude<Period, 'custom'>): Range {
  const to = todayInBrazil()
  const current = new Date(to + 'T00:00:00Z')
  if (period === 'today') return { from: to, to }
  if (period === 'week') {
    current.setUTCDate(current.getUTCDate() - 6)
    return { from: day(current), to }
  }
  const start = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 1))
  if (period === 'month') return { from: day(start), to }
  const previous = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() - 1, 1))
  start.setUTCDate(0)
  return { from: day(previous), to: day(start) }
}

export default function DashboardPage() {
  const [period, setPeriod] = useState<Period>('today')
  const [range, setRange] = useState(() => datesFor('today'))
  const [draft, setDraft] = useState(range)
  const [report, setReport] = useState<Overview | null>(null)
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    const token = getToken()
    if (!token) return
    const request = new AbortController()
    setError(false)
    const query = new URLSearchParams(range)
    api(`/dashboard/overview?${query}`, { signal: AbortSignal.any([request.signal, AbortSignal.timeout(12000)]) }, token)
      .then(data => { if (!request.signal.aborted) setReport(data) })
      .catch(() => { if (!request.signal.aborted) setError(true) })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [range, refresh])

  useRealtime(() => setRefresh(value => value + 1), ['leads', 'quotes'])

  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) setRefresh(value => value + 1) }, 30000)
    return () => window.clearInterval(timer)
  }, [])

  function choose(id: Period) {
    setPeriod(id)
    if (id === 'custom') { setDraft(range); return }
    setLoading(true)
    setRange(datesFor(id))
  }

  const metrics = report?.metrics
  const periodLabel = range.from === range.to ? utcDate.format(new Date(range.from))
    : `${utcDate.format(new Date(range.from))} a ${utcDate.format(new Date(range.to))}`
  const sourceTotals = new Map<string, number>()
  for (const row of report?.sources || []) sourceTotals.set(row.source, (sourceTotals.get(row.source) || 0) + row.leads)
  const origins = Array.from(sourceTotals.entries()).sort((left, right) => right[1] - left[1])
  const references = (report?.sources || []).filter(row => row.reference && row.reference !== 'unknown')
  const total = metrics?.leads_period || 0
  const tiles = [
    { title: 'Leads de hoje', value: metrics?.leads_today, detail: 'Hoje em São Paulo', icon: Users, className: styles.primaryTile },
    { title: 'Em atendimento', value: metrics?.in_attendance, detail: 'Leads do período nesta etapa', icon: MessageSquare, className: '' },
    { title: 'Orçamentos', value: metrics?.quotes, detail: 'Criados no período', icon: FileText, className: '' },
  ]
  const summary = [
    { label: 'Leads no período', value: metrics?.leads_period, color: '#2864c5' },
    { label: 'Qualificados', value: metrics?.qualified, color: '#0796a5' },
    { label: 'Negociações', value: metrics?.negotiations, color: '#b47524' },
    { label: 'Fechados', value: metrics?.won, color: '#168565' },
    { label: 'Perdidos', value: metrics?.lost, color: '#b74654' },
  ]

  return (
    <AppShell title="Dashboard">
      <div className={styles.dashboard} aria-busy={loading}>
        <header className={styles.header}>
          <div>
            <h2>Visão comercial</h2>
            <p><CalendarDays size={16} /> {periodLabel}</p>
          </div>
        </header>

        <section className={styles.filters} aria-label="Filtrar dashboard por período">
          <div className={styles.periods}>
            {periods.map(option => <button key={option.id} type="button" aria-pressed={period === option.id}
              onClick={() => choose(option.id)}>{option.label}</button>)}
          </div>
          {period === 'custom' && (
            <form className={styles.custom} onSubmit={event => { event.preventDefault(); if (draft.from <= draft.to) { setLoading(true); setRange({ ...draft }) } }}>
              <label>De <input type="date" required value={draft.from} max={draft.to || undefined} onChange={event => setDraft({ ...draft, from: event.target.value })} /></label>
              <label>Até <input type="date" required value={draft.to} min={draft.from || undefined} onChange={event => setDraft({ ...draft, to: event.target.value })} /></label>
              <button className="btn btn-primary" type="submit">Aplicar</button>
            </form>
          )}
        </section>

        {error && <p className={styles.error} role="alert">Não foi possível carregar este período. O painel tentará novamente automaticamente.</p>}

        <div className={styles.tiles}>
          {tiles.map(({ title, value, detail, icon: Icon, className }) => (
            <section key={title} className={`${styles.tile} ${className}`}>
              <div className={styles.tileHeader}><h3>{title}</h3><span><Icon size={20} /></span></div>
              <strong>{loading || error || value === undefined ? '—' : number.format(value)}</strong>
              <p>{detail}</p>
            </section>
          ))}
        </div>

        <div className={styles.sections}>
          <section className={styles.panel}>
            <div className={styles.panelHeading}><div><h3>Origem dos leads</h3><p>Canais identificados para os leads do período</p></div><Radio size={19} /></div>
            {loading ? <p role="status" className={styles.notice}>Carregando origens…</p>
              : error ? <p className={styles.notice}>Origem indisponível.</p>
              : !origins.length ? <p className={styles.notice}>Nenhum lead no período selecionado.</p>
              : <ul className={styles.chart}>
                {origins.map(([key, count]) => {
                  const channel = channels[key] || channels.unknown
                  const share = total ? Math.round(count * 100 / total) : 0
                  return <li key={key}>
                    <div className={styles.barText}><span>{channel.label}</span><strong>{number.format(count)} <small>· {share}%</small></strong></div>
                    <div className={styles.barTrack} aria-hidden="true"><span style={{ width: `${count * 100 / (total || 1)}%`, background: channel.color }} /></div>
                  </li>
                })}
              </ul>}
            {!loading && !error && references.length > 0 && (
              <details className={styles.references}>
                <summary>Referências de anúncios e campanhas</summary>
                {references.map((row, index) => <p key={`${row.source}-${row.account}-${row.reference}-${index}`}>
                  {row.source === 'meta_ads' ? 'Anúncio' : 'Campanha'} {row.reference} · {number.format(row.leads)} {row.leads === 1 ? 'lead' : 'leads'}
                </p>)}
              </details>
            )}
          </section>

          <section className={styles.panel}>
            <div className={styles.panelHeading}><div><h3>Resumo do período</h3><p>Situação atual dos leads criados no período</p></div></div>
            <dl className={styles.summary}>
              {summary.map(item => <div key={item.label}>
                <dt><span style={{ background: item.color }} />{item.label}</dt>
                <dd>{loading || error || item.value === undefined ? '—' : number.format(item.value)}</dd>
              </div>)}
            </dl>
          </section>
        </div>
        <AdPerformance from={range.from} to={range.to} sources={loading || error ? [] : report?.sources || []} />
      </div>
    </AppShell>
  )
}
