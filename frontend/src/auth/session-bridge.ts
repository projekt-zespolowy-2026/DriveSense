// Neutral seam between the API mutator and the auth session layer. The mutator
// cannot import the session store directly because the store uses generated API
// functions that depend on the mutator; registering a small handler avoids a
// circular runtime dependency.

export interface UnauthorizedRecoveryContext {
  requestEpoch: number
  failedToken: string | null
}

export interface AuthSessionRecoveryHandler {
  getEpoch: () => number
  recoverFromUnauthorized: (
    context: UnauthorizedRecoveryContext,
  ) => Promise<string>
  expireSession: (failedToken: string | null) => void
}

let activeHandler: AuthSessionRecoveryHandler | null = null

export function setActiveAuthSessionRecovery(
  handler: AuthSessionRecoveryHandler | null,
): void {
  activeHandler = handler
}

export function getActiveAuthSessionRecovery(): AuthSessionRecoveryHandler | null {
  return activeHandler
}
