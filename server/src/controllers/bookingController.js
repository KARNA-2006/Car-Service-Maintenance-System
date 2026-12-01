const Booking = require('../models/Booking');
const Vehicle = require('../models/Vehicle');
const Service = require('../models/Service');
const JobCard = require('../models/JobCard');
const Inspection = require('../models/Inspection');
const { DEFAULT_CHECKLIST_COMPONENTS } = require('../models/Inspection');
const GarageSetting = require('../models/GarageSetting');
const User = require('../models/User');
const { generateRef } = require('../utils/codeGenerator');

function getDayBounds(dateInput) {
  const d = new Date(dateInput);
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
  const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59, 999));
  return { start, end };
}

function parseSlotDateTime(dateInput, timeSlot) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;

  // Extract YYYY-MM-DD in UTC so ISO date strings ("2026-11-29") map cleanly to local calendar day
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const day = d.getUTCDate();

  const match = String(timeSlot || '')
    .trim()
    .match(/^(\d{1,2}):(\d{2})\s*(AM|PM)/i);

  if (!match) {
    return new Date(year, month, day, 23, 59, 59, 999);
  }

  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridiem = match[3].toUpperCase();

  if (meridiem === 'PM' && hours !== 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;

  return new Date(year, month, day, hours, minutes, 0, 0);
}

function isSlotInPast(dateInput, timeSlot) {
  const slotDateTime = parseSlotDateTime(dateInput, timeSlot);
  if (!slotDateTime) return true;
  return slotDateTime.getTime() <= Date.now();
}

async function getAvailableSlots(req, res, next) {
  try {
    const settings = await GarageSetting.getSettings();
    const { date } = req.query;

    if (!date) {
      return res.json({
        slots: settings.timeSlots.map((slot) => ({
          slot,
          bookedCount: 0,
          maxCapacity: settings.maxBookingsPerSlot,
          available: true,
          isPast: false,
        })),
      });
    }

    const { start, end } = getDayBounds(date);
    const activeBookings = await Booking.aggregate([
      {
        $match: {
          preferredDate: { $gte: start, $lte: end },
          status: { $ne: 'Cancelled' },
        },
      },
      { $group: { _id: '$timeSlot', count: { $sum: 1 } } },
    ]);

    const countMap = new Map(activeBookings.map((b) => [b._id, b.count]));
    const slots = settings.timeSlots.map((slot) => {
      const bookedCount = countMap.get(slot) || 0;
      const past = isSlotInPast(date, slot);
      return {
        slot,
        bookedCount,
        maxCapacity: settings.maxBookingsPerSlot,
        isPast: past,
        available: !past && bookedCount < settings.maxBookingsPerSlot,
      };
    });

    return res.json({ slots });
  } catch (error) {
    next(error);
  }
}

async function listBookings(req, res, next) {
  try {
    const filter = {};
    if (req.user.role === 'customer') {
      filter.customer = req.user._id;
    } else if (req.user.role === 'mechanic') {
      filter.assignedMechanic = req.user._id;
    }
    if (req.query.status) {
      filter.status = req.query.status;
    }

    const rawBookings = await Booking.find(filter)
      .populate('customer', 'name email phone')
      .populate('vehicle', 'registrationNumber make model year odometerReading fuelType')
      .populate('assignedMechanic', 'name email specialization')
      .sort({ createdAt: -1 });

    const bookings = rawBookings.filter((b) => b.vehicle);

    return res.json({ bookings });
  } catch (error) {
    next(error);
  }
}

async function createBooking(req, res, next) {
  try {
    const { vehicleId, serviceIds, preferredDate, timeSlot, concernDescription, customerId } = req.body;

    if (!vehicleId || !Array.isArray(serviceIds) || serviceIds.length === 0 || !preferredDate || !timeSlot) {
      return res.status(400).json({
        message: 'Vehicle, at least one service, preferred date, and time slot are required',
      });
    }

    const vehicle = await Vehicle.findById(vehicleId);
    if (!vehicle) {
      return res.status(404).json({ message: 'Vehicle not found' });
    }

    if (req.user.role === 'customer' && vehicle.owner.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You can only book services for your own vehicles' });
    }

    const bookingCustomerId = req.user.role === 'admin' && customerId ? customerId : vehicle.owner;

    const dateObj = new Date(preferredDate);
    if (Number.isNaN(dateObj.getTime())) {
      return res.status(400).json({ message: 'Invalid preferred date' });
    }

    const settings = await GarageSetting.getSettings();
    if (!settings.timeSlots.includes(timeSlot)) {
      return res.status(400).json({ message: 'Selected time slot is not valid' });
    }

    if (isSlotInPast(dateObj, timeSlot)) {
      return res.status(400).json({
        message: 'Selected date and time slot have already passed. Please choose an upcoming slot.',
      });
    }

    const { start, end } = getDayBounds(dateObj);
    const slotCount = await Booking.countDocuments({
      preferredDate: { $gte: start, $lte: end },
      timeSlot,
      status: { $ne: 'Cancelled' },
    });
    if (slotCount >= settings.maxBookingsPerSlot) {
      return res.status(409).json({
        message: `Time slot ${timeSlot} is fully booked for the selected date. Please choose another slot.`,
      });
    }

    const duplicateVehicleSlot = await Booking.exists({
      vehicle: vehicle._id,
      preferredDate: { $gte: start, $lte: end },
      status: { $nin: ['Cancelled', 'Delivered'] },
    });
    if (duplicateVehicleSlot) {
      return res.status(409).json({
        message: 'This vehicle already has an active booking on the selected date',
      });
    }

    const selectedServices = await Service.find({ _id: { $in: serviceIds }, isActive: true });
    if (selectedServices.length === 0) {
      return res.status(400).json({ message: 'Please select at least one active service' });
    }

    const booking = await Booking.create({
      bookingNumber: generateRef('BK'),
      customer: bookingCustomerId,
      vehicle: vehicle._id,
      services: selectedServices.map((s) => ({
        service: s._id,
        name: s.name,
        price: s.price,
        estimatedDurationMinutes: s.estimatedDurationMinutes,
      })),
      preferredDate: dateObj,
      timeSlot,
      concernDescription: concernDescription ? String(concernDescription).trim() : '',
      status: 'Booked',
    });

    const populated = await Booking.findById(booking._id)
      .populate('customer', 'name email phone')
      .populate('vehicle', 'registrationNumber make model year odometerReading')
      .populate('assignedMechanic', 'name email');

    return res.status(201).json({ message: 'Service appointment booked', booking: populated });
  } catch (error) {
    next(error);
  }
}

async function confirmBooking(req, res, next) {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    if (booking.status !== 'Booked') {
      return res.status(400).json({ message: `Booking in "${booking.status}" state cannot be confirmed` });
    }

    booking.status = 'Confirmed';
    await booking.save();

    const populated = await Booking.findById(booking._id)
      .populate('customer', 'name email phone')
      .populate('vehicle', 'registrationNumber make model year odometerReading')
      .populate('assignedMechanic', 'name email');

    return res.json({ message: 'Booking confirmed', booking: populated });
  } catch (error) {
    next(error);
  }
}

async function rescheduleBooking(req, res, next) {
  try {
    const { preferredDate, timeSlot, notes } = req.body;
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    if (req.user.role === 'customer' && booking.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }
    if (!['Booked', 'Confirmed'].includes(booking.status)) {
      return res.status(400).json({ message: 'Only Booked or Confirmed appointments can be rescheduled' });
    }

    const settings = await GarageSetting.getSettings();
    const targetSlot = timeSlot || booking.timeSlot;
    if (!settings.timeSlots.includes(targetSlot)) {
      return res.status(400).json({ message: 'Invalid time slot' });
    }

    const targetDate = preferredDate ? new Date(preferredDate) : new Date(booking.preferredDate);
    if (Number.isNaN(targetDate.getTime())) {
      return res.status(400).json({ message: 'Invalid preferred date' });
    }

    if (isSlotInPast(targetDate, targetSlot)) {
      return res.status(400).json({
        message: 'Cannot reschedule to a date or time slot that has already passed.',
      });
    }

    const { start, end } = getDayBounds(targetDate);
    const slotCount = await Booking.countDocuments({
      _id: { $ne: booking._id },
      preferredDate: { $gte: start, $lte: end },
      timeSlot: targetSlot,
      status: { $ne: 'Cancelled' },
    });
    if (slotCount >= settings.maxBookingsPerSlot) {
      return res.status(409).json({
        message: `Time slot ${targetSlot} is fully booked for the selected date. Please choose another slot.`,
      });
    }

    const duplicateVehicleSlot = await Booking.exists({
      _id: { $ne: booking._id },
      vehicle: booking.vehicle,
      preferredDate: { $gte: start, $lte: end },
      status: { $nin: ['Cancelled', 'Delivered'] },
    });
    if (duplicateVehicleSlot) {
      return res.status(409).json({
        message: 'This vehicle already has another active booking on the selected date',
      });
    }

    booking.preferredDate = targetDate;
    booking.timeSlot = targetSlot;
    if (notes !== undefined) booking.rescheduleNotes = String(notes).trim();

    await booking.save();
    const populated = await Booking.findById(booking._id)
      .populate('customer', 'name email phone')
      .populate('vehicle', 'registrationNumber make model year odometerReading')
      .populate('assignedMechanic', 'name email');

    return res.json({ message: 'Booking rescheduled', booking: populated });
  } catch (error) {
    next(error);
  }
}

async function cancelBooking(req, res, next) {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    if (req.user.role === 'customer' && booking.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }
    if (!['Booked', 'Confirmed'].includes(booking.status)) {
      return res.status(400).json({ message: 'Bookings already checked in cannot be cancelled here' });
    }

    booking.status = 'Cancelled';
    booking.cancellationReason = req.body.reason || 'Cancelled by user';
    await booking.save();

    return res.json({ message: 'Booking cancelled', booking });
  } catch (error) {
    next(error);
  }
}

async function checkInBooking(req, res, next) {
  try {
    const { odometerReading, assignedMechanicId } = req.body;
    const booking = await Booking.findById(req.params.id).populate('vehicle');
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    if (!['Booked', 'Confirmed'].includes(booking.status)) {
      return res.status(400).json({ message: `Cannot check in booking with status "${booking.status}"` });
    }

    const existingJob = await JobCard.findOne({ booking: booking._id });
    if (existingJob) {
      return res.status(409).json({ message: 'Job card already exists for this booking' });
    }

    let mechanic = null;
    if (assignedMechanicId) {
      mechanic = await User.findOne({ _id: assignedMechanicId, role: 'mechanic', isActive: true });
      if (!mechanic) {
        return res.status(400).json({ message: 'Selected mechanic is invalid or inactive' });
      }
    }

    const odo = odometerReading !== undefined ? Number(odometerReading) : booking.vehicle.odometerReading;
    if (Number.isNaN(odo) || odo < 0) {
      return res.status(400).json({ message: 'Valid odometer reading is required' });
    }

    if (odo > booking.vehicle.odometerReading) {
      booking.vehicle.odometerReading = odo;
      await booking.vehicle.save();
    }

    const now = new Date();
    booking.status = 'Checked In';
    booking.checkedInAt = now;
    if (mechanic) booking.assignedMechanic = mechanic._id;
    await booking.save();

    const jobCard = await JobCard.create({
      jobNumber: generateRef('JC'),
      booking: booking._id,
      customer: booking.customer,
      vehicle: booking.vehicle._id,
      odometerReading: odo,
      requestedServices: booking.services.map((s) => ({
        service: s.service,
        name: s.name,
        price: s.price,
      })),
      assignedMechanic: mechanic ? mechanic._id : null,
      status: 'Checked In',
      workflowTimestamps: { checkedInAt: now },
    });

    await Inspection.create({
      jobCard: jobCard._id,
      booking: booking._id,
      vehicle: booking.vehicle._id,
      inspectedBy: mechanic ? mechanic._id : req.user._id,
      checklist: DEFAULT_CHECKLIST_COMPONENTS.map((component) => ({
        component,
        status: 'Not Checked',
        notes: '',
      })),
    });

    const populatedJob = await JobCard.findById(jobCard._id)
      .populate('customer', 'name email phone')
      .populate('vehicle', 'registrationNumber make model year odometerReading')
      .populate('assignedMechanic', 'name email specialization')
      .populate('booking');

    return res.status(201).json({
      message: 'Vehicle checked in and Job Card created',
      booking,
      jobCard: populatedJob,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getAvailableSlots,
  listBookings,
  createBooking,
  confirmBooking,
  rescheduleBooking,
  cancelBooking,
  checkInBooking,
};