// SPEC-F1-001 — helpers de sessão e autorização (client-side; a autorização real é server-side
// nas regras das coleções PocketBase).
import pb from '@/lib/pocketbase/client'

export type Role = 'comercial_licitacoes' | 'engenharia' | 'diretoria'

export interface AuthUser {
  id: string
  email: string
  name: string
  role: Role
}

export function currentUser(): AuthUser | null {
  const model = pb.authStore.record
  if (!model) return null
  return {
    id: model.id,
    email: model.email,
    name: (model.name as string) || model.email,
    role: (model.role as Role) || 'engenharia',
  }
}

export function canCreateOpportunity(user: AuthUser | null): boolean {
  return user?.role === 'comercial_licitacoes'
}

export async function login(email: string, password: string): Promise<AuthUser> {
  const auth = await pb.collection('users').authWithPassword(email, password)
  return {
    id: auth.record.id,
    email: auth.record.email,
    name: (auth.record.name as string) || auth.record.email,
    role: (auth.record.role as Role) || 'engenharia',
  }
}

export function logout(): void {
  pb.authStore.clear()
}

export function onAuthChange(cb: () => void): () => void {
  return pb.authStore.onChange(cb)
}
