# ADR 0002: Money representation and rounding

- Status: Accepted (owner sign-off 2026-11-28)
- Date: 2026-11-28

## Context
Engineering Standard 2 requires an exact money representation and a documented rounding rule. Req 5.2 requires the repayment schedule total to reconcile exactly to principal plus interest. JS `number` cannot represent all decimal amounts exactly, and `bigint` cannot be passed through `JSON.stringify`.

## Decision
- Money is stored, computed and transported as **integer centavos**.
- Rates are **decimal strings** (e.g. `"1.6"` = 1.6% per month), computed with `decimal.js`, and never stored as floats.
- Interest uses the **add-on (flat) method** from the product configuration: `interest = principal × monthlyRate × tenorMonths`, **rounded half-up to the centavo** once, on the total.
- Instalments: `total = principal + interest`; `base = floor(total / tenor)`. The first `tenor − 1` instalments are `base`, and the **last instalment absorbs the remainder** (`total − base × (tenor − 1)`). Each instalment is split into principal and interest the same way, with the last row absorbing the remainder, so each column sums exactly to its total.

## Rules
- R1: DB money columns are `bigint` named `*_centavos`. Domain code uses `bigint` (or `Money` from `@whitebank/core`). JS `number` arithmetic on money is a defect.
- R2: API JSON carries money as **integer strings** (`"15000000"`) in `*Centavos` fields. Clients parse them to `bigint`. Display formatting (₱150,000.00) happens only at the UI edge.
- R3: Rates are decimal strings, validated against `^\d+(\.\d+)?$`, and returned exactly as configured.
- R4: The only rounding step is interest half-up to the centavo. Instalment remainders go to the last instalment. A schedule's sums of principal, interest and total MUST equal principal, interest and principal + interest exactly, and a test asserts this for every booking.

## Reconsider if
A product needs declining-balance (annuity) interest. The schedule would then come from a per-period interest calculation with the same last-row remainder rule, and R4 would be restated.
