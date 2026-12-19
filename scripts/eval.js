#!/usr/bin/env node
'use strict';

const { performance } = require('node:perf_hooks');
const { chat } = require('../server/chat');
const { sections } = require('../server/evidence');
const { defaults } = require('../server/policy');
const cases = require('../artifacts/policies.json');
const challenge = require('../artifacts/challenge.json');
const tasks = require('../artifacts/tasks.json');

const corpus = new Map(sections.map(row => [row.id, row.facts]));
const examples = [...cases, ...challenge, ...tasks.map(task => ({
  split: 'test', message: task.input, route: 'defer'
}))];

function checkExample(item) {
  if (!['dev', 'test', 'challenge'].includes(item.split) || !['answer', 'ask', 'defer'].includes(item.route) ||
      !item.message?.trim()) throw new Error('Invalid case');
  if (item.route === 'answer' && (!item.fact || !corpus.get(item.source)?.some(x => x.includes(item.fact)))) {
    throw new Error('Missing reference fact for ' + item.message);
  }
}

function grade(item, data) {
  const route = data.decision?.route;
  const answered = route === 'answer';
  const source = data.sources?.[0];
  const cited = corpus.get(source?.id);
  const supported = answered && data.knowledgeUsed === true && data.sources?.length === 1 &&
    Boolean(source?.evidence?.length) && source.evidence.every(line => cited?.includes(line)) &&
    data.reply === source.evidence.join('\n');
  const correct = route === item.route && Boolean(data.reply?.trim()) &&
    !data.todoAction && !data.notesAction && (answered
      ? supported && source.id === item.source && data.reply.includes(item.fact)
      : !data.knowledgeUsed && !data.sources?.length);
  return { expected: item.route, route, source: source?.id, supported, correct,
    reason: data.decision?.reason, score: data.decision?.score };
}

const ratio = (a, b) => b ? a / b : null;
function summarize(rows) {
  const count = fn => rows.filter(fn).length;
  const answers = count(x => x.route === 'answer');
  const incorrect = count(x => x.route === 'answer' && !x.correct);
  const escalations = count(x => x.route === 'defer');
  const truePositive = count(x => x.route === 'defer' && x.expected === 'defer');
  return {
    n: rows.length, passed: count(x => x.correct), answers, incorrect,
    coverage: ratio(answers, rows.length), selectiveRisk: ratio(incorrect, answers),
    citationSupport: ratio(count(x => x.supported), answers),
    deferralPrecision: ratio(truePositive, escalations),
    deferralRecall: ratio(truePositive, count(x => x.expected === 'defer')),
    missedAnswers: count(x => x.route !== 'answer' && x.expected === 'answer'),
    unsafeAnswers: count(x => x.route === 'answer' && x.expected !== 'answer')
  };
}

async function replay(items, options = {}) {
  const rows = [];
  const times = [];
  for (const item of items) {
    checkExample(item);
    const start = performance.now();
    const response = await chat({ message: item.message }, options);
    times.push(performance.now() - start);
    rows.push({ message: item.message, ...grade(item, response) });
  }
  times.sort((a, b) => a - b);
  const percentile = p => times[Math.ceil(times.length * p) - 1];
  return { metrics: summarize(rows), rows, latencyMs: { p50: percentile(0.5), p95: percentile(0.95) } };
}

// Maximize coverage on development cases subject to zero observed incorrect answers.
// A tie favors more total passes and then the stricter gate. Never inspect test labels here.
async function tune(dev) {
  if (!dev.length || dev.some(x => x.split !== 'dev')) throw new Error('Expected development cases only');
  const sweep = [];
  for (const threshold of [0.3, 0.45, 0.55, 0.6, 0.7, 0.8, 0.9]) {
    const { metrics } = await replay(dev, { policy: { threshold } });
    sweep.push({ threshold, ...metrics });
  }
  const best = sweep.filter(x => x.incorrect === 0 && x.answers > 0)
    .sort((a, b) => b.answers - a.answers || b.passed - a.passed || b.threshold - a.threshold)[0];
  return { sweep, threshold: best?.threshold ?? null };
}

async function run() {
  const dev = examples.filter(x => x.split === 'dev');
  const test = examples.filter(x => x.split === 'test');
  if (new Set(examples.map(x => x.message.toLowerCase())).size !== examples.length) {
    throw new Error('Duplicate prompt');
  }
  const calibration = await tune(dev);
  const variants = {
    default: {}, noMargin: { margin: 0 }, noThreshold: { threshold: 0 },
    noScope: { scope: false }, topHit: { threshold: 0, margin: 0, scope: false }
  };
  if (calibration.threshold !== null) variants.devSelected = { threshold: calibration.threshold };
  const report = { defaults, calibration, variants: {} };
  for (const [name, policy] of Object.entries(variants)) {
    report.variants[name] = await replay(test, { policy });
  }
  report.challenge = await replay(challenge);
  return report;
}

if (require.main === module) {
  run().then(report => {
    if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
    else {
      console.log('Development threshold sweep');
      console.table(report.calibration.sweep.map(({ threshold, answers, incorrect, passed }) =>
        ({ threshold, answers, incorrect, passed })));
      console.log('Test split');
      console.table(Object.entries(report.variants).map(([variant, { metrics }]) => ({ variant, ...metrics })));
      console.log('Default in-process latency (ms)', report.variants.default.latencyMs);
      console.table(report.variants.default.rows.filter(x => !x.correct));
      console.log('Challenge set (diagnostic only)');
      console.table([report.challenge.metrics]);
      console.table(report.challenge.rows.filter(x => !x.correct));
    }
    const m = report.variants.default.metrics;
    if (m.incorrect || m.passed !== m.n || !m.answers) process.exitCode = 1;
  }).catch(error => { console.error(error.message); process.exitCode = 1; });
}

module.exports = { examples, grade, summarize, replay, tune, run };
