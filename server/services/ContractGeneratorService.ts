import mongoose from 'mongoose';
import Contract from '../models/Contract.js';
import Offer from '../models/Offer.js';
import InventoryProperty from '../models/InventoryProperty.js';
import User from '../models/User.js';
import Owner from '../models/Owner.js';

import { generateContractHTML } from './contracts/contractHtmlTemplate.js';
/**
 * ContractGeneratorService
 * Generates EJARI-compliant tenancy contracts from offers
 */
class ContractGeneratorService {
  /**
   * Generate a contract from an offer
   * @param {string} offerId - The offer to convert to contract
   * @param {Object} options - Generation options
   * @returns {Promise<Object>} Generated contract document
   */
  async generateFromOffer(offerId: any, options: Record<string, any> = {}) {
    try {
      // Fetch the offer with all related data
      const offer: any = await Offer.findById(offerId)
        .populate('propertyId')
        .populate('landlordId')
        .populate('tenantId')
        .populate('agentId');

      if (!offer) {
        throw new Error('Offer not found');
      }

      if (!offer.tenantApproved || !offer.landlordApproved) {
        throw new Error('Both parties must approve the offer before generating contract');
      }

      // Fetch additional property details
      const property = await InventoryProperty.findById(offer.propertyId);
      if (!property) {
        throw new Error('Property not found');
      }

      // Create contract document
      const contractData = {
        offerId: offer._id,
        propertyId: offer.propertyId._id,
        landlordId: offer.landlordId._id,
        tenantId: offer.tenantId._id,
        agentId: offer.agentId._id,

        // Property Details
        propertyDetails: {
          name: offer.propertyId.name || '',
          type: offer.propertyId.type || '',
          location: offer.propertyId.location || '',
          size: offer.propertyId.size || 0,
          bedrooms: offer.propertyId.bedrooms || 0,
          bathrooms: offer.propertyId.bathrooms || 0,
          features: offer.propertyId.features || [],
        },

        // Landlord Details
        landlordDetails: {
          name: offer.landlordId.name || '',
          email: offer.landlordId.email || '',
          phone: offer.landlordId.phone || '',
          nationality: offer.landlordId.nationality || '',
          emiratesId: offer.landlordId.emiratesId || '',
          passportNo: offer.landlordId.passportNo || '',
          address: offer.landlordId.address || '',
        },

        // Tenant Details
        tenantDetails: {
          name: offer.tenantId.name || '',
          email: offer.tenantId.email || '',
          phone: offer.tenantId.phone || '',
          nationality: offer.tenantId.nationality || '',
          emiratesId: offer.tenantId.emiratesId || '',
          passportNo: offer.tenantId.passportNo || '',
          address: offer.tenantId.address || '',
          occupation: offer.tenantId.occupation || '',
          employer: offer.tenantId.employer || '',
        },

        // Agent Details
        agentDetails: {
          name: offer.agentId.name || '',
          email: offer.agentId.email || '',
          phone: offer.agentId.phone || '',
          company: options.companyName || '',
        },

        // Lease Terms
        leaseTerms: {
          startDate: offer.startDate,
          endDate: offer.endDate,
          duration: offer.leaseDuration,
          monthlyRent: offer.monthlyRent,
          securityDeposit: offer.securityDeposit,
          chequeFrequency: offer.chequeFrequency,
          noOfCheques: offer.noOfCheques,
          rentIncreasePercentage: offer.rentIncreasePercentage,
          maintenanceResponsibility: offer.maintenanceResponsibility,
          utilities: offer.utilities,
          specialTerms: offer.specialTerms,
        },

        // Contract Metadata
        contractType: 'tenancy',
        templateVersion: '1.0',
        status: 'draft',
        version: 1,

        // Timestamps
        createdAt: new Date(),
        generatedAt: new Date(),
      };

      // Create contract in database
      const contract = new Contract(contractData);
      await contract.save();

      // Update offer with contract reference
      offer.contractId = contract._id;
      offer.status = 'contract_generated';
      await offer.save();

      // Update property inventory status
      await InventoryProperty.findByIdAndUpdate(property._id, {
        currentContractId: contract._id,
        status: 'contract_generation',
      });

      return contract;
    } catch (error: any) {
      console.error('Error generating contract:', error);
      throw error;
    }
  }

  /**
   * Get contract preview (HTML for display)
   * @param {string} contractId - The contract to preview
   * @returns {Promise<string>} HTML preview of contract
   */
  async getContractPreview(contractId: any) {
    try {
      const contract = await Contract.findById(contractId);

      if (!contract) {
        throw new Error('Contract not found');
      }

      const html = this._generateContractHTML(contract);
      return html;
    } catch (error: any) {
      console.error('Error generating preview:', error);
      throw error;
    }
  }

  /**
   * Generate contract HTML (for preview and PDF)
   * @private
   * @param {Object} contract - The contract document
   * @returns {string} HTML representation of contract
   */
  _generateContractHTML(contract: any) { return generateContractHTML(contract); }
  async updateContract(contractId: any, updates: any) {
    try {
      const contract = await Contract.findByIdAndUpdate(
        contractId,
        {
          ...updates,
          updatedAt: new Date(),
        },
        { new: true }
      );

      if (!contract) {
        throw new Error('Contract not found');
      }

      return contract;
    } catch (error: any) {
      console.error('Error updating contract:', error);
      throw error;
    }
  }

  /**
   * Get contract details
   * @param {string} contractId - The contract to fetch
   * @returns {Promise<Object>} Contract document
   */
  async getContract(contractId: any) {
    try {
      const contract = await Contract.findById(contractId)
        .populate('offerId')
        .populate('propertyId')
        .populate('landlordId')
        .populate('tenantId')
        .populate('agentId');

      if (!contract) {
        throw new Error('Contract not found');
      }

      return contract;
    } catch (error: any) {
      console.error('Error fetching contract:', error);
      throw error;
    }
  }

  /**
   * List contracts with filters
   * @param {Object} filters - Filter criteria
   * @returns {Promise<Array>} List of contracts
   */
  async listContracts(filters: Record<string, any> = {}) {
    try {
      const query: Record<string, any> = {};

      if (filters.propertyId) query.propertyId = filters.propertyId;
      if (filters.landlordId) query.landlordId = filters.landlordId;
      if (filters.tenantId) query.tenantId = filters.tenantId;
      if (filters.agentId) query.agentId = filters.agentId;
      if (filters.status) query.status = filters.status;

      const contracts = await Contract.find(query)
        .populate('propertyId', 'name location')
        .populate('landlordId', 'name email')
        .populate('tenantId', 'name email')
        .populate('agentId', 'name email')
        .sort({ createdAt: -1 });

      return contracts;
    } catch (error: any) {
      console.error('Error listing contracts:', error);
      throw error;
    }
  }
}

export default new ContractGeneratorService();

