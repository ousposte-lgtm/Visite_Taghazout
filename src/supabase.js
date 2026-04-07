import { createClient } from '@supabase/supabase-js'

// ── Replace these two values with your Supabase project credentials
// Found in: Supabase Dashboard → Project Settings → API
const SUPABASE_URL  = 'https://YOUR_PROJECT_ID.supabase.co'
const SUPABASE_ANON = 'YOUR_ANON_PUBLIC_KEY'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON)

// ── Auth helpers
export const signIn  = (email, pass) =>
  supabase.auth.signInWithPassword({ email, password: pass })

export const signOutUser = () => supabase.auth.signOut()

export const onAuthChange = (cb) =>
  supabase.auth.onAuthStateChange((_event, session) => cb(session?.user ?? null))

// ── Products CRUD
export const getProducts = () =>
  supabase.from('products').select('*').order('id')

export const upsertProduct = (product) =>
  supabase.from('products').upsert(product)

export const deleteProduct = (id) =>
  supabase.from('products').delete().eq('id', id)

// ── Real-time subscription
export const subscribeProducts = (cb) => {
  // Initial fetch
  getProducts().then(({ data }) => cb(data || []))

  // Live updates
  const channel = supabase
    .channel('products-changes')
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'products' },
      () => getProducts().then(({ data }) => cb(data || []))
    )
    .subscribe()

  return () => supabase.removeChannel(channel)
}
