import { decide } from './decide';
import { APPLICANTS, bureauDown, input, SEEDED_CASES } from './fixtures';
import { RULE_SETS } from './rule-sets';
import { decisionResultToJson, parseDecisionInput, replay, sameDecision, serializeDecisionInput } from './serialize';

describe('decision input serialization', () => {
  it('round-trips every bigint and string', () => {
    for (const c of Object.values(SEEDED_CASES)) {
      const json = serializeDecisionInput(c);
      expect(JSON.parse(JSON.stringify(json))).toEqual(json); // plain JSON, no bigint
      expect(parseDecisionInput(JSON.parse(JSON.stringify(json)))).toEqual(c);
    }
    expect(serializeDecisionInput(SEEDED_CASES.f1).amountCentavos).toBe('15000000');
    expect(serializeDecisionInput(SEEDED_CASES.f2).applicant.verifiedIncomeCentavos).toBeNull();
  });

  it('keeps an unavailable provider input', () => {
    const c = input({ applicant: APPLICANTS.maria, bureau: bureauDown('TIMEOUT') });
    expect(serializeDecisionInput(c).bureau).toEqual({ available: false, provider: 'SimBureau', simulated: true, reason: 'TIMEOUT' });
  });
});

describe('replay', () => {
  it('reproduces every seeded decision from its stored input', () => {
    for (const c of Object.values(SEEDED_CASES)) {
      const stored = decisionResultToJson(decide(c, RULE_SETS.v4));
      const inputs = JSON.parse(JSON.stringify(serializeDecisionInput(c)));
      const replayed = replay(inputs, 'v4', 'PL-Score 3.2');
      expect(replayed).toEqual(stored);
      expect(sameDecision(stored, replayed)).toBe(true);
    }
  });

  it('compares independent of key order and detects a difference', () => {
    const stored = decisionResultToJson(decide(SEEDED_CASES.f1, RULE_SETS.v4));
    const reordered = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(stored).reverse())));
    expect(sameDecision(stored, reordered)).toBe(true);
    expect(sameDecision(stored, { ...stored, score: 745 })).toBe(false);
  });

  it('rejects an unknown rule set or a mismatched scorecard version', () => {
    const inputs = serializeDecisionInput(SEEDED_CASES.f1);
    expect(() => replay(inputs, 'v99', 'PL-Score 3.2')).toThrow(RangeError);
    expect(() => replay(inputs, 'v4', 'PL-Score 9.9')).toThrow(RangeError);
  });
});
