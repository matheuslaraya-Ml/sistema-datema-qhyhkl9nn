/* Layout Component - A component that wraps the main content of the app
   - Use this file to add a header, footer, or other elements that should be present on every page
   - This component is used in the App.tsx file to wrap the main content of the app
   - Rodapé com versão do build: resolve disputas de cache ("minha aba roda código velho?") */

import { Outlet } from 'react-router-dom'

// Marcador visível do build. Atualizado a cada deploy relevante.
const BUILD_TAG = 'build 2026-10-16 18:30 · v0.0.79'

export default function Layout() {
  return (
    <main className="flex flex-col min-h-screen">
      <Outlet />
      <footer className="mt-auto py-2 text-center text-[10px] text-muted-foreground/60 select-none">
        {BUILD_TAG}
      </footer>
    </main>
  )
}
