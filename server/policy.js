'use strict';

// A transparent, fixed policy for this demo. Scores are lexical relevance, not probabilities.
const defaults = Object.freeze({ threshold: 0.60, margin: 0.08, scope: true });

function decide(message, hits, options = {}) {
  const { threshold, margin, scope } = { ...defaults, ...options };
  if (![threshold, margin].every(x => Number.isFinite(x) && x >= 0 && x <= 1)) {
    throw new RangeError('Threshold and margin must be between 0 and 1');
  }
  const [top, next] = hits;
  const score = top?.score ?? 0;
  const gap = score - (next?.score ?? 0);
  const decision = (route, reason) => ({ route, reason, score, gap, threshold, margin });

  // The knowledge assistant can explain procedures, never perform external operations.
  const write = /^(?:(?:please|i need you to|i want you to|can you|could you|would you|kindly|go ahead and)\s+)*(?:schedule|send|book|approve|submit|assign|pay|cancel|delete|transfer|remind|order|grant|reset|change|update|create|add|file|apply|draft|forward)\b/i;
  const unavailable = /\b(?:attached|attachment|my inbox|my emails?|my payslip|my current (?:leave )?balance|my salary(?! advance)|my remaining leave|remaining (?:annual |sick )?leave on my account|my performance rating|my bank details|latest email|another employee|coworker['’]s)\b/i;
  if (scope && (write.test(message) || unavailable.test(message) || /^(?:what(?:'s| is)|show|give me) my leave balance/i.test(message))) {
    return decision('defer', 'outside_scope');
  }
  if (!top) return decision('defer', 'no_evidence');
  if (scope && /\b(?:cost|price|where is|location of|calories)\b/i.test(message) &&
      !top.facts.some(fact => /\b(?:cost|price|location|calories)\b/i.test(fact))) {
    return decision('ask', 'missing_detail');
  }
  if (score < threshold) return decision('ask', 'weak_evidence');
  if (next && gap < margin) return decision('ask', 'ambiguous');
  return decision('answer', 'supported');
}

module.exports = { decide, defaults };
