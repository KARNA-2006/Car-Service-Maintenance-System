const Service = require('../models/Service');

async function listServices(req, res, next) {
  try {
    const includeInactive = req.query.all === 'true' && req.user?.role === 'admin';
    const filter = includeInactive ? {} : { isActive: true };
    if (req.query.category) {
      filter.category = req.query.category;
    }

    const services = await Service.find(filter).sort({ category: 1, name: 1 });
    return res.json({ services });
  } catch (error) {
    next(error);
  }
}

async function createService(req, res, next) {
  try {
    const { name, category, description, estimatedDurationMinutes, price, isActive } = req.body;
    if (!name || !category || !description || price === undefined) {
      return res.status(400).json({ message: 'Name, category, description, and price are required' });
    }

    const service = await Service.create({
      name: String(name).trim(),
      category,
      description: String(description).trim(),
      estimatedDurationMinutes: Number(estimatedDurationMinutes) || 60,
      price: Number(price),
      isActive: isActive !== undefined ? Boolean(isActive) : true,
    });

    return res.status(201).json({ message: 'Service created', service });
  } catch (error) {
    next(error);
  }
}

async function updateService(req, res, next) {
  try {
    const service = await Service.findById(req.params.id);
    if (!service) {
      return res.status(404).json({ message: 'Service not found' });
    }

    const fields = ['name', 'category', 'description', 'estimatedDurationMinutes', 'price', 'isActive'];
    fields.forEach((field) => {
      if (req.body[field] !== undefined) {
        service[field] = req.body[field];
      }
    });

    await service.save();
    return res.json({ message: 'Service updated', service });
  } catch (error) {
    next(error);
  }
}

async function deleteService(req, res, next) {
  try {
    const service = await Service.findByIdAndDelete(req.params.id);
    if (!service) {
      return res.status(404).json({ message: 'Service not found' });
    }
    return res.json({ message: 'Service deleted' });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listServices,
  createService,
  updateService,
  deleteService,
};
