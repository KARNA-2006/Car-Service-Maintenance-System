const ALLOWED_TRANSITIONS = {
  Booked: ['Confirmed', 'Cancelled'],
  Confirmed: ['Checked In', 'Cancelled'],
  'Checked In': ['Inspection', 'Cancelled'],
  Inspection: ['Awaiting Customer Approval'],
  'Awaiting Customer Approval': ['In Progress', 'Inspection', 'Cancelled'],
  'In Progress': ['Quality Check', 'Awaiting Customer Approval'],
  'Quality Check': ['Completed', 'In Progress'],
  Completed: ['Delivered'],
  Delivered: [],
  Cancelled: [],
};

const MECHANIC_ALLOWED_TARGETS = ['Inspection', 'Awaiting Customer Approval', 'Quality Check'];

function canTransitionStatus(currentStatus, nextStatus, userRole) {
  const allowedNext = ALLOWED_TRANSITIONS[currentStatus] || [];
  if (!allowedNext.includes(nextStatus)) {
    return {
      allowed: false,
      reason: `Cannot transition workflow from "${currentStatus}" to "${nextStatus}"`,
    };
  }

  if (userRole === 'admin') {
    return { allowed: true };
  }

  if (userRole === 'mechanic') {
    if (!MECHANIC_ALLOWED_TARGETS.includes(nextStatus)) {
      return {
        allowed: false,
        reason: `Mechanics cannot move job status to "${nextStatus}"`,
      };
    }
    return { allowed: true };
  }

  return {
    allowed: false,
    reason: 'Insufficient permissions to change workflow status',
  };
}

module.exports = {
  ALLOWED_TRANSITIONS,
  canTransitionStatus,
};
