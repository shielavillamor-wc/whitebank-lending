import { ValueTransformer } from 'typeorm';

/** Postgres bigint <-> JS bigint, so money never passes through JS number (ADR 0002 R1). */
export const bigintTransformer: ValueTransformer = {
  to: (v: bigint | null | undefined) => (v === null || v === undefined ? v : v.toString()),
  from: (v: string | null | undefined) => (v == null ? null : BigInt(v)),
};
