'use strict';

const { retrieve } = require('./evidence');
const { decide } = require('./policy');

class InvalidRequest extends Error {}
const text = (x, max = 4000) => typeof x === 'string' && x.trim().length > 0 && x.length <= max;
const validId = id => typeof id === 'string' && /^[\w-]{1,80}$/.test(id);

function validate(body) {
  if (!text(body?.message)) throw new InvalidRequest('Expected a message of 1 to 4000 characters');
  if (body.context !== undefined && !['todo_management', 'notes_management'].includes(body.context)) {
    throw new InvalidRequest('Unknown context');
  }
  for (const field of ['todos', 'notes']) {
    const items = body[field];
    if (items === undefined) continue;
    if (!Array.isArray(items) || items.length > 200 ||
        !items.every(item => validId(item?.id) && text(field === 'todos' ? item.text : item.title)) ||
        new Set(items.map(x => x.id)).size !== items.length) {
      throw new InvalidRequest('Invalid ' + field);
    }
  }
}

// Provider output is a proposal. Project onto an allowlist and resolve every target locally.
function proposal(context, raw, todos, notes) {
  const todo = id => todos.find(t => t.id === id);
  const note = id => notes.find(n => n.id === id);
  if (!raw || typeof raw !== 'object') return null;
  const { type, title, id, content, tags, taskId, noteId, query } = raw;
  if (context === 'todo_management') {
    if (type === 'create' && text(title, 250)) {
      const priority = ['low', 'medium', 'high'].includes(raw.priority) ? raw.priority : 'medium';
      return { type, title: title.trim(), priority };
    }
    if (['edit', 'complete', 'delete'].includes(type) && todo(id) &&
        !(type === 'complete' && todo(id).completed)) return { type, id };
  } else {
    if (type === 'search' && text(query, 250)) return { type, query };
    if (type === 'favorite' && note(noteId)) return { type, noteId };
    if (type === 'associate' && note(noteId) && todo(taskId)) return { type, noteId, taskId };
    if (type === 'create' && text(title, 250) && text(content) &&
        (!taskId || todo(taskId)) && (!tags || (Array.isArray(tags) &&
          tags.length <= 20 && tags.every(tag => text(tag, 50))))) {
      return { type, title, content, tags: tags || [], taskId: taskId || null };
    }
  }
  return null;
}

function response(reply, decision, extra = {}) {
  return { reply, decision, knowledgeUsed: false, sources: null, ...extra };
}

async function command({ context, message, todos = [], notes = [] }, model) {
  const task = context === 'todo_management';
  const actionKey = task ? 'todoAction' : 'notesAction';
  const simple = task && message.match(/^(?:add|create) (?:a )?(?:new )?(?:task|todo)(?: to|:)?\s+(.+)$/i);
  let raw;
  if (simple) raw = { type: 'create', title: simple[1] };
  else if (model) {
    try {
      raw = await model(task ? 'task' : 'note', {
        message, todos: todos.map(({ id, text, completed }) => ({ id, text, completed })),
        notes: task ? [] : notes.map(({ id, title }) => ({ id, title }))
      });
    } catch {
      return response('The planner is unavailable. No changes were made.',
        { route: 'defer', reason: 'planner_unavailable' });
    }
  }
  const action = proposal(context, raw, todos, notes);
  if (!action) return response('Use the task or notes panel to choose the exact item. No changes were made.',
    { route: 'ask', reason: 'unresolved_command' });
  const pending = task || action.type !== 'search';
  return response(pending ? 'Review this change before applying it.' : 'Search your notes locally.',
    { route: pending ? 'confirm' : 'search', reason: action.type }, { [actionKey]: action });
}

async function chat(body, { model, policy, search = retrieve } = {}) {
  validate(body);
  const message = body.message.trim();
  if (body.context) return command({ ...body, message }, model);

  const hits = search(message);
  const decision = decide(message, hits, policy);
  if (decision.route === 'defer') {
    return response(decision.reason === 'outside_scope'
      ? 'I can explain a sample policy, but cannot access private records or take that action.'
      : 'I found no matching policy. Try a workplace topic or check with the relevant team.', decision);
  }
  if (decision.route === 'ask') {
    const choices = hits.slice(0, 3).map(hit => hit.title);
    return response('Could you narrow that down? Possible topics include ' + choices.join(', ') + '.', decision);
  }

  const { id, title, category, type, facts } = hits[0];
  let evidence = facts;
  let selection = 'local';
  let fallback;
  // The model can select facts, never write facts or change the route.
  if (model && facts.length > 1) {
    try {
      const result = await model('select', { message, title, facts });
      if (!Array.isArray(result?.indices) || !result.indices.length ||
          !result.indices.every(i => Number.isInteger(i) && i >= 0 && i < facts.length)) {
        fallback = 'invalid_selection';
        throw new Error('Invalid selection');
      }
      evidence = [...new Set(result.indices)].map(i => facts[i]);
      selection = 'model';
    } catch (error) {
      selection = 'fallback';
      // Only named categories belong in the public trace. Never expose a raw provider error.
      const known = ['request_rejected', 'access_denied', 'model_unavailable',
        'input_too_large', 'rate_limit', 'provider_unavailable'];
      fallback ??= known.includes(error?.category) ? error.category :
        error?.name === 'TimeoutError' ? 'timeout' :
        error instanceof SyntaxError ? 'invalid_json' : 'connection_error';
    }
  }
  return response(evidence.join('\n'), { ...decision, selection, ...(fallback ? { fallback } : {}) }, {
    sources: [{ id, title, type, category, evidence }], knowledgeUsed: true
  });
}

module.exports = { chat, InvalidRequest };
