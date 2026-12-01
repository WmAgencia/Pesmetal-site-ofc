'use client'
import { useEffect, useState } from 'react'
import { api, getToken } from '@/lib/api'

type Account = { id: string; name: string }
type Status = { configured: boolean; connected: boolean; accounts: Account[]; selectedAccount: string | null }

export function MetaAdsConnection() {
  const [status, setStatus] = useState<Status | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [authorized, setAuthorized] = useState(false)

  useEffect(() => {
    const token = getToken()
    if (!token) return
    setAuthorized(true)
    const result = new URLSearchParams(window.location.search).get('meta')
    if (result === 'connected') setMessage('Conta autorizada. Escolha a conta de anúncios que deseja usar.')
    if (result === 'no-account') setMessage('O Facebook autorizado não tem acesso a nenhuma conta de anúncios.')
    if (result === 'error') setMessage('A autorização do Facebook não foi concluída.')
    api('/meta-ads/status', { signal: AbortSignal.timeout(10000) }, token).then(setStatus).catch(() => setMessage('Não foi possível consultar a conexão.'))
  }, [])

  async function change(action: 'connect' | 'disconnect') {
    setBusy(true)
    setMessage('')
    try {
      const token = getToken() || undefined
      const result = await api(`/meta-ads/${action}`, { method: 'POST', signal: AbortSignal.timeout(12000) }, token)
      if (action === 'connect') {
        const destination = new URL(result.url)
        if (destination.origin !== 'https://www.facebook.com') throw new Error('Endereço de autorização inválido.')
        window.location.assign(destination.href)
      } else {
        setStatus(await api('/meta-ads/status', { signal: AbortSignal.timeout(10000) }, token))
        setMessage('Conta desconectada deste painel.')
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível concluir a operação.')
    } finally { setBusy(false) }
  }

  async function selectAccount(account: string) {
    if (!status || !account) return
    setBusy(true)
    setMessage('')
    try {
      const result = await api('/meta-ads/select', { method: 'POST', body: JSON.stringify({ account }), signal: AbortSignal.timeout(10000) }, getToken() || undefined)
      setStatus({ ...status, selectedAccount: result.selectedAccount })
    } catch { setMessage('Não foi possível selecionar a conta.') }
    finally { setBusy(false) }
  }

  if (!authorized) return null
  return (
    <section className="max-w-3xl mx-auto mt-8 mb-6">
      <div className="flex items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="font-display font-bold text-3xl mb-1">Conexões Meta Ads</h2>
          <p className="text-sm text-text-muted">Escolha a conta de anúncios usada no Dashboard.</p>
        </div>
        {!status?.connected && <button type="button" className="btn btn-primary" disabled={busy || !status?.configured} onClick={() => change('connect')}>Conectar Meta Ads</button>}
      </div>
      <div className="card">
        {!status && !message && <p role="status">Consultando conexão…</p>}
        {status && !status.configured && <p>Aguardando a configuração da Meta.</p>}
        {status?.configured && !status.connected && <p>Nenhuma conta Meta Ads conectada.</p>}
        {status?.connected && <>
          <p className="font-semibold mb-3">Meta Ads conectado</p>
          <label className="block mb-3">
            <span className="label">Conta de anúncios</span>
            <select className="input" value={status.selectedAccount || ''} disabled={busy} onChange={event => selectAccount(event.target.value)}>
              <option value="" disabled>Selecione uma conta</option>
              {status.accounts.map(account => <option key={account.id} value={account.id}>{account.name} · {account.id}</option>)}
            </select>
          </label>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => change('disconnect')}>Desconectar Meta Ads</button>
        </>}
        {message && <p className="mt-2" role="status">{message}</p>}
      </div>
    </section>
  )
}
