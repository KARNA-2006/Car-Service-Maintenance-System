import { useEffect, useState } from 'react';
import { BellRing, Play, Check, AlertTriangle, TrendingUp } from 'lucide-react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import api, { formatCurrency, formatDate } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';

export default function InsightsRemindersPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [insights, setInsights] = useState(null);
  const [reminders, setReminders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [insRes, remRes] = await Promise.all([
        api.get(isAdmin ? '/insights/admin' : '/insights/customer'),
        api.get('/insights/reminders'),
      ]);
      setInsights(insRes.data);
      setReminders(remRes.data.reminders);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load insights');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [isAdmin]);

  const handleTriggerReminders = async () => {
    setError('');
    try {
      const res = await api.post('/insights/reminders/trigger', { sendEmails: true });
      const s = res.data.summary;
      setMessage(
        `Checked ${s.checkedVehicles} vehicles: ${s.remindersCreated} new reminder(s) created, ${s.emailsSent} email(s) sent, ${s.duplicatesPrevented} duplicate(s) prevented.`
      );
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Reminder trigger failed');
    }
  };

  const handleDismiss = async (id) => {
    await api.patch(`/insights/reminders/${id}/dismiss`);
    await loadData();
  };

  if (loading) {
    return <p className="text-sm text-slate-400">Loading insights and reminders...</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">
            {isAdmin ? 'Garage Analytics & Maintenance Schedules' : 'Maintenance & Expense Insights'}
          </h1>
          <p className="text-sm text-slate-400">
            {isAdmin
              ? 'Revenue insights, service popularity, and automated maintenance reminder triggers.'
              : 'Vehicle-level service spending, upcoming maintenance intervals, and recurring issues.'}
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={handleTriggerReminders} className="btn-primary text-xs">
            <Play className="w-3.5 h-3.5" /> Run Maintenance Reminder Check
          </button>
        )}
      </div>

      {message && (
        <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3 text-sm text-emerald-300">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {!isAdmin && insights && (
        <>
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="card p-5">
              <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-amber-400" /> Monthly Spending Trend
              </h2>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={insights.monthlySpending}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} />
                    <YAxis stroke="#94a3b8" fontSize={12} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', color: '#f8fafc' }}
                    />
                    <Area type="monotone" dataKey="spent" name="Spent (INR)" stroke="#f59e0b" fill="#f59e0b33" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Per-Vehicle Maintenance Status</h2>
              {insights.vehicleBreakdown.map((v) => (
                <div key={v.vehicleId} className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">
                      {v.label} ({v.registrationNumber})
                    </span>
                    <span className="text-sm font-bold text-amber-400">{formatCurrency(v.totalSpent)}</span>
                  </div>
                  <p className="text-xs text-slate-400">
                    Last Service: {formatDate(v.lastServiceDate)} at{' '}
                    {v.lastServiceOdometer ? `${v.lastServiceOdometer.toLocaleString('en-IN')} km` : 'N/A'} •
                    Next Recommended: {formatDate(v.recommendedNextDate)} or{' '}
                    {v.recommendedNextOdometer.toLocaleString('en-IN')} km
                  </p>
                  <p className={`text-xs ${v.isDueSoon ? 'text-orange-300 font-medium' : 'text-emerald-400'}`}>
                    {v.dueMessage}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="card p-5">
              <h2 className="text-sm font-semibold text-white mb-3">Recurring Inspection Findings</h2>
              {insights.recurringIssues.length === 0 ? (
                <p className="text-xs text-slate-400">No recurring inspection warnings recorded.</p>
              ) : (
                <div className="space-y-2.5">
                  {insights.recurringIssues.map((iss) => (
                    <div
                      key={iss.key}
                      className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                          {iss.vehicle} — {iss.component}
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5">{iss.latestNote || 'Flagged during inspection'}</p>
                      </div>
                      <StatusBadge status={iss.latestStatus} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card p-5">
              <h2 className="text-sm font-semibold text-white mb-3">Recommended Upcoming Service Checklist</h2>
              <ul className="space-y-2 text-xs text-slate-300">
                {insights.upcomingChecklist.map((item) => (
                  <li key={item} className="flex items-center gap-2 p-2 rounded-lg bg-slate-950/60 border border-slate-800">
                    <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}

      {isAdmin && insights && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="card p-5">
            <h2 className="text-sm font-semibold text-white mb-4">Revenue & Collections</h2>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={insights.monthlyRevenue}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', color: '#f8fafc' }}
                  />
                  <Bar dataKey="billed" name="Billed (INR)" fill="#f59e0b" />
                  <Bar dataKey="collected" name="Collected (INR)" fill="#10b981" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card p-5">
            <h2 className="text-sm font-semibold text-white mb-4">Mechanic Workload Overview</h2>
            <div className="space-y-2.5">
              {insights.mechanicWorkload.map((m) => (
                <div
                  key={m._id}
                  className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-between"
                >
                  <div>
                    <p className="text-sm font-medium text-white">{m.name}</p>
                    <p className="text-xs text-slate-400">{m.specialization}</p>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-800 text-amber-300">
                    {m.activeJobs} Active Jobs
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Scheduled Maintenance Reminders */}
      <div className="card p-5">
        <h2 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
          <BellRing className="w-4 h-4 text-amber-400" /> Maintenance Reminders ({reminders.length})
        </h2>
        {reminders.length === 0 ? (
          <p className="text-sm text-slate-400">No reminders logged yet.</p>
        ) : (
          <div className="space-y-2.5">
            {reminders.map((r) => (
              <div
                key={r._id}
                className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white">
                      {r.vehicle?.make} {r.vehicle?.model} ({r.vehicle?.registrationNumber})
                    </span>
                    <StatusBadge status={r.status} />
                    {r.emailSent && (
                      <span className="text-[11px] text-emerald-400">Email Sent</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-300 mt-1">{r.message}</p>
                  {isAdmin && r.customer && (
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Customer: {r.customer.name} ({r.customer.email})
                    </p>
                  )}
                </div>
                {['Pending', 'Sent'].includes(r.status) && (
                  <button
                    type="button"
                    onClick={() => handleDismiss(r._id)}
                    className="btn-secondary text-xs"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
