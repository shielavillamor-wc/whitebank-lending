import { randomBytes } from 'node:crypto';
import { ESignaturePort, ProviderUnavailableError, SignedPackage, SignPackageRequest } from '@whitebank/contracts';
import { hang } from './hang';
import { SimulatorControl } from './simulator-control.service';

/** SIMULATED e-signature: returns an envelope reference; never calls a network service. */
export class SimESign implements ESignaturePort {
  readonly provider = 'SimESign';
  readonly simulated = true;

  constructor(
    private readonly control: SimulatorControl,
    private readonly timeoutMs: number,
  ) {}

  async signPackage(req: SignPackageRequest): Promise<SignedPackage> {
    const mode = this.control.mode('e-signature');
    if (mode === 'OUTAGE') throw new ProviderUnavailableError('OUTAGE', this.provider);
    if (mode === 'TIMEOUT') return hang(this.timeoutMs + 1000, this.provider);
    if (req.documents.length === 0) throw new RangeError('Nothing to sign');
    return {
      provider: this.provider,
      simulated: true,
      envelopeReference: `ENV-${randomBytes(4).toString('hex').toUpperCase()}`,
      signedAt: new Date().toISOString(),
    };
  }
}
