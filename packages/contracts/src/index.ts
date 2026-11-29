/**
 * Port interfaces for external systems (credit bureau, KYC/AML, core banking,
 * e-signature, disbursement). Each simulated adapter in apps/api implements one
 * of these, so a real provider can replace it without touching workflow or
 * decision logic. Filled in per OpenSpec change.
 */
export * from './errors';
export * from './credit-bureau';
export * from './aml-screening';
export * from './statement-analysis';
export * from './booking';
