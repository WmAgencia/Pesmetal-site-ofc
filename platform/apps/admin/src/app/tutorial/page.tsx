'use client'
import AppShell from '@/components/AppShell'
import { API_URL } from '@/lib/api'

const VIDEO_URL = `${API_URL}/public/tutorial-video`

export default function TutorialPage() {
  return (
    <AppShell title="Tutorial">
      <div className="max-w-5xl mx-auto">
        <div className="card p-4">
          <h2 className="font-display font-bold text-lg mb-1">Como usar o painel</h2>
          <p className="text-sm text-text-dim mb-4">Vídeo de apresentação do sistema comercial.</p>
          <video
            className="w-full rounded-xl bg-black"
            src={VIDEO_URL}
            controls
            preload="metadata"
            playsInline
          />
        </div>
        <p className="mt-3 text-xs text-text-dim">
          Se o vídeo não carregar,{' '}
          <a className="text-brand hover:underline" href={VIDEO_URL} target="_blank" rel="noreferrer">
            abra em uma nova aba
          </a>.
        </p>
      </div>
    </AppShell>
  )
}
