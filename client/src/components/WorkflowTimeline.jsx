import { Check } from 'lucide-react';

const STAGES = [
  'Booked',
  'Confirmed',
  'Checked In',
  'Inspection',
  'Awaiting Customer Approval',
  'In Progress',
  'Quality Check',
  'Completed',
  'Delivered',
];

export default function WorkflowTimeline({ currentStatus }) {
  if (currentStatus === 'Cancelled') {
    return (
      <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-2.5 text-xs text-red-300 font-medium">
        Workflow Cancelled
      </div>
    );
  }

  const currentIndex = STAGES.indexOf(currentStatus);

  return (
    <div className="w-full py-2">
      <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-y-4 gap-x-1">
        {STAGES.map((stage, idx) => {
          const isCompleted = currentIndex > idx || currentStatus === 'Delivered';
          const isCurrent = currentIndex === idx && currentStatus !== 'Delivered';

          return (
            <div key={stage} className="relative flex flex-col items-center text-center">
              {/* Connector line on desktop */}
              {idx < STAGES.length - 1 && (
                <div
                  className={`hidden lg:block absolute top-3.5 left-1/2 w-full h-0.5 ${isCompleted ? 'bg-emerald-500' : 'bg-slate-800'
                    }`}
                />
              )}

              {/* Step Circle */}
              <div
                className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition ${isCompleted
                    ? 'bg-emerald-500 text-slate-950'
                    : isCurrent
                      ? 'bg-amber-500 text-slate-950 ring-4 ring-amber-500/20'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
              >
                {isCompleted ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : idx + 1}
              </div>

              {/* Label */}
              <span
                className={`mt-1.5 text-[11px] leading-tight px-0.5 ${isCompleted
                    ? 'text-emerald-400 font-medium'
                    : isCurrent
                      ? 'text-amber-400 font-semibold'
                      : 'text-slate-400'
                  }`}
              >
                {stage}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}