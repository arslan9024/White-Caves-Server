export function evaluateFleetPreflight(
  accounts: Array<{ phoneNumber: string; isConnected: boolean; isPrimary?: boolean }>,
  minConnectedHunters = 4,
): { ready: boolean; connectedHunters: number; disconnectedHunters: string[] } {
  const hunters = accounts.filter((a) => !a.isPrimary);
  const connectedHunters = hunters.filter((a) => a.isConnected).length;
  const disconnectedHunters = hunters.filter((a) => !a.isConnected).map((a) => a.phoneNumber);
  return {
    ready: connectedHunters >= minConnectedHunters,
    connectedHunters,
    disconnectedHunters,
  };
}
