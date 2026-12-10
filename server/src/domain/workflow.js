// Packing list state machine:
// assembling → checking → (rejected → checking) → final_review → completed → (reopen) assembling
export const STATUSES = ['assembling', 'checking', 'rejected', 'final_review', 'completed'];

const ACTIONS = {
  submit_for_check: { from: ['assembling', 'rejected'], roles: ['assistant', 'manager'], to: 'checking' },
  reject: { from: ['checking'], roles: ['checker', 'manager'], to: 'rejected', check: true },
  approve_check: { from: ['checking'], roles: ['checker', 'manager'], to: 'final_review', check: true },
  sign_final: { from: ['final_review'], roles: ['manager'], to: 'completed' },
  reopen: { from: ['completed'], roles: ['manager'], to: 'assembling' },
};

const SUPERVISORS = ['manager', 'admin'];

export function canTransition({ from, action, role, userId, assemblerId, separationRule }) {
  const a = ACTIONS[action];
  if (!a) return { ok: false, reason: 'unknown_action' };
  if (role !== 'admin' && !a.roles.includes(role)) return { ok: false, reason: 'role' };
  if (!a.from.includes(from)) return { ok: false, reason: 'wrong_status' };
  if (a.check) {
    const selfCheck = Boolean(assemblerId) && userId === assemblerId;
    if (selfCheck && separationRule && !SUPERVISORS.includes(role)) return { ok: false, reason: 'separation_rule' };
    return selfCheck ? { ok: true, to: a.to, selfCheck: true } : { ok: true, to: a.to };
  }
  return { ok: true, to: a.to };
}

// Statuses in which the assistant may still change pallets.
export const EDITABLE = ['assembling', 'rejected'];
