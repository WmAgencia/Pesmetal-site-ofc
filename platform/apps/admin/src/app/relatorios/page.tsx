'use client'
import { useEffect, useState } from 'react'
import AppShell from '@/components/AppShell'
import { Card, Empty, Loading } from '@/components/ui'
import { api, getToken } from '@/lib/api'

type Report = {
  automation: { leads: number; started: number; replied: number; finished: number }
  origins: { source: string; leads: number }[]
  campaigns: { key: string; name: string; source: string; leads: number; started: number; replied: number }[]
  unattributed: number
}
const fmt = new Intl.NumberFormat('pt-BR')
const sources: Record<string, string> = {
  meta_ads: 'Meta Ads', whatsapp: 'WhatsApp', 'wa-akg': 'WhatsApp', campaign_link: 'Link de campanha',
  site: 'Site', site_form: 'Site', manual: 'Cadastro manual', unknown: 'Origem não identificada',
}

export default function RelatoriosPage() {
  const [days, setDays] = useState(30)
  const [result, setResult] = useState<{ days: number; data?: Report }>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const request = new AbortController()
    api('/dashboard/lead-report?days=' + days, { signal: AbortSignal.any([request.signal, AbortSignal.timeout(19000)]) }, getToken()!)
      .then(data => { if (!request.signal.aborted) setResult({ days, data }) })
      .catch(() => { if (!request.signal.aborted) setResult({ days }) })
    return () => request.abort()
  }, [days, attempt])

  const current = result?.days === days ? result : undefined
  const data = current?.data
  const stages = data ? [
    { label: 'Leads no período', value: data.automation.leads },
    { label: 'Entraram na automação', value: data.automation.started },
    { label: 'Responderam à automação', value: data.automation.replied },
    { label: 'Concluídos ou transferidos', value: data.automation.finished },
  ] : []
  return (
    <AppShell title="Relatórios">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <p className="text-sm text-text-muted">Captação e engajamento dos leads</p>
        <label className="flex items-center gap-2 text-sm">
          Período
          <select className="input" value={days} onChange={event => { setResult(undefined); setDays(Number(event.target.value)) }}>
            {[7, 30, 90].map(value => <option key={value} value={value}>Últimos {value} dias</option>)}
          </select>
        </label>
      </div>
      {!current ? <Loading /> : !data ? <div role="alert" className="card">
        <p>Não foi possível carregar os relatórios.</p>
        <button type="button" className="btn btn-ghost mt-2" onClick={() => { setResult(undefined); setAttempt(value => value + 1) }}>Tentar novamente</button>
      </div> : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="lg:col-span-2">
            <Card title="Top 3 campanhas" description="Ordenadas pelos leads que responderam à automação. Em caso de empate, vale o total de leads.">
              {!data.campaigns.length ? <Empty title="Nenhuma campanha identificada no período" /> :
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead><tr><th>Campanha</th><th>Origem</th><th>Leads</th><th>Entraram na automação</th><th>Responderam</th></tr></thead>
                    <tbody>{data.campaigns.map(campaign => <tr key={campaign.key}>
                      <td className="font-semibold">{campaign.name}</td><td>{sources[campaign.source] || campaign.source}</td>
                      <td>{fmt.format(campaign.leads)}</td><td>{fmt.format(campaign.started)}</td><td className="font-semibold">{fmt.format(campaign.replied)}</td>
                    </tr>)}</tbody>
                  </table>
                </div>}
              {data.unattributed > 0 && <p className="mt-3 text-xs text-text-muted">{fmt.format(data.unattributed)} lead(s) com referência de anúncio ou link ainda sem campanha identificada.</p>}
            </Card>
          </div>
          <Card title="Origem dos leads">
            {!data.origins.length ? <Empty title="Nenhum lead no período" /> : <ul className="space-y-2">
              {data.origins.map(origin => <li key={origin.source} className="flex justify-between gap-2 border-b border-border py-2 text-sm">
                <span>{sources[origin.source] || origin.source}</span><strong>{fmt.format(origin.leads)}</strong>
              </li>)}
            </ul>}
          </Card>
          <Card title="Automação" description="A resposta é uma mensagem enviada pelo lead depois de receber uma mensagem automática no WhatsApp.">
            <dl className="space-y-3">
              {stages.map((stage, index) => <div key={stage.label}>
                <div className="flex justify-between gap-2 text-sm"><dt>{stage.label}</dt><dd className="font-semibold">{fmt.format(stage.value)}</dd></div>
                <div className="mt-1 h-1.5 rounded-full bg-bg-2" aria-hidden="true">
                  <div className="h-full rounded-full" style={{ background: ['#557d68', '#27785f', '#1c705c', '#275a8d'][index], width: (stage.value / (data.automation.leads || 1) * 100) + '%' }} />
                </div>
              </div>)}
            </dl>
          </Card>
        </div>
      )}
    </AppShell>
  )
}
