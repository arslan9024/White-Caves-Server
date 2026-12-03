import express from 'express';
import Department from '../../models/Department.js';
import AIAssistant from '../../models/AIAssistant.js';
import Team from '../../models/Team.js';
import Service from '../../models/Service.js';
import Employee from '../../models/Employee.js';

const router = express.Router();
router.get('/employees', async (req: any, res: any) => {
  try {
    const { department, level, status, search, limit = 50, page = 1 } = req.query;
    let query: Record<string, any> = {};
    
    if (department) query.department = department;
    if (level) query.level = level;
    if (status) query['employment.status'] = status;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { jobTitle: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } }
      ];
    }
    
    const skip = (parseInt(page) - 1) * parseInt(limit);
    
    const [employees, total] = await Promise.all([
      Employee.find(query)
        .populate('department', 'name code color')
        .populate('reportsTo', 'name jobTitle')
        .sort({ order: 1, level: 1, name: 1 })
        .skip(skip)
        .limit(parseInt(limit)),
      Employee.countDocuments(query)
    ]);
    
    res.json({
      success: true,
      data: employees,
      count: employees.length,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit))
    });
  } catch (error: any) {
    console.error('Error fetching employees:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/employees/:id', async (req: any, res: any) => {
  try {
    const employee = await Employee.findById(req.params.id)
      .populate('department')
      .populate('reportsTo', 'name jobTitle email');
    
    if (!employee) {
      return res.status(404).json({ success: false, error: 'Employee not found' });
    }
    
    const directReports = await Employee.find({ reportsTo: employee._id })
      .select('name jobTitle level photo');
    
    res.json({ success: true, data: { ...employee.toObject(), directReports } });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/employees', async (req: any, res: any) => {
  try {
    const employee = new Employee(req.body);
    await employee.save();
    res.status(201).json({ success: true, data: employee });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.put('/employees/:id', async (req: any, res: any) => {
  try {
    const employee = await Employee.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    );
    
    if (!employee) {
      return res.status(404).json({ success: false, error: 'Employee not found' });
    }
    
    res.json({ success: true, data: employee });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.delete('/employees/:id', async (req: any, res: any) => {
  try {
    const employee = await Employee.findByIdAndUpdate(
      req.params.id,
      { 'employment.status': 'terminated', 'employment.terminationDate': new Date() },
      { new: true }
    );
    
    if (!employee) {
      return res.status(404).json({ success: false, error: 'Employee not found' });
    }
    
    res.json({ success: true, data: employee });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get('/stats', async (req: any, res: any) => {
  try {
    const [
      departmentCount,
      assistantCount,
      teamCount,
      serviceCount,
      employeeCount,
      onlineAssistants,
      activeServices,
      activeEmployees,
      employeesByLevel,
      employeesByDept
    ] = await Promise.all([
      Department.countDocuments({ status: 'active' }),
      AIAssistant.countDocuments({ isActive: true }),
      Team.countDocuments({ status: 'active' }),
      Service.countDocuments({ status: 'active' }),
      Employee.countDocuments(),
      AIAssistant.countDocuments({ status: 'online', isActive: true }),
      Service.countDocuments({ status: 'active' }),
      Employee.countDocuments({ 'employment.status': 'active' }),
      Employee.aggregate([
        { $match: { 'employment.status': 'active' } },
        { $group: { _id: '$level', count: { $sum: 1 } } }
      ]),
      Employee.aggregate([
        { $match: { 'employment.status': 'active' } },
        { $group: { _id: '$department', count: { $sum: 1 } } },
        { $lookup: { from: 'departments', localField: '_id', foreignField: '_id', as: 'dept' } },
        { $unwind: { path: '$dept', preserveNullAndEmptyArrays: true } },
        { $project: { name: '$dept.name', code: '$dept.code', count: 1 } }
      ])
    ]);
    
    const monthlyTransactions = Math.floor(15000 + Math.random() * 2000);
    
    res.json({
      success: true,
      data: {
        departments: departmentCount,
        assistants: assistantCount,
        teams: teamCount,
        services: serviceCount,
        employees: employeeCount,
        onlineAssistants,
        activeServices,
        activeEmployees,
        monthlyTransactions,
        employeesByLevel: employeesByLevel.reduce((acc: any, item: any) => {
          acc[item._id] = item.count;
          return acc;
        }, {}),
        employeesByDept: employeesByDept
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
