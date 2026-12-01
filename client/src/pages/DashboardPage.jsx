import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  AreaChart,
  Area,
} from 'recharts';
import {
  Car,
  CalendarClock,
  Receipt,
  Wrench,
  AlertCircle,
  MessageSquare,
  Gift,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import api, { formatCurrency, formatDate } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import WorkflowTimeline from '../components/WorkflowTimeline';

function KpiCard({ label, value, subtext, icon: Icon, accent = 'text-amber-400' }) {
  return (
    <div className="card p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">{label}</p>
          <p className="text-2xl font-bold text-white mt-1.5">{value}</p>
          {subtext && <p className="text-xs text-slate-400 mt-1">{subtext}</p>}
        </div>
        <div className={`p-2.5 rounded-lg bg-slate-800/80 ${accent}`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { user, integrations } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState({});

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      setLoading(true);
      setError('');
      try {
        if (user.role === 'admin') {
          const [insightsRes, bookingsRes, estimatesRes] = await Promise.all([
            api.get('/insights/admin'),
            api.get('/bookings'),
            api.get('/estimates'),
          ]);
          if (active) {
            setData({
              insights: insightsRes.data,
              recentBookings: bookingsRes.data.bookings.slice(0, 5),
              pendingEstimates: estimatesRes.data.estimates.filter((e) => e.status === 'Pending Approval'),
            });
          }
        } else if (user.role === 'mechanic') {
          const jobsRes = await api.get('/job-cards');
          if (active) {
            setData({ jobCards: jobsRes.data.jobCards });
          }
        } else if (user.role === 'customer') {
          const [insightsRes, bookingsRes, estimatesRes, invoicesRes] = await Promise.all([
            api.get('/insights/customer'),
            api.get('/bookings'),
            api.get('/estimates'),
            api.get('/invoices'),
          ]);
          if (active) {
            setData({
              insights: insightsRes.data,
              bookings: bookingsRes.data.bookings,
              pendingEstimates: estimatesRes.data.estimates.filter((e) => e.status === 'Pending Approval'),
              unpaidInvoices: invoicesRes.data.invoices.filter((i) => i.balanceDue > 0),
            });
          }
        } else if (user.role === 'support') {
          const ticketsRes = await api.get('/support/tickets');
          if (active) {
            setData({ tickets: ticketsRes.data.tickets });
          }
        }
      } catch (err) {
        if (active) setError(err.response?.data?.message || 'Failed to load dashboard');
      } finally {
        if (active) setLoading(false);
      }
    }
    loadDashboard();
    return () => {
      active = false;
    };
  }, [user.role]);

  if (loading) {
    return <div className="text-sm text-slate-400 py-12 text-center">Loading dashboard...</div>;
  }

  if (error) {
    return (
      <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-4 text-sm text-red-300">
        {error}
      </div>
    );
  }

  if (user.role === 'admin') {
    const totals = data.insights?.totals || {};
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-white">Garage Operations Dashboard</h1>
            <p className="text-sm text-slate-400">Live overview of service workflow, revenue, and mechanics.</p>
          </div>
          <Link to="/bookings" className="btn-primary text-xs">
            Manage Bookings <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Total Revenue"
            value={formatCurrency(totals.totalRevenue)}
            subtext={`Collected: ${formatCurrency(totals.paidAmount)}`}
            icon={Receipt}
          />
          <KpiCard
            label="Pending Dues"
            value={formatCurrency(totals.pendingAmount)}
            subtext="Outstanding invoice balance"
            icon={AlertCircle}
            accent="text-orange-400"
          />
          <KpiCard
            label="Active Services"
            value={totals.pendingServices || 0}
            subtext={`Total Bookings: ${totals.totalBookings || 0}`}
            icon={Wrench}
            accent="text-sky-400"
          />
          <KpiCard
            label="Completed & Delivered"
            value={totals.completedServices || 0}
            subtext="Completed service visits"
            icon={CheckCircle2}
            accent="text-emerald-400"
          />
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          <div className="card p-5">
            <h2 className="text-sm font-semibold text-white mb-4">Monthly Revenue (Billed vs Collected)</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.insights?.monthlyRevenue || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', color: '#f8fafc' }}
                  />
                  <Bar dataKey="billed" name="Billed (INR)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="collected" name="Collected (INR)" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card p-5">
            <h2 className="text-sm font-semibold text-white mb-4">Popular Services</h2>
            {data.insights?.popularServices?.length ? (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.insights.popularServices} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis type="number" stroke="#94a3b8" fontSize={12} allowDecimals={false} />
                    <YAxis dataKey="name" type="category" stroke="#cbd5e1" fontSize={11} width={150} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', color: '#f8fafc' }}
                    />
                    <Bar dataKey="count" name="Bookings" fill="#38bdf8" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-sm text-slate-400 py-10 text-center">No service data yet.</p>
            )}
          </div>
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 card p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-white">Recent Bookings</h2>
              <Link to="/bookings" className="text-xs text-amber-400 hover:underline">
                View all
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-400 border-b border-slate-800">
                    <th className="pb-2">Ref</th>
                    <th className="pb-2">Customer & Vehicle</th>
                    <th className="pb-2">Date</th>
                    <th className="pb-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {(data.recentBookings || []).map((b) => (
                    <tr key={b._id}>
                      <td className="py-2.5 font-mono text-xs text-amber-300">{b.bookingNumber}</td>
                      <td className="py-2.5">
                        <div className="text-slate-200 font-medium">{b.customer?.name}</div>
                        <div className="text-xs text-slate-400">
                          {b.vehicle?.make} {b.vehicle?.model} ({b.vehicle?.registrationNumber})
                        </div>
                      </td>
                      <td className="py-2.5 text-xs text-slate-300">{formatDate(b.preferredDate)}</td>
                      <td className="py-2.5">
                        <StatusBadge status={b.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white">Mechanic Workload & Integrations</h2>
            <div className="space-y-2.5">
              {(data.insights?.mechanicWorkload || []).map((m) => (
                <div key={m._id} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
                  <div>
                    <p className="text-sm font-medium text-white">{m.name}</p>
                    <p className="text-xs text-slate-400">{m.specialization || 'General'}</p>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 rounded bg-slate-800 text-amber-300">
                    {m.activeJobs} Active
                  </span>
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-slate-800 text-xs space-y-1.5 text-slate-400">
              <p>
                SMTP Email:{' '}
                <span className={integrations.smtpConfigured ? 'text-emerald-400' : 'text-amber-400'}>
                  {integrations.smtpConfigured ? 'Configured' : 'Unconfigured (graceful fallback)'}
                </span>
              </p>
              <p>
                Razorpay:{' '}
                <span className={integrations.razorpayConfigured ? 'text-emerald-400' : 'text-amber-400'}>
                  {integrations.razorpayConfigured ? 'Configured' : 'Unconfigured (Cash/UPI active)'}
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (user.role === 'mechanic') {
    const jobs = data.jobCards || [];
    const activeJobs = jobs.filter((j) => !['Completed', 'Delivered', 'Cancelled'].includes(j.status));
    const inspectionCount = jobs.filter((j) => ['Checked In', 'Inspection'].includes(j.status)).length;
    const inProgressCount = jobs.filter((j) => j.status === 'In Progress').length;

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-white">Mechanic Workbench</h1>
            <p className="text-sm text-slate-400">Your assigned vehicles, digital inspections, and repair logs.</p>
          </div>
          <Link to="/job-cards" className="btn-primary text-xs">
            Open Assigned Jobs <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <KpiCard label="Total Assigned" value={jobs.length} icon={Wrench} />
          <KpiCard label="Needs Inspection" value={inspectionCount} icon={AlertCircle} accent="text-violet-400" />
          <KpiCard label="Repairs In Progress" value={inProgressCount} icon={CalendarClock} accent="text-emerald-400" />
        </div>

        <div className="card p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Active Assigned Job Cards</h2>
          {activeJobs.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">No active job cards assigned to you right now.</p>
          ) : (
            <div className="space-y-3">
              {activeJobs.map((job) => (
                <div
                  key={job._id}
                  className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs text-amber-400">{job.jobNumber}</span>
                      <StatusBadge status={job.status} />
                    </div>
                    <p className="font-semibold text-white mt-1">
                      {job.vehicle?.make} {job.vehicle?.model} ({job.vehicle?.registrationNumber})
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Customer: {job.customer?.name} • Odometer: {job.odometerReading?.toLocaleString('en-IN')} km
                    </p>
                  </div>
                  <Link to="/job-cards" className="btn-secondary text-xs">
                    Open Job Card
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (user.role === 'support') {
    const tickets = data.tickets || [];
    const openCount = tickets.filter((t) => t.status === 'Open').length;
    const progressCount = tickets.filter((t) => t.status === 'In Progress').length;
    const resolvedCount = tickets.filter((t) => ['Resolved', 'Closed'].includes(t.status)).length;

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-white">Customer Support Workspace</h1>
            <p className="text-sm text-slate-400">Manage customer inquiries, ticket priorities, and real-time chat.</p>
          </div>
          <Link to="/support" className="btn-primary text-xs">
            Open Tickets & Chat <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <KpiCard label="Open Tickets" value={openCount} icon={AlertCircle} accent="text-sky-400" />
          <KpiCard label="In Progress" value={progressCount} icon={MessageSquare} accent="text-amber-400" />
          <KpiCard label="Resolved / Closed" value={resolvedCount} icon={CheckCircle2} accent="text-emerald-400" />
        </div>

        <div className="card p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Active Support Queue</h2>
          <div className="space-y-2.5">
            {tickets.slice(0, 8).map((t) => (
              <div
                key={t._id}
                className="p-3.5 rounded-lg bg-slate-950/60 border border-slate-800 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-amber-400">{t.ticketNumber}</span>
                    <StatusBadge status={t.priority} />
                    <StatusBadge status={t.status} />
                  </div>
                  <p className="text-sm font-medium text-white mt-1">{t.subject}</p>
                  <p className="text-xs text-slate-400">
                    {t.customer?.name} • {t.category}
                  </p>
                </div>
                <Link to="/support" className="btn-secondary text-xs">
                  Respond
                </Link>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Customer Dashboard
  const bookings = data.bookings || [];
  const activeBooking = bookings.find((b) => !['Delivered', 'Cancelled'].includes(b.status));
  const pendingEstimates = data.pendingEstimates || [];
  const unpaidInvoices = data.unpaidInvoices || [];
  const reminders = data.insights?.reminders || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Welcome back, {user.name}</h1>
          <p className="text-sm text-slate-400">Track your vehicles, service progress, estimates, and rewards.</p>
        </div>
        <Link to="/bookings" className="btn-primary text-xs">
          Book New Service <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {(pendingEstimates.length > 0 || unpaidInvoices.length > 0) && (
        <div className="grid sm:grid-cols-2 gap-4">
          {pendingEstimates.length > 0 && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-amber-300">
                  {pendingEstimates.length} Estimate Awaiting Your Approval
                </p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Review proposed repairs and authorize work to proceed.
                </p>
              </div>
              <Link to="/job-cards" className="btn-primary text-xs shrink-0">
                Review
              </Link>
            </div>
          )}
          {unpaidInvoices.length > 0 && (
            <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-sky-300">
                  {unpaidInvoices.length} Invoice With Balance Due
                </p>
                <p className="text-xs text-slate-300 mt-0.5">
                  View invoice details and payment options.
                </p>
              </div>
              <Link to="/invoices" className="btn-secondary text-xs shrink-0">
                View Invoices
              </Link>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="My Vehicles"
          value={data.insights?.vehicleBreakdown?.length || 0}
          icon={Car}
        />
        <KpiCard
          label="Total Service Spend"
          value={formatCurrency(data.insights?.totalExpenditure || 0)}
          icon={Receipt}
          accent="text-sky-400"
        />
        <KpiCard
          label="Reward Points"
          value={user.loyaltyPoints || 0}
          subtext="Redeemable on eligible invoices"
          icon={Gift}
          accent="text-emerald-400"
        />
        <KpiCard
          label="Maintenance Reminders"
          value={reminders.length}
          subtext="Due or approaching soon"
          icon={CalendarClock}
          accent="text-orange-400"
        />
      </div>

      {activeBooking && (
        <div className="card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs text-slate-400">Live Service Tracker</p>
              <h2 className="text-base font-semibold text-white">
                {activeBooking.bookingNumber} — {activeBooking.vehicle?.make} {activeBooking.vehicle?.model} (
                {activeBooking.vehicle?.registrationNumber})
              </h2>
            </div>
            <StatusBadge status={activeBooking.status} />
          </div>
          <WorkflowTimeline currentStatus={activeBooking.status} />
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="card p-5">
          <h2 className="text-sm font-semibold text-white mb-4">Monthly Service Spending</h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.insights?.monthlySpending || []}>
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

        <div className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-white">Upcoming Maintenance Reminders</h2>
            <Link to="/insights" className="text-xs text-amber-400 hover:underline">
              All insights
            </Link>
          </div>
          {reminders.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">No upcoming maintenance reminders right now.</p>
          ) : (
            <div className="space-y-2.5">
              {reminders.map((r) => (
                <div key={r._id} className="p-3 rounded-lg bg-slate-950/60 border border-slate-800">
                  <p className="text-sm font-medium text-amber-300">
                    {r.vehicle?.make} {r.vehicle?.model} ({r.vehicle?.registrationNumber})
                  </p>
                  <p className="text-xs text-slate-300 mt-1">{r.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
