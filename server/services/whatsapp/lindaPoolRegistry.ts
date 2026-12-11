import {
  isPrimaryMasterAccount,
  normalizePhoneDigits,
  savePoolAccountsConfig,
  type PoolAccountConfig,
} from './lindaPoolAccountsConfig.js';

export function findPoolAccount(
  accounts: PoolAccountConfig[],
  idOrPhone: string
): PoolAccountConfig | undefined {
  const clean = normalizePhoneDigits(idOrPhone);
  return accounts.find(
    (a) =>
      a.id === idOrPhone ||
      a.phoneNumber === idOrPhone ||
      normalizePhoneDigits(a.phoneNumber) === clean
  );
}

export function getHunterAccounts(accounts: PoolAccountConfig[]): PoolAccountConfig[] {
  return accounts.filter((a) => !isPrimaryMasterAccount(a));
}

export function getPrimaryPoolAccount(accounts: PoolAccountConfig[]): PoolAccountConfig {
  return accounts.find((a) => isPrimaryMasterAccount(a)) || accounts[0];
}

export function addPoolAccount(
  accounts: PoolAccountConfig[],
  input: {
    phoneNumber: string;
    role?: 'master' | 'employee' | 'servant';
    displayName?: string;
    hourlyLimit?: number;
  }
): PoolAccountConfig {
  const cleanPhone = normalizePhoneDigits(input.phoneNumber);
  if (!cleanPhone || cleanPhone.length < 9) {
    throw new Error(`Invalid phone number: ${input.phoneNumber}`);
  }
  const fullPhone = cleanPhone.startsWith('971')
    ? `+${cleanPhone}`
    : `+971${cleanPhone.replace(/^0+/, '')}`;
  const cleanFullDigits = normalizePhoneDigits(fullPhone);

  const existing = findPoolAccount(accounts, cleanFullDigits);
  if (existing) {
    if (input.role) existing.role = input.role;
    if (input.displayName) existing.displayName = input.displayName;
    savePoolAccountsConfig(accounts);
    return existing;
  }

  const role = input.role || 'master';
  const isMaster = role === 'master';
  const nextIdx = accounts.length + 1;
  const rolePrefix = isMaster ? 'master' : role === 'employee' ? 'emp' : 'sim';
  const id = `${rolePrefix}-${String(nextIdx).padStart(2, '0')}`;
  const newAccount: PoolAccountConfig = {
    id,
    phoneNumber: fullPhone,
    sessionId: `session-${cleanFullDigits}`,
    displayName:
      input.displayName ||
      `${isMaster ? 'Master' : role === 'employee' ? 'Employee' : 'Hunter'} (+${cleanFullDigits})`,
    role,
    simTier: isMaster ? 'PRIMARY_MASTER_CLOSER' : 'HUNTER_OUTREACH',
    hourlyLimit: input.hourlyLimit || (isMaster ? 25 : 18),
  };

  accounts.push(newAccount);
  savePoolAccountsConfig(accounts);
  return newAccount;
}
