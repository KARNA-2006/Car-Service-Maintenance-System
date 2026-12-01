import { useEffect, useState } from 'react';
import { Car, Plus, Edit2, FileText, Gauge, ShieldCheck, Calendar } from 'lucide-react';
import api, { formatCurrency, formatDate } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';

const EMPTY_VEHICLE = {
  registrationNumber: '',
  make: '',
  model: '',
  variant: '',
  year: new Date().getFullYear(),
  fuelType: 'Petrol',
  odometerReading: 0,
  vin: '',
  color: '',
  nextServiceIntervalDays: 180,
  nextServiceIntervalKm: 10000,
};

export default function VehiclesPage() {
  const { user } = useAuth();
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_VEHICLE);
  const [error, setError] = useState('');

  // Maintenance Passport Drawer/Modal
  const [passportOpen, setPassportOpen] = useState(false);
  const [passportData, setPassportData] = useState(null);
  const [passportLoading, setPassportLoading] = useState(false);

  // Manual maintenance record form (Admin/Mechanic)
  const [manualRecord, setManualRecord] = useState({
    serviceType: '',
    odometerReading: '',
    repairNotes: '',
    totalCost: 0,
  });

  const loadVehicles = async () => {
    setLoading(true);
    try {
      const res = await api.get('/vehicles');
      setVehicles(res.data.vehicles);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load vehicles');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVehicles();
  }, []);

  const openAddVehicle = () => {
    setEditing(null);
    setForm(EMPTY_VEHICLE);
    setError('');
    setModalOpen(true);
  };

  const openEditVehicle = (v) => {
    setEditing(v);
    setForm({
      registrationNumber: v.registrationNumber,
      make: v.make,
      model: v.model,
      variant: v.variant || '',
      year: v.year,
      fuelType: v.fuelType,
      odometerReading: v.odometerReading,
      vin: v.vin || '',
      color: v.color || '',
      nextServiceIntervalDays: v.nextServiceIntervalDays || 180,
      nextServiceIntervalKm: v.nextServiceIntervalKm || 10000,
    });
    setError('');
    setModalOpen(true);
  };

  const handleSaveVehicle = async (e) => {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        await api.put(`/vehicles/${editing._id}`, form);
      } else {
        await api.post('/vehicles', form);
      }
      setModalOpen(false);
      await loadVehicles();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save vehicle');
    }
  };

  const openPassport = async (vehicleId) => {
    setPassportOpen(true);
    setPassportLoading(true);
    try {
      const res = await api.get(`/vehicles/${vehicleId}/passport`);
      setPassportData(res.data);
      setManualRecord({
        serviceType: '',
        odometerReading: res.data.vehicle.odometerReading,
        repairNotes: '',
        totalCost: 0,
      });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load maintenance passport');
    } finally {
      setPassportLoading(false);
    }
  };

  const handleAddRecord = async (e) => {
    e.preventDefault();
    if (!passportData?.vehicle) return;
    try {
      await api.post(`/vehicles/${passportData.vehicle._id}/passport/records`, manualRecord);
      await openPassport(passportData.vehicle._id);
      await loadVehicles();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add record');
    }
  };

  const canCreateEdit = user.role === 'customer' || user.role === 'admin';
  const canAddPassportRecord = user.role === 'admin' || user.role === 'mechanic';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Vehicles & Digital Maintenance Passport</h1>
          <p className="text-sm text-slate-400">
            Manage registered vehicles and inspect full verified service history timelines.
          </p>
        </div>
        {canCreateEdit && (
          <button type="button" onClick={openAddVehicle} className="btn-primary text-xs">
            <Plus className="w-4 h-4" /> Register Vehicle
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-400">Loading vehicles...</p>
      ) : vehicles.length === 0 ? (
        <div className="card p-10 text-center space-y-3">
          <Car className="w-10 h-10 text-slate-600 mx-auto" />
          <p className="text-sm text-slate-400">No vehicles found.</p>
          {canCreateEdit && (
            <button type="button" onClick={openAddVehicle} className="btn-primary text-xs mx-auto">
              Add Your First Vehicle
            </button>
          )}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {vehicles.map((v) => (
            <div key={v._id} className="card p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold px-2.5 py-1 rounded bg-slate-800 text-amber-400 border border-slate-700">
                    {v.registrationNumber}
                  </span>
                  <span className="text-xs text-slate-400">
                    {v.year} • {v.fuelType}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-white mt-3">
                  {v.make} {v.model} {v.variant}
                </h3>
                {user.role !== 'customer' && v.owner && (
                  <p className="text-xs text-slate-400 mt-1">Owner: {v.owner.name}</p>
                )}

                <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
                    <span className="text-slate-400 flex items-center gap-1">
                      <Gauge className="w-3.5 h-3.5" /> Odometer
                    </span>
                    <p className="text-slate-100 font-semibold mt-1">
                      {v.odometerReading?.toLocaleString('en-IN')} km
                    </p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
                    <span className="text-slate-400 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" /> Last Service
                    </span>
                    <p className="text-slate-100 font-semibold mt-1">{formatDate(v.lastServiceDate)}</p>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-slate-800 flex gap-2">
                <button
                  type="button"
                  onClick={() => openPassport(v._id)}
                  className="btn-primary text-xs flex-1"
                >
                  <FileText className="w-3.5 h-3.5" /> Maintenance Passport
                </button>
                {canCreateEdit && (
                  <button
                    type="button"
                    onClick={() => openEditVehicle(v)}
                    className="btn-secondary text-xs"
                    title="Edit vehicle"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add/Edit Vehicle Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.registrationNumber}` : 'Register Vehicle'}
      >
        <form onSubmit={handleSaveVehicle} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Registration Number</label>
              <input
                type="text"
                required
                className="input-field uppercase"
                placeholder="DL01AB1234"
                value={form.registrationNumber}
                onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Fuel Type</label>
              <select
                className="input-field"
                value={form.fuelType}
                onChange={(e) => setForm({ ...form, fuelType: e.target.value })}
              >
                {['Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid'].map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Make</label>
              <input
                type="text"
                required
                className="input-field"
                placeholder="Hyundai"
                value={form.make}
                onChange={(e) => setForm({ ...form, make: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Model</label>
              <input
                type="text"
                required
                className="input-field"
                placeholder="Creta"
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Variant</label>
              <input
                type="text"
                className="input-field"
                placeholder="SX(O)"
                value={form.variant}
                onChange={(e) => setForm({ ...form, variant: e.target.value })}
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Year</label>
              <input
                type="number"
                required
                min={1980}
                max={2035}
                className="input-field"
                value={form.year}
                onChange={(e) => setForm({ ...form, year: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Odometer (km)</label>
              <input
                type="number"
                required
                min={0}
                className="input-field"
                value={form.odometerReading}
                onChange={(e) => setForm({ ...form, odometerReading: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Color</label>
              <input
                type="text"
                className="input-field"
                value={form.color}
                onChange={(e) => setForm({ ...form, color: e.target.value })}
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">VIN / Chassis (optional)</label>
              <input
                type="text"
                className="input-field uppercase"
                value={form.vin}
                onChange={(e) => setForm({ ...form, vin: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Interval (Days)</label>
              <input
                type="number"
                min={30}
                className="input-field"
                value={form.nextServiceIntervalDays}
                onChange={(e) => setForm({ ...form, nextServiceIntervalDays: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Interval (km)</label>
              <input
                type="number"
                min={1000}
                className="input-field"
                value={form.nextServiceIntervalKm}
                onChange={(e) => setForm({ ...form, nextServiceIntervalKm: e.target.value })}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              {editing ? 'Update Vehicle' : 'Register Vehicle'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Digital Vehicle Maintenance Passport Modal */}
      <Modal
        open={passportOpen}
        onClose={() => setPassportOpen(false)}
        title="Digital Vehicle Maintenance Passport"
        maxWidth="max-w-3xl"
      >
        {passportLoading ? (
          <p className="text-sm text-slate-400 py-6 text-center">Loading passport timeline...</p>
        ) : passportData ? (
          <div className="space-y-6">
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-400" />
                  <h4 className="text-base font-bold text-white">
                    {passportData.vehicle.make} {passportData.vehicle.model} ({passportData.vehicle.year})
                  </h4>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Reg: <span className="text-amber-400 font-mono">{passportData.vehicle.registrationNumber}</span>{' '}
                  • Fuel: {passportData.vehicle.fuelType} • VIN: {passportData.vehicle.vin || 'N/A'}
                </p>
              </div>
              <div className="text-right text-xs">
                <p className="text-slate-400">Current Odometer</p>
                <p className="text-base font-bold text-white">
                  {passportData.vehicle.odometerReading?.toLocaleString('en-IN')} km
                </p>
              </div>
            </div>

            {/* Timeline */}
            <div>
              <h5 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                Verified Service & Repair Timeline ({passportData.records.length})
              </h5>
              {passportData.records.length === 0 ? (
                <p className="text-sm text-slate-400 py-4 text-center border border-dashed border-slate-800 rounded-lg">
                  No completed service records yet. Passport updates automatically when services complete.
                </p>
              ) : (
                <div className="relative pl-6 border-l-2 border-slate-800 space-y-5">
                  {passportData.records.map((rec) => (
                    <div key={rec._id} className="relative">
                      <span className="absolute -left-[29px] top-1 w-3.5 h-3.5 rounded-full bg-amber-500 border-2 border-slate-950" />
                      <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-white">{rec.serviceType}</p>
                            <p className="text-xs text-slate-400">
                              {formatDate(rec.serviceDate)} • {rec.odometerReading?.toLocaleString('en-IN')} km •{' '}
                              {rec.garageName}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-bold text-amber-400">{formatCurrency(rec.totalCost)}</p>
                            {rec.invoice && (
                              <span className="text-[11px] text-slate-400 font-mono">
                                {rec.invoice.invoiceNumber} ({rec.invoice.paymentStatus})
                              </span>
                            )}
                          </div>
                        </div>

                        {rec.repairNotes && (
                          <p className="text-xs text-slate-300 bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                            {rec.repairNotes}
                          </p>
                        )}

                        {rec.partsReplaced?.length > 0 && (
                          <div className="pt-1">
                            <p className="text-[11px] font-semibold text-slate-400 mb-1">Parts & Warranty:</p>
                            <div className="flex flex-wrap gap-1.5">
                              {rec.partsReplaced.map((p, idx) => (
                                <span
                                  key={idx}
                                  className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700"
                                >
                                  {p.name} (x{p.quantity}) • {p.warrantyMonths}m warranty
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Invoices Summary */}
            {passportData.invoices?.length > 0 && (
              <div>
                <h5 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Linked Invoices
                </h5>
                <div className="grid sm:grid-cols-2 gap-2">
                  {passportData.invoices.map((inv) => (
                    <div
                      key={inv._id}
                      className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-between text-xs"
                    >
                      <div>
                        <p className="font-mono font-semibold text-white">{inv.invoiceNumber}</p>
                        <p className="text-slate-400">{formatDate(inv.issueDate)}</p>
                      </div>
                      <div className="text-right space-y-1">
                        <p className="font-semibold text-slate-200">{formatCurrency(inv.grandTotal)}</p>
                        <StatusBadge status={inv.paymentStatus} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Add manual record (Admin/Mechanic) */}
            {canAddPassportRecord && (
              <form
                onSubmit={handleAddRecord}
                className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3"
              >
                <h5 className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                  Add Verified Service Record
                </h5>
                <div className="grid sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    placeholder="Service / Repair Title"
                    className="input-field"
                    value={manualRecord.serviceType}
                    onChange={(e) => setManualRecord({ ...manualRecord, serviceType: e.target.value })}
                  />
                  <input
                    type="number"
                    required
                    min={0}
                    placeholder="Odometer (km)"
                    className="input-field"
                    value={manualRecord.odometerReading}
                    onChange={(e) => setManualRecord({ ...manualRecord, odometerReading: e.target.value })}
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="Cost (INR)"
                    className="input-field"
                    value={manualRecord.totalCost}
                    onChange={(e) => setManualRecord({ ...manualRecord, totalCost: e.target.value })}
                  />
                </div>
                <textarea
                  rows={2}
                  placeholder="Repair observations / parts notes..."
                  className="input-field"
                  value={manualRecord.repairNotes}
                  onChange={(e) => setManualRecord({ ...manualRecord, repairNotes: e.target.value })}
                />
                <button type="submit" className="btn-secondary text-xs">
                  Add to Vehicle Passport
                </button>
              </form>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
