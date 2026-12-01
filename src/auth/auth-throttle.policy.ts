export interface AuthThrottlePolicy {
  limit: number;
  ttl: number;
}

export const authThrottlePolicy: AuthThrottlePolicy = {
  limit: 5,
  ttl: 60_000,
};

export function configureAuthThrottlePolicy(
  policy: Partial<AuthThrottlePolicy>,
): void {
  if (policy.limit !== undefined) {
    authThrottlePolicy.limit = policy.limit;
  }

  if (policy.ttl !== undefined) {
    authThrottlePolicy.ttl = policy.ttl;
  }
}
