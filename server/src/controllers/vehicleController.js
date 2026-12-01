const Vehicle = require('../models/Vehicle');
const MaintenanceRecord = require('../models/MaintenanceRecord');
const JobCard = require('../models/JobCard');
const Booking = require('../models/Booking');
const Inspection = require('../models/Inspection');
const Estimate = require('../models/Estimate');
const Invoice = require('../models/Invoice');
const Reminder = require('../models/Reminder');

const ACTIVE_JOB_STATUSES = [
  'Checked In',
  'Inspection',
  'Awaiting Customer Approval',
  'In Progress',
  'Quality Check',
];

const ACTIVE_BOOKING_STATUSES = [
  'Pending',
  'Confirmed',
  'Checked In',
  'Inspection',
  'Awaiting Customer Approval',
  'In Progress',
  'Quality Check',
];

async function canAccessVehicle(user, vehicle) {
  if (user.role === 'admin' || user.role === 'support') return true;
  if (user.role === 'customer') {
    const ownerId = vehicle.owner?._id || vehicle.owner;
    return ownerId.toString() === user._id.toString();
  }
  if (user.role === 'mechanic') {
    const assigned = await JobCard.exists({
      vehicle: vehicle._id,
      assignedMechanic: user._id,
    });
    return Boolean(assigned);
  }
  return false;
}

async function listVehicles(req, res, next) {
  try {
    const filter = {};
    if (req.user.role === 'customer') {
      filter.owner = req.user._id;
    } else if (req.user.role === 'mechanic') {
      const assignedVehicleIds = await JobCard.distinct('vehicle', {
        assignedMechanic: req.user._id,
      });
      filter._id = { $in: assignedVehicleIds };
    } else if (req.query.owner) {
      filter.owner = req.query.owner;
    }

    const vehicles = await Vehicle.find(filter)
      .populate('owner', 'name email phone')
      .sort({ createdAt: -1 });
    return res.json({ vehicles });
  } catch (error) {
    next(error);
  }
}

async function createVehicle(req, res, next) {
  try {
    const {
      registrationNumber,
      make,
      model,
      variant,
      year,
      fuelType,
      odometerReading,
      vin,
      color,
      owner,
      nextServiceIntervalDays,
      nextServiceIntervalKm,
    } = req.body;

    if (!registrationNumber || !make || !model || !year || !fuelType) {
      return res.status(400).json({
        message: 'Registration number, make, model, year, and fuel type are required',
      });
    }

    const ownerId = req.user.role === 'admin' && owner ? owner : req.user._id;

    const vehicle = await Vehicle.create({
      owner: ownerId,
      registrationNumber: String(registrationNumber).trim().toUpperCase(),
      make: String(make).trim(),
      model: String(model).trim(),
      variant: variant ? String(variant).trim() : '',
      year: Number(year),
      fuelType,
      odometerReading: Number(odometerReading) || 0,
      vin: vin ? String(vin).trim().toUpperCase() : '',
      color: color ? String(color).trim() : '',
      nextServiceIntervalDays: Number(nextServiceIntervalDays) || 180,
      nextServiceIntervalKm: Number(nextServiceIntervalKm) || 10000,
    });

    const populated = await Vehicle.findById(vehicle._id).populate('owner', 'name email phone');
    return res.status(201).json({ message: 'Vehicle registered', vehicle: populated });
  } catch (error) {
    next(error);
  }
}

async function updateVehicle(req, res, next) {
  try {
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) {
      return res.status(404).json({ message: 'Vehicle not found' });
    }

    if (req.user.role === 'customer' && vehicle.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You can only edit your own vehicles' });
    }

    const fields = [
      'registrationNumber',
      'make',
      'model',
      'variant',
      'year',
      'fuelType',
      'odometerReading',
      'vin',
      'color',
      'nextServiceIntervalDays',
      'nextServiceIntervalKm',
    ];
    fields.forEach((field) => {
      if (req.body[field] !== undefined) {
        vehicle[field] = req.body[field];
      }
    });

    await vehicle.save();
    const populated = await Vehicle.findById(vehicle._id).populate('owner', 'name email phone');
    return res.json({ message: 'Vehicle updated', vehicle: populated });
  } catch (error) {
    next(error);
  }
}

async function deleteVehicle(req, res, next) {
  try {
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) {
      return res.status(404).json({ message: 'Vehicle not found' });
    }

    if (req.user.role === 'customer') {
      if (vehicle.owner.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: 'You can only remove your own vehicles' });
      }
    } else if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Only the vehicle owner or admin can delete a vehicle' });
    }

    const [hasActiveJob, hasActiveBooking, hasUnpaidInvoice] = await Promise.all([
      JobCard.exists({ vehicle: vehicle._id, status: { $in: ACTIVE_JOB_STATUSES } }),
      Booking.exists({ vehicle: vehicle._id, status: { $in: ACTIVE_BOOKING_STATUSES } }),
      Invoice.exists({ vehicle: vehicle._id, balanceDue: { $gt: 0 } }),
    ]);

    if (hasActiveJob || hasActiveBooking) {
      return res.status(400).json({
        message: 'Cannot delete a vehicle with an active appointment or ongoing service job card.',
      });
    }

    if (hasUnpaidInvoice) {
      return res.status(400).json({
        message: 'Cannot delete a vehicle with unpaid invoices. Please settle all balances first.',
      });
    }

    await Promise.all([
      JobCard.deleteMany({ vehicle: vehicle._id }),
      Booking.deleteMany({ vehicle: vehicle._id }),
      Inspection.deleteMany({ vehicle: vehicle._id }),
      Estimate.deleteMany({ vehicle: vehicle._id }),
      Invoice.deleteMany({ vehicle: vehicle._id }),
      MaintenanceRecord.deleteMany({ vehicle: vehicle._id }),
      Reminder.deleteMany({ vehicle: vehicle._id }),
    ]);

    await vehicle.deleteOne();

    return res.json({ message: 'Vehicle and associated closed records removed' });
  } catch (error) {
    next(error);
  }
}

async function getVehiclePassport(req, res, next) {
  try {
    const vehicle = await Vehicle.findById(req.params.id).populate('owner', 'name email phone');
    if (!vehicle) {
      return res.status(404).json({ message: 'Vehicle not found' });
    }

    const allowed = await canAccessVehicle(req.user, vehicle);
    if (!allowed) {
      return res.status(403).json({ message: 'Access denied to this vehicle passport' });
    }

    const [records, invoices, activeJobs] = await Promise.all([
      MaintenanceRecord.find({ vehicle: vehicle._id })
        .populate('recordedBy', 'name role')
        .populate('invoice', 'invoiceNumber grandTotal paymentStatus')
        .populate('booking', 'bookingNumber status')
        .sort({ serviceDate: -1, createdAt: -1 }),
      Invoice.find({ vehicle: vehicle._id })
        .select('invoiceNumber issueDate grandTotal paymentStatus balanceDue')
        .sort({ issueDate: -1 }),
      JobCard.find({ vehicle: vehicle._id })
        .select('jobNumber status odometerReading assignedMechanic createdAt')
        .populate('assignedMechanic', 'name')
        .sort({ createdAt: -1 }),
    ]);

    return res.json({
      vehicle,
      records,
      invoices,
      activeJobs,
    });
  } catch (error) {
    next(error);
  }
}

async function addManualMaintenanceRecord(req, res, next) {
  try {
    const vehicle = await Vehicle.findById(req.params.id);
    if (!vehicle) {
      return res.status(404).json({ message: 'Vehicle not found' });
    }

    if (req.user.role === 'mechanic') {
      const assigned = await JobCard.exists({
        vehicle: vehicle._id,
        assignedMechanic: req.user._id,
      });
      if (!assigned) {
        return res.status(403).json({ message: 'Mechanics can only add records for assigned vehicles' });
      }
    } else if (req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Only admin or assigned mechanic can add service records' });
    }

    const { serviceDate, odometerReading, serviceType, servicesPerformed, partsReplaced, repairNotes, totalCost } =
      req.body;

    if (!serviceType || odometerReading === undefined) {
      return res.status(400).json({ message: 'Service type and odometer reading are required' });
    }

    const record = await MaintenanceRecord.create({
      vehicle: vehicle._id,
      customer: vehicle.owner,
      serviceDate: serviceDate ? new Date(serviceDate) : new Date(),
      odometerReading: Number(odometerReading),
      serviceType,
      servicesPerformed: Array.isArray(servicesPerformed) ? servicesPerformed : [],
      partsReplaced: Array.isArray(partsReplaced) ? partsReplaced : [],
      repairNotes: repairNotes || '',
      totalCost: Number(totalCost) || 0,
      recordedBy: req.user._id,
    });

    if (Number(odometerReading) > vehicle.odometerReading) {
      vehicle.odometerReading = Number(odometerReading);
      await vehicle.save();
    }

    return res.status(201).json({ message: 'Maintenance record added', record });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listVehicles,
  createVehicle,
  updateVehicle,
  deleteVehicle,
  getVehiclePassport,
  addManualMaintenanceRecord,
};