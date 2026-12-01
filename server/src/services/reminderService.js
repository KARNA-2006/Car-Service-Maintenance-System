const cron = require('node-cron');
const Vehicle = require('../models/Vehicle');
const Reminder = require('../models/Reminder');
const GarageSetting = require('../models/GarageSetting');
const config = require('../config/env');
const { sendMaintenanceReminderEmail } = require('./emailService');

function evaluateVehicleMaintenanceDue(vehicle, settings) {
  const intervalDays = vehicle.nextServiceIntervalDays || settings.defaultServiceIntervalDays || 180;
  const intervalKm = vehicle.nextServiceIntervalKm || settings.defaultServiceIntervalKm || 10000;

  const baseDate = vehicle.lastServiceDate ? new Date(vehicle.lastServiceDate) : new Date(vehicle.createdAt);
  const dueDate = new Date(baseDate.getTime() + intervalDays * 24 * 60 * 60 * 1000);

  const now = new Date();
  const daysRemaining = Math.ceil((dueDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
  const isDateDueOrSoon = daysRemaining <= 14;

  const baseOdometer = vehicle.lastServiceOdometer ?? vehicle.odometerReading;
  const dueOdometer = baseOdometer + intervalKm;
  const kmRemaining = dueOdometer - vehicle.odometerReading;
  const isOdometerDueOrSoon = kmRemaining <= 1000;

  if (!isDateDueOrSoon && !isOdometerDueOrSoon) {
    return null;
  }

  let reminderType = 'date';
  if (isDateDueOrSoon && isOdometerDueOrSoon) reminderType = 'combined';
  else if (isOdometerDueOrSoon) reminderType = 'odometer';

  const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const periodKey = `${yearMonth}-${reminderType}`;

  const parts = [];
  if (isDateDueOrSoon) {
    parts.push(
      daysRemaining <= 0
        ? `Periodic service overdue by ${Math.abs(daysRemaining)} day(s) (due ${dueDate.toLocaleDateString('en-IN')})`
        : `Periodic service due in ${daysRemaining} day(s) on ${dueDate.toLocaleDateString('en-IN')}`
    );
  }
  if (isOdometerDueOrSoon) {
    parts.push(
      kmRemaining <= 0
        ? `Odometer interval exceeded (${dueOdometer.toLocaleString('en-IN')} km target)`
        : `${kmRemaining.toLocaleString('en-IN')} km remaining until ${dueOdometer.toLocaleString('en-IN')} km service`
    );
  }

  return {
    reminderType,
    dueDate,
    dueOdometer,
    periodKey,
    message: parts.join(' | '),
  };
}

async function runMaintenanceReminderCheck({ sendEmails = true } = {}) {
  const settings = await GarageSetting.getSettings();
  const vehicles = await Vehicle.find().populate('owner');

  const summary = {
    checkedVehicles: vehicles.length,
    remindersCreated: 0,
    emailsSent: 0,
    emailsSkippedOptOut: 0,
    emailsSkippedSmtp: 0,
    duplicatesPrevented: 0,
  };

  for (const vehicle of vehicles) {
    if (!vehicle.owner || vehicle.owner.role !== 'customer' || !vehicle.owner.isActive) {
      continue;
    }

    const evaluation = evaluateVehicleMaintenanceDue(vehicle, settings);
    if (!evaluation) continue;

    const existing = await Reminder.findOne({
      vehicle: vehicle._id,
      periodKey: evaluation.periodKey,
    });

    if (existing) {
      summary.duplicatesPrevented += 1;
      continue;
    }

    const reminder = await Reminder.create({
      vehicle: vehicle._id,
      customer: vehicle.owner._id,
      reminderType: evaluation.reminderType,
      dueDate: evaluation.dueDate,
      dueOdometer: evaluation.dueOdometer,
      periodKey: evaluation.periodKey,
      status: 'Pending',
      message: evaluation.message,
    });

    summary.remindersCreated += 1;

    if (sendEmails) {
      if (vehicle.owner.maintenanceRemindersOptOut) {
        summary.emailsSkippedOptOut += 1;
        continue;
      }

      const emailRes = await sendMaintenanceReminderEmail({
        to: vehicle.owner.email,
        customerName: vehicle.owner.name,
        vehicle,
        reminder,
      });

      if (emailRes.sent) {
        reminder.emailSent = true;
        reminder.emailSentAt = new Date();
        reminder.status = 'Sent';
        await reminder.save();
        summary.emailsSent += 1;
      } else if (emailRes.skipped) {
        summary.emailsSkippedSmtp += 1;
      }
    }
  }

  return summary;
}

let scheduledTask = null;

function startReminderScheduler() {
  if (scheduledTask) return scheduledTask;
  if (!cron.validate(config.reminderCronSchedule)) {
    console.warn(`Invalid REMINDER_CRON_SCHEDULE "${config.reminderCronSchedule}", falling back to "0 8 * * *"`);
  }
  const expression = cron.validate(config.reminderCronSchedule) ? config.reminderCronSchedule : '0 8 * * *';

  scheduledTask = cron.schedule(expression, async () => {
    try {
      const result = await runMaintenanceReminderCheck({ sendEmails: true });
      console.log('Maintenance reminder cron completed:', result);
    } catch (error) {
      console.error('Maintenance reminder cron error:', error.message);
    }
  });

  console.log(`Maintenance reminder scheduler active (${expression})`);
  return scheduledTask;
}

module.exports = {
  evaluateVehicleMaintenanceDue,
  runMaintenanceReminderCheck,
  startReminderScheduler,
};
