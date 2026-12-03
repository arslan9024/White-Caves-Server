import express from 'express';
import Employee from '../models/Employee.js';
import Lead from '../models/Lead.js';
import InventoryProperty from '../models/InventoryProperty.js';
import TenancyDeal from '../models/TenancyDeal.js';
import SalesDeal from '../models/SalesDeal.js';
import User from '../models/User.js';

const router = express.Router();

router.get('/stats', async (req: any, res: any) => {
  try {
    const [employees, users, properties, leads, tenancyDeals, salesDeals] = await Promise.all([
      Employee.countDocuments(),
      User.countDocuments(),
      InventoryProperty.countDocuments(),
      Lead.countDocuments(),
      TenancyDeal.countDocuments(),
      SalesDeal.countDocuments()
    ]);
    
    const leadsByStatus = await (Lead as any).getLeadsByStatus();
    const leadsBySource = await (Lead as any).getLeadsBySource();
    
    const propertyStats = await InventoryProperty.aggregate([
      { $match: { isActive: true } },
      { $group: {
        _id: '$status',
        count: { $sum: 1 },
        totalValue: { $sum: '$askingPrice' }
      }}
    ]);
    
    const dealStats = {
      tenancy: await TenancyDeal.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]),
      sales: await SalesDeal.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ])
    };
    
    res.json({
      success: true,
      data: {
        counts: { employees, users, properties, leads, tenancyDeals, salesDeals },
        leadsByStatus,
        leadsBySource,
        propertyStats,
        dealStats
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.delete('/clear', async (req: any, res: any) => {
  try {
    const [employees, users, properties, leads, tenancyDeals, salesDeals] = await Promise.all([
      Employee.deleteMany({}),
      User.deleteMany({}),
      InventoryProperty.deleteMany({}),
      Lead.deleteMany({}),
      TenancyDeal.deleteMany({}),
      SalesDeal.deleteMany({})
    ]);
    
    res.json({
      success: true,
      message: 'All demo data cleared',
      deleted: {
        employees: employees.deletedCount,
        users: users.deletedCount,
        properties: properties.deletedCount,
        leads: leads.deletedCount,
        tenancyDeals: tenancyDeals.deletedCount,
        salesDeals: salesDeals.deletedCount
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
