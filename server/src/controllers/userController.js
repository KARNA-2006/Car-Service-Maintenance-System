const User = require('../models/User');
const JobCard = require('../models/JobCard');
const Vehicle = require('../models/Vehicle');

async function listUsers(req, res, next) {
  try {
    const { role, search } = req.query;
    const filter = {};
    if (role && ['admin', 'mechanic', 'customer', 'support'].includes(role)) {
      filter.role = role;
    }
    if (search) {
      const regex = new RegExp(String(search).trim(), 'i');
      filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
    }

    const users = await User.find(filter).sort({ createdAt: -1 });
    return res.json({ users });
  } catch (error) {
    next(error);
  }
}

async function createStaffUser(req, res, next) {
  try {
    const { name, email, password, phone, role, specialization } = req.body;

    if (!name || !String(name).trim() || !email || !String(email).trim() || !password || !role) {
      return res.status(400).json({ message: 'Name, email, password, and role are required' });
    }
    if (!['admin', 'mechanic', 'support'].includes(role)) {
      return res.status(400).json({ message: 'Staff role must be admin, mechanic, or support' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters long' });
    }
    if (!phone || !String(phone).trim()) {
      return res.status(400).json({ message: 'Phone number is required for all staff accounts' });
    }
    if (role === 'mechanic' && (!specialization || !String(specialization).trim())) {
      return res.status(400).json({ message: 'Specialization is required when creating a mechanic' });
    }

    const existing = await User.findOne({ email: String(email).trim().toLowerCase() });
    if (existing) {
      return res.status(409).json({ message: 'Email already registered' });
    }

    const user = await User.create({
      name: String(name).trim(),
      email: String(email).trim().toLowerCase(),
      password,
      phone: String(phone).trim(),
      role,
      specialization: role === 'mechanic' ? String(specialization).trim() : '',
      isVerified: true,
      isActive: true,
    });

    const clean = await User.findById(user._id);
    return res.status(201).json({ message: 'Staff member created', user: clean });
  } catch (error) {
    next(error);
  }
}

async function updateUser(req, res, next) {
  try {
    const { id } = req.params;
    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const isStaff = ['admin', 'mechanic', 'support'].includes(user.role);
    if (isStaff && req.body.phone !== undefined && !String(req.body.phone).trim()) {
      return res.status(400).json({ message: 'Phone number cannot be empty for staff accounts' });
    }
    if (
      user.role === 'mechanic' &&
      req.body.specialization !== undefined &&
      !String(req.body.specialization).trim()
    ) {
      return res.status(400).json({ message: 'Specialization cannot be empty for mechanics' });
    }

    const updatable = ['name', 'phone', 'address', 'specialization', 'isActive', 'isVerified'];
    updatable.forEach((field) => {
      if (req.body[field] !== undefined) {
        user[field] = typeof req.body[field] === 'string' ? req.body[field].trim() : req.body[field];
      }
    });

    await user.save();
    return res.json({ message: 'User updated', user });
  } catch (error) {
    next(error);
  }
}

async function listMechanics(req, res, next) {
  try {
    const [mechanics, validVehicleIds] = await Promise.all([
      User.find({ role: 'mechanic', isActive: true }).sort({ name: 1 }),
      Vehicle.distinct('_id'),
    ]);
    const activeStatuses = ['Checked In', 'Inspection', 'Awaiting Customer Approval', 'In Progress', 'Quality Check'];

    const workload = await JobCard.aggregate([
      {
        $match: {
          vehicle: { $in: validVehicleIds },
          assignedMechanic: { $ne: null },
          status: { $in: activeStatuses },
        },
      },
      { $group: { _id: '$assignedMechanic', activeJobs: { $sum: 1 } } },
    ]);

    const workloadMap = new Map(workload.map((w) => [w._id.toString(), w.activeJobs]));

    const result = mechanics.map((m) => ({
      _id: m._id,
      name: m.name,
      email: m.email,
      phone: m.phone,
      specialization: m.specialization,
      activeJobs: workloadMap.get(m._id.toString()) || 0,
    }));

    return res.json({ mechanics: result });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listUsers,
  createStaffUser,
  updateUser,
  listMechanics,
};