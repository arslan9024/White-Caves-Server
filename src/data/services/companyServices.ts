// @ts-nocheck
import { services_sales_leasing } from './companyServices_chunks/services_sales_leasing.js';
import { services_ops_finance } from './companyServices_chunks/services_ops_finance.js';
import { services_compliance_marketing } from './companyServices_chunks/services_compliance_marketing.js';

export const COMPANY_SERVICES = {
  ...services_sales_leasing,
  ...services_ops_finance,
  ...services_compliance_marketing,
};


export const getAllServices = () => {
  return Object.values(COMPANY_SERVICES).flat();
};

export const getServicesByCategory = (category) => {
  return COMPANY_SERVICES[category] || [];
};

export const getServiceById = (id) => {
  return getAllServices().find(s => s.id === id);
};

export const getServiceStats = () => {
  const all = getAllServices();
  return {
    total: all.length,
    byCategory: {
      sales: COMPANY_SERVICES.sales.length,
      leasing: COMPANY_SERVICES.leasing.length,
      operations: COMPANY_SERVICES.operations.length,
      finance: COMPANY_SERVICES.finance.length,
      compliance: COMPANY_SERVICES.compliance.length,
      marketing: COMPANY_SERVICES.marketing.length
    },
    totalMonthlyVolume: all.reduce((sum, s) => sum + s.monthlyVolume, 0)
  };
};

export default {
  COMPANY_SERVICES,
  getAllServices,
  getServicesByCategory,
  getServiceById,
  getServiceStats
};

