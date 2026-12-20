import { resolveServicePort } from '../../shared/contracts/networkConfig.fp.js';

export interface RuntimeReadiness {
  socketReady: boolean;
  port: number;
}

const resolveDefaultServerPort = (): number =>
  resolveServicePort('server', process.env.PORT || process.env.API_PORT);

const readinessState: RuntimeReadiness = {
  socketReady: false,
  port: resolveDefaultServerPort(),
};

export function getRuntimeReadiness(): RuntimeReadiness {
  return {
    socketReady: readinessState.socketReady,
    port: readinessState.port,
  };
}

export function setRuntimeSocketReady(ready: boolean, port?: number): void {
  readinessState.socketReady = ready;
  if (typeof port === 'number' && Number.isInteger(port) && port > 0 && port <= 65535) {
    readinessState.port = port;
  } else if (!ready && port === undefined) {
    readinessState.port = resolveDefaultServerPort();
  }
}
