// SPEC-F1-001 — roteamento com guarda de autenticação.
// Sem sessão, rotas protegidas redirecionam para /login (em vez de renderizar vazio).
// Correção do debug 2026-10-02: BrowserRouter restaurado (sua ausência quebrava todas as rotas)
// e guarda RequireAuth adicionada.
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { useEffect, useState } from 'react'
import LoginPage from './pages/Login'
import QueuePage from './pages/Queue'
import NewOpportunityPage from './pages/NewOpportunity'
import OpportunityDetailPage from './pages/OpportunityDetail'
import NotFound from './pages/NotFound'
import Layout from './components/Layout'
import pb from '@/lib/pocketbase/client'

function RequireAuth() {
  const [authed, setAuthed] = useState(!!pb.authStore.record)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const unsub = pb.authStore.onChange(() => {
      setAuthed(!!pb.authStore.record)
      setReady(true)
    })
    setReady(true)
    return unsub
  }, [])

  if (!ready) return null // evita flicker durante a hidratação do authStore
  if (!authed) return <Navigate to="/login" replace />
  return <Outlet />
}

// ONLY IMPORT AND RENDER WORKING PAGES, NEVER ADD PLACEHOLDER COMPONENTS OR PAGES IN THIS FILE
// AVOID REMOVING ANY CONTEXT PROVIDERS FROM THIS FILE (e.g. TooltipProvider, Toaster, Sonner)

const App = () => (
  <BrowserRouter>
    <Routes>
      <Route element={<Layout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route path="/" element={<QueuePage />} />
          <Route path="/oportunidades/nova" element={<NewOpportunityPage />} />
          <Route path="/oportunidades/:id" element={<OpportunityDetailPage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  </BrowserRouter>
)

export default App
