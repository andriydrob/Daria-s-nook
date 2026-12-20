/** Where to go after signing in: the page RequireAuth redirected from (router state), or home. */
export const redirectTarget = (state: unknown) =>
  typeof state === 'object' && state && 'from' in state && typeof state.from === 'string' ? state.from : '/'
