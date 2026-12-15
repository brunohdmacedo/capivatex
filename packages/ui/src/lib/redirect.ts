/** Redirecionamento que o usuário precisa cadastrar no cliente OAuth. */
export function redirectHint(kind: 'web' | 'desktop' | 'mobile'): string {
  return kind === 'web'
    ? `${location.origin}${import.meta.env?.BASE_URL ?? '/'}`
    : 'http://127.0.0.1';
}
