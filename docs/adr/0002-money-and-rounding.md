# ADR 0002: Money representation and rounding

- Status: Accepted (owner sign-off 2026-11-28; amendment R4–R5 signed off 2026-11-29)
- Date: 2026-11-28 (amended 2026-11-29: R4 row split, R5 processing fee; owner sign-off)

## Context
Engineering Standard 2 requires an exact money representation and a documented rounding rule. Req 5.2 requires the repayment schedule total to reconcile exactly to principal plus interest. JS `number` cannot represent all decimal amounts exactly, and `bigint` cannot be passed through `JSON.stringify`.

## Decision
- Money is stored, computed and transported as **integer centavos**.
- Rates are **decimal strings** (e.g. `"1.6"` = 1.6% per month), computed with `decimal.js`, and never stored as floats.
- The processing fee is a percentage of the principal, **rounded half-up to the whole peso** (the prototype's disclosure rule); net proceeds are principal minus fee.
- Interest uses the **add-on (flat) method** from the product configuration: `interest = principal × monthlyRate × tenorMonths`, **rounded half-up to the centavo** once, on the total.
- Instalments: `total = principal + interest`; `base = floor(total / tenor)`. The first `tenor − 1` instalments are `base`, and the **last instalment absorbs the remainder** (`total − base × (tenor − 1)`). Each row's interest is `floor(interest / tenor)`, with the last row absorbing the remainder, and its principal is the instalment minus its interest. Every row adds up to its instalment and each column sums exactly to its total.

## Rules
- R1: DB money columns are `bigint` named `*_centavos`. Domain code uses `bigint` (or `Money` from `@whitebank/core`). JS `number` arithmetic on money is a defect.
- R2: API JSON carries money as **integer strings** (`"15000000"`) in `*Centavos` fields. Clients parse them to `bigint`. Display formatting (₱150,000.00) happens only at the UI edge.
- R3: Rates are decimal strings, validated against `^\d+(\.\d+)?$`, and returned exactly as configured.
- R4: Interest is rounded once, half-up to the centavo. Instalment and per-row interest remainders go to the last instalment, and each row's principal is its instalment minus its interest; no other rounding enters a schedule. A schedule's sums of principal, interest and total MUST equal principal, interest and principal + interest exactly, and a test asserts this for every booking.
- R5: The processing fee is rounded once, half-up to the whole peso (₱400.50 → ₱401.00), and net proceeds = principal − fee exactly. These are the only money rounding steps.

## Reconsider if
A product needs declining-balance (annuity) interest. The schedule would then come from a per-period interest calculation with the same last-row remainder rule, and R4 would be restated.
