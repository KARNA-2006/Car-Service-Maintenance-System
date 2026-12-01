const Booking = require('../models/Booking');
const Invoice = require('../models/Invoice');
const JobCard = require('../models/JobCard');
const Vehicle = require('../models/Vehicle');
const MaintenanceRecord = require('../models/MaintenanceRecord');
const Inspection = require('../models/Inspection');
const Reminder = require('../models/Reminder');
const User = require('../models/User');
const GarageSetting = require('../models/GarageSetting');
const { evaluateVehicleMaintenanceDue, runMaintenanceReminderCheck } = require('../services/reminderService');

async function getAdminInsights(req, res, next) {
  try {
    const validVehicleIds = await Vehicle.distinct('_id');

    const [invoices, bookings, mechanics, activeJobs] = await Promise.all([
      Invoice.find({ vehicle: { $in: validVehicleIds } }).select(
        'grandTotal amountPaid balanceDue paymentStatus issueDate'
      ),
      Booking.find({ vehicle: { $in: validVehicleIds } }).select('status services createdAt'),
      User.find({ role: 'mechanic', isActive: true }).select('name specialization'),
      JobCard.find({
        vehicle: { $in: validVehicleIds },
        assignedMechanic: { $ne: null },
        status: { $nin: ['Delivered', 'Cancelled'] },
      }).select('assignedMechanic status'),
    ]);

    const totalRevenue = invoices.reduce((sum, inv) => sum + inv.grandTotal, 0);
    const paidAmount = invoices.reduce((sum, inv) => sum + inv.amountPaid, 0);
    const pendingAmount = invoices.reduce((sum, inv) => sum + inv.balanceDue, 0);

    const totalBookings = bookings.length;
    const completedServices = bookings.filter((b) => ['Completed', 'Delivered'].includes(b.status)).length;
    const pendingServices = bookings.filter(
      (b) => !['Completed', 'Delivered', 'Cancelled'].includes(b.status)
    ).length;

    // Monthly revenue over last 6 months
    const monthBuckets = new Map();
    const now = new Date();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
      monthBuckets.set(key, { month: label, billed: 0, collected: 0 });
    }

    invoices.forEach((inv) => {
      const d = new Date(inv.issueDate || Date.now());
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthBuckets.has(key)) {
        const entry = monthBuckets.get(key);
        entry.billed = Math.round((entry.billed + inv.grandTotal) * 100) / 100;
        entry.collected = Math.round((entry.collected + inv.amountPaid) * 100) / 100;
      }
    });

    // Service distribution & popular services
    const serviceCounts = new Map();
    bookings.forEach((b) => {
      if (b.status === 'Cancelled') return;
      b.services.forEach((s) => {
        serviceCounts.set(s.name, (serviceCounts.get(s.name) || 0) + 1);
      });
    });

    const popularServices = Array.from(serviceCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const workloadMap = new Map();
    activeJobs.forEach((j) => {
      const id = j.assignedMechanic.toString();
      workloadMap.set(id, (workloadMap.get(id) || 0) + 1);
    });

    const mechanicWorkload = mechanics.map((m) => ({
      _id: m._id,
      name: m.name,
      specialization: m.specialization,
      activeJobs: workloadMap.get(m._id.toString()) || 0,
    }));

    return res.json({
      totals: {
        totalRevenue: Math.round(totalRevenue * 100) / 100,
        paidAmount: Math.round(paidAmount * 100) / 100,
        pendingAmount: Math.round(pendingAmount * 100) / 100,
        totalBookings,
        completedServices,
        pendingServices,
      },
      monthlyRevenue: Array.from(monthBuckets.values()),
      popularServices,
      mechanicWorkload,
    });
  } catch (error) {
    next(error);
  }
}

async function getCustomerInsights(req, res, next) {
  try {
    const customerId = req.user._id;
    const settings = await GarageSetting.getSettings();

    const vehicles = await Vehicle.find({ owner: customerId });
    const customerVehicleIds = vehicles.map((v) => v._id);

    const [rawInvoices, rawRecords, inspections, rawReminders] = await Promise.all([
      Invoice.find({ customer: customerId, vehicle: { $in: customerVehicleIds } }).populate(
        'vehicle',
        'registrationNumber make model'
      ),
      MaintenanceRecord.find({ customer: customerId, vehicle: { $in: customerVehicleIds } })
        .populate('vehicle', 'registrationNumber make model')
        .sort({ serviceDate: -1 }),
      Inspection.find({ vehicle: { $in: customerVehicleIds } })
        .populate({
          path: 'vehicle',
          match: { owner: customerId },
          select: 'registrationNumber make model',
        })
        .sort({ createdAt: -1 }),
      Reminder.find({
        customer: customerId,
        vehicle: { $in: customerVehicleIds },
        status: { $in: ['Pending', 'Sent'] },
      })
        .populate('vehicle', 'registrationNumber make model odometerReading')
        .sort({ dueDate: 1 }),
    ]);

    const invoices = rawInvoices.filter((i) => i.vehicle);
    const records = rawRecords.filter((r) => r.vehicle);
    const reminders = rawReminders.filter((rem) => rem.vehicle);

    const totalExpenditure = invoices.reduce((sum, i) => sum + i.grandTotal, 0);

    const vehicleBreakdown = vehicles.map((v) => {
      const vInvoices = invoices.filter((i) => i.vehicle && i.vehicle._id.toString() === v._id.toString());
      const vTotal = vInvoices.reduce((sum, i) => sum + i.grandTotal, 0);
      const dueEval = evaluateVehicleMaintenanceDue(v, settings);
      const intervalDays = v.nextServiceIntervalDays || settings.defaultServiceIntervalDays || 180;
      const intervalKm = v.nextServiceIntervalKm || settings.defaultServiceIntervalKm || 10000;
      const baseDate = v.lastServiceDate ? new Date(v.lastServiceDate) : new Date(v.createdAt);
      const recommendedNextDate = new Date(baseDate.getTime() + intervalDays * 24 * 60 * 60 * 1000);
      const recommendedNextOdometer = (v.lastServiceOdometer ?? v.odometerReading) + intervalKm;

      return {
        vehicleId: v._id,
        registrationNumber: v.registrationNumber,
        label: `${v.make} ${v.model}`,
        totalSpent: Math.round(vTotal * 100) / 100,
        serviceCount: vInvoices.length,
        lastServiceDate: v.lastServiceDate,
        lastServiceOdometer: v.lastServiceOdometer,
        currentOdometer: v.odometerReading,
        recommendedNextDate,
        recommendedNextOdometer,
        isDueSoon: Boolean(dueEval),
        dueMessage: dueEval ? dueEval.message : 'All intervals healthy',
      };
    });

    // Monthly spending chart (last 6 months)
    const monthBuckets = new Map();
    const now = new Date();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
      monthBuckets.set(key, { month: label, spent: 0 });
    }

    invoices.forEach((inv) => {
      const d = new Date(inv.issueDate || Date.now());
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthBuckets.has(key)) {
        const entry = monthBuckets.get(key);
        entry.spent = Math.round((entry.spent + inv.grandTotal) * 100) / 100;
      }
    });

    // Recurring issues from Critical / Needs Attention inspection checklist items
    const issueFrequency = new Map();
    inspections
      .filter((ins) => ins.vehicle)
      .forEach((ins) => {
        ins.checklist.forEach((item) => {
          if (item.status === 'Critical' || item.status === 'Needs Attention') {
            const key = `${ins.vehicle.registrationNumber} — ${item.component}`;
            const current = issueFrequency.get(key) || {
              key,
              vehicle: ins.vehicle.registrationNumber,
              component: item.component,
              occurrences: 0,
              latestStatus: item.status,
              latestNote: item.notes,
            };
            current.occurrences += 1;
            issueFrequency.set(key, current);
          }
        });
      });

    const recurringIssues = Array.from(issueFrequency.values())
      .sort((a, b) => b.occurrences - a.occurrences)
      .slice(0, 6);

    const upcomingChecklist = [
      'Engine Oil & Oil Filter Replacement',
      'Brake Pad Thickness & Rotor Inspection',
      'Battery Voltage & Terminal Cleaning',
      'Wheel Alignment, Balancing & Tire Tread Check',
      'Coolant, Brake Fluid & Wiper Top-Up',
    ];

    return res.json({
      totalExpenditure: Math.round(totalExpenditure * 100) / 100,
      vehicleBreakdown,
      monthlySpending: Array.from(monthBuckets.values()),
      expenseHistory: records.slice(0, 10),
      recurringIssues,
      upcomingChecklist,
      reminders,
    });
  } catch (error) {
    next(error);
  }
}

async function listReminders(req, res, next) {
  try {
    const filter = {};
    if (req.user.role === 'customer') {
      filter.customer = req.user._id;
    }

    const rawReminders = await Reminder.find(filter)
      .populate('vehicle', 'registrationNumber make model odometerReading')
      .populate('customer', 'name email maintenanceRemindersOptOut')
      .sort({ createdAt: -1 });

    // Exclude orphaned reminders whose vehicle or customer was deleted
    const reminders = rawReminders.filter((rem) => rem.vehicle && rem.customer);

    return res.json({ reminders });
  } catch (error) {
    next(error);
  }
}

async function triggerRemindersManual(req, res, next) {
  try {
    const sendEmails = req.body.sendEmails !== false;
    const summary = await runMaintenanceReminderCheck({ sendEmails });
    return res.json({
      message: 'Maintenance reminder check completed',
      summary,
    });
  } catch (error) {
    next(error);
  }
}

async function dismissReminder(req, res, next) {
  try {
    const reminder = await Reminder.findById(req.params.id);
    if (!reminder) return res.status(404).json({ message: 'Reminder not found' });

    if (req.user.role === 'customer' && reminder.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }

    reminder.status = 'Dismissed';
    await reminder.save();
    return res.json({ message: 'Reminder dismissed', reminder });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getAdminInsights,
  getCustomerInsights,
  listReminders,
  triggerRemindersManual,
  dismissReminder,
};