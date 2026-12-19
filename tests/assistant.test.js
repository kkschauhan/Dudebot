'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');
const { createHandler } = require('../server');
const { chat, InvalidRequest } = require('../server/chat');
const { decide } = require('../server/policy');
const { retrieve } = require('../server/evidence');
const { groq } = require('../server/groq');
const { grade, examples, tune, replay, summarize } = require('../scripts/eval');

test('threshold is inclusive, ties abstain, absent evidence always defers', () => {
  assert.equal(decide('question', [{ score: 0.60 }]).route, 'answer');
  assert.equal(decide('question', [{ score: 0.59 }]).route, 'ask');
  assert.equal(decide('question', [{ score: 1 }, { score: 1 }]).route, 'ask');
  assert.equal(decide('question', [], { threshold: 0 }).route, 'defer');
  assert.throws(() => decide('question', [], { threshold: NaN }), RangeError);
  assert.deepEqual(retrieve('sick leave'), retrieve('SICK! sick leave leave'));
});

test('unsupported actions and uncertain evidence never call the provider', async () => {
  let calls = 0;
  const model = async () => { calls++; };
  for (const message of ['Submit my leave request', 'insurance', 'book a cab', 'unknown']) {
    const data = await chat({ message }, { model });
    assert.equal(data.sources, null);
    assert.equal(data.knowledgeUsed, false);
  }
  assert.equal(calls, 0);
});

test('model can select existing lines but cannot add new claims', async () => {
  const body = { message: 'How much annual leave do I get?' };
  const answer = await chat(body, { model: async () => ({ indices: [0, 0], reply: '999' }) });
  assert.equal(answer.decision.selection, 'model');
  assert.equal(answer.reply, 'entitlement: 21 days per calendar year');
  for (const value of [null, {}, { indices: [-1] }, { indices: [0, 100] }, { indices: ['1'] }]) {
    const data = await chat(body, { model: async () => value });
    assert.equal(data.decision.selection, 'fallback');
    assert.equal(data.reply, (await chat(body)).reply);
  }
});

test('Groq adapter uses constrained JSON and handles provider failure without leaking errors', async () => {
  const model = groq('fake', 'test-model', async (_, init) => {
    const req = JSON.parse(init.body);
    assert.equal(req.model, 'test-model');
    assert.equal(req.response_format.type, 'json_object');
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{"indices":[0]}' } }] }) };
  });
  const body = { message: 'sick leave' };
  assert.equal((await chat(body, { model })).decision.selection, 'model');
  const down = groq('fake', 'test-model', async () => ({ ok: false, status: 401 }));
  const fallback = await chat(body, { model: down });
  assert.equal(fallback.decision.selection, 'fallback');
  assert.equal(fallback.decision.fallback, 'access_denied');
  const unexpected = await chat(body, { model: async () => { throw new Error('private'); } });
  assert.equal(unexpected.decision.fallback, 'connection_error');
  assert.ok(!JSON.stringify(unexpected).includes('private'));
  assert.equal(groq(''), undefined);
});

test('commands require confirmation, validated IDs and an explicit context', async () => {
  const body = { message: 'Delete task', context: 'todo_management', todos: [{ id: '1', text: 'Review' }] };
  const model = async () => ({ type: 'delete', id: '1', unexpected: true });
  const result = await chat(body, { model });
  assert.deepEqual(result.todoAction, { type: 'delete', id: '1' });
  assert.equal(result.decision.route, 'confirm');
  assert.equal((await chat({ message: body.message }, { model })).todoAction, undefined);
  assert.equal((await chat({ ...body, todos: [] }, { model })).todoAction, undefined);
  assert.equal((await chat({ ...body, message: 'Add a task to file receipts' })).todoAction.title, 'file receipts');
  const failed = await chat(body, { model: async () => { throw new Error('offline'); } });
  assert.equal(failed.decision.route, 'defer');
  assert.equal(failed.todoAction, undefined);
});

test('note planner receives titles only and checks both sides of associations', async () => {
  const body = { message: 'Link my note to the task', context: 'notes_management',
    notes: [{ id: 'n', title: 'Plan', content: 'PRIVATE' }], todos: [{ id: 't', text: 'Build' }] };
  let sent;
  const model = async (_, input) => {
    sent = input;
    return { type: 'associate', noteId: 'n', taskId: 't' };
  };
  assert.equal((await chat(body, { model })).decision.route, 'confirm');
  assert.ok(!JSON.stringify(sent).includes('PRIVATE'));
  assert.equal((await chat({ ...body, todos: [] }, { model })).notesAction, undefined);
});

test('input validation rejects invalid types, duplicate IDs and unknown contexts', async () => {
  const line = { id: 'a', text: 'x' };
  for (const body of [null, {}, { message: ' ' }, { message: 5 }, { message: 'x'.repeat(4001) },
    { message: 'x', todos: [line, line] }, { message: 'x', context: 'system' }]) {
    await assert.rejects(chat(body), InvalidRequest);
  }
});

test('real HTTP handler serves the app, validates JSON and matches offline replay', async t => {
  const server = http.createServer(createHandler());
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port;
  assert.match(await (await fetch(url)).text(), /Welcome to DudeBot/);
  assert.equal((await fetch(url + '/api/search?q=leave')).status, 200);
  assert.equal((await fetch(url + '/api/search')).status, 400);
  assert.ok((await (await fetch(url + '/api/categories')).json()).categories.includes('HR'));
  const post = body => fetch(url + '/api/chat', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body
  });
  for (const input of ['{', 'null', '{"message":123}', 'x'.repeat(140000)]) {
    assert.equal((await post(input)).status, 400);
  }
  for (const { message } of examples.filter(row => row.split === 'test')) {
    const res = await post(JSON.stringify({ message }));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), await chat({ message }));
  }
});

test('browser sends one purpose-specific request and cancellation prevents mutation', () => {
  const html = readFileSync(path.join(__dirname, '../client/index.html'), 'utf8');
  const source = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x => x[1])
    .find(x => x.includes('class DudeBot'));
  const window = { confirm: () => false };
  const Client = vm.runInNewContext(source + '\nDudeBot', { window, document: { addEventListener() {} } });
  const client = Object.create(Client.prototype);
  let changes = 0;
  Object.assign(client, { todos: [{ id: '1', text: 'Review' }], notes: [], addMessage() {},
    handleTodoAction() { changes++; } });
  assert.equal(JSON.stringify(client.buildRequest('sick leave')), '{"message":"sick leave"}');
  assert.equal(client.buildRequest('delete the review task').context, 'todo_management');
  const proposal = { todoAction: { type: 'delete', id: '1' }, decision: { route: 'confirm' } };
  client.reviewProposal(proposal);
  assert.equal(changes, 0);
  window.confirm = () => true;
  client.reviewProposal(proposal);
  assert.equal(changes, 1);
  client.todos = [];
  client.reviewProposal(proposal);
  assert.equal(changes, 1);
});

test('grader rejects invented evidence, wrong facts and ungrounded replies', async () => {
  const item = examples.find(x => x.source === 'leave-policy/annual_leave');
  const data = await chat({ message: item.message });
  assert.equal(grade(item, data).correct, true);
  assert.equal(grade(item, { ...data, reply: data.reply + ' extra' }).correct, false);
  assert.equal(grade({ ...item, fact: '999' }, data).correct, false);
  data.sources[0].id = 'missing';
  assert.equal(grade(item, data).correct, false);
  assert.equal(summarize([]).selectiveRisk, null);
});

test('development sweep is isolated and all regression cases pass', async () => {
  await assert.rejects(tune(examples), /development/);
  const dev = examples.filter(x => x.split === 'dev');
  const { sweep, threshold } = await tune(dev);
  const chosen = sweep.find(row => row.threshold === threshold);
  assert.equal(chosen.incorrect, 0);
  assert.ok(chosen.answers > 0);
  assert.ok(!sweep.some(row => !row.incorrect && row.answers > chosen.answers));
  const report = await replay(examples.filter(x => x.split !== 'challenge'));
  assert.deepEqual(report.rows.filter(x => !x.correct), []);
});

test('the default provider constrains fact selection and keeps commands in JSON mode', async () => {
  const calls = [];
  const model = groq('fake', undefined, async (_, init) => {
    calls.push(JSON.parse(init.body));
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{}' } }] }) };
  });
  await model('select', { facts: ['example'] });
  await model('task', { message: 'Create a task' });
  assert.equal(calls[0].model, 'openai/gpt-oss-20b');
  assert.equal(calls[0].response_format.json_schema.strict, true);
  assert.equal(calls[0].response_format.json_schema.schema.additionalProperties, false);
  assert.equal(calls[1].response_format.type, 'json_object');
});
