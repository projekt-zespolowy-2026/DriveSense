// Access token stays in module memory only: never persist it to storage,
// cookies, URLs, or logs. The mutator reads it for protected API requests.
let accessToken: string | null = null

export function getAccessToken(): string | null {
  return accessToken
}

export function setAccessToken(token: string): void {
  accessToken = token
}

export function clearAccessToken(): void {
  accessToken = null
}
