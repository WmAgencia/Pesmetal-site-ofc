'use client'
import { useEffect, useState } from 'react'
import { api, getToken } from '@/lib/api'
import styles from '@/app/dashboard/overview.module.css'

type Source = { source: string; reference: string | null; account: string | null; leads: number }
type Ad = { id: string; name: string; campaign: string; clicks: number; linkClicks: number }
type Account = { id: string; name: string; rows: Ad[]; partial?: boolean; unavailable?: boolean }
type Report = { connected: boolean; selectionRequired?: boolean; accounts: Account[] }
const number = new Intl.NumberFormat('pt-BR')

export function AdPerformance({ from, to, sources }: { from: string; to: string; sources: Source[] }) {
  const period = new URLSearchParams({ level: 'ad', from, to }).toString()
  const [report, setReport] = useState<{ period: string; data?: Report; failed?: boolean }>()
  useEffect(() => {
    const token = getToken()
    if (!token) return
    const lifetime = new AbortController()
    async function load() {
      try {
        const data = await api('/meta-ads/report?' + period,
          { signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(16000)]) }, token!)
        if (!lifetime.signal.aborted) setReport({ period, data })
      } catch {
        if (!lifetime.signal.aborted) setReport({ period, failed: true })
      }
    }
    load()
    const timer = window.setInterval(() => { if (!document.hidden) load() }, 60000)
    return () => { lifetime.abort(); window.clearInterval(timer) }
  }, [period])

  const current = report?.period === period ? report : undefined
  const data = current?.data
  const account = data?.accounts[0]
  const attributed = new Map<string, number>()
  for (const row of sources) {
    if (row.source === 'meta_ads' && row.reference && (!row.account || row.account === account?.id)) {
      attributed.set(row.reference, (attributed.get(row.reference) || 0) + row.leads)
    }
  }
  const rows = (account?.rows || []).map(row => ({ ...row, leads: attributed.get(row.id) || 0 }))
    .sort((a, b) => b.leads - a.leads || b.linkClicks - a.linkClicks || b.clicks - a.clicks)
  return (
    <section className={styles.panel}>
      <div className={styles.panelHeading}><div><h3>Desempenho dos anúncios</h3><p>{account?.name || 'Meta Ads'} · Mesmo período do Dashboard</p></div></div>
      {current?.failed || account?.unavailable ? <p role="status" className={styles.notice}>Dados dos anúncios indisponíveis. Confira a autorização em Conexões.</p>
        : !data ? <p role="status" className={styles.notice}>Consultando Meta Ads…</p>
        : !data.connected || data.selectionRequired ? <a href="/conexoes">Conecte o Meta Ads e selecione a conta de anúncios</a>
        : !rows.length ? <p className={styles.notice}>Nenhum dado de anúncio no período.</p>
        : <div style={{ overflowX: 'auto' }}>
          <table className="w-full text-left text-sm">
            <thead><tr><th className="p-2">Anúncio</th><th className="p-2">Campanha</th><th className="p-2">Cliques no anúncio</th><th className="p-2">Cliques no link</th><th className="p-2">Leads no CRM</th></tr></thead>
            <tbody>{rows.slice(0, 25).map(row => <tr key={row.id} className="border-t border-border">
              <td className="p-2 font-medium">{row.name}</td><td className="p-2">{row.campaign}</td>
              <td className="p-2">{number.format(row.clicks)}</td><td className="p-2">{number.format(row.linkClicks)}</td><td className="p-2 font-medium">{number.format(row.leads)}</td>
            </tr>)}</tbody>
          </table>
          <p className={styles.notice}>Leads do CRM com referência ao anúncio no WhatsApp. {rows.length > 25 || account?.partial ? 'Exibindo até 25 anúncios entre os retornados pela Meta.' : ''}</p>
        </div>}
    </section>
  )
}
