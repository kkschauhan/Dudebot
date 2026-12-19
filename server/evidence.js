'use strict';

const { knowledgeBase, faqs, contacts } = require('./knowledge_base');

const stop = new Set(('a an the to do does i my me we our you your for how what which who where ' +
  'when why is are am of by can could would should will with or and about in on from at please ' +
  'get have has many much days weeks per soon include included number required check tell there available company policy policies need want ' +
  'information details find show access eligible possible rule rules under').split(' '));
const aliases = {
  ill: 'sick', illness: 'sick', wedding: 'marriage', replace: 'replacement',
  vacation: 'annual', holiday: 'annual', holidays: 'annual', sickdays: 'sick',
  insurances: 'insurance', benefits: 'benefit', hours: 'hour', timings: 'hour',
  timing: 'hour', open: 'hour', opens: 'hour', closes: 'hour', book: 'booking',
  applying: 'approval', apply: 'approval', request: 'approval', carryover: 'carry',
  wfh: 'remote', working: 'work', transport: 'cab', commute: 'cab', shuttle: 'cab',
  reimbursements: 'reimbursement', claims: 'claim', cover: 'coverage', covered: 'coverage', laptops: 'laptop', devices: 'device',
  reach: 'contact', call: 'contact', extension: 'contact', email: 'contact',
  phone: 'contact', help: 'support', desk: 'helpdesk', forgot: 'reset'
};

function tokens(text) {
  return new Set((text.toLowerCase().match(/[a-z0-9]+/g) || [])
    .filter(word => !stop.has(word)).map(word => aliases[word] ?? word));
}

function flatten(value, path = '') {
  if (Array.isArray(value)) return [path + value.join(' · ')];
  if (typeof value !== 'object') return [path + value];
  return Object.entries(value).flatMap(([key, child]) =>
    flatten(child, path + key.replaceAll('_', ' ') + ': '));
}

// Words implicit in the document hierarchy, absent from its section names.
const descriptors = {
  'it-support/password_reset': 'length',
  'facilities/cafeteria': 'cafeteria hours served',
  'facilities/recreation': 'gym library meditation game',
  'remote-work/hybrid_model': 'remote home attendance',
  'it-support/helpdesk': 'IT support hours',
  'leave-policy/sick_leave': 'medical certificate',
  'byod/security': 'antivirus encryption',
  'dudebot-info/capabilities': 'capabilities assistant dudebot',
  'transportation/cab_service': 'transport shuttle pickup',
  'byod/eligible_devices': 'byod device personal'
};
const sections = [];
function add(id, title, type, category, value, heading, context = '') {
  const facts = flatten(value);
  const primary = tokens(heading + ' ' + (descriptors[id] || ''));
  const fields = tokens(typeof value === 'object' ? Object.keys(value).join(' ') : '');
  const body = tokens(facts.join(' '));
  if (id === 'benefits/life_insurance') fields.add('coverage');
  if (id === 'facilities/recreation') {
    fields.add('hour');
    fields.add('office');
  }
  if (id === 'it-support/helpdesk') fields.add('contact');
  sections.push({ id, title, type, category, facts, primary, fields, body, context: tokens(context) });
}
add('faq/author', 'DudeBot team', 'faq', 'General',
  'Shreya Garg and Kshitij Kumar Singh Chauhan developed DudeBot.', 'developed created made developer creator developers built dudebot');
for (const doc of knowledgeBase.documents) {
  for (const [key, content] of Object.entries(doc.content)) {
    if (doc.id === 'dudebot-info' && key !== 'capabilities' && key !== 'purpose') continue;
    add(doc.id + '/' + key, doc.title + ' / ' + key.replaceAll('_', ' '),
      'document', doc.category, content, key, [doc.title, ...doc.tags].join(' '));
  }
}
for (const [key, answer] of Object.entries(faqs)) {
  if (/named|created you|made you|your creator|your name|why .*name|why called/.test(key)) continue;
  add('faq/' + key.replaceAll(' ', '-'), 'FAQ / ' + key, 'faq', 'FAQ', answer, key);
}
for (const [department, entry] of Object.entries(contacts)) {
  add('contact/' + department, 'Directory / ' + department.toUpperCase(), 'contact',
    'Directory', entry, department + ' contact' + (department === 'it' ? ' support' : ''));
}

// Match distinct words. Repeating a term cannot inflate the score.
// IDF gives rare concepts more weight than terms shared across many sections.
const weights = new Map();
for (const item of sections) {
  for (const word of new Set([...item.primary, ...item.fields, ...item.context])) {
    weights.set(word, (weights.get(word) || 0) + 1);
  }
}
const weight = word => 1 + Math.log((sections.length + 1) / (1 + (weights.get(word) || 0)));

function retrieve(message) {
  const normalized = message.replace(/work(?:ing)? from home/gi, 'hybrid home')
    .replace(/time off/gi, 'leave').replace(/help\s+desk/gi, 'helpdesk');
  const query = [...tokens(normalized)];
  const core = query.filter(word => weights.has(word));
  // Keep unresolved words in the denominator. A weak match should lose to clarification.
  const total = query.reduce((sum, word) => sum + weight(word), 0);
  if (!total) return [];
  return sections.map(item => {
    let score = 0;
    // A word buried in the text alone is too weak a reason to cite a policy.
    if (!core.some(w => item.primary.has(w) || item.fields.has(w) || item.context.has(w))) {
      return { score: 0 };
    }
    for (const word of query) {
      const boost = item.primary.has(word) ? 1 : item.fields.has(word) ? 0.82 :
        item.body.has(word) ? 0.62 : item.context.has(word) ? 0.42 : 0;
      score += weight(word) * boost;
    }
    if (item.type === 'contact' && !query.includes('contact')) score *= 0.35;
    if (item.type !== 'contact' && query.includes('contact') && !query.includes('helpdesk') && !item.primary.has('contact')) score *= 0.7;
    return { id: item.id, title: item.title, category: item.category,
      type: item.type, facts: item.facts, score: score / total };
  }).filter(row => row.score > 0).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

module.exports = { retrieve, sections };
