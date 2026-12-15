export * from './git';
export { gitFs } from './gitFs';
export * from './driveClient';
export * from './driveSync';
export * from './oauth';
export { httpClient, type FetchFn } from './gitHttp';

/** Status de conectividade usado pela UI. */
export type ConnectivityStatus = 'online' | 'offline' | 'syncing';

export function currentConnectivity(): ConnectivityStatus {
  return typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online';
}
export * from './appAccount';
export * from './remoteRepos';
