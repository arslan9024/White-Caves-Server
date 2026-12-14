// server/domains/property/property.oop.ts (< 350 lines | AEG-043-P #vault)
export interface PropertyPublicDto {
  readonly propertyId: string;
  readonly community: string;
  readonly cluster: string;
  readonly bedrooms: number;
  readonly askingPriceAed: number;
  readonly status: 'AVAILABLE' | 'RESERVED' | 'SOLD' | 'LEASED';
}

export interface PropertyPrivateVault {
  readonly doorNumber: string;
  readonly plotNumber: string;
  readonly sdNumber: string;
  readonly municipalityNo: string;
  readonly dewaPremiseNo: string;
  readonly landlordName: string;
  readonly landlordPhone: string;
}

export class PropertyEntity {
  readonly #vault: PropertyPrivateVault;
  private publicState: PropertyPublicDto;

  constructor(publicState: PropertyPublicDto, vault: PropertyPrivateVault) {
    this.publicState = Object.freeze({ ...publicState });
    this.#vault = Object.freeze({ ...vault });
  }

  public toPublicDTO(): Readonly<PropertyPublicDto> {
    return this.publicState;
  }

  public toJSON(): Readonly<PropertyPublicDto> {
    return this.toPublicDTO();
  }

  public getInternalVaultForAuthorizedActor(role: 'ADMIN' | 'COMPLIANCE' | 'COMPLIANCE_OFFICER'): Readonly<PropertyPrivateVault> {
    if (role !== 'ADMIN' && role !== 'COMPLIANCE' && role !== 'COMPLIANCE_OFFICER') {
      throw new Error('AEG_043_P_PRIVACY_VIOLATION:UNAUTHORIZED_VAULT_ACCESS');
    }
    return this.#vault;
  }

  public revealVaultForDldContract(actorRole: 'ADMIN' | 'COMPLIANCE_OFFICER'): Readonly<PropertyPrivateVault> {
    return this.getInternalVaultForAuthorizedActor(actorRole);
  }

  public updateStatus(status: PropertyPublicDto['status']): Readonly<PropertyPublicDto> {
    this.publicState = Object.freeze({ ...this.publicState, status });
    return this.publicState;
  }
}
