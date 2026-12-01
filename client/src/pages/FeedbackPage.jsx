import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Star } from 'lucide-react';
import api, { formatDate } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function FeedbackPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const isCustomer = user?.role === 'customer';
  const isSupport = user?.role === 'support';

  // Only show Support Feedback when explicitly redirected from a just-closed ticket
  const [supportTicketContext, setSupportTicketContext] = useState(() =>
    location.state?.fromSupportTicket && location.state?.ticketId
      ? {
        ticketId: location.state.ticketId,
        ticketNumber: location.state.ticketNumber || '',
      }
      : null
  );

  const [feedbacks, setFeedbacks] = useState([]);
  const [stats, setStats] = useState({ totalReviews: 0, averageRating: 0 });
  const [eligibleBookings, setEligibleBookings] = useState([]);
  const [submitted, setSubmitted] = useState(false);
  const [form, setForm] = useState({
    bookingId: '',
    rating: 5,
    serviceQuality: 'Excellent',
    review: '',
  });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Clear router location.state immediately so a page refresh returns to normal Service Feedback mode
  useEffect(() => {
    if (location.state?.fromSupportTicket) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  const loadData = async () => {
    try {
      const reqs = [api.get('/feedback')];
      if (isCustomer) {
        reqs.push(api.get('/bookings'));
      }
      const [fbRes, bRes] = await Promise.all(reqs);

      const fbList = fbRes.data.feedbacks || [];
      setFeedbacks(fbList);
      setStats(fbRes.data.stats || { totalReviews: 0, averageRating: 0 });

      if (isCustomer) {
        // Hide support ticket form if this ticket already has feedback recorded
        if (supportTicketContext?.ticketId) {
          const alreadyReviewedTicket = fbList.some(
            (f) => String(f.supportTicket?._id || f.supportTicket) === String(supportTicketContext.ticketId)
          );
          if (alreadyReviewedTicket) {
            setSupportTicketContext(null);
          }
        }

        const reviewedBookingIds = new Set(
          fbList.filter((f) => f.booking).map((f) => String(f.booking?._id || f.booking))
        );

        const eligibleB = (bRes?.data?.bookings || []).filter(
          (b) => ['Completed', 'Delivered'].includes(b.status) && !reviewedBookingIds.has(String(b._id))
        );

        setEligibleBookings(eligibleB);
        setForm((prev) => ({
          ...prev,
          bookingId: eligibleB[0]?._id || '',
        }));
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load feedback');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const isSupportMode = Boolean(supportTicketContext?.ticketId);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const payload = isSupportMode
        ? {
          feedbackType: 'support',
          ticketId: supportTicketContext.ticketId,
          rating: form.rating,
          serviceQuality: form.serviceQuality,
          review: form.review,
        }
        : {
          feedbackType: 'service',
          bookingId: form.bookingId,
          rating: form.rating,
          serviceQuality: form.serviceQuality,
          review: form.review,
        };

      await api.post('/feedback', payload);
      setSubmitted(true);
      setSupportTicketContext(null);
      setMessage('Thank you! Your feedback has been recorded.');
      setForm({
        bookingId: '',
        rating: 5,
        serviceQuality: 'Excellent',
        review: '',
      });
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit feedback');
    }
  };

  const showForm = isCustomer && !submitted && (isSupportMode || eligibleBookings.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">
            {isSupport ? 'Support Experience Feedback & Ratings' : 'Service Feedback & Ratings'}
          </h1>
          <p className="text-sm text-slate-400">
            {isSupport
              ? 'Customer satisfaction ratings for closed support tickets.'
              : 'Verified customer ratings and service quality reviews after completion.'}
          </p>
        </div>
        <div className="card px-4 py-2.5 flex items-center gap-3">
          <Star className="w-5 h-5 text-amber-400 fill-amber-400" />
          <div>
            <p className="text-sm font-bold text-white">{stats.averageRating} / 5.0</p>
            <p className="text-[11px] text-slate-400">{stats.totalReviews} Verified Review(s)</p>
          </div>
        </div>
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

      {showForm && (
        <form onSubmit={handleSubmit} className="card p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">
            {isSupportMode
              ? 'Submit Feedback for Support Ticket'
              : 'Submit Review for Completed Service'}
          </h2>

          <div className="grid sm:grid-cols-3 gap-3">
            {isSupportMode ? (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Closed Support Ticket</label>
                <input
                  type="text"
                  readOnly
                  className="input-field bg-slate-950/70 text-amber-400 font-mono"
                  value={supportTicketContext.ticketNumber || supportTicketContext.ticketId}
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Completed Service Visit</label>
                <select
                  required
                  className="input-field"
                  value={form.bookingId}
                  onChange={(e) => setForm({ ...form, bookingId: e.target.value })}
                >
                  {eligibleBookings.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.bookingNumber} — {b.vehicle?.registrationNumber}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Rating (1 to 5)</label>
              <select
                className="input-field"
                value={form.rating}
                onChange={(e) => setForm({ ...form, rating: Number(e.target.value) })}
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>
                    {n} Star{n > 1 ? 's' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {isSupportMode ? 'Support Experience' : 'Service Quality'}
              </label>
              <select
                className="input-field"
                value={form.serviceQuality}
                onChange={(e) => setForm({ ...form, serviceQuality: e.target.value })}
              >
                {['Excellent', 'Good', 'Average', 'Needs Improvement'].map((q) => (
                  <option key={q} value={q}>
                    {q}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Written Review</label>
            <textarea
              rows={3}
              required
              minLength={5}
              className="input-field"
              placeholder={
                isSupportMode
                  ? 'Share your experience with our customer support team...'
                  : 'Share your experience with our mechanics and service quality...'
              }
              value={form.review}
              onChange={(e) => setForm({ ...form, review: e.target.value })}
            />
          </div>
          <button type="submit" className="btn-primary text-xs">
            Submit Feedback
          </button>
        </form>
      )}

      <div className="space-y-3">
        {feedbacks.length === 0 ? (
          <div className="card p-8 text-center text-sm text-slate-400">No reviews submitted yet.</div>
        ) : (
          feedbacks.map((fb) => (
            <div key={fb._id} className="card p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-white">
                      {fb.customer?.name}
                      {fb.vehicle
                        ? ` — ${fb.vehicle.make} ${fb.vehicle.model} (${fb.vehicle.registrationNumber})`
                        : ''}
                    </p>
                    {isCustomer && (
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded font-medium ${fb.feedbackType === 'support'
                            ? 'bg-indigo-500/20 text-indigo-300'
                            : 'bg-amber-500/20 text-amber-300'
                          }`}
                      >
                        {fb.feedbackType === 'support' ? 'Support' : 'Service'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">
                    {fb.feedbackType === 'support' && fb.supportTicket
                      ? `Ticket: ${fb.supportTicket.ticketNumber} (${fb.supportTicket.subject})`
                      : fb.booking
                        ? `Booking: ${fb.booking.bookingNumber}`
                        : ''}{' '}
                    • {formatDate(fb.createdAt)} • Quality: {fb.serviceQuality}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={`w-4 h-4 ${i < fb.rating ? 'text-amber-400 fill-amber-400' : 'text-slate-700'
                        }`}
                    />
                  ))}
                </div>
              </div>
              <p className="text-sm text-slate-200">{fb.review}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}