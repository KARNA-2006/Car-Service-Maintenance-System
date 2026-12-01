const STATUS_STYLES = {
  Booked: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  Confirmed: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  'Checked In': 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  Inspection: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  'Awaiting Customer Approval': 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  'In Progress': 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  'Quality Check': 'bg-teal-500/15 text-teal-300 border-teal-500/30',
  Completed: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Delivered: 'bg-green-500/15 text-green-300 border-green-500/30',
  Cancelled: 'bg-red-500/15 text-red-300 border-red-500/30',

  // Estimates / Payments / Tickets / Inspection
  'Pending Approval': 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Approved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Rejected: 'bg-red-500/15 text-red-300 border-red-500/30',
  Superseded: 'bg-slate-600/20 text-slate-400 border-slate-600/30',
  Pending: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  'Partially Paid': 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  Paid: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Failed: 'bg-red-500/15 text-red-300 border-red-500/30',
  Refunded: 'bg-purple-500/15 text-purple-300 border-purple-500/30',

  Good: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  'Needs Attention': 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Critical: 'bg-red-500/15 text-red-300 border-red-500/30',
  'Not Checked': 'bg-slate-700/40 text-slate-400 border-slate-600/40',

  Open: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  Resolved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Closed: 'bg-slate-700/50 text-slate-400 border-slate-600/40',
  Low: 'bg-slate-700/50 text-slate-300 border-slate-600/40',
  Medium: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  High: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  Urgent: 'bg-red-500/15 text-red-300 border-red-500/30',
};

export default function StatusBadge({ status }) {
  const style = STATUS_STYLES[status] || 'bg-slate-700/40 text-slate-300 border-slate-600/40';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${style}`}
    >
      {status}
    </span>
  );
}
