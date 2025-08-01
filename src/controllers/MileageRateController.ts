import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { MileageRateManagementService, MileageRate, RateCalculationRequest } from '../services/MileageRateManagementService';

export class MileageRateController {
  private rateService: MileageRateManagementService;

  constructor(private em: EntityManager) {
    this.rateService = new MileageRateManagementService(em);
  }

  async createMileageRate(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const rateData = {
        ...req.body,
        organizationId
      };

      // Validate required fields
      if (!rateData.name) {
        res.status(400).json({
          success: false,
          error: 'Rate name is required'
        });
        return;
      }

      if (!rateData.rate || rateData.rate <= 0) {
        res.status(400).json({
          success: false,
          error: 'Rate must be positive'
        });
        return;
      }

      if (!rateData.currency) {
        res.status(400).json({
          success: false,
          error: 'Currency is required'
        });
        return;
      }

      if (!rateData.unit) {
        res.status(400).json({
          success: false,
          error: 'Unit is required'
        });
        return;
      }

      if (!rateData.effectiveDate) {
        res.status(400).json({
          success: false,
          error: 'Effective date is required'
        });
        return;
      }

      if (!rateData.rateType) {
        res.status(400).json({
          success: false,
          error: 'Rate type is required'
        });
        return;
      }

      // Validate rate type
      const validRateTypes = ['IRS_STANDARD', 'COMPANY_CUSTOM', 'VEHICLE_SPECIFIC', 'EMPLOYEE_SPECIFIC', 'REGION_SPECIFIC'];
      if (!validRateTypes.includes(rateData.rateType)) {
        res.status(400).json({
          success: false,
          error: `Invalid rate type. Must be one of: ${validRateTypes.join(', ')}`
        });
        return;
      }

      // Validate unit
      const validUnits = ['MILES', 'KILOMETERS'];
      if (!validUnits.includes(rateData.unit)) {
        res.status(400).json({
          success: false,
          error: `Invalid unit. Must be one of: ${validUnits.join(', ')}`
        });
        return;
      }

      // Convert date strings to Date objects
      if (typeof rateData.effectiveDate === 'string') {
        rateData.effectiveDate = new Date(rateData.effectiveDate);
      }
      if (rateData.expiryDate && typeof rateData.expiryDate === 'string') {
        rateData.expiryDate = new Date(rateData.expiryDate);
      }

      // Set defaults
      rateData.isActive = rateData.isActive ?? true;
      rateData.autoUpdate = rateData.autoUpdate ?? false;
      rateData.approvalRequired = rateData.approvalRequired ?? false;
      rateData.tags = rateData.tags || [];
      rateData.customFields = rateData.customFields || {};

      const rate = await this.rateService.createMileageRate(rateData, userId);

      res.status(201).json({
        success: true,
        data: rate
      });

    } catch (error) {
      console.error('Error creating mileage rate:', error);
      
      if (error.message.includes('required') || error.message.includes('must be') || error.message.includes('overlaps')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to create mileage rate'
        });
      }
    }
  }  async u
pdateMileageRate(req: Request, res: Response): Promise<void> {
    try {
      const { rateId } = req.params;
      const { organizationId, userId } = req.user as any;
      const updates = req.body;

      // Convert date strings to Date objects if provided
      if (updates.effectiveDate && typeof updates.effectiveDate === 'string') {
        updates.effectiveDate = new Date(updates.effectiveDate);
      }
      if (updates.expiryDate && typeof updates.expiryDate === 'string') {
        updates.expiryDate = new Date(updates.expiryDate);
      }

      // Validate rate if provided
      if (updates.rate !== undefined && updates.rate <= 0) {
        res.status(400).json({
          success: false,
          error: 'Rate must be positive'
        });
        return;
      }

      const rate = await this.rateService.updateMileageRate(rateId, updates, userId, organizationId);

      res.json({
        success: true,
        data: rate
      });

    } catch (error) {
      console.error('Error updating mileage rate:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: 'Mileage rate not found'
        });
      } else if (error.message.includes('approval') || error.message.includes('must be')) {
        res.status(403).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to update mileage rate'
        });
      }
    }
  }

  async getMileageRates(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      
      // Build filters from query parameters
      const filters: any = {};
      
      if (req.query.isActive !== undefined) {
        filters.isActive = req.query.isActive === 'true';
      }
      
      if (req.query.rateType) {
        filters.rateType = req.query.rateType as string;
      }
      
      if (req.query.effectiveDate) {
        filters.effectiveDate = new Date(req.query.effectiveDate as string);
        if (isNaN(filters.effectiveDate.getTime())) {
          res.status(400).json({
            success: false,
            error: 'Invalid effective date format'
          });
          return;
        }
      }
      
      if (req.query.limit) {
        filters.limit = parseInt(req.query.limit as string);
        if (isNaN(filters.limit) || filters.limit < 1 || filters.limit > 1000) {
          res.status(400).json({
            success: false,
            error: 'Limit must be between 1 and 1000'
          });
          return;
        }
      }
      
      if (req.query.offset) {
        filters.offset = parseInt(req.query.offset as string);
        if (isNaN(filters.offset) || filters.offset < 0) {
          res.status(400).json({
            success: false,
            error: 'Offset must be non-negative'
          });
          return;
        }
      }

      const result = await this.rateService.getMileageRates(organizationId, filters);

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error getting mileage rates:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get mileage rates'
      });
    }
  }

  async calculateMileageExpense(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const calculationRequest: RateCalculationRequest = {
        ...req.body,
        organizationId,
        employeeId: req.body.employeeId || userId
      };

      // Validate required fields
      if (!calculationRequest.distance || calculationRequest.distance <= 0) {
        res.status(400).json({
          success: false,
          error: 'Distance must be positive'
        });
        return;
      }

      if (!calculationRequest.tripDate) {
        res.status(400).json({
          success: false,
          error: 'Trip date is required'
        });
        return;
      }

      // Convert date string to Date object if needed
      if (typeof calculationRequest.tripDate === 'string') {
        calculationRequest.tripDate = new Date(calculationRequest.tripDate);
      }

      // Validate trip date
      if (isNaN(calculationRequest.tripDate.getTime())) {
        res.status(400).json({
          success: false,
          error: 'Invalid trip date format'
        });
        return;
      }

      // Validate purpose if provided
      if (calculationRequest.purpose) {
        const validPurposes = ['BUSINESS', 'MEDICAL', 'CHARITABLE', 'MOVING'];
        if (!validPurposes.includes(calculationRequest.purpose)) {
          res.status(400).json({
            success: false,
            error: `Invalid purpose. Must be one of: ${validPurposes.join(', ')}`
          });
          return;
        }
      }

      const result = await this.rateService.calculateMileageExpense(calculationRequest);

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error calculating mileage expense:', error);
      
      if (error.message.includes('No applicable rate')) {
        res.status(404).json({
          success: false,
          error: error.message
        });
      } else if (error.message.includes('must be') || error.message.includes('required')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to calculate mileage expense'
        });
      }
    }
  }

  async updateIRSRates(req: Request, res: Response): Promise<void> {
    try {
      const { userId } = req.user as any;
      const { year } = req.body;

      // Check if user has permission to update IRS rates (admin only)
      if (!this.isAdmin(userId)) {
        res.status(403).json({
          success: false,
          error: 'Insufficient permissions to update IRS rates'
        });
        return;
      }

      // Validate year if provided
      const updateYear = year || new Date().getFullYear();
      if (updateYear < 2020 || updateYear > new Date().getFullYear() + 1) {
        res.status(400).json({
          success: false,
          error: 'Invalid year for IRS rate update'
        });
        return;
      }

      const irsUpdate = await this.rateService.updateIRSRates(updateYear);

      res.json({
        success: true,
        data: irsUpdate,
        message: `IRS rates updated for ${updateYear}`
      });

    } catch (error) {
      console.error('Error updating IRS rates:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to update IRS rates'
      });
    }
  }  async
 getRateComparison(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;

      const report = await this.rateService.getRateComparisonReport(organizationId);

      res.json({
        success: true,
        data: report
      });

    } catch (error) {
      console.error('Error getting rate comparison:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get rate comparison report'
      });
    }
  }

  async getRateById(req: Request, res: Response): Promise<void> {
    try {
      const { rateId } = req.params;
      const { organizationId } = req.user as any;

      const result = await this.rateService.getMileageRates(organizationId, { limit: 1000 });
      const rate = result.rates.find(r => r.id === rateId);

      if (!rate) {
        res.status(404).json({
          success: false,
          error: 'Mileage rate not found'
        });
        return;
      }

      res.json({
        success: true,
        data: rate
      });

    } catch (error) {
      console.error('Error getting rate by ID:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get mileage rate'
      });
    }
  }

  async deactivateRate(req: Request, res: Response): Promise<void> {
    try {
      const { rateId } = req.params;
      const { organizationId, userId } = req.user as any;
      const { reason } = req.body;

      const rate = await this.rateService.updateMileageRate(
        rateId,
        { 
          isActive: false,
          customFields: {
            deactivationReason: reason || 'No reason provided',
            deactivatedAt: new Date().toISOString(),
            deactivatedBy: userId
          }
        },
        userId,
        organizationId
      );

      res.json({
        success: true,
        data: rate,
        message: 'Mileage rate deactivated successfully'
      });

    } catch (error) {
      console.error('Error deactivating rate:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: 'Mileage rate not found'
        });
      } else if (error.message.includes('approval')) {
        res.status(403).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to deactivate mileage rate'
        });
      }
    }
  }

  async bulkUpdateRates(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const { rateIds, updates } = req.body;

      // Validate input
      if (!rateIds || !Array.isArray(rateIds) || rateIds.length === 0) {
        res.status(400).json({
          success: false,
          error: 'Rate IDs array is required'
        });
        return;
      }

      if (!updates || typeof updates !== 'object') {
        res.status(400).json({
          success: false,
          error: 'Updates object is required'
        });
        return;
      }

      if (rateIds.length > 50) {
        res.status(400).json({
          success: false,
          error: 'Bulk update is limited to 50 rates at a time'
        });
        return;
      }

      // Convert date strings to Date objects if provided
      if (updates.effectiveDate && typeof updates.effectiveDate === 'string') {
        updates.effectiveDate = new Date(updates.effectiveDate);
      }
      if (updates.expiryDate && typeof updates.expiryDate === 'string') {
        updates.expiryDate = new Date(updates.expiryDate);
      }

      const results = [];
      const errors = [];

      for (const rateId of rateIds) {
        try {
          const rate = await this.rateService.updateMileageRate(rateId, updates, userId, organizationId);
          results.push({
            rateId,
            success: true,
            rate
          });
        } catch (error) {
          errors.push({
            rateId,
            success: false,
            error: error.message
          });
        }
      }

      res.json({
        success: true,
        data: {
          results,
          errors,
          summary: {
            total: rateIds.length,
            successful: results.length,
            failed: errors.length
          }
        }
      });

    } catch (error) {
      console.error('Error in bulk rate update:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to perform bulk rate update'
      });
    }
  }

  private isAdmin(userId: string): boolean {
    // Simplified admin check - in production, would check actual user roles
    return userId.includes('admin') || userId.includes('finance');
  }
}