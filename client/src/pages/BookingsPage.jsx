import { useEffect, useState } from 'react';
import { Plus, CheckCircle, XCircle, Wrench, RefreshCw, AlertCircle, Search } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import api, { formatCurrency, formatDate } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';

function getTodayLocalDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toLocalDateInput(dateVal) {
  if (!dateVal) return getTodayLocalDateString();
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return getTodayLocalDateString();
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function BookingsPage() {
  const { user } = useAuth();
  const location = useLocation();
  const isAdmin = user?.role === 'admin';
  const isCustomer = user?.role === 'customer';
  const isSupport = user?.role === 'support';
  const canManageBookings = isAdmin || isCustomer;

  const [bookings, setBookings] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [services, setServices] = useState([]);
  const [mechanics, setMechanics] = useState([]);
  const [slots, setSlots] = useState([]);
  const [reschedSlots, setReschedSlots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  // New Booking Modal
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [bookError, setBookError] = useState('');
  const [bookForm, setBookForm] = useState({
    vehicleId: '',
    serviceIds: location.state?.preselectedServiceId ? [location.state.preselectedServiceId] : [],
    preferredDate: getTodayLocalDateString(),
    timeSlot: '',
    concernDescription: '',
  });

  // Check-in Modal (Admin)
  const [checkInBooking, setCheckInBooking] = useState(null);
  const [checkInError, setCheckInError] = useState('');
  const [checkInForm, setCheckInForm] = useState({ odometerReading: '', assignedMechanicId: '' });

  // Reschedule Modal
  const [reschedBooking, setReschedBooking] = useState(null);
  const [reschedError, setReschedError] = useState('');
  const [reschedForm, setReschedForm] = useState({ preferredDate: '', timeSlot: '', notes: '' });

  const loadData = async () => {
    setLoading(true);
    try {
      const bRes = await api.get('/bookings');
      setBookings(bRes.data.bookings || []);

      if (canManageBookings) {
        const reqs = [api.get('/vehicles'), api.get('/services')];
        if (isAdmin) reqs.push(api.get('/users/mechanics'));
        const [vRes, sRes, mRes] = await Promise.all(reqs);
        const vList = vRes.data.vehicles || [];
        setVehicles(vList);
        setServices(sRes.data.services || []);
        if (mRes) setMechanics(mRes.data.mechanics || []);
        if (vList.length > 0 && !bookForm.vehicleId) {
          setBookForm((prev) => ({ ...prev, vehicleId: vList[0]._id }));
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load bookings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (canManageBookings && location.state?.preselectedServiceId) {
      setBookError('');
      setBookModalOpen(true);
    }
  }, [location.state]);

  const fetchSlots = async (date) => {
    try {
      const res = await api.get(`/bookings/slots?date=${date}`);
      const fetchedSlots = res.data.slots || [];
      setSlots(fetchedSlots);
      setBookForm((prev) => {
        const stillValid = fetchedSlots.find((s) => s.slot === prev.timeSlot && s.available);
        if (stillValid) return prev;
        const firstAvail = fetchedSlots.find((s) => s.available);
        return { ...prev, timeSlot: firstAvail ? firstAvail.slot : '' };
      });
    } catch {
      setSlots([]);
    }
  };

  const fetchReschedSlots = async (date, currentBookingSlot) => {
    try {
      const res = await api.get(`/bookings/slots?date=${date}`);
      const fetchedSlots = res.data.slots || [];
      setReschedSlots(fetchedSlots);
      setReschedForm((prev) => {
        const chosen = prev.timeSlot || currentBookingSlot;
        const stillValid = fetchedSlots.find((s) => s.slot === chosen && s.available);
        if (stillValid) return { ...prev, timeSlot: stillValid.slot };
        const firstAvail = fetchedSlots.find((s) => s.available);
        return { ...prev, timeSlot: firstAvail ? firstAvail.slot : '' };
      });
    } catch {
      setReschedSlots([]);
    }
  };

  useEffect(() => {
    if (bookModalOpen && bookForm.preferredDate) {
      fetchSlots(bookForm.preferredDate);
    }
  }, [bookModalOpen, bookForm.preferredDate]);

  useEffect(() => {
    if (reschedBooking && reschedForm.preferredDate) {
      fetchReschedSlots(reschedForm.preferredDate, reschedBooking.timeSlot);
    }
  }, [reschedBooking, reschedForm.preferredDate]);

  const toggleService = (id) => {
    setBookForm((prev) => {
      const exists = prev.serviceIds.includes(id);
      return {
        ...prev,
        serviceIds: exists ? prev.serviceIds.filter((s) => s !== id) : [...prev.serviceIds, id],
      };
    });
  };

  const handleCreateBooking = async (e) => {
    e.preventDefault();
    setBookError('');
    try {
      await api.post('/bookings', bookForm);
      setBookModalOpen(false);
      setBookForm((prev) => ({ ...prev, serviceIds: [], concernDescription: '' }));
      await loadData();
    } catch (err) {
      setBookError(err.response?.data?.message || 'Could not create booking');
    }
  };

  const handleConfirm = async (id) => {
    await api.patch(`/bookings/${id}/confirm`);
    await loadData();
  };

  const handleCancel = async (id) => {
    const reason = window.prompt('Reason for cancelling this booking?', 'Schedule changed');
    if (reason === null) return;
    await api.patch(`/bookings/${id}/cancel`, { reason });
    await loadData();
  };

  const openCheckIn = (b) => {
    setCheckInError('');
    setCheckInBooking(b);
    setCheckInForm({
      odometerReading: b.vehicle?.odometerReading || 0,
      assignedMechanicId: mechanics[0]?._id || '',
    });
  };

  const handleCheckIn = async (e) => {
    e.preventDefault();
    setCheckInError('');
    try {
      await api.post(`/bookings/${checkInBooking._id}/check-in`, checkInForm);
      setCheckInBooking(null);
      await loadData();
    } catch (err) {
      setCheckInError(err.response?.data?.message || 'Check-in failed');
    }
  };

  const openReschedule = (b) => {
    setReschedError('');
    const initialDate = toLocalDateInput(b.preferredDate);
    const today = getTodayLocalDateString();
    setReschedBooking(b);
    setReschedForm({
      preferredDate: initialDate < today ? today : initialDate,
      timeSlot: b.timeSlot,
      notes: '',
    });
  };

  const handleReschedule = async (e) => {
    e.preventDefault();
    setReschedError('');
    if (!reschedForm.timeSlot) {
      setReschedError('No upcoming slots left for the selected date. Please pick another date.');
      return;
    }
    try {
      await api.patch(`/bookings/${reschedBooking._id}/reschedule`, reschedForm);
      setReschedBooking(null);
      await loadData();
    } catch (err) {
      setReschedError(err.response?.data?.message || 'Reschedule failed');
    }
  };

  const filteredBookings = bookings.filter((b) => {
    if (statusFilter !== 'All' && b.status !== statusFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      b.bookingNumber?.toLowerCase().includes(q) ||
      b.vehicle?.registrationNumber?.toLowerCase().includes(q) ||
      b.customer?.name?.toLowerCase().includes(q) ||
      b.customer?.email?.toLowerCase().includes(q)
    );
  });

  const todayStr = getTodayLocalDateString();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">
            {isSupport ? 'Bookings Lookup' : 'Service Bookings & Check-In'}
          </h1>
          <p className="text-sm text-slate-400">
            {isSupport
              ? 'Search customer bookings by Booking ID.'
              : 'Schedule appointments, check slot capacity, and check in vehicles to open job cards.'}
          </p>
        </div>
        {canManageBookings && (
          <button
            type="button"
            onClick={() => {
              setBookError('');
              setBookModalOpen(true);
            }}
            className="btn-primary text-xs"
          >
            <Plus className="w-4 h-4" /> Book Appointment
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Search by Booking ID"
            style={{ paddingLeft: '2.25rem' }}
            className="input-field text-xs py-2"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {['All', 'Booked', 'Confirmed', 'Checked In', 'Inspection', 'Awaiting Customer Approval', 'In Progress', 'Completed', 'Delivered', 'Cancelled'].map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg text-xs border transition ${statusFilter === st
                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                  : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
              >
                {st}
              </button>
            )
          )}
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-slate-400">Loading bookings...</p>
      ) : filteredBookings.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-400">
          No service bookings match this filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredBookings.map((b) => {
            const totalEst = b.services?.reduce((s, x) => s + (x.price || 0), 0) || 0;
            const showActions =
              (isAdmin && ['Booked', 'Confirmed'].includes(b.status)) ||
              (canManageBookings && ['Booked', 'Confirmed'].includes(b.status));

            return (
              <div key={b._id} className="card p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs font-bold text-amber-400">{b.bookingNumber}</span>
                      <StatusBadge status={b.status} />
                    </div>
                    <h3 className="text-base font-semibold text-white mt-1.5">
                      {b.vehicle?.make} {b.vehicle?.model} ({b.vehicle?.registrationNumber})
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {formatDate(b.preferredDate)} • {b.timeSlot}
                      {(isAdmin || isSupport) && b.customer && ` • Customer: ${b.customer.name} (${b.customer.phone || b.customer.email})`}
                      {b.assignedMechanic && ` • Mechanic: ${b.assignedMechanic.name}`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-400">Base Service Estimate</p>
                    <p className="text-base font-bold text-white">{formatCurrency(totalEst)}</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {b.services?.map((s, idx) => (
                    <span
                      key={idx}
                      className="text-xs px-2.5 py-1 rounded bg-slate-950 border border-slate-800 text-slate-200"
                    >
                      {s.name} ({formatCurrency(s.price)})
                    </span>
                  ))}
                </div>

                {b.concernDescription && (
                  <p className="text-xs text-slate-300 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800">
                    <span className="text-slate-400 font-medium">Concern: </span>
                    {b.concernDescription}
                  </p>
                )}

                {showActions && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800/70">
                    {isAdmin && b.status === 'Booked' && (
                      <button type="button" onClick={() => handleConfirm(b._id)} className="btn-secondary text-xs">
                        <CheckCircle className="w-3.5 h-3.5 text-emerald-400" /> Confirm Booking
                      </button>
                    )}
                    {isAdmin && ['Booked', 'Confirmed'].includes(b.status) && (
                      <button type="button" onClick={() => openCheckIn(b)} className="btn-primary text-xs">
                        <Wrench className="w-3.5 h-3.5" /> Check In & Create Job Card
                      </button>
                    )}
                    {canManageBookings && ['Booked', 'Confirmed'].includes(b.status) && (
                      <>
                        <button type="button" onClick={() => openReschedule(b)} className="btn-secondary text-xs">
                          <RefreshCw className="w-3.5 h-3.5" /> Reschedule
                        </button>
                        <button type="button" onClick={() => handleCancel(b._id)} className="btn-danger text-xs">
                          <XCircle className="w-3.5 h-3.5" /> Cancel
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create Booking Modal */}
      {canManageBookings && (
        <Modal
          open={bookModalOpen}
          onClose={() => setBookModalOpen(false)}
          title="Book Service Appointment"
        >
          <form onSubmit={handleCreateBooking} className="space-y-4">
            {bookError && (
              <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                <span>{bookError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Select Vehicle</label>
              {vehicles.length === 0 ? (
                <p className="text-xs text-amber-300">
                  Please register a vehicle first in "My Vehicles & Passport".
                </p>
              ) : (
                <select
                  required
                  className="input-field"
                  value={bookForm.vehicleId}
                  onChange={(e) => setBookForm({ ...bookForm, vehicleId: e.target.value })}
                >
                  <option value="">Choose vehicle...</option>
                  {vehicles.map((v) => (
                    <option key={v._id} value={v._id}>
                      {v.registrationNumber} — {v.make} {v.model} ({v.year})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Select Services</label>
              <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                {services.map((s) => {
                  const selected = bookForm.serviceIds.includes(s._id);
                  return (
                    <label
                      key={s._id}
                      className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer text-xs transition ${selected
                        ? 'bg-amber-500/15 border-amber-500/40 text-white'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300'
                        }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => toggleService(s._id)}
                          className="rounded border-slate-700 bg-slate-900 text-amber-500"
                        />
                        <span className="font-medium">{s.name}</span>
                      </div>
                      <span className="font-semibold text-amber-400">{formatCurrency(s.price)}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Preferred Date</label>
                <input
                  type="date"
                  required
                  min={todayStr}
                  className="input-field"
                  value={bookForm.preferredDate}
                  onChange={(e) => setBookForm({ ...bookForm, preferredDate: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Available Time Slot</label>
                <select
                  required
                  className="input-field"
                  value={bookForm.timeSlot}
                  onChange={(e) => setBookForm({ ...bookForm, timeSlot: e.target.value })}
                >
                  <option value="">
                    {slots.some((s) => s.available) ? 'Select slot...' : 'No slots left today'}
                  </option>
                  {slots.map((s) => (
                    <option key={s.slot} value={s.slot} disabled={!s.available}>
                      {s.slot}{' '}
                      {s.isPast
                        ? '— PASSED'
                        : `(${s.bookedCount}/${s.maxCapacity} booked)${!s.available ? ' — FULL' : ''}`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Describe Symptoms / Concern</label>
              <textarea
                rows={2}
                className="input-field"
                placeholder="Any noises, warning lights, or special requests..."
                value={bookForm.concernDescription}
                onChange={(e) => setBookForm({ ...bookForm, concernDescription: e.target.value })}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setBookModalOpen(false)} className="btn-secondary">
                Cancel
              </button>
              <button
                type="submit"
                disabled={!bookForm.vehicleId || bookForm.serviceIds.length === 0 || !bookForm.timeSlot}
                className="btn-primary"
              >
                Confirm Booking
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Admin Check-In Modal */}
      {isAdmin && (
        <Modal
          open={Boolean(checkInBooking)}
          onClose={() => setCheckInBooking(null)}
          title={`Vehicle Check-In (${checkInBooking?.bookingNumber || ''})`}
        >
          <form onSubmit={handleCheckIn} className="space-y-4">
            {checkInError && (
              <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                <span>{checkInError}</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Current Odometer Reading (km)</label>
              <input
                type="number"
                required
                min={0}
                className="input-field"
                value={checkInForm.odometerReading}
                onChange={(e) => setCheckInForm({ ...checkInForm, odometerReading: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Assign Mechanic</label>
              <select
                className="input-field"
                value={checkInForm.assignedMechanicId}
                onChange={(e) => setCheckInForm({ ...checkInForm, assignedMechanicId: e.target.value })}
              >
                <option value="">Assign later</option>
                {mechanics.map((m) => (
                  <option key={m._id} value={m._id}>
                    {m.name} ({m.specialization || 'General'}) — {m.activeJobs} active jobs
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCheckInBooking(null)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Check In & Open Job Card
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Reschedule Modal */}
      {canManageBookings && (
        <Modal
          open={Boolean(reschedBooking)}
          onClose={() => setReschedBooking(null)}
          title={`Reschedule ${reschedBooking?.bookingNumber || ''}`}
        >
          <form onSubmit={handleReschedule} className="space-y-4">
            {reschedError && (
              <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
                <span>{reschedError}</span>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">New Date</label>
                <input
                  type="date"
                  required
                  min={todayStr}
                  className="input-field"
                  value={reschedForm.preferredDate}
                  onChange={(e) => setReschedForm({ ...reschedForm, preferredDate: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Time Slot</label>
                <select
                  required
                  className="input-field"
                  value={reschedForm.timeSlot}
                  onChange={(e) => setReschedForm({ ...reschedForm, timeSlot: e.target.value })}
                >
                  <option value="">
                    {reschedSlots.some((s) => s.available) ? 'Select slot...' : 'No slots left today'}
                  </option>
                  {reschedSlots.map((s) => (
                    <option key={s.slot} value={s.slot} disabled={!s.available}>
                      {s.slot}{' '}
                      {s.isPast
                        ? '— PASSED'
                        : `(${s.bookedCount}/${s.maxCapacity} booked)${!s.available ? ' — FULL' : ''}`}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Reschedule Notes</label>
              <input
                type="text"
                className="input-field"
                value={reschedForm.notes}
                onChange={(e) => setReschedForm({ ...reschedForm, notes: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReschedBooking(null)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={!reschedForm.timeSlot} className="btn-primary">
                Save Schedule
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}