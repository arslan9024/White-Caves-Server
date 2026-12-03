export function evaluateFleetPreflight(
  accounts: Array<{ phoneNumber: string; isConnected: boolean; isPrimary?: boolean }>,
  minConnectedHunters = 4,
): { ready: boolean; connectedHunters: number; disconnectedHunters: string[] } {
  const hunters = accounts.filter((a: any) => !a.isPrimary);
  const connectedHunters = hunters.filter((a: any) => a.isConnected).length;
  const disconnectedHunters = hunters.filter((a: any) => !a.isConnected).map((a: any) => a.phoneNumber);
  return {
    ready: connectedHunters >= minConnectedHunters,
    connectedHunters,
    disconnectedHunters,
  };
}
