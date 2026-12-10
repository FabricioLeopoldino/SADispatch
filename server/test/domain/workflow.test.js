import { canTransition } from '../../src/domain/workflow.js';

const base = { userId: 'u-check', assemblerId: 'u-asm', separationRule: true };

test.each([
  ['assembling', 'submit_for_check', 'assistant', 'checking'],
  ['rejected', 'submit_for_check', 'assistant', 'checking'],
  ['checking', 'reject', 'checker', 'rejected'],
  ['checking', 'approve_check', 'checker', 'final_review'],
  ['final_review', 'sign_final', 'manager', 'completed'],
  ['completed', 'reopen', 'manager', 'assembling'],
  ['completed', 'reopen', 'admin', 'assembling'],
])('%s + %s por %s → %s', (from, action, role, to) => {
  expect(canTransition({ ...base, from, action, role })).toMatchObject({ ok: true, to });
});

test.each([
  ['assembling', 'submit_for_check', 'checker', 'role'],
  ['checking', 'approve_check', 'assistant', 'role'],
  ['final_review', 'sign_final', 'checker', 'role'],
  ['completed', 'reopen', 'assistant', 'role'],
  ['assembling', 'approve_check', 'checker', 'wrong_status'],
  ['checking', 'sign_final', 'manager', 'wrong_status'],
  ['completed', 'submit_for_check', 'assistant', 'wrong_status'],
])('%s + %s por %s é recusado (%s)', (from, action, role, reason) => {
  expect(canTransition({ ...base, from, action, role })).toEqual({ ok: false, reason });
});

test('quem montou não aprova a conferência com separation_rule', () => {
  const r = canTransition({ from: 'checking', action: 'approve_check', role: 'checker', userId: 'u-asm', assemblerId: 'u-asm', separationRule: true });
  expect(r).toEqual({ ok: false, reason: 'separation_rule' });
});

test('com a regra desligada, quem montou pode conferir', () => {
  const r = canTransition({ from: 'checking', action: 'approve_check', role: 'checker', userId: 'u-asm', assemblerId: 'u-asm', separationRule: false });
  expect(r).toMatchObject({ ok: true, selfCheck: true });
});

test('manager pode acumular e fica marcado selfCheck', () => {
  const r = canTransition({ from: 'checking', action: 'approve_check', role: 'manager', userId: 'u-asm', assemblerId: 'u-asm', separationRule: true });
  expect(r).toEqual({ ok: true, to: 'final_review', selfCheck: true });
});

test('ação desconhecida é recusada', () => {
  expect(canTransition({ ...base, from: 'checking', action: 'explode', role: 'admin' })).toEqual({ ok: false, reason: 'unknown_action' });
});
