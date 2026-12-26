// server/services/whatsapp/fleetLifecycleCodec.fp.ts (< 350 lines | AEG-042, AEG-043-P, AEG-046, TURING-SSOT-021)
import { maskMsisdnAeg043p } from './fleet/fleetCanonicalIndex.fp.js';

export type FleetLifecycleState =
  | 'DISCONNECTED'
  | 'PAIRING'
  | 'AUTHENTICATED_SYNCING'
  | 'CONNECTED'
  | 'READY'
  | 'RECOVERING'
  | 'ERROR';

export interface FleetLifecycleEvent {
  readonly simId: string;
  readonly state: FleetLifecycleState;
  readonly stage: string;
  readonly maskedMsisdn?: string;
  readonly error?: string | null;
  readonly timestamp: string;
}

export function mapPairingStageToFleetState(stage: string): FleetLifecycleState {
  switch (stage) {
    case 'CLEANING_LOCKS':
    case 'CLEANING_AUTH':
    case 'LAUNCHING_BROWSER':
    case 'LOADING_WA_WEB':
    case 'HANDSHAKE_INIT':
    case 'REQUESTING_CODE':
    case 'QR_READY':
    case 'CODE_READY':
    case 'QR_FALLBACK':
      return 'PAIRING';
    case 'AUTHENTICATED_SYNCING':
      return 'AUTHENTICATED_SYNCING';
    case 'CONNECTED':
      return 'CONNECTED';
    case 'READY':
      return 'READY';
    case 'ERROR':
      return 'ERROR';
    default:
      return 'DISCONNECTED';
  }
}

export function mapPoolStatusToFleetState(status: string): FleetLifecycleState {
  switch (String(status ?? '').toUpperCase()) {
    case 'READY':
      return 'READY';
    case 'CONNECTED':
      return 'CONNECTED';
    case 'AUTHENTICATED':
    case 'AUTHENTICATED_SYNCING':
      return 'AUTHENTICATED_SYNCING';
    case 'PAIRING':
    case 'QR_READY':
    case 'CODE_READY':
      return 'PAIRING';
    case 'RECOVERING':
      return 'RECOVERING';
    case 'ERROR':
    case 'FAILED':
      return 'ERROR';
    default:
      return 'DISCONNECTED';
  }
}

export function isFleetStateReady(state: FleetLifecycleState): boolean {
  return state === 'CONNECTED' || state === 'READY';
}

export function buildFleetLifecycleEvent(
  simId: string,
  state: FleetLifecycleState,
  stage: string,
  rawPhone?: string,
  error?: string | null,
  timestamp: string = new Date().toISOString(),
): FleetLifecycleEvent {
  const maskedMsisdn = rawPhone ? maskMsisdnAeg043p(rawPhone) : undefined;
  return {
    simId,
    state,
    stage,
    ...(maskedMsisdn ? { maskedMsisdn } : {}),
    ...(error !== undefined ? { error } : {}),
    timestamp,
  };
}
