// One POST helper for Entur's GraphQL APIs (journey planner and mobility). Free, no key;
// Entur asks for a client name on every request.

export const JOURNEY_PLANNER = 'https://api.entur.io/journey-planner/v3/graphql';
export const MOBILITY = 'https://api.entur.io/mobility/v2/graphql';
export const CLIENT_NAME = 'thaytharma-home-screen';

export async function enturPost<T>(
  endpoint: string,
  query: string,
  variables: object,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'ET-Client-Name': CLIENT_NAME },
    body: JSON.stringify({ query, variables }),
    signal,
  });
  if (!res.ok) throw new Error(`Entur ${res.status}`);
  return (await res.json()) as T;
}
